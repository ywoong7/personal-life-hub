import {required,saveEntry} from "./service";
import type { TransactionSql } from "postgres";
import { authenticated, sameOrigin } from "@/lib/auth";
import { db } from "@/lib/data/database";
import { greetingOccasion, setGreetingTarget } from "@/lib/data/greetings";

async function snapshot(sql: TransactionSql) {
  const [events, occasions, targets] = await Promise.all([
    sql`select e.id, e.person_id as "personId", e.person_name as name, e.subject_kind as subject,
      e.event_type as type, e.direction, e.amount, e.event_date::text as date, e.memo,
      o.title, o.id as "occasionId", o.greeting_year as year, o.greeting_kind as kind
      from person_events e join person_occasions o on o.id=e.occasion_id
      order by e.event_date desc nulls last, e.created_at desc, e.id`,
    sql`select id,title,greeting_year as year,greeting_kind as kind from person_occasions order by title desc`,

    sql`select person_id as "personId", occasion_id as "occasionId" from greeting_targets`,
  ]);
  return {events, occasions, targets};
}

export async function GET() {
  if (!await authenticated()) return new Response(null, {status:401});
  const data = await db().begin("isolation level repeatable read read only", snapshot);
  return Response.json(data, {headers:{"Cache-Control":"private, no-store"}});
}

async function greeting(sql: TransactionSql, input: Record<string,unknown>) {
  const year = Number(input.year);
  const kind = required(input.kind);
  const id = await greetingOccasion(sql, year, kind);
  if (input.action === "copy") {
    await sql`insert into greeting_targets select ${id},t.person_id from greeting_targets t
      join person_occasions o on o.id=t.occasion_id where o.greeting_year=${year-1} and o.greeting_kind=${kind}
      on conflict do nothing`;
    return;
  }
  const personId = required(input.personId);
  if (input.action === "target") {
    return setGreetingTarget(sql, id, personId, input.enabled);
  }
  if (input.action !== "greet") throw Error();
  const type = kind === "신정" ? "새해인사" : "명절인사";
  const direction = required(input.direction);
  const result = await sql`insert into person_events(occasion_id,person_id,person_name,event_type,direction,event_date)
    select ${id},id,name,${type},${direction},${required(input.date)} from people where id=${personId}
    on conflict do nothing`;
  if (!result.count && !(await sql`select id from person_events where occasion_id=${id} and person_id=${personId} and direction=${direction}`).length) throw Error();
}

export async function POST(req: Request) {
  if (!await authenticated()) return new Response(null, {status:401});
  if (!sameOrigin(req)) return new Response(null, {status:403});
  try {
    const input = await req.json();
    const data = await db().begin(async sql => {
      if (input.action === "save") await saveEntry(sql,input);
      else if (input.action === "delete") {
        const result = await sql`delete from person_events where id=${required(input.id)}`;
        if (!result.count) throw Error();
      } else await greeting(sql,input);
      return snapshot(sql);
    });
    return Response.json(data, {headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return new Response(null, {status:400});
  }
}

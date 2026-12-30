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

function required(value: unknown) {
  if (typeof value !== "string" || !value.trim()) throw Error();
  return value.trim();
}

async function saveEntry(sql: TransactionSql, input: Record<string, unknown>) {
  const title = required(input.title);
  const type = required(input.type);
  const direction = required(input.direction);
  const subject = required(input.subject);
  if (!["조의금","축의금","선물"].includes(type)) throw Error();
  const personId = input.personId ? required(input.personId) : null;
  const amount = input.amount;
  if (amount !== null && (!Number.isInteger(amount) || Number(amount) <= 0)) throw Error();
  const date = input.date ? required(input.date) : null;
  const memo = typeof input.memo === "string" ? input.memo.trim() : "";
  const [occasion] = await sql`insert into person_occasions(title) values(${title})
    on conflict(title) do update set title=excluded.title
    where person_occasions.greeting_year is null returning id`;
  if (!occasion) throw Error();
  let name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name && personId && subject === "개인") {
    const [original] = input.id
      ? await sql`select person_name as name from person_events where id=${required(input.id)}`
      : await sql`select name from people where id=${personId}`;
    name = required(original?.name);
  }
  if (!name) throw Error();
  if (input.id) {
    const result = await sql`update person_events set occasion_id=${occasion.id}, person_id=${personId},
      person_name=${name}, subject_kind=${subject}, event_type=${type}, direction=${direction},
      amount=${amount as number|null}, event_date=${date}, memo=${memo}
      where id=${required(input.id)} and event_type in ('축의금','조의금','선물')`;
    if (!result.count) throw Error();
  } else {
    await sql`insert into person_events(occasion_id,person_id,person_name,subject_kind,event_type,direction,amount,event_date,memo)
      values(${occasion.id},${personId},${name},${subject},${type},${direction},${amount as number|null},${date},${memo})`;
  }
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

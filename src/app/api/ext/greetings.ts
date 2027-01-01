import type { TransactionSql } from "postgres";
import { db } from "@/lib/data/database";
import { greetingOccasion } from "@/lib/data/greetings";
import { allowed, date, directions, invalid, missing, text } from "./common";

type Recipient = {
  personId: string;
  name: string;
  company: string;
  sent: string | null;
  received: string | null;
  isTarget: boolean;
};
export type Greeting = {
  year: number;
  season: string;
  direction: string;
  date: string;
  recipients: Recipient[];
};
export type GreetingResult = {
  personId: string;
  name: string;
  status: "applied" | "already_applied" | "conflict" | "unselected";
};

function occasion(input: Record<string, unknown>) {
  const year = Number(input.year);
  const season = text(input.season);
  if (
    !["string", "number"].includes(typeof input.year) ||
    !/^[0-9]{4}$/.test(String(input.year)) ||
    year < 1900 ||
    !["신정", "설날", "추석"].includes(season)
  )
    invalid();
  return { year, season };
}

async function recipients(sql: TransactionSql, year: number, season: string, ids: string[] | null) {
  return sql<
    Recipient[]
  >`select p.id as "personId", p.name, coalesce(p.profile->>'company','') as company,
    t.person_id is not null as "isTarget", sent.event_date::text as sent, received.event_date::text as received
    from people p
    left join person_occasions o on o.greeting_year=${year} and o.greeting_kind=${season}
    left join greeting_targets t on t.occasion_id=o.id and t.person_id=p.id
    left join person_events sent on sent.occasion_id=o.id and sent.person_id=p.id and sent.direction='given'
    left join person_events received on received.occasion_id=o.id and received.person_id=p.id and received.direction='received'
    where case when ${ids}::text[] is null then t.person_id is not null or sent.id is not null or received.id is not null
      else p.id=any(${ids}::text[]) end
    order by p.name,p.id`;
}

export async function listGreetings(q: Record<string, string>) {
  allowed(q, ["year", "season", "limit", "offset"]);
  const { year, season } = occasion(q);
  return db().begin("isolation level repeatable read read only", async (tx) => {
    const rows = await recipients(tx, year, season, null);
    const ids = rows.map((r) => r.personId);
    const details = await tx`select p.id,
      array(select t.name from person_tags x join tags t on t.id=x.tag_id
        where x.person_id=p.id and t.kind='tags' order by t.position,t.id) as tags,
      coalesce((select jsonb_agg(e) from (
        select o.title, v.event_type as type, v.direction, v.event_date::text as date
        from person_events v join person_occasions o on o.id=v.occasion_id
        where v.person_id=p.id and o.greeting_year is null and v.event_type in ('조의금','축의금','선물')
        order by v.event_date desc nulls last,v.created_at desc,v.id limit 3
      ) e),'[]'::jsonb) as "recentEvents"
      from people p where p.id=any(${ids}::text[])`;
    const byId = new Map(details.map((d) => [d.id, d]));
    return rows.map((r) => ({
      ...r,
      replyNeeded: !!r.received && !r.sent,
      tags: byId.get(r.personId)?.tags,
      recentEvents: byId.get(r.personId)?.recentEvents,
    }));
  });
}

export async function proposeGreeting(input: Record<string, unknown>) {
  allowed(input, ["year", "season", "direction", "date", "personIds"]);
  const { year, season } = occasion(input);
  const direction = text(input.direction);
  if (
    !directions.includes(direction) ||
    !date(input.date) ||
    String(input.date).slice(0, 4) !== String(year)
  )
    invalid();
  if (!Array.isArray(input.personIds) || !input.personIds.length || input.personIds.length > 50)
    invalid();
  const ids = input.personIds.map((id) => text(id));
  if (new Set(ids).size !== ids.length) invalid();
  const people = await db().begin((tx) => recipients(tx, year, season, ids));
  if (people.length !== ids.length) missing();
  return {
    kind: "greeting" as const,
    revision: "",
    label: year + "년 " + season + " · " + (direction === "given" ? "보냄" : "받음"),
    after: input.date + " · " + people.length + "명",
    item: { year, season, direction, date: String(input.date), recipients: people },
  };
}

export async function applyGreeting(tx: TransactionSql, item: Greeting, selected: string[]) {
  const { year, season, direction, date, recipients: original } = item;
  const occasionId = await greetingOccasion(tx, year, season);
  await tx`select id from people where id=any(${selected}::text[]) order by id for update`;
  const current = new Map(
    (await recipients(tx, year, season, selected)).map((p) => [p.personId, p]),
  );
  const results: GreetingResult[] = [];
  for (const previous of original) {
    const { personId, name } = previous;
    const person = current.get(personId);
    let status: GreetingResult["status"] = "conflict";
    if (!selected.includes(personId)) status = "unselected";
    else if (person && person.name === name && person.company === previous.company) {
      const existing = direction === "given" ? person.sent : person.received;
      if (existing === date) status = "already_applied";
      else if (
        !existing &&
        person.sent === previous.sent &&
        person.received === previous.received &&
        person.isTarget === previous.isTarget
      ) {
        const inserted =
          await tx`insert into person_events(occasion_id,person_id,person_name,event_type,direction,event_date)
          values(${occasionId},${personId},${name},${season === "신정" ? "새해인사" : "명절인사"},${direction},${date})
          on conflict do nothing`;
        if (inserted.count) status = "applied";
      }
    }
    results.push({ personId, name, status });
  }
  return results;
}

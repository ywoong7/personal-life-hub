import type { TransactionSql } from "postgres";
import { CalendarConflict } from "../schedule/google";

export function required(value: unknown) {
  if (typeof value !== "string" || !value.trim()) throw Error();
  return value.trim();
}

export async function saveEntry(sql: TransactionSql, input: Record<string, unknown>, external = false) {
  const title = required(input.title);
  const type = required(input.type);
  const direction = required(input.direction);
  const subject = required(input.subject);
  if (!["조의금", "축의금", "선물"].includes(type)) throw Error();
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
      amount=${amount as number | null}, event_date=${date}, memo=${memo}
      where id=${required(input.id)} and event_type in ('축의금','조의금','선물')`;
    if (!result.count) throw Error();
  } else {
    if (external) {
      const [existing] =
        await sql`select id from person_events where occasion_id=${occasion.id} and person_id=${personId} and event_type=${type} and direction=${direction} and event_date is not distinct from ${date}::date`;
      if (existing) throw new CalendarConflict();
    }
    const [saved] =
      await sql`insert into person_events(occasion_id,person_id,person_name,subject_kind,event_type,direction,amount,event_date,memo)
      values(${occasion.id},${personId},${name},${subject},${type},${direction},${amount as number | null},${date},${memo}) returning id`;
    return saved.id as string;
  }
}

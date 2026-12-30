import type { TransactionSql } from "postgres";

export type GreetingChoice = { year:number; enabled:boolean };

export async function greetingOccasion(sql:TransactionSql, year:number, kind:string) {
  if (!Number.isInteger(year) || year<1900 || year>9999 || !["신정","설날","추석"].includes(kind)) throw Error();
  const [created] = await sql`insert into person_occasions(title,greeting_year,greeting_kind)
    values(${year+" "+kind},${year},${kind}) on conflict(greeting_year,greeting_kind) do nothing returning id`;
  if (created) return created.id as string;
  const [existing] = await sql`select id from person_occasions where greeting_year=${year} and greeting_kind=${kind}`;
  return existing.id as string;
}

export async function setGreetingTarget(sql:TransactionSql, occasionId:string, personId:string, enabled:unknown) {
  if (typeof enabled !== "boolean") throw Error();
  if (enabled) {
    await sql`insert into greeting_targets(occasion_id,person_id) values(${occasionId},${personId}) on conflict do nothing`;
  } else {
    await sql`delete from greeting_targets where occasion_id=${occasionId} and person_id=${personId}`;
  }
}

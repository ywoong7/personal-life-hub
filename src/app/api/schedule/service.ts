import type { TransactionSql } from "postgres";
import { db } from "@/lib/data/database";
import { type Schedule } from "@/lib/schedule";
import {
  CalendarAuthorizationRequired,
  CalendarConflict,
  readGoogle,
  syncGoogle,
  writeGoogle,
} from "./google";
import { storedSchedule } from "@/lib/data/stored-schedule";
let ready: Promise<void> | undefined;
export async function prepare() {
  if (!ready)
    ready = db()
      .begin(async (sql) => {
        await sql`create table if not exists calendar_connection(singleton boolean primary key default true check(singleton),refresh_token text not null)`;
        await sql`create table if not exists schedules(id text primary key,version integer not null default 1,data jsonb not null)`;
      })
      .catch((error) => {
        ready = undefined;
        throw error;
      });
  await ready;
}

export async function loadSchedules(month: string, readOnly = false, to?: string, targetId?: string) {
  await prepare();
  const [connection] = await db()`select refresh_token from calendar_connection`;
  let events: Schedule[] = [];
  let error = false;
  let authorizationRequired = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const rows = await db()`select data,version,restaurant_id from schedules`;
    events = rows.map((row) =>
      storedSchedule({ data: row.data, version: row.version, restaurant_id: row.restaurant_id }),
    );
    if (!connection) break;
    try {
      events = await syncGoogle(connection.refresh_token, month, events, readOnly, to);
      if (targetId?.startsWith("google:") && !events.some((e) => e.id === targetId)) {
        try {
          events.push(await readGoogle(connection.refresh_token, targetId));
        } catch (error) {
          if (!(error instanceof CalendarConflict)) throw error;
        }
      }
      break;
    } catch (cause) {
      authorizationRequired = cause instanceof CalendarAuthorizationRequired;
      if (authorizationRequired || attempt === 1) {
        error = true;
        break;
      }
      // Another sync can finish first. Retry against the latest saved versions.
      if (!(cause instanceof CalendarConflict)) await new Promise((resolve) => setTimeout(resolve, 600));
    }
  }
  return { events, error, authorizationRequired, connected: !!connection };
}
export async function saveSchedule(
  sql: TransactionSql,
  input: Schedule,
  expectedConnection?: boolean,
  recover = false,
) {
  const { title, start, end, allDay, cancelled, kind, people, memo, personal, version, id } = input;
  const deleting = input.removed === true;
  const google = id.startsWith("google:");
  const [row] = await sql`select data,version,restaurant_id from schedules where id=${id} for update`;
  if ((row?.version ?? 0) !== version) throw new CalendarConflict();
  const previous = row
    ? storedSchedule({ data: row.data, version: row.version, restaurant_id: row.restaurant_id })
    : undefined;
  const restaurantId =
    input.restaurantId === undefined ? (previous?.restaurantId ?? null) : input.restaurantId;
  if (restaurantId) {
    const [place] = await sql`select id from restaurants where id=${restaurantId} for key share`;
    if (!place) throw new CalendarConflict();
  }
  const [connection] = await sql`select refresh_token from calendar_connection`;
  if (
    expectedConnection !== undefined &&
    (!!connection !== expectedConnection || previous?.readOnly || previous?.allDay || previous?.removed)
  )
    throw new CalendarConflict();
  const publish = !!connection && !google && !deleting && !previous?.removed;
  const target = publish ? "google:lifehub" + id.replaceAll("-", "") : id;
  let event: Schedule = {
    id: target,
    title: title.trim(),
    start,
    end,
    allDay,
    cancelled,
    kind,
    people,
    memo,
    personal,
    attendeeNames: input.attendeeNames,
    google: google || publish,
    removed: deleting || !!previous?.removed,
    version,
  };
  if (google) {
    if (!connection || typeof input.etag !== "string" || !input.etag) throw new CalendarConflict();
    const current =
      expectedConnection !== undefined || !previous
        ? await readGoogle(connection.refresh_token, id)
        : undefined;
    const old = previous ?? current!;
    const recovered =
      recover &&
      current &&
      current.title === event.title &&
      current.start === start &&
      current.end === end;
    if (old.allDay !== allDay || (old.etag !== input.etag && !recovered)) throw new CalendarConflict();
    if (current && (current.readOnly || (current.etag !== input.etag && !recovered)))
      throw new CalendarConflict();
    event = { ...event, etag: old.etag, guests: old.guests, readOnly: old.readOnly };
    const changed = old.title !== event.title || old.start !== start || old.end !== end;
    if (!old.removed && (deleting || changed)) {
      if (old.readOnly || (old.allDay && changed)) throw new CalendarConflict();
      if (previous && !current) {
        const latest = await readGoogle(connection.refresh_token, id);
        if (latest.etag !== old.etag || latest.readOnly) throw new CalendarConflict();
      }
      if (recovered) event = { ...event, etag: current!.etag };
      else event = await writeGoogle(connection.refresh_token, event, deleting ? "delete" : "update");
    }
  } else if (publish) {
    let existing: Schedule | undefined;
    if (recover) {
      try {
        existing = await readGoogle(connection.refresh_token, target);
      } catch (error) {
        if (!(error instanceof CalendarConflict)) throw error;
      }
      if (
        existing &&
        (existing.readOnly ||
          existing.title !== event.title ||
          existing.start !== start ||
          existing.end !== end)
      )
        throw new CalendarConflict();
    }
    event = existing
      ? { ...event, etag: existing.etag, guests: existing.guests, readOnly: existing.readOnly }
      : await writeGoogle(connection.refresh_token, event, "create");
  }
  const { restaurantId: _, ...payload } = event;
  const data = JSON.stringify(payload);
  if (row) {
    await sql`update schedules set id=${target},restaurant_id=${restaurantId},data=${data}::text::jsonb,version=version+1 where id=${id}`;
  } else {
    await sql`insert into schedules(id,restaurant_id,data) values(${target},${restaurantId},${data}::text::jsonb)`;
  }
  return target;
}

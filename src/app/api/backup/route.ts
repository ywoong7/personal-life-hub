import { createHash } from "node:crypto";
import type { TransactionSql } from "postgres";
import { authenticated, sameOrigin } from "@/lib/auth";
import { db, readHub, writeHub } from "@/lib/data/database";
import { exportHub, restoreHub } from "@/lib/data/hub-backup";
import { storedSchedule } from "@/lib/data/stored-schedule";
import { available, compare, hubScope, noteFields, restoredEvent, scheduleFields, validateArchive,
  type Archive, type SavedNote, type Section } from "@/lib/data/archive";
import { links } from "@/lib/notes";

async function snapshot(sql: TransactionSql) {
  const hub = await readHub(sql);
  const notes = await sql<SavedNote[]>`select id,kind,content,title,url,tags,coalesce(due_date::text,'') as due,
    is_done as done,is_pinned as pinned,created_at as "createdAt",updated_at as "updatedAt",version
    from notes order by id`;
  const rows = await sql`select data,version,restaurant_id from schedules order by id`;
  const people = new Map(hub.people.map(p => [p.id, p.name]));
  const schedules = rows.map(row => {
    const event = storedSchedule({data:row.data,version:row.version,restaurant_id:row.restaurant_id});
    const ids = new Set([...event.people, ...Object.keys(event.personal)]);
    const attendeeNames = Object.fromEntries(Array.from(ids, id => [id, people.get(id) ?? event.attendeeNames?.[id] ?? id]));
    return { ...event, attendeeNames };
  });
  const stamp = createHash("sha256").update(JSON.stringify({
    revision: hub.revision, notes, schedules,
  })).digest("hex");
  const archive: Archive = {
    format:"lifehub-backup", version:3, exportedAt:hub.exportedAt,
    hub:exportHub(hub,"all"), notes, schedules,
  };
  return { hub, archive, stamp };
}

export async function GET() {
  if (!await authenticated()) return new Response(null, { status:401 });
  const { archive, stamp } = await db().begin("isolation level repeatable read read only", snapshot);
  return Response.json({ archive, stamp }, { headers: { "Cache-Control":"private, no-store" } });
}

type Restore = {
  file: Archive;
  selected: Section[];
  mode: "merge" | "replace";
  stamp: string;
  overwrite: string[];
  assignments: [string,string,string][];
};

function validate(input: Restore) {
  const file = validateArchive(input.file);
  const choices = available(file);
  if (!Array.isArray(input.selected) || !input.selected.length || !input.selected.every(k => choices.includes(k)) ||
    !["merge","replace"].includes(input.mode) || typeof input.stamp !== "string" ||
    !Array.isArray(input.overwrite) || !input.overwrite.every(id => typeof id === "string") ||
    !Array.isArray(input.assignments) || !input.assignments.every(row =>
      Array.isArray(row) && row.length === 3 && row.every(id => typeof id === "string" && id))) throw Error();
}

async function saveNote(sql: TransactionSql, note: SavedNote) {
  const { id, kind, content, tags, due, done, pinned, createdAt, updatedAt } = note;
  await sql`insert into notes(id,kind,content,title,url,tags,due_date,is_done,is_pinned,created_at,updated_at)
    values(${id},${kind},${content},${note.title ?? null},${links(content)[0] ?? null},${tags},${due || null},${done},${pinned},${createdAt},${updatedAt})
    on conflict(id) do update set kind=excluded.kind,content=excluded.content,title=excluded.title,url=excluded.url,
    tags=excluded.tags,due_date=excluded.due_date,is_done=excluded.is_done,is_pinned=excluded.is_pinned,
    updated_at=excluded.updated_at,version=notes.version+1`;
}

async function restore(sql: TransactionSql, input: Restore) {
  // Keep the preview and the automatic backup consistent with every write.
  await sql`lock table hub_state, notes, schedules in share row exclusive mode`;
  const { archive, hub, stamp } = await snapshot(sql);
  if (stamp !== input.stamp) return null;
  const { file, selected, mode, assignments } = input;
  const overwrite = new Set(input.overwrite);
  const scope = hubScope(selected);
  const result = { notes:0, schedules:0, skipped:0, archived:0 };
  if (scope && file.hub) {
    const stats = restoreHub(hub, file.hub, mode, scope);
    if (!await writeHub(hub, sql)) throw Error();
    Object.assign(result, stats);
  }
  if (selected.includes("notes") && file.notes) {
    const notes = file.notes;
    const plan = compare(notes, archive.notes!, noteFields);
    const changes = plan.added.concat(plan.conflicts.filter(c => overwrite.has("notes:"+c.next.id)).map(c => c.next));
    for (const note of changes) await saveNote(sql, note);
    result.notes = changes.length;
    result.skipped += notes.length - changes.length;
  }
  if (selected.includes("schedules") && file.schedules) {
    const people = new Map(hub.people.map(p => [p.id,p.name]));
    const places = new Set(hub.restaurants.map(r=>r.id));
    const saved = new Map(archive.schedules!.map(e => [e.id,e]));
    for (const event of file.schedules) {
      const old = saved.get(event.id);
      const next = restoredEvent(event, old);
      if(next.restaurantId && !places.has(next.restaurantId))next.restaurantId=old?.restaurantId??null;
      for (const [schedule, from, to] of assignments) {
        if (schedule !== event.id) continue;
        if (!people.has(to) || !next.people.includes(from) || next.people.includes(to)) throw Error();
        next.people = next.people.map(id => id === from ? to : id);
        const personal = { ...next.personal };
        if (Object.hasOwn(personal,from)) {
          if (Object.hasOwn(personal,to)) throw Error();
          personal[to] = personal[from];
          delete personal[from];
        }
        next.personal = personal;
        next.attendeeNames = { ...next.attendeeNames, [to]:people.get(to)! };
      }
      if (old && (!overwrite.has("schedules:"+event.id) || compare([next],[old],scheduleFields).duplicates)) {
        result.skipped++;
        continue;
      }
      const {restaurantId,...payload}=next;
      const data = JSON.stringify(payload);
      await sql`insert into schedules(id,restaurant_id,data) values(${next.id},${restaurantId??null},${data}::text::jsonb)
        on conflict(id) do update set restaurant_id=excluded.restaurant_id,data=excluded.data,version=schedules.version+1`;
      result.schedules++;
      if (next.google && !old) result.archived++;
    }
  }
  return result;
}

export async function POST(req: Request) {
  if (!await authenticated()) return new Response(null, { status:401 });
  if (!sameOrigin(req)) return new Response(null, { status:403 });
  try {
    const input: Restore = await req.json();
    validate(input);
    const result = await db().begin(sql => restore(sql, input));
    return result ? Response.json(result) : new Response(null, { status:409 });
  } catch {
    return new Response(null, { status:400 });
  }
}

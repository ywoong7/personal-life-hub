import { db, readHub, writeHub } from "@/lib/data/database";
import { collectPersonTags } from "@/lib/person-tags";
import { uniqueStrings } from "@/lib/contacts";
import { storedSchedule } from "@/lib/data/stored-schedule";
import { CalendarConflict } from "../schedule/google";
import { saveSchedule } from "../schedule/service";
import { saveEntry } from "../person-events/service";
import { findPhoneMatches } from "@/lib/contacts";
import { mergeRestaurants } from "@/lib/data/backup";
import { saveNote } from "../ext/notes";
import { applyGreeting } from "../ext/greetings";
import type { Proposal } from "./tools";

export async function propose(session: string, proposal: Proposal) {
  const id = crypto.randomUUID();
  const sql = db();
  await sql`delete from assistant_proposals where expires_at < now()-interval '1 day'`;
  const [row] = await sql`insert into assistant_proposals(id,session_hash,payload)
 values(${id},${session},${JSON.stringify(proposal)}::text::jsonb) returning expires_at`;
  const { label, before, after } = proposal;
  return { card: { id, label, before, after, expires: row.expires_at } };
}

export async function approve(
  session: string,
  id: string,
  action: "execute" | "cancel",
  selected?: string[],
) {
  const sql = db();
  const [row] =
    await sql`select state,greeting_results,payload->>'kind' as kind,expires_at<=now() as expired from assistant_proposals where id=${id} and session_hash=${session}`;
  if (!row) return { state: "invalid", message: "이 세션의 제안을 찾을 수 없습니다." };
  if (row.greeting_results)
    return {
      state: row.state,
      results: row.greeting_results,
      message: "인사 처리 결과를 확인해 주세요.",
    };
  if (row.state === "done") return { state: "done", message: "이미 저장되었습니다." };
  if (row.state === "cancelled") return { state: "cancelled", message: "취소된 제안입니다." };
  if (row.expired) {
    await sql`update assistant_proposals set state='expired',payload=null where id=${id} and session_hash=${session} and state in ('pending','retry')`;
    return { state: "expired", message: "확인 시간이 지났습니다. 다시 요청해 주세요." };
  }
  if (row.state === "conflict")
    return {
      state: "conflict",
      message: "기록이 바뀌었습니다. 다시 조회하고 새 제안을 확인해 주세요.",
    };
  if (action === "cancel") {
    const result = await sql`update assistant_proposals set state='cancelled',payload=null
   where id=${id} and session_hash=${session} and state='pending' and expires_at>now()`;
    return result.count
      ? { state: "cancelled", message: "취소했습니다." }
      : { state: "retry", message: "처리 상태를 확인해 주세요." };
  }
  if (row.kind === "greeting") {
    return sql.begin(async (tx) => {
      const [locked] = await tx`select state,payload,greeting_results,expires_at<=now() as expired
        from assistant_proposals where id=${id} and session_hash=${session} for update`;
      if (locked.greeting_results)
        return {
          state: locked.state,
          results: locked.greeting_results,
          message: "인사 처리 결과를 확인해 주세요.",
        };
      if (locked.state !== "pending")
        return { state: locked.state, message: "제안 상태를 확인해 주세요." };
      if (locked.expired) return { state: "expired", message: "확인 시간이 지났습니다." };
      const proposal = locked.payload as Proposal;
      if (
        proposal.kind !== "greeting" ||
        !selected?.length ||
        selected.some((id) => !proposal.item.recipients.some((p) => p.personId === id))
      )
        return { state: "invalid", message: "승인할 대상을 확인해 주세요." };
      const results = await applyGreeting(tx, proposal.item, selected);
      const state = results.some((r) => r.status === "applied" || r.status === "already_applied")
        ? "done"
        : "conflict";
      await tx`update assistant_proposals set state=${state},payload=null,greeting_results=${JSON.stringify(results)}::text::jsonb where id=${id}`;
      return { state, results, message: "인사 처리 결과를 확인해 주세요." };
    });
  }
  if (selected) return { state: "invalid", message: "승인할 대상을 확인해 주세요." };
  // Commit the first attempt before contacting Google. A retry must reconcile the remote event.
  const [claimed] = await sql`update assistant_proposals set state='executing'
  where id=${id} and session_hash=${session} and state in ('pending','retry','executing') and expires_at>now()
  returning payload`;
  if (!claimed) {
    const [latest] =
      await sql`select state from assistant_proposals where id=${id} and session_hash=${session}`;
    if (latest?.state === "done") return { state: "done", message: "이미 저장되었습니다." };
    if (latest?.state === "cancelled") return { state: "cancelled", message: "취소된 제안입니다." };
    return { state: "retry", message: "처리 상태를 다시 확인해 주세요." };
  }
  const proposal = claimed.payload as Proposal;
  try {
    return await sql.begin(async (tx) => {
      const [lock] =
        await tx`select state,expires_at<=now() as expired from assistant_proposals where id=${id} and session_hash=${session} for update`;
      if (lock.state === "done") return { state: "done", message: "이미 저장되었습니다." };
      if (lock.state === "conflict")
        return { state: "conflict", message: "기록이 변경되었습니다. 다시 조회해 주세요." };
      if (lock.expired || lock.state !== "executing")
        return { state: "expired", message: "제안을 다시 확인해 주세요." };
      if (proposal.kind === "greeting") throw new CalendarConflict();
      if (proposal.kind === "note") {
        if (!(await saveNote(tx, proposal.item))) throw new CalendarConflict();
        await tx`update assistant_proposals set state='done',payload=null,result_id=${proposal.item.id} where id=${id}`;
        return { state: "done", message: "저장했습니다." };
      }
      const hub = await readHub(tx);
      if (hub.revision !== proposal.revision) throw new CalendarConflict();
      let resultId: string;
      if (proposal.kind === "schedule") {
        const item = proposal.item;
        const [revision] = await tx`select revision::text from hub_state for share`;
        if (
          revision.revision !== proposal.revision ||
          item.people.some((id) => !hub.people.some((p) => p.id === id))
        )
          throw new CalendarConflict();
        if (session.startsWith("ext:")) {
          // Serialize competing approvals for the same title and time.
          const slot = JSON.stringify([item.title, item.start, item.end]);
          await tx`select pg_advisory_xact_lock(hashtextextended(${slot},0))`;
          const rows =
            await tx`select data,version,restaurant_id from schedules where id<>${item.id}`;
          if (
            rows.some((r) => {
              const saved = storedSchedule({
                data: r.data,
                version: r.version,
                restaurant_id: r.restaurant_id,
              });
              return (
                !saved.removed &&
                !saved.cancelled &&
                saved.title === item.title &&
                saved.start === item.start &&
                saved.end === item.end
              );
            })
          )
            throw new CalendarConflict();
        }
        resultId = await saveSchedule(tx, item, proposal.connected, row.state !== "pending");
      } else if (proposal.kind === "event") {
        const [revision] = await tx`select revision::text from hub_state for share`;
        const personId = proposal.item.personId;
        if (revision.revision !== proposal.revision || !hub.people.some((p) => p.id === personId))
          throw new CalendarConflict();
        resultId = (await saveEntry(tx, proposal.item, true))!;
      } else {
        resultId = proposal.item.id;
        if (proposal.kind === "personUpdate") {
          const index = hub.people.findIndex((p) => p.id === resultId);
          if (index < 0) throw new CalendarConflict();
          const person = hub.people[index];
          const { note, phoneNumbers, tags, ...changes } = proposal.item;
          hub.people[index] = {
            ...person,
            ...changes,
            updatedAt: new Date().toISOString(),
            phoneNumbers: [...person.phoneNumbers, ...(phoneNumbers ?? [])],
            tags: [...person.tags, ...(tags ?? [])],
            notes: note ? [...person.notes, note] : person.notes,
          };
          hub.personTags = collectPersonTags(hub.people, hub.personTags);
        } else if (proposal.kind === "restaurantUpdate") {
          const index = hub.restaurants.findIndex((r) => r.id === resultId);
          if (index < 0) throw new CalendarConflict();
          hub.restaurants[index] = proposal.item;
        } else if (proposal.kind === "person") {
          if (
            session.startsWith("ext:") &&
            (findPhoneMatches(proposal.item.phoneNumbers, hub.people).length ||
              hub.people.some(
                (p) =>
                  p.name.trim().normalize("NFC").toLowerCase() ===
                  proposal.item.name.normalize("NFC").toLowerCase(),
              ))
          )
            throw new CalendarConflict();
          hub.people.unshift(proposal.item);
          hub.personTags = collectPersonTags(hub.people, hub.personTags);
        } else {
          if (
            session.startsWith("ext:") &&
            mergeRestaurants(hub.restaurants, [proposal.item]).skipped
          )
            throw new CalendarConflict();
          hub.restaurants.unshift(proposal.item);
        }
        if (proposal.kind === "restaurant" || proposal.kind === "restaurantUpdate") {
          hub.cuisines = uniqueStrings([
            ...hub.cuisines,
            ...proposal.item.cuisines.filter((c) => c !== proposal.item.cuisineCategory),
          ]);
        }
        if (!(await writeHub(hub, tx))) throw new CalendarConflict();
      }
      if (session.startsWith("ext:")) {
        await tx`update assistant_proposals set state='done',payload=null,result_id=${resultId} where id=${id}`;
      } else {
        await tx`update assistant_proposals set state='done',payload=null where id=${id}`;
      }
      return { state: "done", message: "저장했습니다." };
    });
  } catch (error) {
    if (!(error instanceof CalendarConflict)) {
      await sql`update assistant_proposals set state='retry' where id=${id} and state='executing'`;
      return {
        state: "retry",
        message: "저장 결과를 확인하지 못했습니다. 다시 실행해 반영 여부를 확인해 주세요.",
      };
    }
    await sql`update assistant_proposals set state='conflict',payload=null where id=${id} and state='executing'`;
    let current = "";
    if (proposal.kind === "schedule") {
      const [latest] =
        await sql`select data,version,restaurant_id from schedules where id=${proposal.item.id}`;
      if (latest) {
        const event = storedSchedule({
          data: latest.data,
          version: latest.version,
          restaurant_id: latest.restaurant_id,
        });
        current = "\n현재 일정  " + event.title + " " + event.start + " ~ " + event.end;
      }
    }
    return {
      state: "conflict",
      message:
        "기록 또는 캘린더 연결이 변경되었습니다. 다시 조회하고 새 제안을 확인해 주세요." + current,
    };
  }
}

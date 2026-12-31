import { useMemo } from "react";
import { compare, hubScope, names, noteFields, restoredEvent, scheduleFields,
  type Archive, type Section } from "@/lib/data/archive";
import { restoreHub } from "@/lib/data/hub-backup";
import type { Hub, FoodCatalog } from "@/lib/data/hub";
import type { RestoreMode } from "@/lib/data/backup";
import type { Schedule } from "@/lib/schedule";

export type Assignment = [string,string,string];
type Props = {
  file: Archive;
  current: Archive;
  selected: Section[];
  mode: RestoreMode;
  overwrite: string[];
  setOverwrite: (ids:string[])=>void;
  assignments: Assignment[];
  setAssignments: (rows:Assignment[])=>void;
};

function details(event: Schedule) {
  const people = event.people.map(id => event.attendeeNames?.[id] ?? id).join(", ");
  return [event.title, event.start + " ~ " + event.end, event.removed ? "삭제 보관" : "",
    event.allDay ? "종일" : "", event.cancelled ? "취소" : "", event.kind, people, event.restaurantId, event.memo,
    ...Object.entries(event.personal).map(([id,text]) => (event.attendeeNames?.[id] ?? id) + " · " + text)
  ].filter(Boolean).join("\n");
}

function noteDetails(note: NonNullable<Archive["notes"]>[number]) {
  return [names.notes, note.kind === "todo" ? (note.done ? "완료" : "미완료") : note.kind === "link" ? "링크" : "메모",
    note.pinned ? "상단 고정" : "", note.due, note.content, note.tags.join(", ")].filter(Boolean).join("\n");
}

export function Preview({file,current,selected,mode,overwrite,setOverwrite,assignments,setAssignments}:Props) {
  const plan = useMemo(() => {
    const source = current.hub!;
    const hub = { ...source, ...(source as typeof source & {food:FoodCatalog}).food, version:1, revision:"0" } as Hub;
    const scope = hubScope(selected);
    const stats = scope && file.hub ? restoreHub(hub,file.hub,mode,scope) : undefined;
    const notes = compare(file.notes ?? [], current.notes!, noteFields);
    const byId = new Map(current.schedules!.map(event => [event.id,event]));
    const events = (file.schedules ?? []).map(event => restoredEvent(event,byId.get(event.id)));
    const schedules = compare(events,current.schedules!,scheduleFields);
    return { stats, people:hub.people, notes, schedules };
  },[current,file,selected,mode]);
  const {stats,people,notes,schedules} = plan;
  const conflicts = [
    ...notes.conflicts.map(({old,next})=>({key:"notes:"+next.id, section:"notes" as const, before:noteDetails(old), after:noteDetails(next)})),
    ...schedules.conflicts.map(({old,next})=>({key:"schedules:"+next.id, section:"schedules" as const, before:details(old), after:details(next)})),
  ];
  const changes = schedules.added.concat(schedules.conflicts.filter(c=>overwrite.includes("schedules:"+c.next.id)).map(c=>c.next));
  const missing = changes.flatMap(event => event.people.filter(id => !people.some(p=>p.id===id)).map(id=>({event,id})));
  const archived = schedules.added.filter(e=>e.google).length;
  const replaced = mode==="replace";
  return <div className="space-y-3 text-sm">
    {selected.includes("people") && stats && <p>사람 · {replaced?"교체":"추가"} {stats.peopleAdded} · 병합 {stats.peopleMerged} · 건너뜀 {stats.peopleSkipped} · 충돌 {stats.peopleConflicts}</p>}
    {selected.includes("restaurants") && stats && <p>식당 · {replaced?"교체":"추가"} {stats.restaurantsAdded} · 중복 {stats.restaurantsSkipped}</p>}
    {selected.includes("notes") && <p>노트/할 일 · 추가 {notes.added.length} · 중복 {notes.duplicates} · 충돌 {notes.conflicts.length}</p>}
    {selected.includes("schedules") && <p>일정 · 추가 {schedules.added.length} · 중복 {schedules.duplicates} · 충돌 {schedules.conflicts.length}</p>}
    {selected.includes("schedules") && archived>0 && <p>현재 연결 기록이 없는 Google 일정 {archived}건은 보관합니다. 이후 동기화에서 같은 ID를 찾으면 연결됩니다.</p>}
    {conflicts.filter(c=>selected.includes(c.section)).map(c=><details key={c.key} className="rounded-xl border border-line p-3">
      <summary className="cursor-pointer break-words font-semibold">{names[c.section]} · {c.after.slice(0,60)} · {overwrite.includes(c.key)?"백업 적용":"기존 유지"}</summary>
      <div className="my-3 grid gap-3 sm:grid-cols-2">
        {[c.before,c.after].map((value,i)=><div key={i} className="min-w-0 rounded-lg bg-canvas p-3">
          <strong>{i?"백업":"현재"}</strong><p className="whitespace-pre-wrap break-words">{value}</p>
        </div>)}
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" checked={overwrite.includes(c.key)}
        onChange={e=>setOverwrite(e.target.checked?[...overwrite,c.key]:overwrite.filter(k=>k!==c.key))}/>
        {c.section==="schedules" && c.key.startsWith("schedules:google:") ? "백업의 만남 정보와 메모 적용" : "이 기록에 백업 내용 적용"}</label>
    </details>)}
    {selected.includes("schedules") && missing.map(({event,id})=>{
      const other = assignments.filter(([key,from])=>key!==event.id||from!==id);
      const target = assignments.find(([key,from])=>key===event.id && from===id)?.[2] ?? "";
      return <label className="block break-words" key={JSON.stringify([event.id,id])}>
        {event.title} · {event.attendeeNames?.[id] ?? id} 연결
        <select className="field" value={target} onChange={e=>setAssignments(e.target.value?[...other,[event.id,id,e.target.value]]:other)}>
          <option value="">이름과 메모만 보관</option>
          {people.filter(p=>!event.people.includes(p.id) && !Object.hasOwn(event.personal,p.id) &&
            !other.some(([key,,to])=>key===event.id&&to===p.id)).map(p=><option key={p.id} value={p.id}>{p.name} {p.company}</option>)}
        </select>
      </label>;
    })}
  </div>;
}

"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ContactRound, Tag, UsersRound, NotebookPen, Building2, Mail, Phone, Cake } from "lucide-react";
import type { Person, PersonNote, PersonTagCatalog, PersonTagKind } from "@/types/entities";
import { googlePerson, repositories, managePersonTag } from "@/lib/data";
import { useCollection } from "@/lib/use-collection";
import { daysAgo, displayDate, localDate } from "@/lib/dates";
import { EmptyState, ErrorState, LoadingCards, PageHeader, SearchBox, StatTiles } from "@/components/page-ui";
import { ConfirmDelete } from "@/components/dialog";
import { RecordActions } from "@/components/record-actions";
import { PersonForm } from "./person-form";
import { collectPersonTags, matchesPersonTag, matchesRelationGroup, relationGroups, groupForTag, untaggedGroupId, UNTAGGED, type TagChange } from "@/lib/person-tags";
import { catalog as getPersonTagCatalog } from "@/lib/data";
import { TagManager } from "./tag-manager";
import { displayBirthday } from "@/lib/birthdays";
import { PersonEvents } from "./person-events";
import { ContactBackup } from "./contact-backup";

import {personTimeline,restaurantLabel,type Schedule} from "@/lib/schedule";
import {useSchedule} from "@/lib/use-schedule";

function meetingTitle({kind, title}: Schedule) {
  const first = title.split("·", 1)[0].trim();
  return !kind || first === kind.trim() ? title : `${kind} · ${title}`;
}

function CardNote({ note }: { note: PersonNote }) {
  const [expanded, setExpanded] = useState(false);
  return <div>
    <p className="text-xs font-semibold">{displayDate(note.date)}</p>
    <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
      className={`w-full whitespace-pre-wrap break-words text-left leading-relaxed ${expanded ? "block" : "line-clamp-2"}`}>
      {note.text}
    </button>
    {note.original && <details>
      <summary className="cursor-pointer text-xs text-brand-700">원본 보기</summary>
      <p className="whitespace-pre-wrap break-words">{note.original}</p>
    </details>}
  </div>;
}

function CardNoteList({ notes }: { notes: PersonNote[] }) {
  const [showAll, setShowAll] = useState(false);
  const limitMobile = !showAll && notes.length > 5;
  return <div className="mt-2 space-y-2 lg:max-h-48 lg:overflow-y-auto">
    {notes.map((note, index) => <div key={note.id} className={limitMobile && index >= 5 ? "hidden lg:block" : undefined}>
      <CardNote note={note}/>
    </div>)}
    {limitMobile && <button type="button" className="font-semibold text-brand-700 lg:hidden" onClick={() => setShowAll(true)}>더 보기</button>}
  </div>;
}

function CardNotes({ notes }: { notes: PersonNote[] }) {
  const [open, setOpen] = useState(false);
  const ordered = [...notes].sort((a, b) => b.date.localeCompare(a.date));
  const latest = ordered[0];
  if (!latest) return <>메모 없음</>;
  const lines = latest.text.split(/\r\n?|\n/);
  return <>
    <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold text-brand-700">메모 ({notes.length})</summary>
      {open && <CardNoteList notes={ordered}/>}
    </details>
    {!open && <div className="mt-1 flex gap-1">
      <span className="shrink-0 whitespace-nowrap font-semibold">{displayDate(latest.date)}</span>
      <span className="truncate">{lines[0]}{lines.length > 1 && "…"}</span>
    </div>}
  </>;
}

function MeetingMemo({ text, compact }: { text: string; compact: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const fullText = "whitespace-pre-wrap break-words";
  if (!compact) return <p className={fullText}>{text}</p>;
  return <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
    className={`block w-full text-left ${expanded ? fullText : "truncate"}`}>
    {text}
  </button>;
}

function MeetingList({ entries, personId, places, past }: {
  entries: Schedule[];
  personId: string;
  places: Map<string, string>;
  past: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const limitMobile = past && !showAll && entries.length > 5;
  return <div className={past ? "space-y-2 lg:max-h-60 lg:overflow-y-auto" : "space-y-2"}>
    {entries.map((entry, index) => {
      const personal = entry.personal[personId];
      return <div key={entry.id} className={`rounded-xl bg-canvas p-3 text-sm ${limitMobile && index >= 5 ? "hidden lg:block" : ""}`}>
        <strong>{displayDate(entry.start.slice(0, 10))} {!entry.allDay && entry.start.slice(11)} {meetingTitle(entry)}</strong>
        {entry.restaurantId && places.has(entry.restaurantId) && <Link className="block break-words py-2 text-brand-700 underline" href={"/restaurants?restaurant=" + encodeURIComponent(entry.restaurantId)}>📍 {places.get(entry.restaurantId)}</Link>}
        {entry.memo && <MeetingMemo text={entry.memo} compact={past}/>}
        {personal && <MeetingMemo text={"개인 메모 · " + personal} compact={past}/>}
      </div>;
    })}
    {limitMobile && <button type="button" className="font-semibold text-brand-700 lg:hidden" onClick={() => setShowAll(true)}>더 보기</button>}
  </div>;
}

function PersonCard({ person, onEdit, onDelete, events }: { events:React.ReactNode; person: Person & {meetings:Schedule[]; upcoming:Schedule[]; places:Map<string,string>}; onEdit: () => void; onDelete: () => void }) {
  const [pastOpen, setPastOpen] = useState(false);
  const latest = person.meetings[0];
  const shades = ["bg-[#e4eee6] text-[#326347] dark:bg-brand-50 dark:text-brand-700", "bg-[#f4e9d7] text-[#8a5b26] dark:bg-brand-50 dark:text-brand-700", "bg-[#e7eaf7] text-[#515f8a] dark:bg-brand-50 dark:text-brand-700", "bg-[#f1e2ec] text-[#875478] dark:bg-brand-50 dark:text-brand-700"];
  const shade = shades[person.name.charCodeAt(0) % shades.length];
  return <article id={"person-"+person.id} className="scroll-mt-24 card-panel flex min-w-0 flex-col px-5 pt-5 pb-1 transition-shadow hover:shadow-md">
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-lg font-bold ${shade}`}>{person.name.slice(0, 1)}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 break-words text-lg font-bold tracking-tight">{person.name}</h2>
          {person.sourceTags.length>0 && <div className="flex max-w-[42%] shrink-0 flex-wrap justify-end gap-1">
            {person.sourceTags.map(source=><span className="rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-200 break-all" key={source}>{source}</span>)}
          </div>}
        </div>
        {person.tags.length>0 && <div className="mt-1 flex flex-wrap gap-1">{person.tags.map(tag=><span className="tag" key={tag}>{tag}</span>)}</div>}
      </div>
    </div>
    <div className="mt-5 space-y-3 text-sm">
      {person.phoneNumbers.length>0&&<div className="flex items-start gap-2.5 text-muted"><Phone size={17} className="mt-0.5 shrink-0"/><span className="min-w-0 break-words">{person.phoneNumbers.map(n=><span key={n} className="block py-0.5">{person.phoneLabels?.[n]&&<small className="mr-2">{person.phoneLabels[n]}</small>}{/^\+?[\d ().-]+$/.test(n)?<a className="hover:underline text-brand-700" href={"tel:"+n.replace(/[^+0-9]/g,"")}>{n}</a>:n}</span>)}</span></div>}
      {person.emails.length>0&&<div className="flex items-start gap-2.5 text-muted"><Mail size={17} className="mt-0.5 shrink-0"/><span className="min-w-0 break-words">{person.emails.join(", ")}</span></div>}
      {(person.company||person.jobTitle)&&<div className="flex items-start gap-2.5 text-muted"><Building2 size={17} className="mt-0.5 shrink-0"/><span className="min-w-0 break-words">{[person.company,person.jobTitle].filter(Boolean).join(" · ")}</span></div>}
      {(person.contact||(!person.phoneNumbers.length&&!person.emails.length))&&<div className="flex items-start gap-2.5 text-muted"><ContactRound size={17} className="mt-0.5 shrink-0"/><span className="min-w-0 break-words">{person.contact || "연락처 미등록"}</span></div>}
      {person.birthday&&<div className="flex items-start gap-2.5 text-muted"><Cake size={17} className="mt-0.5 shrink-0"/><span>생일 <span className="ml-1 font-medium text-ink">{displayBirthday(person.birthday)}</span></span></div>}
      <div className="flex min-w-0 items-start gap-2.5 text-muted">
        <CalendarDays size={17} className="mt-0.5 shrink-0"/>
        <span className="shrink-0 whitespace-nowrap">최근 만남 <span className="ml-1 font-medium text-ink">{displayDate(person.lastMet)}</span></span>
        {latest && latest.start.slice(0, 10) === person.lastMet && <span className="min-w-0 truncate text-ink">{meetingTitle(latest)}</span>}
      </div>
      {person.upcoming.length > 0 && <details open className="space-y-2">
        <summary className="cursor-pointer text-sm font-semibold text-brand-700">만남 예정 ({person.upcoming.length})</summary>
        <MeetingList entries={person.upcoming} personId={person.id} places={person.places} past={false}/>
      </details>}
      {person.meetings.length > 0 && <details className="space-y-2" onToggle={event => setPastOpen(event.currentTarget.open)}>
        <summary className="cursor-pointer text-sm font-semibold text-brand-700">지난 만남 ({person.meetings.length})</summary>
        {pastOpen && <MeetingList entries={person.meetings} personId={person.id} places={person.places} past/>}
      </details>}
      <div className="flex items-start gap-2.5">
        <NotebookPen size={17} className="mt-0.5 shrink-0 text-muted"/>
        <div className="min-w-0 flex-1 text-muted"><CardNotes notes={person.notes}/></div>
      </div>
    </div>
    {events}
    <div className="mt-auto pt-1"><div className="flex justify-end border-t border-line"><RecordActions name={person.name} onEdit={onEdit} onDelete={onDelete}/></div></div>
  </article>;
}
export function PeopleScreen() {
  const { items:records, loaded, loadError, reload, save, remove } = useCollection(repositories.people);
  const calendar=useSchedule("");
  const items=useMemo(()=>{
    const places=new Map(calendar.data?.restaurants?.map(r=>[r.id,restaurantLabel(r)]));
    return records.map(person=>{
      const {past:meetings,upcoming}=personTimeline(person,calendar.data?.events??[],calendar.now);
      const latest=meetings[0]?.start.slice(0,10);
      return {...person,places,upcoming,meetings,lastMet:latest && latest>(person.lastMet??"") ? latest : person.lastMet};
    });
  },[records,calendar.data,calendar.now]);
  useEffect(()=>{
    const id=new URLSearchParams(location.search).get("person");
    if(id&&loaded)document.getElementById("person-"+id)?.scrollIntoView();
  },[loaded,!!calendar.data]);
  const [query, setQuery] = useState("");
  const [showTagManager, setShowTagManager] = useState(false);
  const [catalog, setCatalog] = useState<PersonTagCatalog>({tags:[],sourceTags:[],relationGroups:[]});
  const [tag, setTag] = useState("");
  const [groupId,setGroupId]=useState("");
  const [source, setSource] = useState("");
  const [sort, setSort] = useState("recent");
  const [form, setForm] = useState<{
    person: Person | null;
    initialRecord?: {id:string; name:string};
    scrollY?: number;
  } | null>(null);
  const pendingScroll = useRef<number | null>(null);
  const [deleting, setDeleting] = useState<Person | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (form || pendingScroll.current === null) return;
    // Wait for the dialog to release focus and the updated list to render.
    const frame = requestAnimationFrame(() => {
      const top = pendingScroll.current;
      pendingScroll.current = null;
      if (top !== null) window.scrollTo({ top, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [form]);
  useEffect(()=>{
    if (!loaded || loadError) return;
    try { setCatalog(getPersonTagCatalog()); } catch { /* The repository reports storage errors on load. */ }
  },[items,loaded,loadError]);
  useEffect(()=>{
    if(groupId&&!relationGroups(catalog).some(g=>g.id===groupId)){setGroupId("");setTag("");}
    if (tag && tag!==UNTAGGED && !catalog.tags.includes(tag)) setTag("");
    if (source && source!==UNTAGGED && !catalog.sourceTags.includes(source)) setSource("");
  },[catalog,tag,source,groupId]);
  const groups=relationGroups(catalog);
  const tags = groupId ? groups.find(g=>g.id===groupId)?.tags??[] : catalog.tags;
  const chooseGroup=(value:string)=>{setGroupId(value);setTag("");};
  const sources = catalog.sourceTags;
  const ungrouped = items.some(person=>!person.tags.length);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return items.filter(person => matchesRelationGroup(person,catalog,groupId) && matchesPersonTag(person,"tags",tag) && matchesPersonTag(person,"sourceTags",source) && [person.name,...person.phoneNumbers.map(n=>n.replace(/[^0-9]/g,"")), ...person.tags, ...person.sourceTags, person.contact, ...person.phoneNumbers, ...person.emails, person.company, person.jobTitle, person.birthday?displayBirthday(person.birthday):"", ...person.notes.map(n=>n.text)].join(" ").toLocaleLowerCase().includes(needle))
      .sort((a,b) => sort === "name" ? a.name.localeCompare(b.name,"ko") : sort === "updated" ? b.updatedAt.localeCompare(a.updatedAt) : (b.lastMet ?? "").localeCompare(a.lastMet ?? ""));
  }, [items, query, tag, source, sort, catalog, groupId]);
  function reset() { setQuery(""); setGroupId(""); setTag(""); setSource(""); setSort("recent"); }
  function openAdd() { setForm({ person: null }); }
  function openEdit(id: string) {
    const person = records.find(record => record.id === id);
    if (!person) return;
    pendingScroll.current = null;
    setForm({ person, scrollY: window.scrollY });
  }
  function filterByTag(kind: PersonTagKind, name: string) {
    reset();
    if (kind==="tags") {setGroupId(groupForTag(catalog,name)?.id??"");setTag(name);} else setSource(name);
    setShowTagManager(false);
  }
  async function updateTag(change: TagChange) {
    const result=await managePersonTag(change);
    setCatalog(result.catalog);
    if (change.action==="rename" || change.action==="delete") {
      const next=change.action==="rename"?change.nextName.trim():"";
      if (change.kind==="tags" && tag===change.name) {setTag(next);setGroupId(next?groupForTag(result.catalog,next)?.id??"":"");}
      if (change.kind==="sourceTags" && source===change.name) setSource(next);
    }
    await reload();
    return result.affected;
  }
  async function confirmDelete() {
    if (!deleting || busy) return;
    setBusy(true); setDeleteError("");
    try {
      if (deleting.sourceTags.length === 1) {
        const result = await googlePerson("delete",deleting.id,deleting.sourceTags[0]);
        if (result !== "deleted") {setDeleteError("Google 연결과 동기화 상태를 확인한 뒤 다시 시도해 주세요."); return;}
        await reload();
      } else if (!deleting.sourceTags.length) await remove(deleting.id);
      else {setDeleteError("연결된 계정을 확인해 주세요."); return;}
      setDeleting(null); setMessage("기록을 삭제했습니다.");
    }
    catch { setDeleteError("삭제하지 못했습니다. 다시 시도해 주세요."); }
    finally { setBusy(false); }
  }
  return <section className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-7 sm:py-9 lg:space-y-8 lg:px-10 lg:py-11">

    {(calendar.failed||calendar.data?.error)&&<p role="alert" className="text-red-700 dark:text-red-300">일정 동기화에 실패했습니다. <Link className="underline" href="/schedule">일정 관리</Link>에서 {calendar.data?.authorizationRequired?"Google을 다시 연결":"동기화를 다시 시도"}해 주세요.</p>}
    <PersonEvents people={items} query={query}
      header={contacts=><PageHeader title="사람 관리" description="소중한 사람과의 만남을 기록하세요."
        action={contacts?"사람 추가":undefined} onAdd={openAdd} disabled={!loaded || !!loadError}/>}
      register={entry=>setForm({person:null,initialRecord:{id:entry.id,name:entry.name}})}
      form={(candidates,year,targets)=>form && <PersonForm year={year} targets={targets} candidates={candidates} initialRecord={form.initialRecord}
        person={form.person} people={items} catalog={catalog} onClose={()=>setForm(null)}
        onSave={async (input,id,eventIds,greeting)=>{
          await save(input,id,eventIds,greeting);
          if (id) pendingScroll.current = form.scrollY ?? null;
          else reset();
          setMessage(id?"사람 정보를 수정했습니다.":"사람을 추가했습니다.");
        }}/>}
    >{history => <>
    <StatTiles compact stats={[{ label: "등록 인원", value: items.length, icon: UsersRound }, { label: "최근 30일 만남", value: items.filter(person => person.lastMet && person.lastMet >= daysAgo(30) && person.lastMet <= localDate()).length, icon: CalendarDays }, { label: "그룹 태그", value: catalog.tags.length, icon: Tag }]}/>
    <div className="space-y-3">
      <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
        <ContactBackup items={items} disabled={!loaded || !!loadError} onReload={reload}/>
        <button type="button" className="secondary-button" disabled={!loaded||!!loadError} onClick={()=>setShowTagManager(true)}><Tag size={17}/> 태그 관리</button>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="관계 대분류" role="group">
        {[{id:"",name:"전체"},...groups].map(g=><button type="button" key={g.id||"all"} aria-pressed={groupId===g.id} onClick={()=>chooseGroup(g.id)} className={`min-h-10 rounded-xl px-3.5 text-sm font-semibold ${groupId===g.id?"bg-action text-white":"border border-line bg-surface text-muted"}`}>{g.name}</button>)}
      </div>
      <div className="flex flex-col gap-2.5 xl:flex-row">
        <SearchBox value={query} onChange={setQuery} placeholder="이름, 태그, 메모 검색"/>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:flex"><select aria-label="그룹 태그 필터" className="filter-field min-w-0" value={tag} onChange={e => setTag(e.target.value)}>
          <option value="">소분류 태그</option>{(groupId===untaggedGroupId(catalog)||(!groupId&&(ungrouped||tag===UNTAGGED)))&&<option value={UNTAGGED}>미분류(자동)</option>}{tag && tag!==UNTAGGED && !tags.includes(tag) && <option value={tag}>{tag}</option>}{tags.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select aria-label="계정별 연락처 필터" className="filter-field min-w-0" value={source} onChange={e=>setSource(e.target.value)}><option value="">모든 계정</option>{source&&source!==UNTAGGED&&!sources.includes(source)&&<option>{source}</option>}{sources.map(value=><option key={value}>{value}</option>)}<option value={UNTAGGED}>출처 미지정</option></select>
        <select aria-label="정렬" className="filter-field col-span-2 min-w-0 sm:col-span-1" value={sort} onChange={e => setSort(e.target.value)}><option value="recent">최근 만남순</option><option value="name">이름순</option><option value="updated">최근 수정순</option></select></div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-muted">총 <span className="text-ink tabular-nums">{visible.length}</span>명</p>
        {(query || groupId || tag || source || sort !== "recent") && <button className="min-h-10 text-sm font-semibold text-brand-700 hover:underline" onClick={reset}>초기화</button>}
        <p className="sr-only" role="status">{message}</p>
      </div>
      {!loaded ? <LoadingCards/> : loadError ? <ErrorState error={loadError} onRetry={() => void reload()}/> : visible.length === 0 ? <EmptyState icon={UsersRound} filtered={!!(query || groupId || tag || source)} title="아직 등록된 사람이 없어요." addLabel="첫 사람 추가" onReset={reset} onAdd={openAdd}/> :
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3">{visible.map(person => <PersonCard events={history(person)} key={person.id} person={person} onEdit={() => openEdit(person.id)} onDelete={() => { setDeleting(person); setDeleteError(""); }}/>)}</div>}
    </div>

    {showTagManager && <TagManager people={items} catalog={catalog} onChange={updateTag} onFilter={filterByTag} onClose={()=>setShowTagManager(false)}/>}
    {deleting && <ConfirmDelete account={deleting.sourceTags[0]} name={deleting.name} onClose={() => setDeleting(null)} onConfirm={() => void confirmDelete()} busy={busy} error={deleteError}/>}
    </>}</PersonEvents>
  </section>;
}

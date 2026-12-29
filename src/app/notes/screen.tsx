"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Mic, MicOff, Pin, Search } from "lucide-react";
import { ConfirmDelete, Modal } from "@/components/dialog";
import { useDictation } from "@/lib/use-dictation";
import { classify, labels, links, site, valid, type Kind, type Note } from "@/lib/notes";
import { newSchedule, seoul, type Schedule } from "@/lib/schedule";
import { useCollection } from "@/lib/use-collection";
import { repositories } from "@/lib/data";
import { Editor } from "../schedule/editor";

const kinds: Kind[] = ["todo", "memo", "link"];
const tabs = ["all", ...kinds] as const;
const empty = {
  id: "", content: "", tags: [], kind: "memo", due: "", pinned: false,
  done: false, version: 0, createdAt: "",
} satisfies Note;

function KindButtons({ selected, choose }: { selected: Kind; choose: (kind: Kind) => void }) {
  return <div className="flex gap-1">
    {kinds.map(kind => <button type="button" key={kind} aria-pressed={selected === kind}
      className="rounded-lg px-3 py-2 text-sm font-semibold aria-pressed:bg-brand-50 aria-pressed:text-brand-700"
      onClick={() => choose(kind)}>{labels[kind]}</button>)}
  </div>;
}

function ScheduleDraft({ event, close, saved }: { event: Schedule; close: () => void; saved: () => void }) {
  const { items, loaded, loadError } = useCollection(repositories.people);
  const [connected, setConnected] = useState<boolean>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch("/api/schedule?month=" + event.start.slice(0, 7))
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(data => setConnected(!!data.connected))
      .catch(() => setFailed(true));
  }, [event]);
  if (connected === undefined || !loaded || loadError) {
    return <Modal title="일정 추가" onClose={close}>
      {failed || loadError ? "일정을 불러오지 못했습니다. 닫고 다시 시도해 주세요." : "불러오는 중…"}
    </Modal>;
  }
  return <Editor event={event} people={items} connected={connected} close={close} saved={saved}/>;
}

export function NotesScreen() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [content, setContent] = useState("");
  const [choice, setChoice] = useState<Kind>();
  const [draftId, setDraftId] = useState("");
  const [editing, setEditing] = useState<Note>();
  const [tagText, setTagText] = useState("");
  const [deleting, setDeleting] = useState<Note>();
  const [event, setEvent] = useState<Schedule>();
  const [tab, setTab] = useState<typeof tabs[number]>("all");
  const [completed, setCompleted] = useState(false);
  const [includeDone, setIncludeDone] = useState(false);
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const [today, setToday] = useState(() => seoul().slice(0, 10));
  const dictation = useDictation(text => setContent(value => [value.trimEnd(), text].filter(Boolean).join(" ")));
  const kind = choice ?? classify(content);
  const tags = Array.from(new Set(notes.flatMap(note => note.tags))).sort();
  const query = search.trim().toLowerCase();

  useEffect(() => {
    const timer = setInterval(() => setToday(seoul().slice(0, 10)), 30000);
    return () => clearInterval(timer);
  }, []);

  async function load() {
    setError("");
    try {
      const response = await fetch("/api/notes", { cache: "no-store" });
      if (!response.ok) throw Error();
      setNotes(await response.json());
      setReady(true);
    } catch {
      setError("기록을 불러오지 못했습니다. 다시 시도해 주세요.");
    }
  }

  useEffect(() => { void load(); }, []);

  const visible = notes.filter(note =>
    (tab === "all" || note.kind === tab) &&
    (tab === "todo" ? note.done === completed : !note.done || (tab === "all" && includeDone)) &&
    (!tag || note.tags.includes(tag)) &&
    [note.content, ...note.tags, ...links(note.content).map(site)].join(" ").toLowerCase().includes(query)
  ).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt));

  function showAll() {
    setTab("all");
    setTag("");
    setSearch("");
    setIncludeDone(false);
    setMessage("");
  }

  async function save(note: Note, remove = false) {
    setError("");
    setMessage("");
    if (!valid(note)) {
      setError("본문은 1만 자까지, 태그는 50자씩 30개까지 입력할 수 있습니다. 링크에는 http:// 또는 https:// 주소를 넣어 주세요.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/notes", {
        method: remove ? "DELETE" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(note),
      });
      if (response.status === 409) {
        await load();
        setError("기록이 이미 변경되었습니다. 최신 목록을 확인해 주세요.");
        return;
      }
      if (!response.ok) throw Error();
      const saved: Note | null = remove ? null : await response.json();
      setNotes(previous => {
        const rest = previous.filter(item => item.id !== note.id);
        return saved ? [saved, ...rest] : rest;
      });
      setDeleting(undefined);
      setEditing(undefined);
      if (!note.version) {
        setContent("");
        setChoice(undefined);
        setDraftId("");
        setMessage(labels[note.kind] + "에 저장됨");
      } else if (note.done && !remove) {
        setMessage("완료됨");
      }
      if (tag && !notes.some(item => item.id !== note.id && item.tags.includes(tag)) && !saved?.tags.includes(tag)) {
        setTag("");
      }
    } catch {
      setError("저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    if (busy || !ready || dictation.listening || !content.trim()) return;
    const id = draftId || crypto.randomUUID();
    setDraftId(id);
    void save({ ...empty, id, content: content.trim(), kind });
  }

  function updateDraft(note: Note) {
    const todo = note.kind === "todo";
    if (!todo && (note.done || note.due) && !confirm("구분을 변경하면 마감일과 완료 상태가 지워집니다. 변경할까요?")) return;
    void save({
      ...note, content: note.content.trim(), due: todo ? note.due : "",
      done: todo && note.done, tags: Array.from(new Set(tagText.split(",").map(t => t.trim()).filter(Boolean))),
    });
  }

  return <section className="mx-auto max-w-3xl space-y-4 p-3 sm:p-7">
    <h1 className="text-2xl font-bold">노트/할 일</h1>
    <div className="sticky top-0 z-10 bg-canvas py-2">
      <form className="card-panel space-y-2 p-3" onSubmit={e => { e.preventDefault(); submit(); }}>
        <fieldset disabled={busy} className="flex flex-wrap items-center justify-between gap-1">
          <KindButtons selected={kind} choose={setChoice}/>
          {choice && <button type="button" className="text-xs text-brand-700" onClick={() => setChoice(undefined)}>자동 분류</button>}
        </fieldset>
        <div className="flex items-center gap-2">
          <textarea rows={5} className="field min-w-0 flex-1 resize-y max-h-[32dvh]" aria-label="빠른 입력" placeholder="생각난 일이나 링크를 남겨 보세요"
            maxLength={10000} value={content} disabled={busy} onChange={e => setContent(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
            }}/>
          <button type="button" className="icon-button aria-pressed:text-red-700" aria-pressed={dictation.listening}
            disabled={busy} aria-label={dictation.listening ? "음성 입력 종료" : "음성 입력"} onClick={dictation.toggle}>
            {dictation.listening ? <MicOff size={20}/> : <Mic size={20}/>}
          </button>
          <button className="primary-button shrink-0" disabled={!ready || busy || !content.trim() || dictation.listening}>저장</button>
        </div>
        {dictation.listening && <p className="text-sm text-red-700">듣는 중 · 마이크를 눌러 종료하세요.</p>}
        {dictation.message && <p role="alert">{dictation.message}</p>}
        {error && !editing && !deleting && <p role="alert" className="text-sm text-red-700">{error}
          {!ready && <button type="button" className="underline" onClick={load}>다시 시도</button>}
        </p>}
        {message && <p role="status" className="text-sm text-brand-700">{message}
          {message.endsWith("저장됨") && <button type="button" className="ml-2 underline" onClick={showAll}>전체 보기</button>}
        </p>}
      </form>
    </div>
    <div className="grid grid-cols-4 gap-1 rounded-xl bg-white p-1">
      {tabs.map(value => <button key={value} aria-pressed={tab === value}
        className="rounded-lg py-3 text-sm font-bold aria-pressed:bg-brand-700 aria-pressed:text-white"
        onClick={() => { setTab(value); setCompleted(false); setMessage(""); }}>
        {value === "all" ? "전체" : labels[value]}
      </button>)}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex min-w-40 flex-1 items-center gap-2">
        <Search size={18}/><input className="field" type="search" placeholder="내용·태그 검색" value={search} onChange={e => setSearch(e.target.value)}/>
      </label>
      <select className="field max-w-36" aria-label="태그 필터" value={tag} onChange={e => setTag(e.target.value)}>
        <option value="">모든 태그</option>{tags.map(t => <option key={t}>{t}</option>)}
      </select>
    </div>
    {tab === "todo" && <div className="flex gap-4">
      {[false, true].map(value => <button key={String(value)} aria-pressed={completed === value}
        className="py-2 text-sm aria-pressed:font-bold aria-pressed:text-brand-700 aria-pressed:underline"
        onClick={() => setCompleted(value)}>{value ? "완료됨" : "미완료"}</button>)}
    </div>}
    {tab === "all" && <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={includeDone} onChange={e => setIncludeDone(e.target.checked)}/>완료 항목 포함
    </label>}
    {ready && !visible.length && <p className="py-8 text-center text-muted">표시할 기록이 없습니다.</p>}
    {visible.map(note => {
      const late = !!note.due && note.due < today && !note.done;
      return <article key={note.id} className="card-panel space-y-2 p-4">
        <div className="flex items-center gap-2 text-sm text-muted">
          {note.kind === "todo" && <input className="h-5 w-5 accent-green-700" type="checkbox"
            aria-label={note.done ? "미완료로 변경" : "완료 처리"} checked={note.done} disabled={busy}
            onChange={() => save({ ...note, done: !note.done })}/>}
          <strong className="text-brand-700">{labels[note.kind]}</strong>
          {note.due && <span className={late ? "font-bold text-red-700" : ""}>{note.due} {late ? "마감 지남" : "마감"}</span>}
          <button className="icon-button ml-auto aria-pressed:text-brand-700" aria-pressed={note.pinned}
            aria-label={note.pinned ? "고정 해제" : "상단 고정"} disabled={busy}
            onClick={() => save({ ...note, pinned: !note.pinned })}>
            <Pin size={18} fill={note.pinned ? "currentColor" : "none"}/>
          </button>
        </div>
        <p className={"whitespace-pre-wrap break-words " + (note.done ? "text-muted line-through" : "")}>{note.content}</p>
        {links(note.content).map(url => <a key={url} href={url} target="_blank" rel="noopener noreferrer"
          className="flex items-center gap-2 rounded-xl bg-canvas p-3 text-sm font-bold text-brand-700">
          <ExternalLink size={16}/><span className="truncate">{site(url)}</span>
        </a>)}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {note.tags.map(t => <button key={t} className="max-w-full truncate rounded-full bg-brand-50 px-2 py-1 text-brand-700"
            onClick={() => setTag(t)}>#{t}</button>)}
        </div>
        <div className="flex flex-wrap justify-end gap-3 text-sm font-semibold text-muted">
          {note.kind !== "link" && <button className="py-2 text-brand-700" disabled={busy}
            onClick={() => setEvent(newSchedule(note.due || today, note.content))}>일정으로 보내기</button>}
          <button className="py-2" disabled={busy} onClick={() => {
            setError("");
            setEditing(note);
            setTagText(note.tags.join(", "));
          }}>수정</button>
          <button className="py-2" disabled={busy} onClick={() => { setError(""); setDeleting(note); }}>삭제</button>
        </div>
      </article>;
    })}
    {editing && <Modal title="기록 수정" busy={busy} onClose={() => setEditing(undefined)}>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); updateDraft(editing); }}>
        <fieldset disabled={busy} className="space-y-3">
          <KindButtons selected={editing.kind} choose={value => setEditing({ ...editing, kind: value })}/>
          <textarea className="field resize-y max-h-[46dvh]" aria-label="본문" rows={10} required maxLength={10000} value={editing.content}
            onChange={e => setEditing({ ...editing, content: e.target.value })}/>
          <label className="block">태그<input className="field" placeholder="자동차, 행정" value={tagText} onChange={e => setTagText(e.target.value)}/></label>
          {editing.kind === "todo" && <label className="block">마감일<input type="date" className="field" value={editing.due}
            onChange={e => setEditing({ ...editing, due: e.target.value })}/></label>}
        </fieldset>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button disabled={busy} className="primary-button w-full">저장</button>
      </form>
    </Modal>}
    {deleting && <ConfirmDelete name={deleting.content.slice(0, 80)} busy={busy} error={error}
      onClose={() => setDeleting(undefined)} onConfirm={() => save(deleting, true)}/>}
    {event && <ScheduleDraft event={event} close={() => setEvent(undefined)} saved={() => {
      setEvent(undefined);
      setMessage("일정에 등록했습니다.");
    }}/>}
  </section>;
}

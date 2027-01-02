"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Copy, ExternalLink, Mic, MicOff, Pin, Search } from "lucide-react";
import { ConfirmDelete, Modal } from "@/components/dialog";
import { useDictation } from "@/lib/use-dictation";
import { classify, labels, MAX_PHOTO_BYTES, links, site, valid, tasks, updateTasks, linkInfo, removeLink, type Kind, type Note } from "@/lib/notes";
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

function stickerLines(note: Note) {
  if (note.imageIds?.length && note.title === note.content) return [];
  return note.content.split("\n").map(line => line.trim()).filter(Boolean);
}

function copyValue(line: string) {
  const colon = line.indexOf(":");
  if (colon < 1 || /^https?:\/\//i.test(line) || /^\d{1,2}:\d{2}\b/.test(line)) return line;
  return line.slice(colon + 1).trim() || line;
}

function CopyButton({ line, whole = false }: { line: string; whole?: boolean }) {
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 1500);
    return () => clearTimeout(timer);
  }, [feedback]);

  return <button className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1 whitespace-nowrap text-brand-700"
    onClick={async () => {
      try {
        await navigator.clipboard.writeText(whole ? line : copyValue(line));
        setFeedback("복사됨");
      } catch {
        setFeedback("복사 실패");
      }
    }}>
    {!feedback && <Copy size={14}/>}
    <span aria-live="polite">{feedback || (whole ? "전체 복사" : "복사")}</span>
  </button>;
}

const pendingTitles = new Map<string, Promise<string>>();

async function fetchVideoTitle(video: string) {
  try {
    const response = await fetch("/api/notes?video=" + video);
    if (response.status !== 200) return "";
    const data = await response.json();
    return typeof data?.title === "string" ? data.title : "";
  } catch {
    return "";
  }
}

function LinkTitle({ url, content }: { url: string; content: string }) {
  const { label, video } = linkInfo(url, content);
  const [title, setTitle] = useState("");
  useEffect(() => {
    setTitle("");
    if (!video) return;
    let active = true;
    let request = pendingTitles.get(video);
    if (!request) {
      request = fetchVideoTitle(video).finally(() => pendingTitles.delete(video));
      pendingTitles.set(video, request);
    }
    void request.then(value => {
      if (active) setTitle(value);
    });
    return () => { active = false; };
  }, [video]);
  return <span className="block break-words font-semibold">{video && title ? title : label}</span>;
}

function NotePreview({ note, preview, urls }: { note: Note; preview: string; urls: string[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    const body = ref.current;
    if (!body) return;
    const measure = () => setClipped(body.scrollHeight > body.clientHeight);
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    for (const link of body.children) observer.observe(link);
    measure();
    return () => observer.disconnect();
  }, [preview, note.content, note.kind]);

  return <>
    <span ref={ref} className={"line-clamp-5 whitespace-pre-wrap break-words " +
      (note.done ? "text-muted line-through" : "")}>
      {note.kind === "link" ? urls.slice(0, 2).map(url => <span key={url} className="block">
        <LinkTitle url={url} content={note.content}/>
        <span className="block break-all text-xs text-muted">{url}</span>
      </span>) : preview}
    </span>
    {(clipped || urls.length > 2) && <span className="block text-sm font-semibold text-brand-700">… 전체 보기</span>}
  </>;
}

function photoUrl(id: string) {
  return "/api/notes?image=" + id;
}

function Preview({ photo }: { photo: File | string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (typeof photo === "string") return;
    const local = URL.createObjectURL(photo);
    setUrl(local);
    return () => URL.revokeObjectURL(local);
  }, [photo]);
  return <img className="h-14 w-14 rounded-lg object-cover" alt="첨부 사진"
    src={typeof photo === "string" ? photoUrl(photo) + "&thumb=1" : url || undefined}/>;
}

function PhotoPicker({ files, ids = [], change, remove }: {
  files: File[];
  ids?: string[];
  change: (files: File[]) => void;
  remove?: (id: string) => void;
}) {
  const [warning, setWarning] = useState("");
  const photos = [...ids, ...files];
  return <>
    <label className="icon-button cursor-pointer" title="사진 첨부 (최대 5장)">
      <Camera size={20}/>
      <input type="file" multiple className="sr-only" aria-label="사진 첨부"
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={e => {
          const selected = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (photos.length + selected.length > 5) return setWarning("사진은 최대 5장까지 첨부할 수 있습니다.");
          if (selected.some(file => file.size > MAX_PHOTO_BYTES)) return setWarning("사진 한 장당 최대 4.2MB입니다.");
          setWarning("");
          change([...files, ...selected]);
        }}/>
    </label>
    {photos.length > 0 && <div className="order-last flex w-full flex-wrap gap-2">
      {photos.map((photo, index) => <div key={index} className="relative">
        <Preview photo={photo}/>
        <button type="button" aria-label={index + 1 + "번째 사진 삭제"}
          className="absolute right-0 top-0 h-7 w-7 rounded-full bg-black/70 text-white"
          onClick={() => {
            setWarning("");
            if (typeof photo === "string") remove?.(photo);
            else change(files.filter((_, i) => i !== index - ids.length));
          }}>×</button>
      </div>)}
    </div>}
    {warning && <p role="alert" className="order-last w-full text-sm text-red-700 dark:text-red-300">{warning}</p>}
  </>;
}

function Thumbnail({ ids }: { ids: string[] }) {
  return <span className="relative block w-full">
    <img loading="lazy" className="h-16 w-full rounded-lg object-contain"
      src={photoUrl(ids[0]) + "&thumb=1"} alt="첨부 사진"/>
    {ids.length > 1 && <span className="absolute bottom-1 right-1 rounded bg-black/70 px-2 text-xs text-white">
      +{ids.length - 1}
    </span>}
  </span>;
}

function PhotoViewer({ id, close }: { id: string; close: () => void }) {
  const [original, setOriginal] = useState(false);
  return <Modal title="사진 확대" wide dismissible onClose={close}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
      <button className="secondary-button" onClick={() => setOriginal(value => !value)}>
        {original ? "화면에 맞추기" : "원본 크기 보기"}
      </button>
      <a className="text-brand-700" href={photoUrl(id)} target="_blank" rel="noopener noreferrer">
        새 창에서 원본 열기
      </a>
    </div>
    <div className={original ? "max-h-[min(75dvh,calc(90dvh-12rem))] overflow-auto" : ""}>
      <img src={photoUrl(id)} alt="원본 사진" className={original
        ? "mx-auto h-auto w-auto max-w-none"
        : "mx-auto h-auto w-auto max-w-full max-h-[min(75dvh,calc(90dvh-12rem))] object-contain"}/>
    </div>
  </Modal>;
}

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
  const [title, setTitle] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [replacement, setReplacement] = useState<File[]>([]);
  const [zoom, setZoom] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const [viewerId, setViewerId] = useState<string>();
  const viewer = notes.find(note => note.id === viewerId);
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
  const pinned = notes.filter(note => note.pinned);
  const ordinary = notes.filter(note => !note.pinned);
  const tags = Array.from(new Set(ordinary.flatMap(note => note.tags))).sort();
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

  const visible = ordinary.filter(note =>
    (tab === "all" || note.kind === tab) &&
    (tab === "todo" ? note.done === completed : !note.done || (tab === "all" && includeDone)) &&
    (!tag || note.tags.includes(tag)) &&
    [note.title, note.content, ...note.tags, ...links(note.content).map(site)].join(" ").toLowerCase().includes(query)
  ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  function showAll() {
    setTab("all");
    setTag("");
    setSearch("");
    setIncludeDone(false);
    setMessage("");
  }

  async function save(note: Note, remove = false, photos: File[] = []) {
    setError("");
    setMessage("");
    if (!remove && !valid(note)) {
      setError("본문은 1만 자까지, 태그는 50자씩 30개까지 입력할 수 있습니다. 링크에는 http:// 또는 https:// 주소를 넣어 주세요.");
      return;
    }
    setBusy(true);
    try {
      const imageIds = [...(note.imageIds ?? [])];
      for (const photo of photos) {
        const form = new FormData();
        form.set("id", note.id);
        form.set("photo", photo);
        const upload = await fetch("/api/notes", { method: "POST", body: form });
        if (upload.status === 400 || upload.status === 413) {
          setError("4.2MB 이하의 JPG, PNG, WebP, GIF 사진을 선택해 주세요.");
          return;
        }
        if (!upload.ok) throw Error();
        imageIds.push((await upload.json()).id);
      }
      const response = await fetch("/api/notes", {
        method: remove ? "DELETE" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...note, imageIds }),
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
        setTitle("");
        setFiles([]);
        setContent("");
        setChoice(undefined);
        setDraftId("");
        setMessage(labels[note.kind] + "에 저장됨");
      } else if (note.done && !remove) {
        setMessage("완료됨");
      }
      if (tag && !ordinary.some(item => item.id !== note.id && item.tags.includes(tag)) && (!saved || saved.pinned || !saved.tags.includes(tag))) {
        setTag("");
      }
    } catch {
      setError("저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  const canSave = content.trim() || (files.length && title.trim());
  function submit() {
    if (busy || !ready || dictation.listening || !canSave) return;
    const id = draftId || crypto.randomUUID();
    setDraftId(id);
    void save({ ...empty, id, title: title.trim(), content: content.trim() || title.trim(), kind }, false, files);
  }

  function updateDraft(note: Note) {
    const todo = note.kind === "todo";
    if (!todo && (note.done || note.due) && !confirm("구분을 변경하면 마감일과 완료 상태가 지워집니다. 변경할까요?")) return;
    const draft = {
      ...note, content: note.content.trim() || ((replacement.length || note.imageIds?.length) ? note.title?.trim() : "") || "", due: todo ? note.due : "",
      done: todo && note.done, tags: Array.from(new Set(tagText.split(",").map(t => t.trim()).filter(Boolean))),
    };
    const items = todo ? tasks(draft) : [];
    const checked = items.some(item => item.done);
    void save(checked ? updateTasks(draft, items) : draft, false, replacement);
  }

  function edit(note: Note) {
    setViewerId(undefined);
    setError("");
    setReplacement([]);
    setEditing(note);
    setTagText(note.tags.join(", "));
  }

  function changeItems(note: Note, next: Note) {
    if (!next.content.trim() || (next.kind === "link" && !links(next.content).length)) {
      setError("");
      setDeleting(note);
      return;
    }
    void save(next);
  }

  function card(note: Note) {
      const lines = stickerLines(note);
      const items = note.kind === "todo" ? tasks(note) : [];
      const urls = links(note.content);
      const preview = note.kind === "todo" ? items.map(item => item.text).join("\n") : note.content;
      const ids = note.imageIds ?? [];
      const late = !!note.due && note.due < today && !note.done;
      return <article key={note.id} className={note.pinned
        ? "flex min-w-0 flex-col rounded-xl border border-amber-200 dark:border-[#4A5340] bg-amber-50 dark:bg-[#292E23] px-2 py-1 shadow-sm"
        : "card-panel space-y-2 p-4"}>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          {note.kind === "todo" && <input className="h-5 w-5 accent-green-700 dark:accent-green-500" type="checkbox"
            aria-label={note.done ? "미완료로 변경" : "완료 처리"} checked={note.done} disabled={busy}
            onChange={() => save(updateTasks(note, items.map(item => ({ ...item, done: !note.done }))))}/>}
          {(!note.pinned || note.kind !== "memo") &&
            <strong className={note.pinned ? "text-xs text-brand-700" : "text-brand-700"}>{labels[note.kind]}</strong>}
          {note.pinned && note.kind === "todo" && <span className="text-xs">
            {items.filter(item => item.done).length}/{items.length} 완료
          </span>}
          {note.due && <span className={late ? "font-bold text-red-700 dark:text-red-300" : ""}>{note.due} {late ? "마감 지남" : "마감"}</span>}
          <button className="icon-button ml-auto aria-pressed:text-brand-700" aria-pressed={note.pinned}
            aria-label={note.pinned ? "고정 해제" : "상단 고정"} disabled={busy}
            onClick={() => save({ ...note, pinned: !note.pinned })}>
            <Pin size={18} fill={note.pinned ? "currentColor" : "none"}/>
          </button>
        </div>
        {note.pinned ? <button className="flex min-w-0 flex-1 flex-col gap-1 text-left text-sm"
          aria-label={(note.title || note.content) + " 전체 내용 보기"} onClick={() => setViewerId(note.id)}>
          {note.title && <span className="w-full truncate font-bold">{note.title}</span>}
          {ids.length > 0 && <Thumbnail ids={ids}/>}
          {note.kind === "link" ? <span className="w-full overflow-hidden">
            <span className="line-clamp-2"><LinkTitle url={urls[0]} content={note.content}/></span>
            {urls.length > 1 && <span>외 {urls.length - 1}개</span>}
          </span> : lines.length > 0 && <span className={"line-clamp-2 whitespace-pre-wrap break-words " +
            (note.done ? "text-muted line-through" : "")}>{preview}</span>}
        </button> : <>
        <button className="block w-full space-y-2 text-left" onClick={() => setViewerId(note.id)}
          aria-label={(note.title || note.content) + " 전체 내용 보기"}>
          {note.title && <span className="block break-words font-bold">{note.title}</span>}
          {ids.length > 0 && <Thumbnail ids={ids}/>}
          {(note.kind === "link" || lines.length > 0) && <NotePreview note={note} preview={preview} urls={urls}/>}
        </button>
        {note.kind !== "link" && urls.slice(0, 2).map(url => <a key={url} href={url} target="_blank" rel="noopener noreferrer"
          className="flex items-center gap-2 rounded-xl bg-canvas p-3 text-sm font-bold text-brand-700">
          <ExternalLink size={16}/><span className="min-w-0 flex-1 line-clamp-2"><LinkTitle url={url} content={note.content}/></span>
        </a>)}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {note.tags.map(t => <button key={t} className="max-w-full truncate rounded-full bg-brand-50 px-2 py-1 text-brand-700"
            onClick={() => setTag(t)}>#{t}</button>)}
        </div>
        </>}
        <div className={note.pinned
          ? "mt-auto flex items-center justify-end gap-2 whitespace-nowrap text-xs font-semibold text-muted"
          : "flex flex-wrap justify-end gap-3 text-sm font-semibold text-muted"}>
          {note.pinned && note.kind === "memo" && lines.length === 1 && <CopyButton line={lines[0]}/>}
          {!note.pinned && note.kind !== "link" && <button className="py-2 text-brand-700" disabled={busy}
            onClick={() => setEvent(newSchedule(note.due || today, preview))}>일정으로 보내기</button>}
          <button className="py-2" disabled={busy} onClick={() => edit(note)}>수정</button>
          <button className="py-2" disabled={busy} onClick={() => { setError(""); setDeleting(note); }}>삭제</button>
        </div>
      </article>;
  }

  return <section className="mx-auto max-w-3xl space-y-4 p-3 sm:p-7">
    <h1 className="text-2xl font-bold">노트/할 일</h1>
    <div className="sticky top-0 z-10 bg-canvas py-2">
      <form className="card-panel space-y-2 p-3" onSubmit={e => { e.preventDefault(); submit(); }}>
        <fieldset disabled={busy} className="flex flex-wrap items-center justify-between gap-1">
          <KindButtons selected={kind} choose={setChoice}/>
          {choice && <button type="button" className="text-xs text-brand-700" onClick={() => setChoice(undefined)}>자동 분류</button>}
        </fieldset>
        <input className="field" aria-label="제목" maxLength={120} disabled={busy}
          placeholder={files.length > 0 && !content.trim() ? "사진 제목 (필수)" : "제목 (선택)"}
          value={title} onChange={e => setTitle(e.target.value)}/>
        <fieldset disabled={busy} className="flex flex-wrap items-center gap-2">
          <textarea rows={2} className="field min-w-0 flex-1" aria-label="빠른 입력" placeholder="생각난 일이나 링크를 남겨 보세요"
            maxLength={10000} value={content} disabled={busy} onChange={e => setContent(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
            }}/>
          <button type="button" className="icon-button aria-pressed:text-red-700 dark:aria-pressed:text-red-300" aria-pressed={dictation.listening}
            disabled={busy} aria-label={dictation.listening ? "음성 입력 종료" : "음성 입력"} onClick={dictation.toggle}>
            {dictation.listening ? <MicOff size={20}/> : <Mic size={20}/>}
          </button>
          <PhotoPicker files={files} change={setFiles}/>
          <button className="primary-button shrink-0" disabled={!ready || busy || !canSave || dictation.listening}>저장</button>
        </fieldset>
        {dictation.listening && <p className="text-sm text-red-700 dark:text-red-300">듣는 중 · 마이크를 눌러 종료하세요.</p>}
        {dictation.message && <p role="alert">{dictation.message}</p>}
        {error && !editing && !deleting && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}
          {!ready && <button type="button" className="underline" onClick={load}>다시 시도</button>}
        </p>}
        {message && <p role="status" className="text-sm text-brand-700">{message}
          {message.endsWith("저장됨") && <button type="button" className="ml-2 underline" onClick={showAll}>전체 보기</button>}
        </p>}
      </form>
    </div>
    {pinned.length > 0 && <section aria-label="고정 스티커">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-bold">고정 스티커 {pinned.length}</h2>
        {pinned.length > 2 && <button aria-expanded={expanded}
          className={"py-2 text-sm font-semibold text-brand-700 " +
            (pinned.length === 3 ? "sm:hidden" : pinned.length === 4 ? "lg:hidden" : "")}
          onClick={() => setExpanded(value => !value)}>{expanded ? "접기" : "더 보기"}</button>}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {pinned.map((note, index) => {
          if (expanded || index < 2) return card(note);
          if (index >= 4) return null;
          return <div key={note.id} className={index === 2 ? "hidden sm:grid" : "hidden lg:grid"}>
            {card(note)}
          </div>;
        })}
      </div>
    </section>}
    <div className="grid grid-cols-4 gap-1 rounded-xl bg-surface p-1">
      {tabs.map(value => <button key={value} aria-pressed={tab === value}
        className="rounded-lg py-3 text-sm font-bold aria-pressed:bg-action aria-pressed:text-white"
        onClick={() => { setTab(value); setCompleted(false); setMessage(""); }}>
        {value === "all" ? "전체" : labels[value]}
      </button>)}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex min-w-40 flex-1 items-center gap-2">
        <Search size={18}/><input className="field" type="search" placeholder="제목·내용·태그 검색" value={search} onChange={e => setSearch(e.target.value)}/>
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
    {ready && <p className="text-sm text-muted">일반 목록 {visible.length}건</p>}
    {ready && !visible.length && <p className="py-8 text-center text-muted">표시할 기록이 없습니다.</p>}
    {visible.map(card)}
    {viewer && <Modal busy={busy} title={viewer.title || (viewer.pinned ? "고정 스티커" : labels[viewer.kind])} dismissible
      onClose={() => setViewerId(undefined)} footer={<>
        {viewer.kind === "memo" && !viewer.pinned && stickerLines(viewer).length > 0 &&
          <CopyButton line={viewer.content} whole/>}
        <button className="secondary-button" disabled={busy} onClick={() => edit(viewer)}>수정</button>
        <button className="secondary-button text-red-700 dark:text-red-300" disabled={busy}
          onClick={() => { setError(""); setDeleting(viewer); }}>삭제</button>
        <button className="primary-button" disabled={busy} onClick={() => setViewerId(undefined)}>닫기</button>
      </>}>
      {error && !deleting && <p role="alert" className="text-red-700 dark:text-red-300">{error}</p>}
      <div className="divide-y divide-line">
        {viewer.kind === "memo" && viewer.pinned && stickerLines(viewer).map((line, index) =>
          <div key={index} className="flex items-center gap-3 py-2">
            <p className="min-w-0 flex-1 whitespace-pre-wrap break-words">{line}</p>
            <CopyButton line={line}/>
          </div>)}
        {viewer.kind === "memo" && !viewer.pinned && stickerLines(viewer).length > 0 &&
          <p className="whitespace-pre-wrap break-words py-2">{viewer.content}</p>}
        {viewer.kind === "todo" && tasks(viewer).map((item, index, items) =>
          <div key={item.index} className="flex items-center gap-3 py-2">
            <label className="flex min-w-0 flex-1 items-center gap-3">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-green-700 dark:accent-green-500"
                checked={item.done} disabled={busy} onChange={() => save(updateTasks(viewer,
                  items.map(row => row === item ? { ...row, done: !row.done } : row)))}/>
              <span className={item.done ? "break-words text-muted line-through" : "break-words"}>{item.text}</span>
            </label>
            <button className="icon-button" disabled={busy} aria-label={item.text + " 삭제"}
              onClick={() => changeItems(viewer, updateTasks(viewer, items.filter(row => row !== item)))}>×</button>
          </div>)}
        {viewer.kind !== "link" && links(viewer.content).map(url => <a key={url} href={url} target="_blank"
          rel="noopener noreferrer" className="flex items-center gap-2 py-2 text-brand-700">
          <ExternalLink size={16}/><span className="min-w-0 flex-1"><LinkTitle url={url} content={viewer.content}/></span>
        </a>)}
        {viewer.kind === "link" && links(viewer.content).map(url => <div key={url} className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-0 flex-1 basis-48">
            <LinkTitle url={url} content={viewer.content}/>
            <span className="block break-all text-xs text-muted">{url}</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <a href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-brand-700">
              열기 <ExternalLink size={14}/>
            </a>
            <CopyButton line={url}/>
            <button className="icon-button" disabled={busy} aria-label={url + " 삭제"}
                onClick={() => changeItems(viewer, { ...viewer, content: removeLink(viewer.content, url) })}>×</button>
          </div>
        </div>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {viewer.imageIds?.map((id, index) => <button key={id} aria-label={index + 1 + "번째 사진 확대"}
          className="rounded-lg bg-canvas" onClick={() => setZoom(id)}>
          <img className="max-h-72 w-full object-contain" src={photoUrl(id) + "&thumb=1"} alt="첨부 사진"/>
        </button>)}
      </div>
    </Modal>}
    {zoom && <PhotoViewer key={zoom} id={zoom} close={() => setZoom(undefined)}/>}
    {editing && <Modal title="기록 수정" busy={busy} onClose={() => setEditing(undefined)}>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); updateDraft(editing); }}>
        <fieldset disabled={busy} className="space-y-3">
          <KindButtons selected={editing.kind} choose={value => setEditing({ ...editing, kind: value })}/>
          <input className="field" placeholder="제목 (선택)" aria-label="제목" maxLength={120}
            value={editing.title || ""} onChange={e => setEditing({ ...editing, title: e.target.value })}/>
          <PhotoPicker files={replacement} ids={editing.imageIds} change={setReplacement}
            remove={id => setEditing({ ...editing, imageIds: editing.imageIds?.filter(value => value !== id) })}/>
          <textarea className="field" aria-label="본문" rows={5} required={!(replacement.length || editing.imageIds?.length) || !editing.title?.trim()} maxLength={10000} value={editing.content}
            onChange={e => setEditing({ ...editing, content: e.target.value })}/>
          <label className="block">태그<input className="field" placeholder="자동차, 행정" value={tagText} onChange={e => setTagText(e.target.value)}/></label>
          {editing.kind === "todo" && <label className="block">마감일<input type="date" className="field" value={editing.due}
            onChange={e => setEditing({ ...editing, due: e.target.value })}/></label>}
        </fieldset>
        {error && <p role="alert" className="text-red-700 dark:text-red-300">{error}</p>}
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

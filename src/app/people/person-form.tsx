"use client";
import { useState, useRef, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Mic, MicOff, Trash2 } from "lucide-react";
import type { Person, PersonInput, PersonNote, PersonTagCatalog, Birthday, BirthdayCalendar } from "@/types/entities";
import type { GreetingChoice } from "@/lib/data/greetings";
import { Modal } from "@/components/dialog";
import { FormFooter, splitTags } from "@/components/form-fields";
import { displayDate, localDate } from "@/lib/dates";
import { findPhoneMatches,uniquePhones,formatPhone } from "@/lib/contacts";
import { isBirthday } from "@/lib/birthdays";
import { UNTAGGED, relationGroups } from "@/lib/person-tags";
import { useDictation } from "@/lib/use-dictation";

export function PersonForm({ person, people, catalog, onClose, onSave, candidates, initialRecord, year, targets }: { person: Person | null; people: Person[]; catalog: PersonTagCatalog; onClose: () => void; onSave: (input: PersonInput, id?: string, eventIds?: string[], greeting?: GreetingChoice) => Promise<void>; year:number; targets?:Set<string>; initialRecord?: {id:string; name:string}; candidates?: (name:string, selected:string[], change:(ids:string[])=>void)=>React.ReactNode }) {
  const [name, setName] = useState(person?.name ?? initialRecord?.name ?? "");
  const [greeting, setGreeting] = useState<boolean>();
  const alreadyTarget = !!person && !!targets?.has(person.id);
  const [eventIds, setEventIds] = useState<string[]>(initialRecord ? [initialRecord.id] : []);
  const [tags, setTags] = useState(person?.tags.join(", ") ?? "");
  const [contact, setContact] = useState(person?.contact ?? "");

 const [rows,setRows]=useState(()=> (person?.phoneNumbers.length?uniquePhones(person.phoneNumbers):[""]).map(number=>({number,label:person?.phoneLabels?.[number]??""})));
 const phones=uniquePhones(rows.flatMap(r=>r.number.split(/[,，]/)));
 const phoneLabels:Record<string,string>={};
 for(const r of rows)if(r.label)for(const n of uniquePhones(r.number.split(/[,，]/)))phoneLabels[n]=r.label;
 function updateRow(index:number,patch:Partial<typeof rows[number]>){setRows(prev=>prev.map((r,i)=>i===index?{...r,...patch}:r))}

  const [emails, setEmails] = useState(person?.emails.join(", ") ?? "");
  const [company, setCompany] = useState(person?.company ?? "");
  const [jobTitle, setJobTitle] = useState(person?.jobTitle ?? "");
  const [sources, setSources] = useState(person?.sourceTags.join(", ") ?? (catalog.sourceTags.includes("기본") ? "기본" : ""));
  const [birthdayCalendar, setBirthdayCalendar] = useState<BirthdayCalendar>(person?.birthday?.calendar ?? "solar");
  const [birthYear,setBirthYear]=useState(person?.birthday?.year?.toString()??"");
  const [birthMonth,setBirthMonth]=useState(person?.birthday?.month?.toString()??"");
  const [birthDay,setBirthDay]=useState(person?.birthday?.day?.toString()??"");
  const [leapMonth,setLeapMonth]=useState(person?.birthday?.leapMonth??false);
  const [lastMet, setLastMet] = useState(person?.lastMet ?? "");
  const [history, setHistory] = useState<PersonNote[]>(person?.notes ?? []);
  const [draft, setDraft] = useState("");
  const [noteDate, setNoteDate] = useState(localDate());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const noteInput = useRef<HTMLTextAreaElement>(null);
  const [original, setOriginal] = useState<string>();
  const [preview, setPreview] = useState<string | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [noteMessage, setNoteMessage] = useState("");
  const dictation = useDictation(text => {
    const input = noteInput.current;
    if (!input) return;
    const {selectionStart:start, selectionEnd:end, value} = input;
    const before = value.slice(0,start), after = value.slice(end);
    const prefix = before && !/\s$/.test(before) ? " " : "";
    const suffix = after && !/^[\s,.!?]/.test(after) ? " " : "";
    const insert = prefix + text + suffix;
    if (before.length + insert.length + after.length > 2000) {
      setNoteMessage("메모가 2,000자를 넘습니다. 남은 공간을 확인해 주세요.");
      return;
    }
    setNoteMessage("");
    flushSync(() => setDraft(before + insert + after));
    input.focus({preventScroll:true});
    const position = start + prefix.length + text.length;
    input.setSelectionRange(position, position);
  });

  async function summarize() {
    setSummarizing(true);
    setNoteMessage("");
    try {
      const response = await fetch("/api/notes/summary", {
        method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({text:draft})
      });
      const result = await response.json();
      if (response.ok && typeof result.summary==="string") setPreview(result.summary);
      else setNoteMessage(result.message ?? "요약을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } catch {
      setNoteMessage("요약을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setSummarizing(false);
    }
  }

  function applySummary(replace:boolean) {
    if (!preview?.trim()) return;
    const next = replace ? preview.trim() : draft + "\n\n요약\n" + preview.trim();
    if (next.length > 2000) {
      setNoteMessage("2,000자를 넘습니다. 요약을 줄이거나 요약으로 교체해 주세요.");
      return;
    }
    if (replace) setOriginal(original ?? draft);
    setDraft(next);
    setPreview(null);
    setError("");
    setNoteMessage("");
  }
  const duplicates = findPhoneMatches(phones, people, person?.id);

  function toggleTag(raw: string, tag: string) {
    const values = splitTags(raw);
    return (values.includes(tag) ? values.filter(value => value !== tag) : [...values, tag]).join(", ");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (summarizing || preview!==null) { setError("요약을 적용하거나 취소한 후 저장해 주세요."); return; }
    if (dictation.listening) { setError("음성 입력을 먼저 종료한 후 저장해 주세요."); return; }
    const tagList = splitTags(tags);
    const sourceTags = splitTags(sources);
    if (!person && sourceTags.length !== 1) { setError("Google 계정을 하나 선택해 주세요."); return; }
    if (!name.trim()) { setError("이름을 입력해 주세요."); return; }
    if ([...tagList,...sourceTags].includes(UNTAGGED)) { setError("다른 태그 이름을 사용해 주세요."); return; }
    if (original && !draft.trim()) { setError("요약 내용을 입력하거나 원본을 복원해 주세요."); return; }
    if (draft.trim() && !noteDate) { setError("새 메모의 날짜를 입력해 주세요."); return; }
    if (history.some(note => !note.date || !note.text.trim())) { setError("기존 메모의 날짜와 내용을 입력해 주세요. 지우려면 메모 삭제를 선택하세요."); return; }
    let birthday:Birthday|null=null;
    if(birthYear || birthMonth || birthDay) {
      birthday={calendar:birthdayCalendar,year:birthYear?Number(birthYear):null,month:Number(birthMonth),day:Number(birthDay),leapMonth:birthdayCalendar==="lunar"&&leapMonth};
      if(!isBirthday(birthday)) {setError("생일의 월·일을 올바르게 입력해 주세요. 연도는 비워 둘 수 있습니다.");return;}
    }
    const notes = [...(draft.trim() ? [{ id: crypto.randomUUID(), date: noteDate, text: draft.trim(), original }] : []), ...history]
      .map(note => ({...note, text: note.text.trim()})).sort((a,b) => b.date.localeCompare(a.date));
    setError(""); setBusy(true);
    try {
      await onSave({ name: name.trim(), tags: tagList, contact: contact.trim(), phoneNumbers: phones,phoneLabels, emails: splitTags(emails), company: company.trim(), jobTitle: jobTitle.trim(), sourceTags, birthday, lastMet: lastMet || null, notes }, person?.id, eventIds, greeting!==undefined && greeting!==alreadyTarget ? {year,enabled:greeting} : undefined);
      onClose();
    } catch { setError("저장하지 못했습니다. DB 연결을 확인한 후 다시 시도해 주세요."); setBusy(false); }
  }

  return <Modal title={person ? "사람 수정" : "새 사람 등록"} onClose={onClose} busy={busy}>
    <form onSubmit={submit} className="space-y-4">
      <div><label htmlFor="person-name" className="label">이름 *</label><input id="person-name" autoFocus required maxLength={80} className="field" value={name} onChange={e => {setName(e.target.value); setEventIds(ids=>ids.filter(id=>id===initialRecord?.id));}} placeholder="이름을 입력하세요"/></div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={greeting??alreadyTarget} disabled={!targets||busy}
          onChange={e=>setGreeting(e.target.checked)}/> {year} 새해인사 대상
      </label>
      {!person && candidates?.(name,eventIds,setEventIds)}
      <div><label htmlFor="person-tags" className="label">관계 / 그룹 태그</label>
        <input id="person-tags" maxLength={2000} className="field" value={tags} onChange={e => setTags(e.target.value)} placeholder="친구, 대학"/>
        <p className="mt-1 text-xs text-muted">여러 태그를 선택할 수 있습니다. 새 태그의 대분류는 태그 관리에서 변경할 수 있습니다.</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {relationGroups(catalog).map(group=><div key={group.id} className="w-full rounded-lg border border-line p-2"><p className="mb-1 text-xs font-semibold text-muted">{group.name}</p><div className="flex flex-wrap gap-1.5">{group.tags.map(tag => <button key={tag} type="button" aria-pressed={splitTags(tags).includes(tag)} onClick={() => setTags(current => toggleTag(current, tag))} className={`min-h-10 rounded-lg px-3 text-xs font-semibold ${splitTags(tags).includes(tag) ? "bg-brand-100 text-brand-700" : "bg-canvas text-muted"}`}>{tag}</button>)}</div></div>)}
        </div><p className="mt-1.5 text-xs text-muted">목록에서 선택하거나 쉼표로 새 태그를 직접 입력할 수 있어요.</p>
      </div>
      <div><label htmlFor="person-sources" className="label">Google 계정</label>
        <select id="person-sources" className="field" value={sources} disabled={!!person} required onChange={e=>setSources(e.target.value)}>
          <option value="">계정 선택</option>
          {catalog.sourceTags.map(tag => <option key={tag} value={tag}>{tag}</option>)}
        </select>
        <p className="mt-1.5 text-xs text-muted">{person ? "연결된 계정으로 변경 사항을 보냅니다." : "선택한 계정에 새 연락처를 등록합니다."}</p>
      </div>
      <div className="space-y-2"><label htmlFor="person-phone" className="label">전화번호</label>
 {rows.map((row,i)=><div key={i} className="flex items-center gap-1.5">
 <select className="field shrink-0 !w-24 !px-2" aria-label={"전화 유형 "+(i+1)} value={row.label} onChange={e=>updateRow(i,{label:e.target.value})}><option value="">유형</option>{["휴대전화","회사","집","해외","기타"].map(x=><option key={x}>{x}</option>)}</select>
 <input id={i?"person-phone-"+i:"person-phone"} aria-label={"전화번호 "+(i+1)} type="tel" maxLength={300} className="field min-w-0 flex-1" value={row.number} onChange={e=>updateRow(i,{number:e.target.value})} onBlur={()=>updateRow(i,{number:formatPhone(row.number)})} placeholder="010-1234-5678"/>
 <button className="icon-button h-10 w-9 shrink-0 text-lg" type="button" aria-label={"번호 삭제 "+(i+1)} onClick={()=>setRows(rows.length===1?[{number:"",label:""}]:rows.filter((_,j)=>i!==j))}>×</button></div>)}
 <button type="button" className="secondary-button w-full" onClick={()=>setRows([...rows,{number:"",label:""}])}>＋ 전화번호 추가</button>
        {duplicates.length > 0 && <p role="status" className="mt-2 rounded-lg bg-amber-50 dark:bg-amber-950 p-2 text-xs text-amber-900 dark:text-amber-100">같은 전화번호가 등록된 사람: {duplicates.map(p => p.name).join(", ")}. 같은 사람인지 확인해 주세요. 자동 병합하지 않습니다.</p>}
      </div>
      <div><label htmlFor="person-email" className="label">이메일</label><input id="person-email" inputMode="email" maxLength={300} className="field" value={emails} onChange={e => setEmails(e.target.value)} placeholder="name@example.com"/><p className="mt-1.5 text-xs text-muted">이메일이 여러 개라면 쉼표로 구분하세요.</p></div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="min-w-0"><label htmlFor="person-company" className="label">회사</label><input id="person-company" maxLength={160} className="field" value={company} onChange={e => setCompany(e.target.value)} placeholder="회사명"/></div>
        <div className="min-w-0"><label htmlFor="person-title" className="label">직함</label><input id="person-title" maxLength={160} className="field" value={jobTitle} onChange={e => setJobTitle(e.target.value)} placeholder="직책 · 직함"/></div>
      </div>
      <div><label htmlFor="person-contact" className="label">기타 연락처</label><input id="person-contact" maxLength={160} className="field" value={contact} onChange={e => setContact(e.target.value)} placeholder="SNS / 기타 연락 정보"/></div>
      <fieldset className="space-y-2">
        <legend className="label">생일 · 선택</legend>
        <div className="grid grid-cols-2 gap-2">
          {([{value:"solar",label:"양력"},{value:"lunar",label:"음력"}] as const).map(option=><label key={option.value} className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border text-sm font-semibold ${birthdayCalendar===option.value?"border-brand-600 bg-brand-50 text-brand-700":"border-line text-muted"}`}><input type="radio" name="birthday-calendar" className="accent-brand-700" checked={birthdayCalendar===option.value} onChange={()=>{setBirthdayCalendar(option.value);if(option.value==="solar")setLeapMonth(false);}}/>{option.label}</label>)}
        </div>
        <div className="grid grid-cols-[1.25fr_1fr_1fr] gap-2">
          <div className="min-w-0"><label htmlFor="birth-year" className="label text-xs">출생연도</label><input id="birth-year" className="field min-w-0" type="number" inputMode="numeric" min={1} max={localDate().slice(0,4)} value={birthYear} onChange={e=>setBirthYear(e.target.value)} placeholder="선택"/></div>
          <div className="min-w-0"><label htmlFor="birth-month" className="label text-xs">월</label><input id="birth-month" className="field min-w-0" type="number" min={1} max={12} inputMode="numeric" value={birthMonth} onChange={e=>setBirthMonth(e.target.value)} placeholder="월"/></div>
          <div className="min-w-0"><label htmlFor="birth-day" className="label text-xs">일</label><input id="birth-day" className="field min-w-0" type="number" min={1} max={birthdayCalendar==="lunar"?30:31} inputMode="numeric" value={birthDay} onChange={e=>setBirthDay(e.target.value)} placeholder="일"/></div>
        </div>
        {birthdayCalendar==="lunar"&&<label className="flex min-h-10 items-center gap-2 text-sm text-muted"><input type="checkbox" checked={leapMonth} onChange={e=>setLeapMonth(e.target.checked)} className="accent-brand-700"/>윤달 생일</label>}
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted">연도 없이 월·일만 저장할 수 있습니다.</p>{(birthYear||birthMonth||birthDay)&&<button type="button" className="text-xs font-semibold text-brand-700 hover:underline" onClick={()=>{setBirthYear("");setBirthMonth("");setBirthDay("");setLeapMonth(false);}}>생일 지우기</button>}</div>
      </fieldset>
      <div><label htmlFor="person-met" className="label">최근 만난 날</label><input id="person-met" type="date" max={localDate()} className="field" value={lastMet} onChange={e => setLastMet(e.target.value)}/></div>
      <div className="space-y-3 border-t border-line pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor="person-notes" className="label mb-0">만남 기록 · 메모</label><button type="button" onClick={dictation.toggle} disabled={busy||summarizing||preview!==null} aria-pressed={dictation.listening} className={`secondary-button min-h-10 px-3 py-2 text-xs ${dictation.listening ? "border-red-300 dark:border-red-400 text-red-700 dark:text-red-300" : ""}`}>{dictation.listening ? <MicOff size={16}/> : <Mic size={16}/>} {dictation.listening ? "음성 입력 종료" : "음성 입력"}</button>
          <button type="button" className="secondary-button min-h-10 px-3 py-2 text-xs" disabled={busy||dictation.listening||summarizing||preview!==null||!draft.trim()} onClick={summarize}>{summarizing?"요약 중…":"AI 요약"}</button>
        </div>
        <textarea ref={noteInput} readOnly={summarizing||preview!==null} id="person-notes" className="field min-h-24 resize-y" rows={3} maxLength={2000} value={draft} onChange={e => setDraft(e.target.value)} placeholder="만남 내용, 기억할 점, 다음에 할 일 등"/>
        <p className="text-xs text-muted">{dictation.listening ? "듣고 있어요. 종료 후 내용을 확인하고 저장하세요." : "직접 입력하거나 음성 인식 후 내용을 수정할 수 있어요. 음성 처리는 브라우저 서비스에 따라 달라질 수 있습니다."}</p>
        {preview!==null && <section className="space-y-2 rounded-xl bg-brand-50 p-3">
          <label className="block font-semibold">AI 요약 미리보기<textarea className="field mt-2" rows={4} value={preview} onChange={e=>setPreview(e.target.value)} /></label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="primary-button" disabled={!preview.trim()} onClick={()=>applySummary(false)}>원본 아래에 추가</button>
            <button type="button" className="secondary-button" disabled={!preview.trim()} onClick={()=>applySummary(true)}>요약으로 교체</button>
            <button type="button" className="secondary-button" onClick={()=>{setPreview(null);setNoteMessage("")}}>취소</button>
          </div>
        </section>}
        {noteMessage && <p role="status" className="text-sm text-amber-800 dark:text-amber-200">{noteMessage}</p>}
        {original && <details><summary>원본 보기</summary><p className="whitespace-pre-wrap break-words">{original}</p>
          <button type="button" className="secondary-button" disabled={summarizing||dictation.listening||preview!==null} onClick={()=>{setDraft(original);setOriginal(undefined);setError("")}}>원본 복원</button>
        </details>}
        {dictation.message && <p role="status" className="text-xs text-amber-800 dark:text-amber-200">{dictation.message}</p>}
        <div><label htmlFor="note-date" className="label">새 메모 날짜</label><input id="note-date" type="date" className="field" max={localDate()} value={noteDate} onChange={e => setNoteDate(e.target.value)}/></div>
        {history.length > 0 && <div className="space-y-2"><h3 className="text-sm font-semibold">지난 기록 ({history.length})</h3>
          {history.map(note => <details key={note.id} className="rounded-xl border border-line bg-canvas p-3">
            <summary className="cursor-pointer text-sm"><span className="font-semibold text-ink">{displayDate(note.date)}</span><p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-muted">{note.text}</p></summary>
            <div className="mt-3 space-y-2">
              <label className="label" htmlFor={`date-${note.id}`}>기록 날짜</label><input id={`date-${note.id}`} type="date" max={localDate()} className="field" value={note.date} onChange={e=>setHistory(old=>old.map(n=>n.id===note.id?{...n,date:e.target.value}:n))}/>
              <label className="label" htmlFor={`text-${note.id}`}>기록 내용</label><textarea id={`text-${note.id}`} className="field resize-y" rows={3} value={note.text} onChange={e=>setHistory(old=>old.map(n=>n.id===note.id?{...n,text:e.target.value}:n))}/>
              {note.original && <details><summary>원본 보기</summary><p className="whitespace-pre-wrap break-words">{note.original}</p></details>}
              <button type="button" onClick={()=>setHistory(old=>old.filter(n=>n.id!==note.id))} className="flex min-h-10 items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-300"><Trash2 size={15}/> 메모 삭제</button>
            </div>
          </details>)}
        </div>}
      </div>
      <FormFooter busy={busy||summarizing} error={error} onClose={onClose}/>
    </form>
  </Modal>;
}

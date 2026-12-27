"use client";
import { useState, useRef } from "react";
import { Download, Upload, Archive } from "lucide-react";
import type { Person } from "@/types/entities";
import { exportPeopleCsv, exportPeopleVCard, parsePeopleCsv } from "@/lib/contact-backup";
import { importPeopleBackup } from "@/lib/data";
import { localDate } from "@/lib/dates";

export function ContactBackup({ items, disabled, onReload }: { items: Person[]; disabled: boolean; onReload: ()=>Promise<void> }) {
  const input=useRef<HTMLInputElement>(null);
  const [pending,setPending]=useState<Person[]|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  function download(format:"csv"|"vcf") {
    const data=format==="csv"?exportPeopleCsv(items):exportPeopleVCard(items);
    const url=URL.createObjectURL(new Blob([data],{type:format==="csv"?"text/csv;charset=utf-8":"text/vcard;charset=utf-8"}));
    const a=document.createElement("a"); a.href=url; a.download=`lifehub-contacts-${localDate()}.${format}`; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function readFiles(files: FileList|null) {
    if(!files?.length)return;
    setBusy(true);setMessage("");setPending(null);
    try {
      const contacts=(await Promise.all(Array.from(files).map(async f=>parsePeopleCsv(await f.text())))).flat();
      if(contacts.length)setPending(contacts); else setMessage("파일에 연락처가 없습니다.");
    } catch(error) {setMessage(error instanceof Error?error.message:"파일을 읽지 못했습니다.");}
    finally {setBusy(false);if(input.current)input.current.value="";}
  }
  async function apply() {
    if(!pending||busy)return;
    setBusy(true);
    try {
      const result=await importPeopleBackup(pending);
      setPending(null); await onReload();
      setMessage(`불러오기 완료: 신규 ${result.added}명, 병합 ${result.merged}명${result.conflicts ? `, 충돌 ${result.conflicts}건은 별도 기록으로 보존`:""}.`);
    } catch {setMessage("저장에 실패했습니다. DB 연결을 확인해 주세요.");}
    finally {setBusy(false);}
  }
  return <details className="card-panel px-4 py-3">
    <summary className="cursor-pointer text-sm font-semibold text-ink"><Archive size={17} className="mr-2 inline-block align-text-bottom text-brand-700"/> 연락처 백업 · 이동</summary>
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={disabled||busy} onClick={()=>download("vcf")} className="secondary-button min-h-10 px-3 py-2 text-xs"><Download size={15}/> vCard 내보내기</button>
        <button type="button" disabled={disabled||busy} onClick={()=>download("csv")} className="secondary-button min-h-10 px-3 py-2 text-xs"><Download size={15}/> CSV 백업</button>
        <button type="button" disabled={disabled||busy} onClick={()=>input.current?.click()} className="secondary-button min-h-10 px-3 py-2 text-xs"><Upload size={15}/> CSV 불러오기</button>
        <input ref={input} aria-label="CSV 백업 파일" type="file" accept=".csv,text/csv" multiple className="sr-only" onChange={e=>void readFiles(e.target.files)}/>
      </div>
      <p className="text-xs leading-relaxed text-muted">vCard는 스마트폰 연락처 이동용입니다. 생일(양력·음력)과 계정 태그, 날짜별 메모까지 보존하려면 Lifehub CSV로 백업하세요. Google/삼성 vCard 불러오기는 추후 연동 예정입니다. 백업 파일에는 개인정보가 포함됩니다.</p>
      {pending&&<div className="rounded-xl border border-line bg-canvas p-3 space-y-2"><p className="text-sm font-semibold">{pending.length}명 불러오기</p><p className="text-xs text-muted">같은 ID 또는 전화번호가 하나만 일치하고 주요 정보가 충돌하지 않으면 태그·메모를 합칩니다. 충돌하거나 여러 명이 일치할 경우 별도 기록으로 보존합니다.</p><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} className="primary-button min-h-10 px-3 py-2 text-xs" onClick={()=>void apply()}>불러오기 확인</button><button type="button" disabled={busy} className="secondary-button min-h-10 px-3 py-2 text-xs" onClick={()=>setPending(null)}>취소</button></div></div>}
      {message&&<p role="status" className="text-sm text-muted">{message}</p>}
    </div>
  </details>;
}

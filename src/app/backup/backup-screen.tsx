"use client";
import { useEffect, useRef, useState } from "react";
import { ArchiveRestore, CalendarDays, Database, Download, FileUp, NotebookPen, ShieldAlert, UsersRound, Utensils } from "lucide-react";
import { localDate } from "@/lib/dates";
import { parseCsv } from "@/lib/contact-backup";
import { readBackup, peopleCsvBackup, restaurantCsvBackup, exportRestaurantCsv, isRestaurantCsvHeader, type RestoreMode } from "@/lib/data/backup";
import { available, legacy, names, parseArchive, sections, selectArchive, type Archive, type Section, type Selection, type Snapshot } from "@/lib/data/archive";
import { Preview, type Assignment } from "./preview";

const choices: Selection[] = ["all", ...sections];
const icons = { all:Database, people:UsersRound, restaurants:Utensils, notes:NotebookPen, schedules:CalendarDays };
const description = {
  all:"사람, 식당, 노트/할 일과 저장된 일정을 JSON 한 파일로 받습니다.",
  people:"연락처, 생일, 메모, 관계 대분류와 출처 태그를 저장합니다.",
  restaurants:"식당과 상세 정보, 등록·수정 시각 및 분류를 저장합니다.",
  notes:"메모, 링크, 할 일, 태그, 마감일과 완료·고정 상태를 저장합니다.",
  schedules:"허브에 저장된 일정과 만남 메모, 취소·삭제 기록을 저장합니다. Google에서 아직 동기화하지 않은 일정은 제외됩니다.",
};

async function getSnapshot(): Promise<Snapshot> {
  const response = await fetch("/api/backup", {cache:"no-store"});
  if (!response.ok) throw Error("현재 기록을 읽지 못했습니다. 로그인과 DB 연결을 확인해 주세요.");
  return response.json();
}

function download(text:string, name:string, csv=false) {
  const url = URL.createObjectURL(new Blob([text], {type:csv?"text/csv;charset=utf-8":"application/json;charset=utf-8"}));
  const link = document.createElement("a");
  link.href=url;
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export function BackupScreen(){
  const fileInput=useRef<HTMLInputElement>(null);
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [scope,setScope]=useState<Selection>("all");
  const [selected,setSelected]=useState<Section[]>([]);
  const [pending,setPending]=useState<{name:string; file:Archive}|null>(null);
  const [mode,setMode]=useState<RestoreMode>("merge");
  const [confirmed,setConfirmed]=useState(false);
  const [overwrite,setOverwrite]=useState<string[]>([]);
  const [assignments,setAssignments]=useState<Assignment[]>([]);
  const [before,setBefore]=useState<Archive>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");

  useEffect(()=>{
    getSnapshot().then(setSnapshot).catch(e=>setError(e.message));
  },[]);

  async function run(task:()=>Promise<void>){
    setBusy(true);setError("");setMessage("");
    try{await task();}
    catch(e){setError(e instanceof Error?e.message:"처리하지 못했습니다. 다시 시도해 주세요.");}
    finally{setBusy(false);}
  }

  function saveFile(csv=false){
    return run(async()=>{
      const latest=await getSnapshot();
      const file=selectArchive(latest.archive,scope);
      const hub=file.hub;
      const text=csv&&hub&&"restaurants" in hub?exportRestaurantCsv(hub.restaurants):JSON.stringify(file,null,2);
      download(text,`lifehub-${csv?"restaurants-neon":scope+"-backup"}-${localDate()}.${csv?"csv":"json"}`,csv);
      setMessage(names[scope]+" 백업 다운로드를 시작했습니다.");
    });
  }

  function resetChoices(){
    setConfirmed(false);setOverwrite([]);setAssignments([]);
  }

  async function prepare(name:string, file:Archive){
    const latest=await getSnapshot();
    setSnapshot(latest);
    setPending({name,file});
    setSelected(available(file));
    resetChoices();setMode("merge");
  }

  function selectFile(file:File|undefined){
    if(!file)return;
    setPending(null);
    return run(async()=>{
      if(file.size>20*1024*1024)throw Error("20MB 이하의 백업 파일을 선택해 주세요.");
      const content=await file.text();
      if(file.name.toLowerCase().endsWith(".csv")){
        const header=parseCsv(content)[0];
        const data=isRestaurantCsvHeader(header)?restaurantCsvBackup(content):peopleCsvBackup(content);
        await prepare(file.name,legacy(data));
      }else await prepare(file.name,parseArchive(content));
    }).finally(()=>{if(fileInput.current)fileInput.current.value="";});
  }

  function saveBefore(file:Archive){
    download(JSON.stringify(file,null,2),"lifehub-before-restore-"+file.exportedAt.replace(/[:.]/g,"-")+".json");
  }

  function apply(){
    if(!pending||!snapshot||busy||!selected.length||(replaceable&&mode==="replace"&&!confirmed))return;
    return run(async()=>{
      const latest=await getSnapshot();
      if(latest.stamp!==snapshot.stamp){
        setSnapshot(latest);resetChoices();
        throw Error("기록이 변경되었습니다. 새 미리보기를 확인한 뒤 다시 실행해 주세요.");
      }
      setBefore(latest.archive);
      saveBefore(latest.archive);
      const response=await fetch("/api/backup",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({file:pending.file,selected,mode,overwrite,assignments,stamp:latest.stamp}),
      });
      if(response.status===409){
        setSnapshot(await getSnapshot());resetChoices();
        throw Error("다른 화면에서 기록이 변경되었습니다. 다시 확인해 주세요.");
      }
      if(response.status===413)throw Error("파일이 너무 큽니다. 항목별 백업 파일로 나누어 복원해 주세요.");
      if(!response.ok)throw Error("복원하지 못했습니다. 파일 내용과 서버 연결을 확인해 주세요.");
      const r=await response.json();
      const result=[
        selected.includes("people")&&(mode==="replace"?"사람 교체 ":"사람 추가 ")+r.peopleAdded+" · 병합 "+r.peopleMerged+" · 충돌 "+r.peopleConflicts,
        selected.includes("restaurants")&&"식당 "+r.restaurantsAdded+"건",
        selected.includes("notes")&&"노트/할 일 "+r.notes+"건",
        selected.includes("schedules")&&"일정 "+r.schedules+"건",
        r.skipped&&"노트·일정 건너뜀 "+r.skipped+"건",
      ];
      setMessage("복원 완료 · "+result.filter(Boolean).join(" · "));
      setPending(null);resetChoices();
      try { setSnapshot(await getSnapshot()); }
      catch { setSnapshot(null);setError("복원은 완료됐습니다. 목록을 다시 불러와 주세요."); }
    });
  }

  const replaceable=selected.some(k=>k==="people"||k==="restaurants");
  const selectedNames=selected.filter(k=>k==="people"||k==="restaurants").map(k=>names[k]).join("·");
  const targets=pending?available(pending.file):[];
  const current=snapshot?.archive;
  const hub=current?.hub;
  const counts={
    people:hub&&"people" in hub?hub.people.length:0,
    restaurants:hub&&"restaurants" in hub?hub.restaurants.length:0,
    notes:current?.notes?.length??0,schedules:current?.schedules?.length??0,
  };
  return <section className="mx-auto max-w-[1000px] space-y-6 px-4 py-6 sm:px-7 sm:py-9 lg:space-y-8 lg:px-10 lg:py-11">
    <header><h1 className="text-[28px] font-bold tracking-[-.05em] sm:text-4xl">백업 · 복원</h1><p className="mt-2 text-sm leading-relaxed text-muted">전체를 한 파일로 저장하거나 필요한 항목만 선택하세요.</p></header>
    {!snapshot&&error&&<button className="secondary-button" disabled={busy} onClick={()=>run(async()=>setSnapshot(await getSnapshot()))}>다시 불러오기</button>}
    {snapshot&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>run(async()=>{
      if(!["people","restaurants","person-tags"].some(k=>localStorage.getItem("lifehub:v1:"+k)!==null))throw Error("현재 브라우저와 주소에 이전 기록이 없습니다.");
      await prepare("이 브라우저의 기존 기록",legacy(readBackup()));
    })}>이 브라우저의 기존 기록 불러오기</button>}
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label="백업 대상">
      {choices.map(item=>{const Icon=icons[item];return <button type="button" key={item} disabled={!snapshot||busy} aria-pressed={scope===item} onClick={()=>setScope(item)} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-2 text-sm font-bold ${scope===item?"border-action bg-action text-white":"border-line bg-surface text-muted"}`}><Icon size={18}/>{names[item]}{item!=="all"&&<span className="text-xs">{counts[item]}</span>}</button>;})}
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <section className="card-panel flex flex-col p-5 sm:p-6"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700"><Database size={23}/></span><h2 className="text-lg font-bold">{names[scope]} 백업</h2></div>
        <p className="my-4 flex-1 text-sm leading-relaxed text-muted">{description[scope]}</p>
        <button type="button" className="primary-button w-full" disabled={!snapshot||busy} onClick={()=>saveFile()}><Download size={18}/>{names[scope]} 백업 다운로드</button>
        {scope==="restaurants"&&<button type="button" className="secondary-button mt-2 w-full" disabled={!snapshot||busy} onClick={()=>saveFile(true)}><Download size={17}/> 식당 CSV (Neon 이전용)</button>}
      </section>
      <section className="card-panel flex flex-col p-5 sm:p-6"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700"><ArchiveRestore size={23}/></span><h2 className="text-lg font-bold">파일 불러오기</h2></div>
        <p className="my-4 flex-1 text-sm leading-relaxed text-muted">Lifehub JSON이나 사람·식당 이전용 CSV를 선택한 뒤 복원할 대상과 방식을 확인합니다.</p>
        <button type="button" className="secondary-button w-full" disabled={!snapshot||busy} onClick={()=>fileInput.current?.click()}><FileUp size={18}/> 백업 파일 선택</button>
        <input ref={fileInput} type="file" accept=".json,.csv,application/json,text/csv" aria-label="백업 파일" className="sr-only" onChange={e=>void selectFile(e.target.files?.[0])}/>
      </section>
    </div>
    {pending&&current&&<section className="card-panel space-y-4 p-5 sm:p-6">
      <h2 className="text-lg font-bold">복원 미리보기</h2>
      <p className="break-all text-sm text-muted">{pending.name} · {new Date(pending.file.exportedAt).toLocaleString("ko-KR")}</p>
      <fieldset disabled={busy} className="space-y-4">
        <legend className="mb-2 text-sm font-semibold">복원 대상</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {targets.map(key=><label key={key} className="flex items-center gap-2">
            <input type="checkbox" checked={selected.includes(key)} onChange={e=>{
              setSelected(e.target.checked?[...selected,key]:selected.filter(k=>k!==key));
              resetChoices();
            }}/>{names[key]}
          </label>)}
        </div>
        {replaceable&&<div className="space-y-2 text-sm">
          <p className="font-semibold">{selectedNames} 복원 방식</p>
          <label className="flex items-center gap-2"><input type="radio" name="mode" checked={mode==="merge"} onChange={()=>{setMode("merge");resetChoices();}}/>기존 데이터와 병합 (권장)</label>
          <label className="flex items-center gap-2"><input type="radio" name="mode" checked={mode==="replace"} onChange={()=>{setMode("replace");resetChoices();}}/>백업으로 {selectedNames} 교체</label>
          {mode==="replace"&&<label className="flex items-start gap-2 rounded-xl bg-red-50 dark:bg-red-950 p-3 text-red-800 dark:text-red-200">
            <input type="checkbox" className="mt-1" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>
            백업에 없는 {selectedNames} 기록이 삭제될 수 있음을 확인했습니다.
          </label>}
        </div>}
        {(selected.includes("notes")||selected.includes("schedules"))&&<p className="text-sm text-muted">새 기록만 추가합니다. 충돌 항목을 펼쳐 백업을 적용할 기록을 선택하세요.</p>}
        {selected.includes("schedules")&&<p className="text-sm text-muted">Google 일정은 현재 제목과 시간을 유지하며 허브의 만남 정보와 메모만 복원합니다.</p>}
        <Preview file={pending.file} current={current} selected={selected} mode={mode}
          overwrite={overwrite} setOverwrite={setOverwrite} assignments={assignments} setAssignments={setAssignments}/>
      </fieldset>
      <p className="text-sm text-muted">복원 직전에 현재 전체 백업을 자동으로 다운로드합니다.</p>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy||!selected.length||(replaceable&&mode==="replace"&&!confirmed)} className="primary-button" onClick={apply}>복원 실행</button>
        <button disabled={busy} className="secondary-button" onClick={()=>setPending(null)}>취소</button>
      </div>
    </section>}
    {before&&<button className="secondary-button" onClick={()=>saveBefore(before)}>복원 직전 백업 다시 받기</button>}
    {error&&<p role="alert" className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950 p-4 text-sm text-red-800 dark:text-red-200">{error}</p>}
    {message&&<p role="status" className="rounded-xl border border-brand-100 bg-brand-50 p-4 text-sm text-brand-800">{message}</p>}
    <div className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4 text-sm leading-relaxed text-muted"><ShieldAlert size={21} className="mt-0.5 shrink-0 text-brand-700"/><p>백업 파일은 개인정보를 포함하며 암호화되지 않습니다. 안전한 폴더에 보관하고 GitHub에 올리지 마세요. 현재 기록은 Neon DB에 저장됩니다.</p></div>
  </section>;
}

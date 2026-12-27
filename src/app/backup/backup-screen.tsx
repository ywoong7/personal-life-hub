"use client";
import { useEffect, useRef, useState } from "react";
import { ArchiveRestore, Database, Download, FileUp, ShieldAlert, Tags, UsersRound, Utensils } from "lucide-react";
import { StatTiles } from "@/components/page-ui";
import { localDate } from "@/lib/dates";
import {loadHub,exportHub,restoreHub} from "@/lib/data";
import { parseCsv } from "@/lib/contact-backup";
import { parseBackup, readBackup, peopleCsvBackup, restaurantCsvBackup, exportRestaurantCsv, availableScopes, backupScope, RESTAURANT_CSV_COLUMNS, SCOPE_LABELS, type AnyBackup, type BackupData, type BackupScope, type RestoreMode } from "@/lib/data/backup";

type Pending={name:string;data:AnyBackup;csv:boolean};
const choices:BackupScope[]=["all","people","restaurants"];
export function BackupScreen(){
  const fileInput=useRef<HTMLInputElement>(null);
  const [snapshot,setSnapshot]=useState<BackupData|null>(null);
  const [scope,setScope]=useState<BackupScope>("all");
  const [restoreScope,setRestoreScope]=useState<BackupScope>("all");
  const [pending,setPending]=useState<Pending|null>(null);
  const [mode,setMode]=useState<RestoreMode>("merge");
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  async function refresh(){
    try{setSnapshot(await loadHub());}
    catch{setSnapshot(null);setError("데이터를 읽지 못했습니다. DB 연결을 확인해 주세요.");}
  }
  useEffect(()=>{
    refresh();
    const listener=(e:StorageEvent)=>{if(e.key===null||e.key.startsWith("lifehub:v1:"))refresh();};
    window.addEventListener("storage",listener);return()=>window.removeEventListener("storage",listener);
  },[]);
  function download(csv=false){
    try{
      setError("");setMessage("");
      const data=exportHub(csv?"restaurants":scope);
      const text=csv&&"restaurants" in data?exportRestaurantCsv(data.restaurants):JSON.stringify(data,null,2);
      const extension=csv?"csv":"json";
      const url=URL.createObjectURL(new Blob([text],{type:csv?"text/csv;charset=utf-8":"application/json;charset=utf-8"}));
      const link=document.createElement("a");link.href=url;link.download=`lifehub-${csv?"restaurants-neon":scope+"-backup"}-${localDate()}.${extension}`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage(`${SCOPE_LABELS[csv?"restaurants":scope]} ${csv?"CSV":"백업 파일"} 다운로드를 시작했습니다.`);
    }catch(e){setError(e instanceof Error?e.message:"백업을 만들지 못했습니다.");}
  }
  async function selectFile(file:File|undefined){
    if(!file)return;
    setBusy(true);setError("");setMessage("");setPending(null);setConfirmed(false);setMode("merge");
    try{
      if(file.size>20*1024*1024)throw new Error("20MB 이하의 백업 파일을 선택해 주세요.");
      const content=await file.text();
      const csv=file.name.toLowerCase().endsWith(".csv");
      let data:AnyBackup;
      if(csv){
        const header=parseCsv(content)[0];
        data=header?.join(",")===RESTAURANT_CSV_COLUMNS.join(",")?restaurantCsvBackup(content):peopleCsvBackup(content);
      }else data=parseBackup(content);
      setPending({name:file.name,data,csv});
      setRestoreScope(availableScopes(data).includes(scope)?scope:backupScope(data));
    }catch(e){setError(e instanceof Error?e.message:"파일을 읽지 못했습니다.");}
    finally{setBusy(false);if(fileInput.current)fileInput.current.value="";}
  }
  async function apply(){
    if(!pending||busy||(mode==="replace"&&!confirmed))return;
    setBusy(true);setError("");setMessage("");
    try{
      const r=await restoreHub(pending.data,mode,restoreScope);
      const people=restoreScope==="restaurants"?"":mode==="replace"?`사람 ${r.peopleAdded}명 및 태그 복원`:`사람 추가 ${r.peopleAdded}명 · 병합 ${r.peopleMerged}명 · 건너뜀 ${r.peopleSkipped}명`;
      const restaurants=restoreScope==="people"?"":mode==="replace"?`식당 ${r.restaurantsAdded}곳 복원`:`식당 추가 ${r.restaurantsAdded}곳 · 중복 건너뜀 ${r.restaurantsSkipped}곳`;
      setMessage(`${SCOPE_LABELS[restoreScope]} ${mode==="replace"?"교체":"병합"} 완료: ${[people,restaurants].filter(Boolean).join(", ")}.${r.peopleConflicts?" 충돌 "+r.peopleConflicts+"건은 기존 값을 우선했습니다. 원본 백업에서 확인하세요.":""}`);
      setPending(null);setConfirmed(false);refresh();
    }catch(e){setError(e instanceof Error?e.message:"복원하지 못했습니다.");}
    finally{setBusy(false);}
  }
  const description:Record<BackupScope,string>={all:"사람·식당·관계 대분류와 태그를 모두 한 파일에 저장합니다.",people:"연락처, 생일, 메모, 관계 대분류와 출처 태그만 저장합니다.",restaurants:"식당과 상세 정보, 등록·수정 시각만 저장합니다."};
  return <section className="mx-auto max-w-[1000px] space-y-6 px-4 py-6 sm:px-7 sm:py-9 lg:space-y-8 lg:px-10 lg:py-11">
    <header><h1 className="text-[28px] font-bold tracking-[-.05em] sm:text-4xl">백업 · 복원</h1><p className="mt-2 text-sm leading-relaxed text-muted">전체 또는 사람·식당을 개별적으로 백업하고 복원하세요.</p></header>
    {snapshot&&<button type="button" className="secondary-button" disabled={!snapshot||busy} onClick={()=>{try{if(!["people","restaurants","person-tags"].some(k=>localStorage.getItem("lifehub:v1:"+k)!==null))throw Error("현재 브라우저와 주소에 이전 기록이 없습니다.");setPending({name:"이 브라우저의 기존 기록",data:readBackup(),csv:false});setRestoreScope("all");setConfirmed(false);setMode("merge");setError("");}catch(e){setError(e instanceof Error?e.message:"읽기 실패");}}}>이 브라우저의 기존 기록 불러오기</button>}
    {snapshot&&<StatTiles stats={[{label:"사람",value:snapshot.people.length,icon:UsersRound},{label:"식당",value:snapshot.restaurants.length,icon:Utensils},{label:"사람 태그",value:snapshot.personTags.tags.length+snapshot.personTags.sourceTags.length,icon:Tags}]}/>}
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="백업 대상">
      {choices.map((item,i)=>{const Icon=[Database,UsersRound,Utensils][i];return <button type="button" key={item} disabled={!snapshot||busy} aria-pressed={scope===item} onClick={()=>setScope(item)} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-2 text-sm font-bold ${scope===item?"border-brand-700 bg-brand-700 text-white":"border-line bg-white text-muted"}`}><Icon size={18}/>{SCOPE_LABELS[item]}</button>;})}
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <section className="card-panel flex flex-col p-5 sm:p-6"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700"><Database size={23}/></span><h2 className="text-lg font-bold">{SCOPE_LABELS[scope]} 백업</h2></div>
        <p className="my-4 flex-1 text-sm leading-relaxed text-muted">{description[scope]}</p>
        <button type="button" className="primary-button w-full" disabled={!snapshot||busy} onClick={()=>download()}><Download size={18}/>{SCOPE_LABELS[scope]} 백업 다운로드</button>
        {scope==="restaurants"&&<button type="button" className="secondary-button mt-2 w-full" disabled={!snapshot||busy} onClick={()=>download(true)}><Download size={17}/> 식당 CSV (Neon 이전용)</button>}
      </section>
      <section className="card-panel flex flex-col p-5 sm:p-6"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700"><ArchiveRestore size={23}/></span><h2 className="text-lg font-bold">파일 불러오기</h2></div>
        <p className="my-4 flex-1 text-sm leading-relaxed text-muted">Lifehub JSON이나 사람·식당 이전용 CSV를 선택한 뒤 복원할 대상과 방식을 확인합니다.</p>
        <button type="button" className="secondary-button w-full" disabled={!snapshot||busy} onClick={()=>fileInput.current?.click()}><FileUp size={18}/> 백업 파일 선택</button>
        <input ref={fileInput} type="file" accept=".json,.csv,application/json,text/csv" aria-label="백업 파일" className="sr-only" onChange={e=>void selectFile(e.target.files?.[0])}/>
      </section>
    </div>
    {pending&&<section className="card-panel space-y-4 p-5 sm:p-6">
      <h2 className="text-lg font-bold">복원 미리보기</h2><p className="break-all text-sm text-muted">{pending.name} · {SCOPE_LABELS[backupScope(pending.data)]} 백업</p>
      <p className="text-sm font-semibold">{["people" in pending.data?`사람 ${pending.data.people.length}명 · 태그 ${pending.data.personTags.tags.length+pending.data.personTags.sourceTags.length}개`:"","restaurants" in pending.data?`식당 ${pending.data.restaurants.length}곳`:""].filter(Boolean).join(" · ")}</p>
      {!pending.csv&&<p className="text-xs text-muted">백업 생성: {new Date(pending.data.exportedAt).toLocaleString("ko-KR")}</p>}
      {pending.csv&&<p className="text-xs text-muted">CSV는 DB 이전이나 연락처 이동용입니다. 그룹 구성과 생성·수정 시각까지 보존하려면 JSON을 사용하세요.</p>}
      <fieldset><legend className="mb-2 text-sm font-semibold">복원 대상</legend><div className="flex flex-wrap gap-2">{availableScopes(pending.data).map(item=><button type="button" key={item} aria-pressed={restoreScope===item} onClick={()=>{setRestoreScope(item);setConfirmed(false);}} className={`min-h-10 rounded-xl border px-4 text-sm font-semibold ${restoreScope===item?"border-brand-700 bg-brand-50 text-brand-700":"border-line bg-white text-muted"}`}>{SCOPE_LABELS[item]}</button>)}</div><p className="mt-2 text-xs text-muted">{restoreScope==="all"?"사람·식당·태그를 함께 처리합니다.":restoreScope==="people"?"사람 및 관계·출처 태그만 처리하며 식당에는 영향이 없습니다.":"식당만 처리하며 사람과 태그에는 영향이 없습니다."}</p></fieldset>
      <fieldset className="space-y-2"><legend className="mb-2 text-sm font-semibold">복원 방식</legend>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3"><input type="radio" name="mode" className="mt-1 accent-brand-700" checked={mode==="merge"} onChange={()=>{setMode("merge");setConfirmed(false);}}/><span><strong className="block text-sm">기존 데이터와 병합 (권장)</strong><span className="mt-1 block text-xs leading-relaxed text-muted">중복은 건너뛰고 충돌 없는 사람 메모·태그를 병합합니다. 기존 값과 대분류 배치를 우선합니다.</span></span></label>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3"><input type="radio" name="mode" className="mt-1 accent-brand-700" checked={mode==="replace"} onChange={()=>{setMode("replace");setConfirmed(false);}}/><span><strong className="block text-sm">백업으로 {SCOPE_LABELS[restoreScope]} 교체</strong><span className="mt-1 block text-xs leading-relaxed text-muted">선택한 대상만 백업 내용으로 바꿉니다. 해당 영역에서 백업에 없는 현재 기록은 삭제됩니다.</span></span></label>
      </fieldset>
      {mode==="replace"&&<label className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><input type="checkbox" className="mt-1" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>현재 {SCOPE_LABELS[restoreScope]} 기록이 삭제될 수 있음을 확인했습니다. 먼저 현재 데이터를 백업하는 것을 권장합니다.</label>}
      <div className="flex flex-wrap gap-2"><button type="button" disabled={!snapshot||busy||(mode==="replace"&&!confirmed)} className="primary-button" onClick={apply}>복원 실행</button><button type="button" className="secondary-button" disabled={!snapshot||busy} onClick={()=>{setPending(null);setConfirmed(false);}}>취소</button></div>
    </section>}
    {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    {message&&<p role="status" className="rounded-xl border border-brand-100 bg-brand-50 p-4 text-sm text-brand-800">{message}</p>}
    <div className="flex items-start gap-3 rounded-xl border border-line bg-white p-4 text-sm leading-relaxed text-muted"><ShieldAlert size={21} className="mt-0.5 shrink-0 text-brand-700"/><p>백업 파일은 개인정보를 포함하며 암호화되지 않습니다. 안전한 폴더에 보관하고 GitHub에 올리지 마세요. 현재 기록은 Neon DB에 저장됩니다.</p></div>
  </section>;
}

"use client";
import { useEffect, useState } from "react";
import { Modal } from "@/components/dialog";
import { SearchBox } from "@/components/page-ui";
import { localDate } from "@/lib/dates";
import type { Person } from "@/types/entities";

type Occasion = {id:string; title:string; year:number|null; kind:string|null};
type Entry = {
  id:string; personId:string|null; name:string; subject:string; type:string;
  direction:string; date:string|null; amount:number|null; memo:string; title:string;
  occasionId:string; year:number|null; kind:string|null;
};
type Data = {
  events:Entry[]; occasions:Occasion[];
  targets:{personId:string; occasionId:string}[];
};
type Save = (body:object) => Promise<boolean>;
const money = (amount:number) => amount.toLocaleString("ko-KR")+"원";
function isMemorialReceipt(e:Entry) {
  return e.title==="2021 모친상" && e.type==="조의금" && e.direction==="received";
}

function summary(e:Entry, compact=false) {
  const direction = compact && isMemorialReceipt(e) ? "" :
    e.year ? (e.direction==="given" ? "보냄" : "받음") : (e.direction==="given" ? "전달" : "수령");
  return [e.title,e.type,e.amount && money(e.amount),direction].filter(Boolean).join(" · ");
}

function cardEventSummary(entry: Entry) {
  return `${entry.date ?? "일자 미상"} · ${summary(entry)}`;
}

function CardEvent({ entry }: { entry: Entry }) {
  const [expanded, setExpanded] = useState(false);
  return <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
    className={`block w-full text-left ${expanded ? "break-words" : "truncate"}`}>
    {cardEventSummary(entry)}
  </button>;
}

function CardEventList({ entries }: { entries: Entry[] }) {
  const [showAll, setShowAll] = useState(false);
  const limitMobile = !showAll && entries.length > 5;
  return <div className="mt-1 space-y-1 lg:max-h-48 lg:overflow-y-auto">
    {entries.map((entry, index) => <div key={entry.id} className={limitMobile && index >= 5 ? "hidden lg:block" : undefined}>
      <CardEvent entry={entry}/>
    </div>)}
    {limitMobile && <button type="button" className="font-semibold text-brand-700 lg:hidden" onClick={() => setShowAll(true)}>더 보기</button>}
  </div>;
}

function CardEventHistory({ entries }: { entries: Entry[] }) {
  const [open, setOpen] = useState(false);
  return <div>
    <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">경조사·인사 {entries.length}건</summary>
      {open && <CardEventList entries={entries}/>}
    </details>
    {!open && <p className="mt-1 truncate">{cardEventSummary(entries[0])}</p>}
  </div>;
}

function contactHistory(e:Entry) {
  if (!isMemorialReceipt(e)) {
    return [e.date??"일자 미상",summary(e),e.memo].filter(Boolean).join(" · ");
  }
  // Imported records start with the source section, followed by optional notes.
  const section=e.memo.split(" · ")[0];
  const source=["장례식장","지재처 사무실","은행입금"].includes(section) ? section : "";
  return [summary(e,true),source].filter(Boolean).join(" · ");
}

function contactMemo(e:Entry) {
  if (!isMemorialReceipt(e)) return e.memo;
  const channels = /^(은행입금|은행추가|은행|카카오추가|스마트당행|인터넷당행|NH올원뱅크|NH콕송금|폰카카오|CD이체|공동플랫폼|(?:PC|폰|E-).+은행|폰우체국)$/;
  return e.memo.split(" · ").filter(part=>!channels.test(part)).join(" · ");
}
const label = (p:Person) => [p.name,p.company,p.jobTitle].filter(Boolean).join(" · ");
const sorted = (people:Person[]) => [...people].sort((a,b)=>a.name.localeCompare(b.name,"ko"));
const match = (value:string,query:string) => value.toLowerCase().includes(query.trim().toLowerCase());
const tabs = ["연락처","경조사","새해인사"];

function normalizeName(value:string) {
  return value.normalize("NFKC").toLowerCase().replace(/[^가-힣a-z]/g,"")
    .replace(/^(부의금?|조의금?|근조)/,"")
    .replace(/(부의금?|조의금?|근조)$/,"")
    .replace(/님$/,"")
    .replace(/(심사관|심판관|서기관|주무관|사무관|과장|부장|팀장|선생|교수|목사|집사|변리사|회장|대표|국장|원장|장관|차장|실장)$/,"");
}

function similarity(name:string, raw:string) {
  const other=normalizeName(raw);
  if(name===other) return 3;
  if(other.includes(name) || (other.length>=2 && name.includes(other))) return 2;
  if(name.length<3 || other.length<3 || Math.abs(name.length-other.length)>1) return 0;
  // Allow one mistyped, missing or extra character in a full name.
  let i=0, j=0, differences=0;
  while(i<name.length && j<other.length) {
    if(name[i]===other[j]) { i++; j++; continue; }
    if(++differences>1) return 0;
    if(name.length>=other.length) i++;
    if(other.length>=name.length) j++;
  }
  return differences+name.length-i+other.length-j<=1 ? 1 : 0;
}

function Candidates({events,name,selected,change}:{events:Entry[];name:string;selected:string[];change:(ids:string[])=>void}) {
  const normalized=normalizeName(name);
  if(normalized.length<2 && !selected.length) return null;
  const candidates=events.filter(e=>!e.personId && !e.year && e.subject==="개인")
    .map(e=>({e,score:selected.includes(e.id)?4:normalized.length>=2?similarity(normalized,e.name):0}))
    .filter(row=>row.score>0).sort((a,b)=>b.score-a.score);
  if(!candidates.length) return null;
  return <fieldset className="rounded-xl border border-line p-3 text-sm">
    <legend className="px-1 font-bold text-brand-700">미등록 경조사 후보 {candidates.length}건</legend>
    <p className="mb-2 text-muted">같은 분의 기록만 선택하면 저장할 때 함께 연결됩니다.</p>
    <div className="max-h-56 space-y-2 overflow-auto">
      {candidates.map(({e,score})=><label key={e.id} className="flex cursor-pointer items-start gap-2 rounded-lg bg-canvas p-3">
        <input className="mt-1" type="checkbox" checked={selected.includes(e.id)}
          onChange={event=>change(event.target.checked?[...selected,e.id]:selected.filter(id=>id!==e.id))}/>
        <span className="min-w-0 break-words">
          <strong>{e.name}</strong>{score<3 && <span className="ml-2 text-muted">유사 이름</span>}
          <span className="block">{[e.date,summary(e,true),contactMemo(e)].filter(Boolean).join(" · ")}</span>
        </span>
      </label>)}
    </div>
  </fieldset>;
}

function Choice({value,change,options,title}:{value:string;change:(s:string)=>void;options:string[];title:string}) {
  return <select aria-label={title} className="filter-field min-w-0 max-w-full" value={value} onChange={e=>change(e.target.value)}>
    {options.map(option=><option key={option}>{option}</option>)}
  </select>;
}

function Totals({items}:{items:[string,string][]}) {
  return <div className={"grid gap-3 "+(items.length===4?"grid-cols-2 xl:grid-cols-4":"sm:grid-cols-3")}>{items.map(([title,value])=>
    <div className="card-panel p-4" key={title}><p className="text-sm text-muted">{title}</p>
      <p className="mt-1 font-bold tabular-nums">{value}</p></div>)}</div>;
}

function Editor({entry,people,occasions,save,close,busy}:{entry:Partial<Entry>;people:Person[];occasions:Occasion[];save:Save;close:()=>void;busy:boolean}) {
  const [personId,setPersonId] = useState(entry.personId??"");
  const [name,setName] = useState(entry.name??"");
  const [subject,setSubject] = useState(entry.subject??"개인");
  const [query,setQuery] = useState("");
  const [type,setType] = useState(entry.type??"조의금");
  const selected = people.find(p=>p.id===personId);
  return <Modal title={entry.id?"경조사 수정":"경조사 기록"} onClose={close} busy={busy} dismissible>
    <form className="space-y-3 p-5" onSubmit={async e=>{
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      const amount = form.get("amount");
      if (await save({action:"save",id:entry.id,personId,name,subject,type,amount:amount?Number(amount):null,
        date:form.get("date"),direction:form.get("direction"),title:form.get("title"),memo:form.get("memo")})) close();
    }}>
      <div className="flex flex-wrap gap-2">
        <Choice title="기록 대상" value={subject} change={s=>{setSubject(s);setPersonId("");}} options={["개인","단체","무명"]}/>
        <Choice title="경조사 유형" value={type} change={setType} options={["조의금","축의금","선물"]}/>
        <select className="filter-field" aria-label="방향" name="direction" defaultValue={entry.direction??"received"}>
          <option value="received">수령</option><option value="given">전달</option>
        </select>
      </div>
      <label className="block">원본 이름
        <input className="field" required={!selected} value={name}
          placeholder={selected ? entry.name || selected.name : "이름을 입력하세요"} onChange={e=>setName(e.target.value)}/>
      </label>
      {subject==="개인" && (selected ? <div className="flex flex-wrap items-center gap-2">
        <span className="break-all">{label(selected)}</span>
        <button type="button" className="secondary-button" onClick={()=>setPersonId("")}>연결 해제</button>
      </div> : <details open={!!entry.id}>
        <summary className="cursor-pointer font-semibold text-brand-700">연락처 연결</summary>
        <SearchBox value={query} onChange={setQuery} placeholder="이름, 소속, 직함 검색"/>
        <div className="max-h-40 overflow-auto">{sorted(people).filter(p=>match(label(p),query)).map(p=>
          <button type="button" key={p.id} className="block w-full break-all p-2 text-left hover:bg-canvas" onClick={()=>{
            setPersonId(p.id);
            if(!name.trim() && entry.id) setName(entry.name??"");
          }}>{label(p)}</button>)}</div>
      </details>)}
      <label className="block">행사명<input name="title" className="field" required defaultValue={entry.title} list="occasions"/></label>
      <datalist id="occasions">{occasions.filter(o=>!o.year).map(o=><option key={o.id} value={o.title}/>)}</datalist>
      <label className="block">금액 (원)<input name="amount" className="field" type="number" min="1" max="2147483647" required={type!=="선물"} defaultValue={entry.amount??""}/></label>
      <label className="block">날짜 (미상은 비워 두기)<input name="date" className="field" type="date" defaultValue={entry.id?entry.date??"":localDate()}/></label>
      <label className="block">당시 소속 · 메모<textarea name="memo" className="field" defaultValue={entry.memo}/></label>
      <button disabled={busy} className="primary-button w-full">저장</button>
    </form>
  </Modal>;
}

function Ledger({data,people,save,edit,busy,query,search,register}:{register:(entry:Entry)=>void;data:Data;people:Person[];save:Save;edit:(e:Partial<Entry>)=>void;busy:boolean;query:string;search:(s:string)=>void}) {
  const [direction,setDirection]=useState("전체");
  const [type,setType]=useState("전체");
  const [title,setTitle]=useState("모든 행사");
  const [link,setLink]=useState("전체");
  const [order,setOrder]=useState("최신순");
  const names=new Map(people.map(p=>[p.id,label(p)]));
  const rows=data.events.filter(e=>!e.year &&
    (direction==="전체" || direction===(e.direction==="given"?"전달 내역":"수령 내역")) &&
    (type==="전체" || type===e.type) && (title==="모든 행사" || title===e.title) &&
    (link==="전체" || link===(e.personId?"연결됨":e.subject==="개인"?"미등록":e.subject)) &&
    match([e.name,e.memo,names.get(e.personId??"")].join(" "),query));
  if(order==="금액순") rows.sort((a,b)=>(b.amount??0)-(a.amount??0));
  const total=(side:string)=>{
    const records=rows.filter(e=>e.direction===side);
    return money(records.reduce((sum,e)=>sum+(e.amount??0),0))+" · "+records.length+"건";
  };
  const connected=rows.filter(e=>e.personId).length;
  const unlinked=rows.filter(e=>!e.personId && e.subject==="개인").length;
  return <div className="space-y-4">
    <Totals items={[["수령 금액",total("received")],["전달 금액",total("given")],
      [rows.length+"건","연결 "+connected+" · 미등록 "+unlinked+" · 단체·무명 "+(rows.length-connected-unlinked)]]}/>
    <div className="flex flex-wrap gap-2">
      <SearchBox value={query} onChange={search} placeholder="이름, 소속, 메모 검색"/>
      <button className="primary-button" onClick={()=>edit({})}>+ 경조사 기록</button>
    </div>
    <div className="flex flex-wrap gap-2">
      <Choice title="방향" value={direction} change={setDirection} options={["전체","수령 내역","전달 내역"]}/>
      <Choice title="유형" value={type} change={setType} options={["전체","조의금","축의금","선물"]}/>
      <Choice title="행사" value={title} change={setTitle} options={["모든 행사",...data.occasions.filter(o=>!o.year).map(o=>o.title)]}/>
      <Choice title="연결 상태" value={link} change={setLink} options={["전체","연결됨","미등록","단체","무명"]}/>
      <Choice title="정렬" value={order} change={setOrder} options={["최신순","금액순"]}/>
    </div>
    {!rows.length && <p className="text-muted">경조사 기록이 없습니다.</p>}
    {rows.map(e=><article key={e.id} className="card-panel grid gap-2 break-words p-4 text-sm lg:grid-cols-[1fr_2fr_2fr_2fr_17rem] lg:items-center">
      <span>{e.date??"일자 미상"}</span>
      <div><strong>{e.name}</strong><p className="text-muted">{names.get(e.personId??"")??(e.subject==="개인"?"미등록":e.subject)}</p></div>
      <strong>{summary(e)}</strong><span className="whitespace-pre-wrap">{e.memo}</span>
      <div className="flex flex-wrap justify-end gap-2">
        {!e.personId && e.subject==="개인" && <button className="secondary-button text-brand-700" disabled={busy} onClick={()=>register(e)}>연락처로 등록</button>}
        <button className="secondary-button" onClick={()=>edit(e)}>수정</button>
        <button className="secondary-button" disabled={busy} onClick={()=>{if(confirm(e.name+"의 기록을 삭제할까요?")) void save({action:"delete",id:e.id});}}>삭제</button></div>
    </article>)}
  </div>;
}
function newYear() {
  const today=localDate();
  return Number(today.slice(0,4))+(today.slice(5)>="11-01"?1:0);
}

function greetingTargets(data:Data,year:number,kind:string) {
  const occasion=data.occasions.find(o=>o.year===year && o.kind===kind);
  return new Set(data.targets.filter(t=>t.occasionId===occasion?.id).map(t=>t.personId));
}

function Greetings({data,people,save,busy,year,setYear}:{data:Data;people:Person[];save:Save;busy:boolean;year:number;setYear:(year:number)=>void}) {
  const [kind,setKind]=useState("신정");
  const [mode,setMode]=useState("인사할 사람");
  const [filter,setFilter]=useState("올해 명단");
  const validYear=year>=1900 && year<=9999;
  const [pending,setPending]=useState(false);
  const [query,setQuery]=useState("");
  const occasion=data.occasions.find(o=>o.year===year && o.kind===kind);
  const previous=data.occasions.find(o=>o.year===year-1 && o.kind===kind);
  const targets=greetingTargets(data,year,kind);
  const newYearTargets=kind==="신정" ? targets : greetingTargets(data,year,"신정");
  const previousTargets=greetingTargets(data,year-1,kind);
  const history=new Map<string,Entry[]>();
  for(const e of data.events) {
    if(!e.personId) continue;
    const list=history.get(e.personId)??[];
    list.push(e);
    history.set(e.personId,list);
  }
  const rows=sorted(people).map(p=>{
    const entries=history.get(p.id)??[];
    const current=entries.filter(e=>e.occasionId===occasion?.id);
    const prior=entries.filter(e=>e.occasionId===previous?.id);
    const ledger=entries.filter(e=>!e.year);
    const sent=current.find(e=>e.direction==="given");
    const received=current.find(e=>e.direction==="received");
    const target=targets.has(p.id);
    const latest=entries.find(e=>e.occasionId!==occasion?.id && e.year && e.year<=year);
    return {p,sent,received,target,prior,ledger,latest};
  });
  const incoming=mode!=="인사할 사람";
  const adding=mode==="인사 받음 기록";
  const visible=rows.filter(r=>{
    if(!match([label(r.p),r.p.tags.join(" ")].join(" "),query)) return false;
    if(incoming) return adding?!r.received:!!r.received;
    if(pending && r.sent) return false;
    if(filter==="올해 명단") return r.target;
    if(filter==="올해 신정 명단") return newYearTargets.has(r.p.id);
    if(filter==="지난해 명단") return previousTargets.has(r.p.id);
    if(filter==="경조사 이력") return r.ledger.length>0;
    if(filter==="지난해 인사 주고받은 분") return r.prior.length>0;
    if(filter==="먼저 인사 온 분") return !!r.received;
    return true;
  });
  const count=(test:(r:typeof rows[number])=>boolean)=>rows.filter(test).length+"명";
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <input aria-label="연도" className="filter-field w-28" type="number" min="1900" max="9999" value={year||""} onChange={e=>setYear(Number(e.target.value))}/>
      <Choice title="행사" options={["신정","설날","추석"]} value={kind} change={next=>{setKind(next); if(next==="신정" && filter==="올해 신정 명단") setFilter("올해 명단");}}/>
      <button className="secondary-button" disabled={busy||!previous||!validYear} onClick={()=>void save({action:"copy",year,kind})}>지난해 명단 추가</button>
    </div>
    <Totals items={[["보낼 대상",count(r=>r.target)],["보냄",count(r=>!!r.sent)],["받음",count(r=>!!r.received)],["답장 필요",count(r=>!!r.received&&!r.sent)]]}/>
    <div className="flex flex-wrap gap-2">
      {["인사할 사람","인사 온 사람","+ 인사 받음 기록"].map((title,index)=>{
        const next=index===2?"인사 받음 기록":title;
        return <button key={title} className={mode===next?"primary-button":"secondary-button"} onClick={()=>setMode(next)}>{title}</button>;
      })}
    </div>
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
      <SearchBox value={query} onChange={setQuery} placeholder="이름, 소속, 그룹 검색"/>
      {!incoming && <div className="flex flex-wrap items-center gap-2">
        <Choice title="후보" value={filter} change={setFilter} options={["올해 명단",...(kind==="신정"?[]:["올해 신정 명단"]),"지난해 명단","지난해 인사 주고받은 분","경조사 이력","먼저 인사 온 분","전체 연락처"]}/>
        <label><input type="checkbox" checked={pending} onChange={e=>setPending(e.target.checked)}/> 미발송만 보기</label>
      </div>}
    </div>
    {!incoming && filter==="지난해 명단" && <p className="text-sm text-muted">
      {year-1} {kind} 명단에서 {year} {kind}에 인사할 분만 체크하세요.
    </p>}
    {!visible.length && <p className="text-muted">{incoming?"인사 기록이 없습니다.":filter==="올해 신정 명단"?"해당 연도의 신정 명단에 표시할 분이 없습니다.":filter==="지난해 명단"?"표시할 지난해 명단이 없습니다.":"후보 목록에서 인사할 분을 골라 주세요."}</p>}
    {visible.map(({p,received,sent,target,ledger,prior,latest})=>{
      const direction=adding?"received":"given";
      const record=adding?received:sent;
      return <article key={p.id} className="card-panel flex flex-wrap items-center gap-3 p-4 text-sm">
        <div className="min-w-0 flex-1 basis-64 break-words">
          <strong>{label(p)}</strong>
          <p className="text-muted">{p.tags.join(" · ")} {p.lastMet && "최근 만남 "+p.lastMet}</p>
          {["received","given"].map(side=>{
            const e=ledger.find(item=>item.direction===side);
            return e && <p key={side}>{summary(e)}</p>;
          })}
          {(prior.length?prior:latest?[latest]:[]).map(e=><p key={e.id}>{summary(e)} · {e.date}</p>)}
          {received && <p>받음 {received.date} {!sent && <strong className="text-red-700 dark:text-red-300">답장 인사 필요</strong>}</p>}
          {sent && <p>보냄 {sent.date}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!incoming && <label><input type="checkbox" disabled={busy||!validYear} checked={target} onChange={e=>void save({action:"target",year,kind,personId:p.id,enabled:e.target.checked})}/> 올해 대상</label>}
          <button disabled={busy||!validYear} className={record?"secondary-button":"primary-button"} onClick={async ()=>{
            if(record) await save({action:"delete",id:record.id});
            else if(await save({action:"greet",year,kind,personId:p.id,direction,date:localDate()}) && adding) setMode("인사 온 사람");
          }}>{record?"보냄 취소":adding?"받음 기록":received?"답장 완료":"인사 완료"}</button>
          {incoming && received && <button className="secondary-button" disabled={busy} onClick={()=>void save({action:"delete",id:received.id})}>받음 취소</button>}
        </div>
      </article>;
    })}
  </div>;
}

type CandidateList = (name:string,selected:string[],change:(ids:string[])=>void)=>React.ReactNode;

export function PersonEvents({people,query,children,header,register,form}:{
  people:Person[];query:string;
  header:(contacts:boolean)=>React.ReactNode;
  register:(entry:Entry)=>void;
  form:(candidates:CandidateList,year:number,targets?:Set<string>)=>React.ReactNode;
  children:(history:(p:Person)=>React.ReactNode)=>React.ReactNode;
}) {
  const [tab,setTab]=useState(0);
  const [year,setYear]=useState(newYear);
  const [search,setSearch]=useState("");
  const [data,setData]=useState<Data>();
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [editor,setEditor]=useState<Partial<Entry>|null>(null);
  useEffect(()=>{
    if (busy) return;
    let active=true;
    fetch("/api/person-events",{cache:"no-store"}).then(r=>{
      if(!r.ok) throw Error();
      return r.json();
    }).then(result=>{
      if(!active) return;
      setData(result);
      setFailed(false);
    }).catch(()=>{
      if(active) setFailed(true);
    });
    return ()=>{active=false;};
  },[people,busy]);
  async function save(body:object) {
    if(busy) return false;
    setBusy(true);
    try {
      const response=await fetch("/api/person-events",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if(!response.ok) throw Error();
      setData(await response.json());
      return true;
    } catch {
      alert("저장하지 못했습니다. 행사명, 금액과 연결 상태를 확인해 주세요.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  const contactYear=year>=1900 && year<=9999 ? year : newYear();
  const targets=data && greetingTargets(data,contactYear,"신정");
  function history(p:Person) {
    if(!data || !targets) return null;
    const entries=data.events.filter(e=>e.personId===p.id);
    return <div className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
      <label className="block"><input type="checkbox" disabled={busy} checked={targets.has(p.id)} onChange={e=>void save({action:"target",year:contactYear,kind:"신정",personId:p.id,enabled:e.target.checked})}/> {contactYear} 새해인사 대상</label>
      {entries.length > 0 && <CardEventHistory entries={entries}/>}
      <button className="font-semibold text-brand-700" onClick={()=>setEditor({personId:p.id,name:p.name,direction:"given"})}>+ 경조사 기록</button>
    </div>;
  }
  const matching=query.trim()?data?.events.filter(e=>!e.personId && !e.year && match(e.name+" "+e.memo,query)):[];
  return <>
    {header(tab===0)}
    <div className="flex flex-wrap gap-1 sm:gap-2">
      {tabs.map((title,index)=><button key={title} aria-pressed={tab===index} className={`${tab===index?"primary-button":"secondary-button"} whitespace-nowrap !px-2 !text-xs sm:!px-4 sm:!text-sm`} onClick={()=>{setTab(index);if(index===1)setSearch(query);}}>{title}</button>)}
      <a href="/people/google" className="secondary-button whitespace-nowrap !px-2 !text-xs sm:!px-4 sm:!text-sm">Google 계정</a>
    </div>
    {failed && <p role="alert">경조사·인사 내역을 불러오지 못했습니다.</p>}
    {tab===0 && <>
      {matching?.map(e=><button key={e.id} className="card-panel block w-full break-words p-4 text-left" onClick={()=>setEditor(e)}>{[e.name,contactHistory(e),e.subject==="개인"?"미등록":e.subject].filter(Boolean).join(" · ")}</button>)}
      {children(history)}
    </>}
    {tab!==0 && !data && !failed && <p>불러오는 중</p>}
    {data && tab===1 && <Ledger {...{data,people,save,busy,query:search,search:setSearch,edit:setEditor,register}}/>}
    {data && tab===2 && <Greetings {...{data,people,save,busy,year,setYear}}/>}
    {form((name,selected,change)=>data && <Candidates events={data.events} {...{name,selected,change}}/>,contactYear,targets)}
    {editor && data && <Editor {...{people,save,busy,entry:editor,occasions:data.occasions,close:()=>setEditor(null)}}/>}
  </>;
}

"use client"
import {useState,useMemo} from "react"
import {Cake,ChevronLeft,ChevronRight,RefreshCw} from "lucide-react"
import {PageHeader} from "@/components/page-ui"
import {useCollection} from "@/lib/use-collection"
import {repositories} from "@/lib/data"
import {displayBirthday} from "@/lib/birthdays"
import {birthdays,type Schedule} from "@/lib/schedule"
import {useSchedule} from "@/lib/use-schedule"
import {Editor} from "./editor"

export function ScheduleScreen({initialDate,connectionFailed}:{initialDate:string,connectionFailed:boolean}){
  const {items:people,loaded,loadError}=useCollection(repositories.people)
  const [date,setDate]=useState(initialDate)
  const month=date.slice(0,7)
  const {data,now,failed,reload}=useSchedule(month)
  const [editing,setEditing]=useState<Schedule>()
  const [year,m]=month.split("-").map(Number)
  const first=new Date(Date.UTC(year,m-1,1)).getUTCDay()
  const days=new Date(Date.UTC(year,m,0)).getUTCDate()
  const birthdaysByDay=useMemo(()=>birthdays(people,month),[people,month])
  const events=(data?.events??[]).filter(e=>!e.removed).sort((a,b)=>a.start.localeCompare(b.start))
  const onDay=(day:string)=>events.filter(e=>e.start<day+"T24:00" && e.end>day+"T00:00")
  const selected=onDay(date)
  const move=(direction:number)=>setDate(new Date(Date.UTC(year,m-1+direction,1)).toISOString().slice(0,10))
  function add(){
    setEditing({id:crypto.randomUUID(),title:"",start:date+"T12:00",end:date+"T13:00",allDay:false,google:false,removed:false,cancelled:false,kind:"",people:[],memo:"",personal:{},version:0})
  }
  return <section className="mx-auto max-w-6xl space-y-5 p-4 sm:p-8">
    <PageHeader title="일정 관리" description="만남은 종료 시간에 자동으로 사람 관리에 기록됩니다." action="일정 추가" onAdd={add} disabled={!loaded||!!loadError||!data}/>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>Google Calendar · ywoong7@gmail.com</span>
      <div className="flex items-center gap-2">
        {data?.connected&&!data.error?<span className="text-brand-700">양방향 연결됨</span>:!data?.connected&&data?.configured?<a className="secondary-button" href="/api/schedule/connect">Google 연결</a>:data&&!data.connected&&<span>Google 연결 설정 필요</span>}
        <button className="icon-button" aria-label="동기화" onClick={reload}><RefreshCw size={18}/></button>
      </div>
    </div>
    {(failed||loadError)&&<p role="alert" className="text-red-700">일정 또는 사람 정보를 불러오지 못했습니다.</p>}
    {data?.error&&<p role="alert" className="text-red-700">{data.authorizationRequired?"Google 캘린더 권한을 다시 승인해 주세요.":"Google 일정을 불러오지 못했습니다. 마지막 저장 기록을 표시합니다."}</p>}
    {data?.authorizationRequired&&<a href="/api/schedule/connect" className="secondary-button">Google 다시 연결</a>}
    {data?.error&&!data.authorizationRequired&&<button className="secondary-button" onClick={reload}>동기화 다시 시도</button>}
    {connectionFailed&&!data?.connected&&<p className="text-red-700">Google 연결에 실패했습니다. ywoong7 계정과 권한을 확인해 주세요.</p>}
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <div className="card-panel self-start p-3 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <button className="icon-button" aria-label="이전 달" onClick={()=>move(-1)}><ChevronLeft/></button>
          <h2 className="text-lg font-bold">{year}년 {m}월</h2>
          <button className="icon-button" aria-label="다음 달" onClick={()=>move(1)}><ChevronRight/></button>
          <button className="secondary-button" onClick={()=>setDate(now.slice(0,10))}>오늘</button>
        </div>
        <div className="grid grid-cols-7 text-center">
          {["일","월","화","수","목","금","토"].map(d=><span className="py-2 text-sm text-muted" key={d}>{d}</span>)}
          {Array.from({length:first},(_,i)=><span key={i}/>)}
          {Array.from({length:days},(_,i)=>{
            const day=month+"-"+String(i+1).padStart(2,"0")
            const count=onDay(day).length
            const cake=birthdaysByDay.has(day)
            return <button key={day} aria-pressed={date===day} aria-label={day+" 일정 "+count+"개"+(cake?" 생일":"")} onClick={()=>setDate(day)}
              className={"flex min-h-16 flex-col items-center gap-1 rounded-xl py-2 "+(date===day?"bg-brand-700 text-white":"hover:bg-canvas")}>
              <span className={day===now.slice(0,10)?"font-bold underline":""}>{i+1}</span>
              <span className="flex items-center gap-1 text-xs">{cake&&<Cake size={15} className={date===day?"":"text-pink-600"}/>}{count>0&&<span className="rounded-full bg-brand-50 px-1.5 text-brand-700">{count}</span>}</span>
            </button>
          })}
        </div>
      </div>
      <div className="card-panel space-y-3 p-5">
        <h2 className="text-lg font-bold">{m}월 {Number(date.slice(-2))}일</h2>
        {birthdaysByDay.get(date)?.map(p=><div key={p.id} className="flex gap-2 rounded-xl bg-pink-50 p-3 text-pink-800"><Cake size={20}/>{p.name} 생일 · {displayBirthday(p.birthday!)}</div>)}
        {selected.map(e=><button key={e.id} onClick={()=>setEditing(e)} className="block w-full rounded-xl border border-line p-4 text-left hover:bg-canvas">
          <span className="block text-sm text-brand-700">{e.allDay?"종일":e.start.slice(11)+" ~ "+e.end.slice(11)} · {e.google?"Google":"라이프 허브"}</span>
          <strong className="block break-words">{e.title}</strong>
          <span className="text-sm text-muted">{[e.kind,...people.filter(p=>e.people.includes(p.id)).map(p=>p.name),e.cancelled?"만남 취소":e.kind&&e.people.length&&e.end<=now?"만남 기록됨":""].filter(Boolean).join(" · ")}</span>
          {e.memo&&<p className="mt-2 whitespace-pre-wrap break-words text-sm">{e.memo}</p>}
        </button>)}
        {!selected.length&&!birthdaysByDay.has(date)&&<p className="text-muted">{data?"등록된 일정이 없습니다.":"불러오는 중"}</p>}
        {data?.events.some(e=>e.removed)&&<details><summary className="cursor-pointer text-sm text-muted">삭제·취소된 일정과 메모</summary>
          {data.events.filter(e=>e.removed).map(e=><button key={e.id} className="block py-2 text-left" onClick={()=>setEditing(e)}>{e.start.slice(0,10)} · {e.title}</button>)}
        </details>}
      </div>
    </div>
    {editing&&<Editor event={editing} people={people} connected={!!data?.connected} close={()=>setEditing(undefined)} saved={day=>{setDate(day);setEditing(undefined);reload()}}/>}
  </section>
}

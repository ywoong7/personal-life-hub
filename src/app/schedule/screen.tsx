"use client"
import {useState,useMemo,useEffect} from "react"
import {Cake,ChevronLeft,ChevronRight,RefreshCw} from "lucide-react"
import {PageHeader} from "@/components/page-ui"
import {useCollection} from "@/lib/use-collection"
import {repositories} from "@/lib/data"
import {displayBirthday} from "@/lib/birthdays"
import {restaurantLabel,birthdays,newSchedule,type Schedule} from "@/lib/schedule"
import {useSchedule} from "@/lib/use-schedule"
import {Editor} from "./editor"

function eventTitle(event:Schedule){
  if(!event.google||!event.allDay)return event.title
  return event.title.replace(/^(.+?)['’]s\s+birthday$/i,"$1 생일")
}

const birthdayText = "text-[#704D65] dark:text-[#E1C4D7]"

function dayColor(weekday:number,holiday?:string,selected=false){
  if(holiday||weekday===0)return selected?"text-red-200":"text-red-700 dark:text-red-300"
  if(weekday===6)return selected?"text-green-200":"text-brand-700"
  return ""
}

export function ScheduleScreen({initialDate,initialHolidays,connectionFailed}:{
  initialDate:string,initialHolidays:Record<string,string>,connectionFailed:boolean
}){
  const {items:people,loaded,loadError}=useCollection(repositories.people)
  const [date,setDate]=useState(initialDate)
  const [weekly,setWeekly]=useState(false)
  const [expanded,setExpanded]=useState(false)
  const [detailsOpen,setDetailsOpen]=useState(false)
  const month=date.slice(0,7)
  useEffect(()=>{
    if(!expanded)return
    const previous=document.body.style.overflow
    document.body.style.overflow="hidden"
    return ()=>{document.body.style.overflow=previous}
  },[expanded])
  const {data,now,failed,reload}=useSchedule(month)
  const koreanHoliday=(day:string)=>data?.holidays?.[day]??initialHolidays[day]
  const [editing,setEditing]=useState<Schedule>()
  const [year,m]=month.split("-").map(Number)
  const first=new Date(Date.UTC(year,m-1,1)).getUTCDay()
  const days=new Date(Date.UTC(year,m,0)).getUTCDate()
  const selectedDay=new Date(date+"T00:00:00Z")
  const week=Array.from({length:7},(_,index)=>new Date(selectedDay.getTime()+
    (index-selectedDay.getUTCDay())*86400000).toISOString().slice(0,10))
  const birthdaysByDay=useMemo(()=>{
    const result=birthdays(people,month)
    if(weekly){
      for(const other of new Set(week.map(day=>day.slice(0,7)))){
        if(other!==month)birthdays(people,other).forEach((persons,day)=>result.set(day,persons))
      }
    }
    return result
  },[people,month,weekly,date])
  const events=(data?.events??[]).filter(e=>!e.removed).sort((a,b)=>a.start.localeCompare(b.start))
  const onDay=(day:string)=>events.filter(e=>{
    if(e.start>=day+"T24:00" || e.end<=day+"T00:00")return false
    if(!e.google||!e.allDay||e.version>0)return true
    return !birthdaysByDay.get(day)?.some(p=>eventTitle(e)===p.name+" 생일")
  })
  const selected=onDay(date)
  function move(direction:number){
    const next=weekly?new Date(selectedDay.getTime()+direction*7*86400000):new Date(Date.UTC(year,m-1+direction,1))
    setDate(next.toISOString().slice(0,10))
    setDetailsOpen(false)
  }
  function choose(day:string){
    setDate(day)
    setDetailsOpen(true)
  }
  const weekdays=["일","월","화","수","목","금","토"]
  const shortTime=(event:Schedule,day:string)=>event.allDay?"종일":event.start.slice(0,10)<day?"계속":event.start.slice(11)
  const hourOf=(event:Schedule,day:string)=>event.allDay||event.start.slice(0,10)<day?-1:Number(event.start.slice(11,13))
  const hours=weekly?[...new Set(week.flatMap(day=>onDay(day).map(event=>hourOf(event,day))))].sort((a,b)=>a-b):[]
  function add(){
    setEditing(newSchedule(date))
  }
  return <section className={expanded?"fixed inset-0 z-40 overflow-y-auto bg-canvas p-2 pb-8":"mx-auto max-w-7xl space-y-4 p-3 sm:p-6"}>
    <div className={expanded?"hidden":"space-y-3"}>
    <PageHeader title="일정 관리" description="만남은 종료 시간에 자동으로 사람 관리에 기록됩니다." action="일정 추가" onAdd={add} disabled={!loaded||!!loadError||!data}/>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>Google Calendar · ywoong7@gmail.com</span>
      <div className="flex items-center gap-2">
        {data?.connected&&!data.error?<span className="text-brand-700">양방향 연결됨</span>:!data?.connected&&data?.configured?<a className="secondary-button" href="/api/schedule/connect">Google 연결</a>:data&&!data.connected&&<span>Google 연결 설정 필요</span>}
        <button className="icon-button" aria-label="동기화" onClick={reload}><RefreshCw size={18}/></button>
      </div>
    </div>
    {(failed||loadError)&&<p role="alert" className="text-red-700 dark:text-red-300">일정 또는 사람 정보를 불러오지 못했습니다.</p>}
    {data?.error&&<p role="alert" className="text-red-700 dark:text-red-300">{data.authorizationRequired?"Google 캘린더 권한을 다시 승인해 주세요.":"Google 일정을 불러오지 못했습니다. 마지막 저장 기록을 표시합니다."}</p>}
    {data?.authorizationRequired&&<a href="/api/schedule/connect" className="secondary-button">Google 다시 연결</a>}
    {data?.error&&!data.authorizationRequired&&<button className="secondary-button" onClick={reload}>동기화 다시 시도</button>}
    {connectionFailed&&!data?.connected&&<p className="text-red-700 dark:text-red-300">Google 연결에 실패했습니다. ywoong7 계정과 권한을 확인해 주세요.</p>}
    </div>
    <div className="card-panel p-2 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-xl bg-canvas p-1">
          {["월간","주간"].map((label,index)=><button key={label} type="button" aria-pressed={weekly===!!index}
            className={"rounded-lg px-4 py-2 text-sm font-semibold "+(weekly===!!index?"bg-action text-white":"text-muted")}
            onClick={()=>{setWeekly(!!index);setDetailsOpen(false)}}>{label}</button>)}
        </div>
        {expanded?<div className="flex gap-2">
          <button className="secondary-button" onClick={add} disabled={!loaded||!!loadError||!data}>일정 추가</button>
          <button className="secondary-button" onClick={()=>{setExpanded(false);setDetailsOpen(false)}}>닫기</button>
        </div>:<button className="secondary-button md:hidden" onClick={()=>{setExpanded(true);setDetailsOpen(false)}}>달력 확대</button>}
      </div>
      <div className="mb-2 flex items-center justify-between gap-1">
        <button className="icon-button" aria-label={weekly?"이전 주":"이전 달"} onClick={()=>move(-1)}><ChevronLeft/></button>
        <h2 className="text-sm font-bold sm:text-lg">{weekly?`${Number(week[0].slice(5,7))}월 ${Number(week[0].slice(8))}일 ~ ${Number(week[6].slice(5,7))}월 ${Number(week[6].slice(8))}일`:`${year}년 ${m}월`}</h2>
        <button className="icon-button" aria-label={weekly?"다음 주":"다음 달"} onClick={()=>move(1)}><ChevronRight/></button>
        <button className="secondary-button px-3" onClick={()=>{setDate(now.slice(0,10));setDetailsOpen(false)}}>오늘</button>
      </div>
      {weekly?<div className="grid gap-2 lg:grid-cols-7">
        {week.map((day,index)=><div key={day} style={{"--week-rows":hours.length+1} as React.CSSProperties} className={"min-w-0 rounded-xl border p-2 lg:grid lg:[grid-row:span_var(--week-rows)] lg:grid-rows-subgrid lg:gap-1 "+(date===day?"border-brand-600 bg-brand-50":"border-line")}>
          <div><button className={"w-full text-left text-sm font-bold lg:text-center "+dayColor(index,koreanHoliday(day))} aria-pressed={day===date} onClick={()=>choose(day)}>
            {Number(day.slice(5,7))}/{Number(day.slice(8))} {weekdays[index]}{day===now.slice(0,10)?" · 오늘":""}
          </button>
          {koreanHoliday(day)&&<p className="mt-1 text-sm text-red-700 dark:text-red-300">{koreanHoliday(day)}</p>}
          {birthdaysByDay.get(day)?.map(p=><button key={p.id} className={"mt-1 block w-full truncate text-left text-sm "+birthdayText} onClick={()=>choose(day)}>{p.name} 생일</button>)}
          </div>
          {hours.map(hour=><div key={hour} className="min-w-0 empty:hidden lg:empty:block">
          {onDay(day).filter(e=>hourOf(e,day)===hour).map(e=><button key={e.id} className="mt-1 flex w-full gap-2 rounded-lg bg-surface p-2 text-left text-sm lg:flex-col lg:gap-1"
            onClick={()=>{setDate(day);setEditing(e)}}>
            {!e.allDay&&<span className="shrink-0 text-brand-700">{shortTime(e,day)}{e.end.slice(0,10)===day?" ~ "+e.end.slice(11):""}</span>}
            <span className={"min-w-0 truncate lg:whitespace-normal lg:break-words "+(e.cancelled?"line-through":"")}>{eventTitle(e)}</span>
          </button>)}
          </div>)}
        </div>)}
      </div>:<div className="grid grid-cols-7 text-center">
        {weekdays.map((d,index)=><span className={"py-2 text-sm font-semibold "+(dayColor(index)||"text-muted")} key={d}>{d}</span>)}
        {Array.from({length:first},(_,i)=><span key={i}/>)}
        {Array.from({length:days},(_,i)=>{
          const day=month+"-"+String(i+1).padStart(2,"0")
          const holiday=koreanHoliday(day)
          const entries=onDay(day)
          const birthdaysToday=birthdaysByDay.get(day)??[]
          const total=entries.length+birthdaysToday.length
          const firstEvent=entries[0]
          const title=firstEvent?eventTitle(firstEvent):birthdaysToday[0]?.name+" 생일"
          return <button key={day} aria-pressed={date===day} aria-label={day+" 일정 "+entries.length+"개"+(birthdaysToday.length?" 생일":"")+(holiday?" "+holiday:"")} title={holiday} onClick={()=>choose(day)}
            className={"flex min-h-[76px] min-w-0 flex-col items-center gap-1 rounded-lg px-0.5 py-2 md:min-h-24 md:px-1 "+(date===day?"bg-action text-white":"hover:bg-canvas")}>
            <span className={dayColor((first+i)%7,holiday,date===day)+(day===now.slice(0,10)?" font-bold underline":"")}>{i+1}</span>
            {holiday&&<span className={"w-full truncate text-xs font-semibold "+dayColor((first+i)%7,holiday,date===day)}>
              <span className="md:hidden">{holiday.startsWith("대체공휴일")?"대체휴일":holiday}</span>
              <span className="hidden md:inline">{holiday}</span>
            </span>}
            {total>0&&<>
              <span className="w-full truncate text-xs md:hidden">{firstEvent?.kind||title}</span>
              <span className="hidden w-full text-xs md:block">
                {firstEvent&&!firstEvent.allDay&&<span className="block truncate">{shortTime(firstEvent,day)}</span>}
                <span className="block truncate">{title}</span>
              </span>
              {total>1&&<span className="text-xs font-semibold">+{total-1}</span>}
            </>}
          </button>
        })}
      </div>}
    </div>
    {(!expanded||detailsOpen)&&<div className={expanded?"fixed inset-0 z-50 flex items-end bg-black/30":"mt-4"}>
      <div className={"card-panel space-y-3 p-5 "+(expanded?"max-h-[65dvh] w-full overflow-y-auto rounded-b-none pb-8":"")}>
        {expanded&&<button className="secondary-button float-right" onClick={()=>setDetailsOpen(false)}>닫기</button>}
        <h2 className="text-lg font-bold">{m}월 {Number(date.slice(-2))}일</h2>
        {koreanHoliday(date)&&<p className="font-semibold text-red-700 dark:text-red-300">{koreanHoliday(date)}</p>}
        {birthdaysByDay.get(date)?.map(p=><div key={p.id} className={"flex gap-2 rounded-xl bg-[#F5F0F4] dark:bg-[#302A30] p-3 "+birthdayText}><Cake size={20}/>{p.name} 생일 · {displayBirthday(p.birthday!)}</div>)}
        {selected.map(e=>{
          const place=data?.restaurants?.find(r=>r.id===e.restaurantId)
          return <button key={e.id} onClick={()=>setEditing(e)} className="block w-full rounded-xl border border-line p-4 text-left hover:bg-canvas">
          <span className="block text-sm text-brand-700">{!e.allDay&&e.start.slice(11)+" ~ "+e.end.slice(11)+" · "}{e.google?"Google":"라이프 허브"}</span>
          <strong className="block break-words">{eventTitle(e)}</strong>
          <span className="text-sm text-muted">{[e.kind,...people.filter(p=>e.people.includes(p.id)).map(p=>p.name),e.cancelled?"만남 취소":e.kind&&e.people.length&&e.end<=now?"만남 기록됨":e.kind&&e.people.length?"만남 예정":""].filter(Boolean).join(" · ")}</span>
          {place&&<span className="block break-words text-sm text-brand-700">📍 {restaurantLabel(place)}</span>}
          {e.memo&&<p className="mt-2 whitespace-pre-wrap break-words text-sm">{e.memo}</p>}
        </button>})}
        {!selected.length&&!birthdaysByDay.has(date)&&<p className="text-muted">{data?"등록된 일정이 없습니다.":"불러오는 중"}</p>}
        {data?.events.some(e=>e.removed)&&<details><summary className="cursor-pointer text-sm text-muted">삭제·취소된 일정과 메모</summary>
          {data.events.filter(e=>e.removed).map(e=><button key={e.id} className="block py-2 text-left" onClick={()=>setEditing(e)}>{e.start.slice(0,10)} · {e.title}</button>)}
        </details>}
      </div>
    </div>}
    {editing&&<Editor event={editing} people={people} connected={!!data?.connected} close={()=>setEditing(undefined)} saved={day=>{setDate(day);setEditing(undefined);reload()}}/>}
  </section>
}

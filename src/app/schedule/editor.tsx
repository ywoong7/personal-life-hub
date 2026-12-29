import {useState} from "react"
import {Modal} from "@/components/dialog"
import {kinds,moveStart,suggestedPeople,type Schedule} from "@/lib/schedule"
import type {Person} from "@/types/entities"

export function Editor({event,people,close,saved,connected}:{event:Schedule,people:Person[],close:()=>void,saved:(date:string)=>void,connected:boolean}){
  const [draft,setDraft]=useState(event)
  const [query,setQuery]=useState("")
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const [confirmDelete,setConfirmDelete]=useState(false)
  const candidates=suggestedPeople(event,people)
  const locked=event.readOnly||event.allDay||event.removed
  const titleRequired=!draft.kind||draft.kind==="기타"
  const selected=people.filter(p=>draft.people.includes(p.id))
  const autoTitle=[draft.kind,...selected.map(p=>p.name)].join(" · ")
  const [showPeople,setShowPeople]=useState(false)
  const update=(values:Partial<Schedule>)=>setDraft({...draft,...values})
  async function save(cancelled:boolean,removed=draft.removed){
    const title=draft.title.trim()||(titleRequired?"":autoTitle)
    if(!title || draft.start>=draft.end){
      setError("제목과 시작·종료 시간을 확인해 주세요.")
      return
    }
    setBusy(true)
    try{
      const response=await fetch("/api/schedule",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({...draft,title,cancelled,removed})})
      if(response.ok)saved(draft.start.slice(0,10))
      else setError(response.status===409?"일정이 변경되었습니다. 닫고 동기화한 뒤 다시 열어 주세요.":"저장하지 못했습니다. Google 연결과 네트워크를 확인해 주세요.")
    }catch{setError("연결을 확인해 주세요.")}
    finally{setBusy(false)}
  }
  return <Modal title={event.google?"Google Calendar":event.version?"일정 수정":"일정 추가"} onClose={close} busy={busy}>
    <form className="space-y-4" onSubmit={e=>{e.preventDefault();void save(draft.cancelled)}}>
      {!event.google&&connected&&!event.removed&&<p className="text-sm text-brand-700">저장하면 Google 기본 캘린더에도 추가됩니다.</p>}
      <label className="block">제목{!titleRequired&&!locked&&" (선택)"}<input required={titleRequired} className="field" placeholder={titleRequired?"일정 제목":autoTitle} readOnly={locked} value={draft.title} onChange={e=>update({title:e.target.value})}/></label>
      {locked?<p>{draft.start.replace("T"," ")} ~ {draft.end.replace("T"," ")} {draft.allDay?"종일":""}</p>:
        <div className="grid gap-3">
          <label>시작<input required className="field" type="datetime-local" value={draft.start} onChange={e=>update(moveStart(draft,e.target.value))}/></label>
          <label>종료<input required className="field" type="datetime-local" value={draft.end} onChange={e=>update({end:e.target.value})}/></label>
        </div>}
      {event.google&&locked&&!event.removed&&<p className="text-sm text-muted">이 일정의 제목과 시간은 Google에서 수정해 주세요.</p>}
      {candidates.length>0&&<p className="text-sm text-brand-700">초대 이메일이 일치하는 사람 · {candidates.map(p=>p.name).join(", ")}</p>}
      <label className="block">만남 유형<select className="field" value={draft.kind} onChange={e=>update({kind:e.target.value})}>
        <option value="">일반 일정</option>{kinds.map(k=><option key={k}>{k}</option>)}
      </select></label>
      {draft.kind&&<fieldset className="space-y-2">
        <legend>함께 만난 사람</legend>
        <input className="field" placeholder="이름 검색 또는 클릭하여 선택" value={query} onFocus={()=>setShowPeople(true)} onClick={()=>setShowPeople(true)} onChange={e=>{setQuery(e.target.value);setShowPeople(true)}}/>
        <div className="flex flex-wrap gap-2">{selected.map(p=><button key={p.id} type="button" aria-label={p.name+" 선택 해제"} className="rounded-full bg-brand-50 px-3 py-2 text-brand-700" onClick={()=>update({people:draft.people.filter(id=>id!==p.id)})}>{p.name} ×</button>)}</div>
        {showPeople&&<div className="max-h-44 overflow-auto rounded-xl border border-line p-2">
          {people.filter(p=>draft.people.includes(p.id)||p.name.includes(query)).sort((a,b)=>Number(candidates.includes(b))-Number(candidates.includes(a))).map(p=>{
            const selected=draft.people.includes(p.id)
            return <label key={p.id} className="flex items-center gap-2 py-2">
              <input type="checkbox" checked={selected} onChange={()=>update({people:selected?draft.people.filter(id=>id!==p.id):[...draft.people,p.id]})}/>
              {p.name} <small>{p.company || p.tags.join(" · ")}</small>
              {candidates.includes(p)&&<small className="text-brand-700">초대 이메일 일치</small>}
            </label>
          })}
        </div>}
        {showPeople&&<button type="button" className="text-sm text-brand-700" onClick={()=>setShowPeople(false)}>목록 접기</button>}
      </fieldset>}
      <label className="block">공통 메모<textarea className="field" rows={3} value={draft.memo} onChange={e=>update({memo:e.target.value})}/></label>
      {people.filter(p=>draft.people.includes(p.id)).map(p=><label className="block" key={p.id}>{p.name} 개인 메모
        <textarea className="field" value={draft.personal[p.id]??""} onChange={e=>update({personal:{...draft.personal,[p.id]:e.target.value}})}/>
      </label>)}
      {Array.from(new Set([...draft.people, ...Object.keys(draft.personal)]))
        .filter(id => !people.some(p => p.id === id)).map(id => <div key={id} className="rounded-xl bg-canvas p-3 text-sm">
          <strong>{draft.attendeeNames?.[id] ?? id} · 연결되지 않은 사람</strong>
          <p className="whitespace-pre-wrap break-words">{draft.personal[id]}</p>
        </div>)}
      {draft.removed&&<p>삭제되거나 취소된 일정입니다. 메모는 보관됩니다.</p>}
      {error&&<p role="alert" className="text-red-700">{error}</p>}
      {confirmDelete?<div className="space-y-2">
        <p>{event.google?"Google Calendar와 라이프 허브에서 일정을 삭제할까요?":"라이프 허브에서 일정을 삭제할까요?"} 메모는 보관됩니다.</p>
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} className="secondary-button" onClick={()=>setConfirmDelete(false)}>돌아가기</button>
          <button type="button" disabled={busy} className="primary-button" onClick={()=>save(draft.cancelled,true)}>삭제 확인</button>
        </div>
      </div>:<div className="flex flex-wrap justify-end gap-2">
        {!event.removed&&!event.readOnly&&(event.version>0||event.google)&&<button type="button" disabled={busy} className="secondary-button text-red-700" onClick={()=>setConfirmDelete(true)}>일정 삭제</button>}
        {draft.kind&&!draft.removed&&<button type="button" disabled={busy} className="secondary-button" onClick={()=>save(!draft.cancelled)}>{draft.cancelled?"취소 되돌리기":"만남 취소"}</button>}
        <button disabled={busy} className="primary-button">저장</button>
      </div>}
    </form>
  </Modal>
}

"use client";
import { useState, type FormEvent } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Modal } from "@/components/dialog";
import type { Person, PersonTagCatalog, PersonTagKind } from "@/types/entities";
import { OTHER_GROUP, relationGroups, type TagChange } from "@/lib/person-tags";

type TagManagerProps = {
  people: Person[];
  catalog: PersonTagCatalog;
  onChange: (change: TagChange) => Promise<number>;
  onFilter: (kind: PersonTagKind, name: string) => void;
  onClose: () => void;
};
type Edit = { action: "rename" | "delete"; name: string };

export function TagManager({ people, catalog, onChange, onFilter, onClose }: TagManagerProps) {
  const [kind, setKind] = useState<PersonTagKind>("tags");
  const [newName, setNewName] = useState("");
  const [groupId,setGroupId]=useState(relationGroups(catalog)[0]?.id??OTHER_GROUP);
  const [groupEdit,setGroupEdit]=useState<"add"|"rename"|"delete"|null>(null);
  const [groupName,setGroupName]=useState("");
  const [moveTo,setMoveTo]=useState(groupId);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [rename, setRename] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const groups=relationGroups(catalog);
  const active=groups.find(g=>g.id===groupId)??groups[0];
  const names = kind==="tags" ? active?.tags??[] : catalog.sourceTags;
  const count = (name: string) => people.filter(person => person[kind].includes(name)).length;
  function selectKind(value: PersonTagKind) {
    setKind(value); setNewName(""); setEdit(null); setGroupEdit(null); setMessage(""); setError("");
  }
  async function apply(change: TagChange) {
    if (busy) return;
    setBusy(true); setMessage(""); setError("");
    try {
      const affected = await onChange(change);
      if(change.action==="move")setMessage("순서를 저장했습니다.");else if(change.action==="addGroup"){setGroupEdit(null);setGroupName("");setMessage("대분류를 추가했습니다.");}
      else if(change.action==="renameGroup"){setGroupEdit(null);setMessage("대분류 이름을 변경했습니다.");}
      else if(change.action==="deleteGroup"){setGroupEdit(null);setGroupId(OTHER_GROUP);setMessage("대분류를 삭제하고 하위 태그를 기타 분류로 옮겼습니다.");}
      else if (change.action === "add") { setNewName(""); setMessage("태그를 추가했습니다."); }
      else if (change.action === "rename") setMessage(`태그 이름을 변경했습니다. ${affected}명의 사람 정보에 반영했습니다.`);
      else setMessage(`태그를 삭제했습니다. ${affected}명의 사람 정보에서 태그만 제거했습니다.`);
      setEdit(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "태그를 변경하지 못했습니다. 다시 시도해 주세요.");
    } finally { setBusy(false); }
  }
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void apply({ action: "add", kind, name: newName, groupId:kind==="tags"?active?.id:undefined });
  }
  function editTag(action: Edit["action"], name: string) {
    setEdit({ action, name }); setRename(name); setMoveTo(active?.id??OTHER_GROUP); setMessage(""); setError("");
  }

 function arrows(name?:string){
 const index=name?names.indexOf(name):groups.indexOf(active);
 return <span className="inline-flex gap-1">{([-1,1] as const).map(by=><button key={by} type="button" className="rounded-lg border border-line bg-surface px-3 py-2 text-brand-700 disabled:opacity-30" disabled={busy||index+by<0||index+by>=(name?names:groups).length} aria-label={(name??active.name)+(by<0?" 위로":" 아래로")} onClick={()=>apply({action:"move",kind,by,name,groupId:active.id})}>{by<0?"↑":"↓"}</button>)}</span>
 }
  return <Modal title="태그 관리" onClose={onClose} busy={busy}>
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1" aria-label="태그 종류" role="group">
        {([{key:"tags",name:"관계 · 그룹"},{key:"sourceTags",name:"출처 · 계정"}] as const).map(tab=>
          <button type="button" key={tab.key} disabled={busy} aria-pressed={kind===tab.key} onClick={()=>selectKind(tab.key)} className={`min-h-10 rounded-lg px-2 text-sm font-semibold ${kind===tab.key?"bg-surface text-brand-700 shadow-sm":"text-muted"}`}>{tab.name}</button>)}
      </div>
      {kind==="tags"&&<div className="space-y-2 rounded-xl border border-line bg-canvas p-3">
        <div className="flex items-center justify-between"><label className="label" htmlFor="tag-group">대분류 · 순서</label>{arrows()}</div>
        <select id="tag-group" className="field" value={active?.id??""} disabled={busy} onChange={e=>{setGroupId(e.target.value);setEdit(null);setGroupEdit(null);}}>{groups.map(g=><option key={g.id} value={g.id}>{g.name} ({g.tags.length})</option>)}</select>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="secondary-button min-h-9 px-2 py-1.5 text-xs" disabled={busy} onClick={()=>{setGroupEdit("add");setGroupName("");}}><Plus size={15}/>대분류 추가</button>
          <button type="button" className="secondary-button min-h-9 px-2 py-1.5 text-xs" disabled={busy||!active} onClick={()=>{setGroupEdit("rename");setGroupName(active.name);}}>이름 변경</button>
          <button type="button" className="secondary-button min-h-9 px-2 py-1.5 text-xs" disabled={busy||!active||active.id===OTHER_GROUP} onClick={()=>setGroupEdit("delete")}>대분류 삭제</button>
        </div>
        {groupEdit&&groupEdit!=="delete"&&<form className="space-y-2" onSubmit={e=>{e.preventDefault();void apply(groupEdit==="add"?{action:"addGroup",kind:"tags",name:groupName}:{action:"renameGroup",kind:"tags",groupId:active.id,nextName:groupName});}}>
          <label className="label" htmlFor="group-name">대분류 이름</label><input id="group-name" className="field" value={groupName} maxLength={80} required onChange={e=>setGroupName(e.target.value)}/>
          <div className="flex gap-2"><button className="primary-button min-h-10 flex-1 py-2" type="submit" disabled={busy||!groupName.trim()}>대분류 저장</button><button className="secondary-button min-h-10 flex-1 py-2" type="button" onClick={()=>setGroupEdit(null)}>취소</button></div>
        </form>}
        {groupEdit==="delete"&&<div className="space-y-2 rounded-lg bg-red-50 dark:bg-red-950 p-3 text-sm text-red-800 dark:text-red-200"><p>대분류만 삭제합니다. 하위 태그와 사람은 삭제하지 않고 {groups.find(g=>g.id===OTHER_GROUP)?.name}로 옮깁니다.</p><div className="flex gap-2"><button type="button" className="secondary-button min-h-10 flex-1" disabled={busy} onClick={()=>void apply({action:"deleteGroup",kind:"tags",groupId:active.id})}>삭제 확인</button><button type="button" className="secondary-button min-h-10 flex-1" onClick={()=>setGroupEdit(null)}>취소</button></div></div>}
      </div>}
      <form onSubmit={add} className="space-y-1.5">
        <label className="label" htmlFor="new-tag">새 태그</label>
        <div className="flex min-w-0 gap-2"><input id="new-tag" className="field min-w-0 flex-1" value={newName} onChange={e=>setNewName(e.target.value)} maxLength={80} required placeholder={kind==="tags"?"예: 동창, 동호회":"예: 해외파견, 업무용"} disabled={busy}/>
          <button type="submit" disabled={busy||!newName.trim()} className="primary-button shrink-0 px-3"><Plus size={17}/> 추가</button></div>
      </form>
      <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-bold">등록된 태그 <span className="text-muted">({names.length})</span></h3></div>
      <div className="divide-y divide-line rounded-xl border border-line">
        {names.length===0&&<p className="p-4 text-sm text-muted">아직 등록된 태그가 없습니다.</p>}
        {names.map(name=><div className="space-y-2 p-3" key={name}>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="min-w-0 flex-1"><span className={`inline-block max-w-full break-all rounded-md px-2 py-1 text-sm font-semibold ${kind==="tags"?"bg-brand-50 text-brand-700":"bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-200"}`}>{name}</span></div>
            {arrows(name)}<button type="button" disabled={busy} onClick={()=>onFilter(kind,name)} aria-label={`${name} 태그 사람 보기`} className="min-h-10 shrink-0 rounded-lg px-2 text-xs font-semibold text-brand-700 hover:bg-brand-50 tabular-nums">{count(name)}명</button>
            <button type="button" disabled={busy} aria-label={`${name} 태그 수정`} onClick={()=>editTag("rename",name)} className="icon-button h-10 w-10"><Pencil size={16}/></button>
            <button type="button" disabled={busy} aria-label={`${name} 태그 삭제`} onClick={()=>editTag("delete",name)} className="icon-button h-10 w-10 hover:bg-red-50 dark:hover:bg-red-950 hover:text-red-700 dark:hover:text-red-300"><Trash2 size={16}/></button>
          </div>
          {edit?.name===name&&edit.action==="rename"&&<form className="rounded-lg bg-canvas p-3 space-y-2" onSubmit={e=>{e.preventDefault();void apply({action:"rename",kind,name,nextName:rename,groupId:kind==="tags"?moveTo:undefined});}}>
            <label className="label" htmlFor="rename-tag">변경할 태그 이름</label>
            <input autoFocus id="rename-tag" value={rename} onChange={e=>setRename(e.target.value)} className="field" required maxLength={80} disabled={busy}/>
            {kind==="tags"&&<><label className="label" htmlFor="move-tag-group">대분류 이동</label><select className="field" id="move-tag-group" value={moveTo} onChange={e=>setMoveTo(e.target.value)}>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></>}
            <p className="text-xs text-muted">{count(name)}명의 사람 정보에도 변경된 이름이 적용됩니다.</p>
            <div className="flex gap-2"><button type="submit" disabled={busy||!rename.trim()||(rename.trim()===name&&(kind!=="tags"||moveTo===active.id))} className="primary-button min-h-10 flex-1 py-2">변경 저장</button><button type="button" disabled={busy} className="secondary-button min-h-10 flex-1 py-2" onClick={()=>setEdit(null)}>취소</button></div>
          </form>}
          {edit?.name===name&&edit.action==="delete"&&<div className="rounded-lg border border-red-100 dark:border-red-800 bg-red-50 dark:bg-red-950 p-3 space-y-2">
            <p className="break-words text-sm font-semibold text-red-800 dark:text-red-200">‘{name}’ 태그를 삭제할까요?</p>
            <p className="text-xs leading-relaxed text-red-800 dark:text-red-200">연결된 {count(name)}명의 사람과 연락처, 메모는 그대로 남습니다. 해당 태그만 제거됩니다.</p>
            <div className="flex gap-2"><button type="button" disabled={busy} onClick={()=>void apply({action:"delete",kind,name})} className="min-h-10 flex-1 rounded-xl bg-red-700 px-3 text-sm font-bold text-white hover:bg-red-800">태그 삭제 확인</button><button type="button" disabled={busy} onClick={()=>setEdit(null)} className="secondary-button min-h-10 flex-1 py-2">취소</button></div>
          </div>}
        </div>)}
      </div>
      {error&&<p role="alert" className="rounded-lg bg-red-50 dark:bg-red-950 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {message&&<p role="status" className="rounded-lg bg-brand-50 p-3 text-sm text-brand-700">{message}</p>}
      <div className="sticky bottom-0 border-t border-line bg-surface py-3"><button type="button" disabled={busy} onClick={onClose} className="secondary-button w-full">완료</button></div>
    </div>
  </Modal>;
}

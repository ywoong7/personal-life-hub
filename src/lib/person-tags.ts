import type { Person, PersonTagCatalog, PersonTagKind, RelationGroup } from "@/types/entities";
import { DEFAULT_SOURCES, uniqueStrings } from "./contacts";

export const DEFAULT_GROUPS = ["친구", "가족", "회사", "대학", "지인"] as const;
export const DEFAULT_RELATION_GROUPS: RelationGroup[] = [
  { id:"personal", name:"개인 관계", tags:["가족","친척","교회","중고등","대학","친구"] },
  { id:"work", name:"업무 관계", tags:["지재처","현직장","전직장","직장동료","해외파견","WIPO","유관기관","외부 전문가"] },
  { id:"other", name:"기타 관계", tags:["취미·동호회","일반 지인","부동산"] },
];
export const OTHER_GROUP = "other";
export const UNTAGGED = "__lifehub_untagged__";
type Tagged = Pick<Person, "tags" | "sourceTags">;
export type TagChange =
  | {action:"move";kind:PersonTagKind;groupId:string;name?:string;by:1|-1}
  | { action:"add"; kind:PersonTagKind; name:string; groupId?:string }
  | { action:"rename"; kind:PersonTagKind; name:string; nextName:string; groupId?:string }
  | { action:"delete"; kind:PersonTagKind; name:string }
  | { action:"addGroup"; kind:"tags"; name:string }
  | { action:"renameGroup"; kind:"tags"; groupId:string; nextName:string }
  | { action:"deleteGroup"; kind:"tags"; groupId:string };

export function normalizeRelationTag(value:string) {
  const tag=value.trim();
  // Only explicit organization label aliases, never infer an individual's employer or status.
  return ["특허청","지식재산처","지재처"].includes(tag) ? "지재처" : tag;
}
export function validRelationGroups(value:unknown): value is RelationGroup[] {
  if(!Array.isArray(value))return false;
  const ids=new Set<string>(), names=new Set<string>(), tags=new Set<string>();
  for(const item of value) {
    if(!item||typeof item!=="object"||typeof item.id!=="string"||!item.id.trim()||typeof item.name!=="string"||!item.name.trim()||ids.has(item.id)||names.has(item.name)||!Array.isArray(item.tags))return false;
    ids.add(item.id);names.add(item.name);
    for(const tag of item.tags) {
      if(typeof tag!=="string"||!tag.trim()||tags.has(tag))return false;
      tags.add(tag);
    }
  }
  return true;
}
const legacyWork=new Set(["회사","직장","동료","직장동료","공무원","특허청","지식재산처","지재처","WIPO","해외파견","현직장","전직장","유관기관","외부 전문가"]);
const legacyPersonal=new Set(["가족","친척","교회","중고등","중학교","고등학교","대학","동문","친구"]);
function preferredGroup(tag:string) {
  return legacyWork.has(tag)?"work":legacyPersonal.has(tag)?"personal":OTHER_GROUP;
}
export function collectPersonTags(people: Tagged[], saved?: PersonTagCatalog): PersonTagCatalog & {relationGroups:RelationGroup[]} {
  const base = saved ?? {tags:[],sourceTags:[...DEFAULT_SOURCES]};
  const hasHierarchy = Array.isArray(base.relationGroups);
  const initial = hasHierarchy ? base.relationGroups! : DEFAULT_RELATION_GROUPS;
  const groups = initial.map(g=>({...g,tags:[] as string[]}));
  if(!groups.some(g=>g.id===OTHER_GROUP))groups.push({id:OTHER_GROUP,name:groups.some(g=>g.name==="기타 관계")?"기타 분류":"기타 관계",tags:[]});
  const seen=new Set<string>();
  const tags = uniqueStrings([...base.tags.map(normalizeRelationTag), ...initial.flatMap(g=>g.tags.map(normalizeRelationTag)), ...people.flatMap(p=>p.tags.map(normalizeRelationTag))]);
  for(const group of initial) {
    const target=groups.find(g=>g.id===group.id)!;
    for(const tag of uniqueStrings(group.tags.map(normalizeRelationTag)))if(!seen.has(tag)){target.tags.push(tag);seen.add(tag);}
  }
  for(const tag of tags)if(!seen.has(tag)){
    const target=groups.find(g=>g.id===preferredGroup(tag))??groups.find(g=>g.id===OTHER_GROUP)!;
    target.tags.push(tag);seen.add(tag);
  }
  return {tags:uniqueStrings(groups.flatMap(g=>g.tags)),sourceTags:uniqueStrings([...base.sourceTags,...people.flatMap(p=>p.sourceTags)]),relationGroups:groups};
}
export function relationGroups(catalog:PersonTagCatalog) {
  return catalog.relationGroups??collectPersonTags([],catalog).relationGroups;
}
export function groupForTag(catalog:PersonTagCatalog,tag:string) {
  return relationGroups(catalog).find(g=>g.tags.includes(normalizeRelationTag(tag)));
}
export function untaggedGroupId(catalog: PersonTagCatalog) {
  return relationGroups(catalog).find(group => group.name === "기타")?.id ?? OTHER_GROUP;
}

export function matchesRelationGroup(person:Tagged, catalog:PersonTagCatalog,groupId:string) {
  if(!groupId)return true;
  if(!person.tags.length)return groupId===untaggedGroupId(catalog);
  return person.tags.some(t=>(groupForTag(catalog,t)?.id??OTHER_GROUP)===groupId);
}
/** Existing classifications win during merge; new groups and unused tags are retained. */
export function mergeTagCatalogs(people:Tagged[], current:PersonTagCatalog,incoming:PersonTagCatalog) {
  const a=collectPersonTags([],current),b=collectPersonTags([],incoming);
  const groups=a.relationGroups.map(g=>({...g,tags:[...g.tags]}));
  const seen=new Set(a.tags);
  for(const group of b.relationGroups){
    let dest=groups.find(g=>g.id===group.id)||groups.find(g=>g.name===group.name);
    if(!dest){dest={...group,tags:[]};groups.push(dest);}
    for(const tag of group.tags)if(!seen.has(tag)){dest.tags.push(tag);seen.add(tag);}
  }
  return collectPersonTags(people,{tags:[...seen],sourceTags:uniqueStrings([...a.sourceTags,...b.sourceTags]),relationGroups:groups});
}

function validateName(value: string) {
  const name = value.trim();
  if (!name || name.length > 80 || /[,，\r\n]/.test(name) || name === UNTAGGED) throw new Error("이름은 1~80자이며 쉼표나 줄바꿈을 포함할 수 없어요.");
  return name;
}
export function planTagChange(people:Person[], catalog:PersonTagCatalog, change:TagChange) {
  const current=collectPersonTags(people,catalog);
  const groups=current.relationGroups.map(g=>({...g,tags:[...g.tags]}));
  const result=(nextPeople:Person[],nextCatalog:PersonTagCatalog,affected=0)=>({people:nextPeople,catalog:collectPersonTags(nextPeople,nextCatalog),affected});

 if(change.action==="move"){
  const move=<T,>(list:T[],i:number)=>{const to=i+change.by;if(i<0||to<0||to>=list.length)throw Error("이동할 수 없습니다.");list.splice(to,0,...list.splice(i,1));};
  if(!change.name)move(groups,groups.findIndex(g=>g.id===change.groupId));
  else{
   const list=change.kind==="sourceTags"?current.sourceTags:groups.find(g=>g.id===change.groupId)?.tags;
   if(!list)throw Error("분류가 없습니다.");
   move(list,list.indexOf(change.name));
  }
  return result(people,{...current,relationGroups:groups});
 }
  if(change.action==="addGroup"){
    const name=validateName(change.name);
    if(groups.some(g=>g.name===name))throw new Error("이미 등록된 대분류입니다.");
    groups.push({id:crypto.randomUUID(),name,tags:[]});
    return result(people,{...current,relationGroups:groups});
  }
  if(change.action==="renameGroup"||change.action==="deleteGroup"){
    const group=groups.find(g=>g.id===change.groupId);
    if(!group)throw new Error("대분류를 찾을 수 없습니다.");
    const affected=people.filter(p=>p.tags.some(t=>group.tags.includes(t))).length;
    if(change.action==="renameGroup"){
      const name=validateName(change.nextName);
      if(groups.some(g=>g.id!==group.id&&g.name===name))throw new Error("이미 등록된 대분류입니다.");
      group.name=name;
      return result(people,{...current,relationGroups:groups},affected);
    }
    if(group.id===OTHER_GROUP)throw new Error("기본 대분류는 삭제할 수 없습니다.");
    const fallback=groups.find(g=>g.id===OTHER_GROUP)!;
    fallback.tags.push(...group.tags);
    return result(people,{...current,relationGroups:groups.filter(g=>g.id!==group.id)},affected);
  }
  const {kind,action}=change;
  const names=current[kind];
  const canonical=(v:string)=>kind==="tags"?normalizeRelationTag(v):v.trim();
  const name=canonical(change.name);
  const next=action==="delete"?null:canonical(validateName(action==="rename"?change.nextName:change.name));
  if(action==="add"&&names.includes(next!))throw new Error("이미 등록된 태그입니다.");
  if(action!=="add"&&!names.includes(name))throw new Error("해당 태그를 찾을 수 없습니다.");
  if(next&&next!==name&&names.includes(next))throw new Error("이미 등록된 태그 이름입니다. 다른 이름을 사용해 주세요.");
  const replace=(values:string[])=>uniqueStrings(values.flatMap(v=>canonical(v)===name?(next?[next]:[]):[v]));
  if(kind==="tags"){
    const old=groups.find(g=>g.tags.includes(name));
    const dest=change.action!=="delete"&&change.groupId?groups.find(g=>g.id===change.groupId):old??groups.find(g=>g.id===preferredGroup(next??name))??groups.find(g=>g.id===OTHER_GROUP);
    if(action!=="delete"&&!dest)throw new Error("대분류를 선택해 주세요.");
    if(old&&dest===old&&next)old.tags=old.tags.map(t=>t===name?next:t);
    else {for(const g of groups)g.tags=g.tags.filter(t=>t!==name);
    if(next&&dest)dest.tags.push(next);}
  }
  if(action==="add")return result(people,{...current,[kind]:[...names,next!],relationGroups:groups});
  let affected=0;
  const updated=people.map(p=>{
    if(!p[kind].some(t=>canonical(t)===name))return p;
    affected++;
    const values=replace(p[kind]);
    return JSON.stringify(values)===JSON.stringify(p[kind])?p:{...p,[kind]:values,updatedAt:new Date().toISOString()};
  });
  return result(updated,{...current,[kind]:replace(names),relationGroups:groups},affected);
}

export function matchesPersonTag(person: Tagged, kind: PersonTagKind, value: string) {
  return !value || (value === UNTAGGED ? person[kind].length === 0 : person[kind].includes(value));
}

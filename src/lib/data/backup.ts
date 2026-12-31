import type { Person, PersonTagCatalog, Restaurant } from "@/types/entities";
import { isBirthday } from "@/lib/birthdays";
import { parseCsv, parsePeopleCsv } from "@/lib/contact-backup";
import { findPhoneMatches, mergePersonInputs } from "@/lib/contacts";
import { collectPersonTags, mergeTagCatalogs, validRelationGroups } from "@/lib/person-tags";
import { emptyRestaurantDetails, isCuisineCategory } from "@/lib/restaurants";
import { migratePerson, migrateRestaurant } from "./migrations";
import { mockPeople, mockRestaurants } from "./mock";
import { getPersonTagCatalog, PERSON_TAGS_KEY } from "./person-tags";

const PEOPLE_KEY = "lifehub:v1:people";
const RESTAURANTS_KEY = "lifehub:v1:restaurants";
type StorageAdapter = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type BackupData = {
  format: "lifehub-backup"; version: 1; exportedAt: string;
  people: Person[]; restaurants: Restaurant[]; personTags: PersonTagCatalog;
};
export type RestoreMode = "merge" | "replace";
export type BackupScope = "all" | "people" | "restaurants";
type ScopedBase = {format:"lifehub-backup";version:2;exportedAt:string};
export type ScopedBackupData = ScopedBase & (
  {scope:"all";people:Person[];restaurants:Restaurant[];personTags:PersonTagCatalog} |
  {scope:"people";people:Person[];personTags:PersonTagCatalog} |
  {scope:"restaurants";restaurants:Restaurant[]}
);
export type AnyBackup = BackupData | ScopedBackupData;
export function backupScope(value:AnyBackup):BackupScope {return value.version===1?"all":value.scope;}
export function availableScopes(value:AnyBackup):BackupScope[] {const scope=backupScope(value);return scope==="all"?["all","people","restaurants"]:[scope];}
export const SCOPE_LABELS:Record<BackupScope,string>={all:"전체",people:"사람",restaurants:"식당"};
type RecordObject = Record<string, unknown>;
const object = (v: unknown): v is RecordObject => !!v && typeof v === "object" && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === "string");
const stringFields = (v: RecordObject, fields: string[]) => fields.every(k => typeof v[k] === "string");
const date = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const dateTime = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v));
const nonempty = (v: unknown): v is string => typeof v === "string" && !!v.trim();
const uniqueIds = (items: {id: string}[]) => new Set(items.map(v => v.id)).size === items.length;
const base = (v: RecordObject) => nonempty(v.id) && nonempty(v.name) && dateTime(v.createdAt) && dateTime(v.updatedAt);

function validPerson(v: unknown): v is Person {
  return object(v) && base(v) && stringFields(v, ["contact","company","jobTitle"]) &&
    (v.phoneLabels===undefined||(object(v.phoneLabels)&&Object.values(v.phoneLabels).every(x=>typeof x==="string"))) &&
    [v.tags,v.sourceTags,v.phoneNumbers,v.emails].every(strings) &&
    (v.birthday === null || isBirthday(v.birthday)) && (v.lastMet === null || date(v.lastMet)) &&
    Array.isArray(v.notes) && v.notes.every(n => object(n) && nonempty(n.id) && date(n.date) && nonempty(n.text)
      && (n.original === undefined || nonempty(n.original))) && uniqueIds(v.notes);
}
function validRestaurant(v: unknown): v is Restaurant {
  return object(v) && base(v) && stringFields(v, ["area","subLocation","review","recommendedMenu"]) &&
    isCuisineCategory(v.cuisineCategory) && strings(v.cuisines) &&
    ["yes","no","unknown"].includes(v.roomAvailability as string) &&
    ["visited","planned","unknown"].includes(v.status as string) &&
    (v.rating === null || [1,2,3,4,5].includes(v.rating as number)) &&
    object(v.details) && strings(v.details.tags) &&
    (v.details.businessCheckedOn===undefined || v.details.businessCheckedOn==="" ||
      typeof v.details.businessCheckedOn==="string" && /^\d{4}-\d{2}-\d{2}$/.test(v.details.businessCheckedOn) &&
      Number.isFinite(Date.parse(v.details.businessCheckedOn)) && new Date(v.details.businessCheckedOn).toISOString().slice(0,10)===v.details.businessCheckedOn) &&
    stringFields(v.details, Object.keys(emptyRestaurantDetails()).filter(k => k !== "tags"));
}
export function validateBackup(v: unknown): AnyBackup {
  if (!object(v) || v.format !== "lifehub-backup" || (v.version !== 1 && v.version !== 2) || !dateTime(v.exportedAt)) {
    throw new Error("지원하지 않는 백업 형식입니다. Lifehub JSON 백업 파일을 선택해 주세요.");
  }
  const scope=v.version===1?"all":v.scope;
  if(scope!=="all"&&scope!=="people"&&scope!=="restaurants")throw new Error("백업 대상이 잘못되었습니다.");
  if(scope!=="restaurants"){
    if (!Array.isArray(v.people) || !v.people.every(validPerson) || !uniqueIds(v.people)) throw new Error("사람 데이터 형식 또는 ID가 잘못되었습니다.");
    if (!object(v.personTags) || !strings(v.personTags.tags) || !strings(v.personTags.sourceTags) || ("relationGroups" in v.personTags&&!validRelationGroups(v.personTags.relationGroups))) throw new Error("태그 목록 형식이 잘못되었습니다.");
  }
  if(scope!=="people"&&(!Array.isArray(v.restaurants)||!v.restaurants.every(validRestaurant)||!uniqueIds(v.restaurants)))throw new Error("식당 데이터 형식 또는 ID가 잘못되었습니다.");
  return v as AnyBackup;
}
export function parseBackup(text: string) {
  let value: unknown;
  try { value = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { throw new Error("JSON 파일 형식이 잘못되었습니다."); }
  if(object(value)&&Array.isArray(value.restaurants))value.restaurants=value.restaurants.map(r=>object(r)&&typeof r.location==="string"?migrateRestaurant(r):r);
  return validateBackup(value);
}
function readRecords<T>(storage: StorageAdapter, key: string, seed: () => T[], migrate: (value: unknown) => T): T[] {
  const saved = storage.getItem(key);
  if (saved === null) return seed();
  const value: unknown = JSON.parse(saved);
  if (!Array.isArray(value)) throw new Error("저장된 데이터 형식이 잘못되었습니다.");
  return value.map(migrate);
}
function readPeople(storage:StorageAdapter) {
  const people=readRecords(storage,PEOPLE_KEY,()=>[],migratePerson);
  const personTags=collectPersonTags(people,getPersonTagCatalog(storage));
  return {people,personTags};
}
function readRestaurants(storage:StorageAdapter) {return readRecords(storage,RESTAURANTS_KEY,()=>[],migrateRestaurant);}
export function readBackup(storage: StorageAdapter = window.localStorage): BackupData {
  return validateBackup({format:"lifehub-backup",version:1,exportedAt:new Date().toISOString(),...readPeople(storage),restaurants:readRestaurants(storage)}) as BackupData;
}
export function createScopedBackup(scope:BackupScope,storage:StorageAdapter=window.localStorage):ScopedBackupData {
  return validateBackup({format:"lifehub-backup",version:2,scope,exportedAt:new Date().toISOString(),...(scope==="restaurants"?{}:readPeople(storage)),...(scope==="people"?{}:{restaurants:readRestaurants(storage)})}) as ScopedBackupData;
}
export function peopleCsvBackup(text:string):ScopedBackupData {
  const people=parsePeopleCsv(text).map(migratePerson);
  return validateBackup({format:"lifehub-backup",version:2,scope:"people",exportedAt:new Date().toISOString(),people,personTags:collectPersonTags(people)}) as ScopedBackupData;
}
export function restaurantCsvBackup(text:string):ScopedBackupData {
  return validateBackup({format:"lifehub-backup",version:2,scope:"restaurants",exportedAt:new Date().toISOString(),restaurants:parseRestaurantCsv(text)}) as ScopedBackupData;
}
export const restaurantKey = (r: Restaurant) => JSON.stringify([r.name,r.area,r.subLocation].map(s => s.trim().normalize("NFC").toLocaleLowerCase("ko")));
export function mergeRestaurants(current: Restaurant[], incoming: Restaurant[]) {
  const ids = new Set(current.map(v => v.id));
  const keys = new Set(current.map(restaurantKey));
  const additions: Restaurant[] = [];
  for (const r of incoming) {
    if (ids.has(r.id) || keys.has(restaurantKey(r))) continue;
    additions.push(r); ids.add(r.id); keys.add(restaurantKey(r));
  }
  return {items:[...additions,...current],added:additions.length,skipped:incoming.length-additions.length};
}
function mergePeople(current: Person[], incoming: Person[]) {
  const items = [...current];
  let added=0, merged=0, skipped=0, conflicts=0;
  for (const p of incoming) {
    const sameId = items.find(v=>v.id===p.id);
    const matches = sameId ? [sameId] : findPhoneMatches(p.phoneNumbers,items);
    if (!matches.length) { items.unshift(p); added++; continue; }
    if (matches.length!==1) { skipped++; conflicts++; continue; }
    const existing = matches[0];
    if (JSON.stringify(p)===JSON.stringify(existing)) { skipped++; continue; }
    const result = mergePersonInputs(existing,p);
    if (result.conflicts.length) {
      conflicts++;
      if (!sameId) { skipped++; continue; }
    }
    const ids = new Set<string>();
    const notes = result.input.notes.map(n=>{
      const note = ids.has(n.id) ? {...n,id:crypto.randomUUID()} : n;
      ids.add(note.id); return note;
    });
    const updated = {...existing,...result.input,notes};
    if (JSON.stringify(updated)===JSON.stringify(existing)) { skipped++; continue; }
    items[items.indexOf(existing)] = {...updated,updatedAt:new Date().toISOString()};
    merged++;
  }
  return {items,added,merged,skipped,conflicts};
}
/** Only selected keys are written. Roll back completed writes if a later write fails. */
function writeEntries(entries:[string,string][], storage:StorageAdapter) {
  const previous=entries.map(([key])=>storage.getItem(key));
  let written=0;
  try {
    for(const [key,data] of entries){storage.setItem(key,data);written++;}
  } catch {
    let rollbackFailed=false;
    for (let i=written-1;i>=0;i--){
      try {if(previous[i]===null)storage.removeItem(entries[i][0]);else storage.setItem(entries[i][0],previous[i]!);}
      catch {rollbackFailed=true;}
    }
    throw new Error(rollbackFailed?"저장 실패 후 일부 복구를 완료하지 못했습니다. 기존 백업 파일을 보관해 주세요.":"저장 공간이 부족하거나 저장이 제한되었습니다. 기존 기록을 유지했습니다.");
  }
}
export function restoreBackup(incoming:AnyBackup, mode:RestoreMode,storage:StorageAdapter=window.localStorage,scope:BackupScope=backupScope(incoming)) {
  validateBackup(incoming);
  if(!availableScopes(incoming).includes(scope))throw new Error("이 파일에 선택한 대상의 데이터가 없습니다.");
  const entries:[string,string][]=[];
  let p={items:[] as Person[],added:0,merged:0,skipped:0,conflicts:0};
  let r={items:[] as Restaurant[],added:0,skipped:0};
  if(scope!=="restaurants"&&"people" in incoming){
    const records=incoming.people.map(migratePerson);
    const current=mode==="merge"?readPeople(storage):null;
    p=current?mergePeople(current.people,records):{...p,items:records,added:records.length};
    const personTags=current?mergeTagCatalogs(p.items,current.personTags,incoming.personTags):collectPersonTags(p.items,incoming.personTags);
    entries.push([PEOPLE_KEY,JSON.stringify(p.items)],[PERSON_TAGS_KEY,JSON.stringify(personTags)]);
  }
  if(scope!=="people"&&"restaurants" in incoming){
    const current=mode==="merge"?readRestaurants(storage):[];
    if(!current.every(validRestaurant)||!uniqueIds(current))throw new Error("현재 식당 데이터 형식이 잘못되었습니다.");
    r=mode==="merge"?mergeRestaurants(current,incoming.restaurants):{items:incoming.restaurants,added:incoming.restaurants.length,skipped:0};
    entries.push([RESTAURANTS_KEY,JSON.stringify(r.items)]);
  }
  writeEntries(entries,storage);
  return {peopleAdded:p.added,peopleMerged:p.merged,peopleSkipped:p.skipped,peopleConflicts:p.conflicts,restaurantsAdded:r.added,restaurantsSkipped:r.skipped};
}

/** Flat database-import CSV. Array columns use JSON arrays (PostgreSQL jsonb). */
const originalRestaurantColumns = "id name area sub_location cuisine_category cuisines room_availability status rating review recommended_menu address phone price_info recommended_by feature_notes tags map_link information_date business_verification source_label source_row_id".split(" ");
export const RESTAURANT_CSV_COLUMNS = [...originalRestaurantColumns,"business_checked_on"];
export function isRestaurantCsvHeader(header?:string[]) {
  return !!header && [originalRestaurantColumns,RESTAURANT_CSV_COLUMNS].some(columns=>header.join(",")===columns.join(","));
}
export function exportRestaurantCsv(restaurants:Restaurant[]) {
  const rows=restaurants.map(r=>[r.id,r.name,r.area,r.subLocation,r.cuisineCategory,JSON.stringify(r.cuisines),r.roomAvailability,r.status,r.rating===null?"":String(r.rating),r.review,r.recommendedMenu,r.details.address,r.details.phone,r.details.priceInfo,r.details.recommendedBy,r.details.featureNotes,JSON.stringify(r.details.tags),r.details.mapLink,r.details.informationDate,r.details.businessVerification,r.details.sourceLabel,r.details.sourceRowId,r.details.businessCheckedOn??""]);
  const quote=(v:string)=>'"'+v.replace(/"/g,'""')+'"';
  return [RESTAURANT_CSV_COLUMNS.join(","),...rows.map(row=>row.map(quote).join(","))].join("\r\n");
}
export function parseRestaurantCsv(text: string, stamp = new Date().toISOString()): Restaurant[] {
  const [header,...rows] = parseCsv(text);
  if (!header || !isRestaurantCsvHeader(header)) throw new Error("Lifehub 식당 이전용 CSV의 열 이름이 맞지 않습니다.");
  const records = rows.map((row,i)=>{
    if(row.length!==header.length)throw new Error(`CSV ${i+2}행의 열 개수가 맞지 않습니다.`);
    const c = Object.fromEntries(header.map((key,j)=>[key,row[j]]));
    let cuisines: unknown, tags: unknown;
    try { cuisines=JSON.parse(c.cuisines);tags=JSON.parse(c.tags); } catch {throw new Error(`CSV ${i+2}행의 태그 형식이 잘못되었습니다.`);}
    const r = {
      id:c.id,name:c.name,createdAt:stamp,updatedAt:stamp,area:c.area,subLocation:c.sub_location,
      cuisineCategory:c.cuisine_category,cuisines,roomAvailability:c.room_availability,status:c.status,rating:c.rating===""?null:Number(c.rating),
      review:c.review,recommendedMenu:c.recommended_menu,details:{address:c.address,phone:c.phone,priceInfo:c.price_info,
        recommendedBy:c.recommended_by,featureNotes:c.feature_notes,tags,mapLink:c.map_link,informationDate:c.information_date,
        businessVerification:c.business_verification,sourceLabel:c.source_label,sourceRowId:c.source_row_id,
        ...(c.business_checked_on?{businessCheckedOn:c.business_checked_on}:{})}
    };
    if(!validRestaurant(r))throw new Error(`CSV ${i+2}행에 잘못된 식당 기록이 있습니다.`);
    return r;
  });
  if(!uniqueIds(records))throw new Error("CSV에 중복 ID가 있습니다.");
  return records;
}
export function restoreRestaurantCsv(restaurants: Restaurant[], mode: RestoreMode = "merge", storage: StorageAdapter = window.localStorage) {
  if (!restaurants.every(validRestaurant) || !uniqueIds(restaurants)) throw new Error("식당 데이터 형식이 잘못되었습니다.");
  const current = mode === "replace" ? [] : readRecords(storage, RESTAURANTS_KEY, mockRestaurants, migrateRestaurant);
  if (!current.every(validRestaurant) || !uniqueIds(current)) throw new Error("현재 식당 데이터 형식이 잘못되었습니다.");
  const result=mode==="replace" ? {items:restaurants,added:restaurants.length,skipped:0} : mergeRestaurants(current,restaurants);
  // CSV restoration only changes the restaurant collection.
  storage.setItem(RESTAURANTS_KEY,JSON.stringify(result.items));
  return {added:result.added,skipped:result.skipped};
}

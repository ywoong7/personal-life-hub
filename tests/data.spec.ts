import { compareRestaurants, restaurantVisits, mapSearchQuery } from "../src/lib/restaurants";
import { test, expect } from "@playwright/test";
import { migratePerson, migrateRestaurant } from "../src/lib/data/migrations";
import { findPhoneMatches, normalizePhone } from "../src/lib/contacts";
import { exportPeopleCsv, parsePeopleCsv, exportPeopleVCard, planPeopleImport } from "../src/lib/contact-backup";
import { createLocalRepository } from "../src/lib/data/local-storage";
import { mockPeople, mockRestaurants } from "../src/lib/data/mock";
import { available, compare, noteFields, parseArchive, restoredEvent, selectArchive, type Archive } from "../src/lib/data/archive";
import { newSchedule, personTimeline, timeline, visitedWith } from "../src/lib/schedule";
import type { Person } from "../src/types/entities";

const stamp = "2025-01-01T00:00:00.000Z";
const basic = {id:"a",createdAt:stamp,updatedAt:stamp};
const oldPerson = {...basic,name:"테스트",tags:["친구"],contact:"010-1234-5678",lastMet:"2025-02-03",notes:"원래 메모"};
const oldRestaurant = {...basic,name:"테스트",cuisines:["한식"],rating:4,status:"visited",review:"평가",recommendedMenu:"메뉴"};
test("데이터: 구버전 연락처·메모 변환은 반복해도 동일",()=>{
  const p=migratePerson(oldPerson);
  expect(p.phoneNumbers).toEqual(["010-1234-5678"]);
  expect(p.contact).toBe("");
  expect(p.sourceTags).toEqual(["기본"]);
  expect(p.notes).toEqual([{id:"a",date:"2025-02-03",text:"원래 메모"}]);
  expect(migratePerson(p)).toEqual(p);
  expect(migratePerson({...oldPerson,contact:"person@example.com"}).emails).toEqual(["person@example.com"]);
  expect(migratePerson({...oldPerson,contact:"SNS 계정 123"}).contact).toBe("SNS 계정 123");
});
test("데이터: 지정한 7개 위치 매핑과 나머지 데이터 보존",()=>{
  for(const location of ["서현관 남쪽","서현관","남현관","북현관 서쪽","북현관","법원/시청","유성"]) {
    const r=migrateRestaurant({...oldRestaurant,location});
    expect(r.area).toBe(["법원/시청","유성"].includes(location)?"대전":"대전청사");
    expect(r.subLocation).toBe(location);
    expect(r.review).toBe("평가");
    expect(r).not.toHaveProperty("location");
    expect(migrateRestaurant(r)).toEqual(r);
  }
  expect(migrateRestaurant({...oldRestaurant,location:"천안 불당동"})).toMatchObject({area:"천안",subLocation:"불당동"});
  expect(migrateRestaurant({...oldRestaurant,location:"낯선 위치 지명"})).toMatchObject({area:"낯선 위치 지명",subLocation:""});
});
test("데이터: 한국 전화번호 정규화, 다중 출처·날짜별 메모 병합, 충돌 보존",()=>{
  const old=migratePerson(oldPerson);
  const incoming:Person={...old,id:"b",phoneNumbers:["+82 10 1234 5678"],sourceTags:["해외파견"],notes:[{id:"b",date:"2025-03-01",text:"새 기록"}]};
  expect(normalizePhone("0082 10 1234 5678")).toBe("01012345678");
  expect(findPhoneMatches(incoming.phoneNumbers,[old])).toEqual([old]);
  const plan=planPeopleImport([old],[incoming]);
  expect(plan.items).toHaveLength(1);
  expect(plan.items[0].sourceTags).toEqual(["기본","해외파견"]);
  expect(plan.items[0].notes.map(n=>n.text)).toEqual(["새 기록","원래 메모"]);
  expect(plan.items[0].phoneNumbers).toEqual(["010-1234-5678"]);
  const conflict=planPeopleImport([old],[{...incoming,name:"다른 이름"}]);
  expect(conflict.items).toHaveLength(2);
  expect(conflict.conflicts).toBe(1);
});
test("데이터: CSV 완전 왕복, vCard 필드와 접기, 잘못된 CSV 거부",()=>{
  const p={...migratePerson(oldPerson),name:'테스트, "연락처"',company:"회사",jobTitle:"직함",emails:["x@example.com"],notes:[{id:"n",date:"2025-03-01",text:'줄바꿈\n따옴표 "와 쉼표, 그리고 세미콜론; '+"긴 메모".repeat(80)}]};
  expect(parsePeopleCsv(exportPeopleCsv([p]))).toEqual([p]);
  expect(()=>parsePeopleCsv("name,phone\nhello,123")).toThrow();
  const vcard=exportPeopleVCard([p]);
  expect(vcard).toContain("TEL:010-1234-5678");
  expect(vcard).toContain("EMAIL:x@example.com");
  expect(vcard).toContain("ORG:회사");
  expect(vcard).toContain("TITLE:직함");
  expect(vcard).toContain("NOTE:2025-03-01");
  expect(vcard.split("\r\n").every(line=>Buffer.byteLength(line)<=75)).toBe(true);
});
test("데이터: 실제 저장소 CRUD·마이그레이션·배치 저장 키 유지",async()=>{
  const map=new Map<string,string>([["lifehub:v1:people",JSON.stringify([oldPerson])]]);
  const previous=Object.getOwnPropertyDescriptor(globalThis,"window");
  Object.defineProperty(globalThis,"window",{configurable:true,value:{localStorage:{getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>map.set(key,value)}}});
  try {
    const repo=createLocalRepository("people",()=>[],migratePerson);
    const [old]=await repo.list();
    expect(JSON.parse(map.get("lifehub:v1:people")!)[0]).toEqual(old);
    const {id,createdAt,updatedAt,...input}=old;
    const inserted=await repo.create({...input,name:"새 사람"});
    await repo.update(inserted.id,{...input,name:"수정 인맥"});
    expect((await repo.list()).map(p=>p.name)).toEqual(["수정 인맥","테스트"]);
    await repo.remove(inserted.id);
    expect(await repo.list()).toHaveLength(1);
    await repo.applyBatch(items=>planPeopleImport(items,[old]).items);
    expect((await repo.list())[0].notes).toEqual(old.notes);
  } finally {
    if(previous)Object.defineProperty(globalThis,"window",previous);
    else Reflect.deleteProperty(globalThis,"window");
  }
});

test("태그: 미사용 태그도 저장, 이름 변경 시 연결 정보 갱신, 삭제 후 데이터 유지", async()=>{
  const {collectPersonTags,planTagChange,matchesPersonTag,UNTAGGED}=await import("../src/lib/person-tags");
  const {rememberPersonTags,changeStoredPersonTag,PERSON_TAGS_KEY,getPersonTagCatalog}=await import("../src/lib/data/person-tags");
  const p=migratePerson(oldPerson);
  const map=new Map<string,string>();
  const adapter={getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>{map.set(key,value);},removeItem:(key:string)=>{map.delete(key);}};
  let people=[p];
  const repo={async applyBatch(transform:(items:Person[])=>Person[]){people=transform(people);}};
  expect(rememberPersonTags(people,adapter).tags).toContain("친구");
  await changeStoredPersonTag(repo,{action:"add",kind:"tags",name:"업무 모임"},adapter);
  expect(getPersonTagCatalog(adapter).tags).toContain("업무 모임");
  expect(people[0].tags).not.toContain("업무 모임");
  expect(rememberPersonTags([],adapter).tags).toContain("업무 모임");
  const renamed=await changeStoredPersonTag(repo,{action:"rename",kind:"tags",name:"친구",nextName:"동창"},adapter);
  expect(renamed.affected).toBe(1);
  expect(people[0].tags).toEqual(["동창"]);
  expect(getPersonTagCatalog(adapter).tags).not.toContain("친구");
  expect(people[0].notes).toEqual(p.notes);
  expect(people[0].phoneNumbers).toEqual(p.phoneNumbers);
  expect(()=>planTagChange(people,collectPersonTags(people,getPersonTagCatalog(adapter)),{action:"rename",kind:"tags",name:"동창",nextName:"업무 모임"})).toThrow("이미 등록");
  await changeStoredPersonTag(repo,{action:"delete",kind:"tags",name:"동창"},adapter);
  await changeStoredPersonTag(repo,{action:"delete",kind:"sourceTags",name:"기본"},adapter);
  expect(people[0].tags).toEqual([]);
  expect(people[0].sourceTags).toEqual([]);
  expect(migratePerson(people[0]).sourceTags).toEqual([]);
  expect(matchesPersonTag(people[0],"tags",UNTAGGED)).toBe(true);
  expect(parsePeopleCsv(exportPeopleCsv(people))).toEqual(people);
  expect(rememberPersonTags(people,adapter).sourceTags).not.toContain("기본");
  expect(getPersonTagCatalog(adapter).tags).toContain("업무 모임");
  expect(map.get(PERSON_TAGS_KEY)).toBeTruthy();
  // If a secondary write fails, restore the catalogue instead of losing the old labels.
  const before = map.get(PERSON_TAGS_KEY);
  await expect(changeStoredPersonTag({async applyBatch(transform){transform(people);throw new Error("쓰기 실패");}},{action:"delete",kind:"tags",name:"업무 모임"},adapter)).rejects.toThrow("쓰기 실패");
  expect(map.get(PERSON_TAGS_KEY)).toBe(before);
});

test("생일: 양력/음력/윤달, 연도 없이 보존 및 기존 CSV 호환",async()=>{
  const {isBirthday,displayBirthday,solarVCardBirthday,mergeBirthdays}=await import("../src/lib/birthdays");
  const p=migratePerson(oldPerson);
  expect(p.birthday).toBeNull();
  const lunar={calendar:"lunar",year:null,month:6,day:30,leapMonth:true} as const;
  const solar={calendar:"solar",year:2000,month:2,day:29,leapMonth:false} as const;
  expect(isBirthday(lunar)).toBe(true);
  expect(isBirthday({...lunar,day:31})).toBe(false);
  expect(isBirthday(solar)).toBe(true);
  expect(isBirthday({...solar,year:1900})).toBe(false);
  expect(isBirthday({...solar,year:null})).toBe(true);
  expect(displayBirthday(lunar)).toBe("음력 · 윤달 6월 30일");
  expect(solarVCardBirthday(solar)).toBe("2000-02-29");
  expect(solarVCardBirthday(lunar)).toBeNull();
  const lunarPerson={...p,birthday:lunar};
  expect(parsePeopleCsv(exportPeopleCsv([lunarPerson]))).toEqual([lunarPerson]);
  expect(exportPeopleVCard([lunarPerson])).toContain("생일: 음력 · 윤달 6월 30일");
  expect(exportPeopleVCard([{...p,birthday:solar}])).toContain("BDAY:2000-02-29");
  const originalCsv=exportPeopleCsv([p]).replace(",birthday\r\n","\r\n").replace(/,"null"$/,"");
  expect(parsePeopleCsv(originalCsv)[0].birthday).toBeNull();
  expect(mergeBirthdays({...solar,year:null},solar)).toEqual({birthday:solar,conflict:false});
  expect(mergeBirthdays(solar,lunar).conflict).toBe(true);
});

test("식당: 이전 기록을 유지하고 새 브라우저에 예시 데이터만 생성",async()=>{
  const restaurants=createLocalRepository("restaurants",mockRestaurants,migrateRestaurant);
  const map=new Map<string,string>([["lifehub:v1:restaurants",JSON.stringify([{...oldRestaurant,location:"천안 불당"}])]]);
  const previous=Object.getOwnPropertyDescriptor(globalThis,"window");
  Object.defineProperty(globalThis,"window",{configurable:true,value:{localStorage:{getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>map.set(key,value)}}});
  try {
    const original=await restaurants.list();
    expect(original).toHaveLength(1);
    expect(original[0]).toMatchObject({area:"천안",subLocation:"불당",review:"평가"});
    await restaurants.remove("a");
    expect(await restaurants.list()).toEqual([]);
    map.clear();
    expect(await restaurants.list()).toHaveLength(6);
  } finally {
    if(previous)Object.defineProperty(globalThis,"window",previous);
    else Reflect.deleteProperty(globalThis,"window");
  }
});

test("통합 백업: 연락처·식당 상세·미사용 태그·음력 생일 보존 및 정확한 전체 복원",async()=>{
  const {readBackup,parseBackup,restoreBackup}=await import("../src/lib/data/backup");
  const map=new Map<string,string>();
  const storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:(k:string)=>{map.delete(k);}};
  storage.setItem("lifehub:v1:people",JSON.stringify(mockPeople()));
  storage.setItem("lifehub:v1:restaurants",JSON.stringify(mockRestaurants()));
  const b=readBackup(storage);
  b.people[0].birthday={calendar:"lunar",year:null,month:6,day:30,leapMonth:true};
  b.restaurants[0].details.featureNotes="테스트 상세";
  b.personTags.tags.push("미사용 예시 태그");
  b.personTags.relationGroups!.find(g=>g.id==="other")!.tags.push("미사용 예시 태그");
  const incoming=parseBackup(JSON.stringify(b));
  expect(incoming).toEqual(b);
  restoreBackup(incoming,"replace",storage);
  const restored=readBackup(storage);
  expect(restored.people).toEqual(b.people);
  expect(restored.restaurants).toEqual(b.restaurants);
  expect(restored.personTags).toEqual(b.personTags);
  restoreBackup({...b,people:[],restaurants:[],personTags:{tags:[],sourceTags:[],relationGroups:[{id:"other",name:"기타 관계",tags:[]}]}},"replace",storage);
  expect(readBackup(storage)).toMatchObject({people:[],restaurants:[],personTags:{tags:[],sourceTags:[]}});
  expect(()=>parseBackup(JSON.stringify({...b,version:2}))).toThrow();
  expect(()=>restoreBackup({...b,people:[b.people[0],b.people[0]]},"replace",storage)).toThrow();
  expect(readBackup(storage).people).toEqual([]);
});
test("통합 백업: 반복 병합 중복 방지, 기존 식당 보존, 실패하면 변경 취소",async()=>{
  const {readBackup,restoreBackup}=await import("../src/lib/data/backup");
  const map=new Map<string,string>();
  const storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:(k:string)=>{map.delete(k);}};
  storage.setItem("lifehub:v1:people",JSON.stringify(mockPeople()));
  storage.setItem("lifehub:v1:restaurants",JSON.stringify(mockRestaurants()));
  const b=readBackup(storage);
  restoreBackup(b,"replace",storage);
  const changed={...b,people:[{...b.people[0],notes:[{id:"new",date:"2025-06-01",text:"새 만남"}]}],restaurants:[{...b.restaurants[0],review:"다른 평가"}],personTags:{tags:["추가 예시 태그"],sourceTags:[]}};
  expect(restoreBackup(changed,"merge",storage)).toMatchObject({peopleMerged:1,restaurantsSkipped:1});
  expect(restoreBackup(changed,"merge",storage)).toMatchObject({peopleAdded:0,restaurantsAdded:0});
  const result=readBackup(storage);
  expect(result.people[0].notes.filter(n=>n.text==="새 만남")).toHaveLength(1);
  expect(result.restaurants[0].review).toBe(b.restaurants[0].review);
  expect(result.personTags.tags).toContain("추가 예시 태그");
  const before=[...map];
  const failing={...storage,setItem:(k:string,v:string)=>{if(k==="lifehub:v1:restaurants")throw new Error("quota");storage.setItem(k,v);}};
  expect(()=>restoreBackup({...b,people:[],restaurants:[]},"replace",failing)).toThrow("기존 기록을 유지");
  expect([...map]).toEqual(before);
});
test("식당 이전 CSV: JSON 배열·2단계 위치·미평가·중복·식당만 교체",async()=>{
  const {exportRestaurantCsv,parseRestaurantCsv,restoreRestaurantCsv,readBackup,RESTAURANT_CSV_COLUMNS}=await import("../src/lib/data/backup");
  const row=["test-id","가상 식당","대전청사","서현관","한식",'["한식"]',"yes","visited","","메모","국수","","","","","상세",'["모임"]',"","2020-08-14","","예시","1","2026-01-02"];
  const csv=RESTAURANT_CSV_COLUMNS.join(",")+"\r\n"+row.map(v=>'"'+v.replace(/"/g,'""')+'"').join(",");
  const records=parseRestaurantCsv(csv,stamp);
  expect(records[0].details.businessCheckedOn).toBe("2026-01-02");
  expect(parseRestaurantCsv(exportRestaurantCsv(records),stamp)).toEqual(records);
  const legacy=csv.replace(",business_checked_on","").replace(',"2026-01-02"',"");
  const old=parseRestaurantCsv(legacy,stamp)[0];
  expect(old.details.informationDate).toBe("2020-08-14");
  expect(old.details.businessCheckedOn).toBeUndefined();
  expect(records[0]).toMatchObject({name:"가상 식당",area:"대전청사",subLocation:"서현관",rating:null,details:{tags:["모임"],featureNotes:"상세"}});
  const map=new Map<string,string>();
  const storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:(k:string)=>{map.delete(k);}};
  const before=readBackup(storage);
  expect(restoreRestaurantCsv(records,"merge",storage)).toEqual({added:1,skipped:0});
  expect(restoreRestaurantCsv(records,"merge",storage)).toEqual({added:0,skipped:1});
  restoreRestaurantCsv(records,"replace",storage);
  expect(readBackup(storage).restaurants).toEqual(records);
  expect(readBackup(storage).people).toEqual(before.people);
  expect(()=>parseRestaurantCsv("bad,header")).toThrow();
});


test("2단계 관계: 기존 태그와 조직명 변환, 다중 관계 필터, 대분류·태그 이동 및 삭제",async()=>{
  const {collectPersonTags,planTagChange,matchesRelationGroup,groupForTag,mergeTagCatalogs}=await import("../src/lib/person-tags");
  const p=migratePerson({...oldPerson,tags:["특허청","지식재산처","친구","직장동료","내 태그"]});
  expect(p.tags).toEqual(["지재처","친구","직장동료","내 태그"]);
  const catalog=collectPersonTags([p],{tags:["기존 사용 안 한 태그"],sourceTags:["계정"]});
  expect(groupForTag(catalog,"지재처")?.id).toBe("work");
  expect(groupForTag(catalog,"친구")?.id).toBe("personal");
  expect(groupForTag(catalog,"내 태그")?.id).toBe("other");
  expect(matchesRelationGroup(p,catalog,"work")).toBe(true);
  expect(matchesRelationGroup(p,catalog,"personal")).toBe(true);
  expect(matchesRelationGroup({...p,tags:[]},catalog,"other")).toBe(true);
  const withEtc = planTagChange([p], catalog, {action:"addGroup", kind:"tags", name:"기타"}).catalog;
  const etc = withEtc.relationGroups.find(group => group.name === "기타")!;
  expect(matchesRelationGroup({...p,tags:[]},withEtc,etc.id)).toBe(true);
  expect(matchesRelationGroup({...p,tags:[]},withEtc,"other")).toBe(false);
  expect(matchesRelationGroup(p,withEtc,"other")).toBe(true);
  expect(catalog.sourceTags).toContain("계정");
  const added=planTagChange([p],catalog,{action:"addGroup",kind:"tags",name:"새 대분류"});
  const group=added.catalog.relationGroups.find(g=>g.name==="새 대분류")!;
  expect(group).toBeTruthy();
  const moved=planTagChange(added.people,added.catalog,{action:"rename",kind:"tags",name:"친구",nextName:"친구",groupId:group.id});
  expect(groupForTag(moved.catalog,"친구")?.id).toBe(group.id);
  expect(moved.people[0]).toEqual(p);
  const renamed=planTagChange(moved.people,moved.catalog,{action:"renameGroup",kind:"tags",groupId:group.id,nextName:"새 이름"});
  expect(groupForTag(renamed.catalog,"친구")?.name).toBe("새 이름");
  const merged=mergeTagCatalogs([p],moved.catalog,catalog);
  expect(groupForTag(merged,"친구")?.id).toBe(group.id);
  const deleted=planTagChange(renamed.people,renamed.catalog,{action:"deleteGroup",kind:"tags",groupId:group.id});
  expect(groupForTag(deleted.catalog,"친구")?.id).toBe("other");
  expect(deleted.people[0]).toEqual(p);
  expect(()=>planTagChange([p],deleted.catalog,{action:"deleteGroup",kind:"tags",groupId:"other"})).toThrow();
});
test("개별 백업: 사람/식당만 파일에 포함하고 반대쪽 저장소를 바이트 단위로 보존",async()=>{
  const {readBackup,createScopedBackup,parseBackup,restoreBackup,availableScopes,exportRestaurantCsv,parseRestaurantCsv}=await import("../src/lib/data/backup");
  const map=new Map<string,string>();
  const storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:(k:string)=>{map.delete(k);}};
  const original=readBackup(storage);
  restoreBackup(original,"replace",storage);
  const people=createScopedBackup("people",storage);
  const restaurants=createScopedBackup("restaurants",storage);
  expect(availableScopes(people)).toEqual(["people"]);
  expect(availableScopes(restaurants)).toEqual(["restaurants"]);
  expect(people).not.toHaveProperty("restaurants");
  expect(restaurants).not.toHaveProperty("people");
  expect(restaurants).not.toHaveProperty("personTags");
  expect(parseBackup(JSON.stringify(people))).toEqual(people);
  expect(parseBackup(JSON.stringify(restaurants))).toEqual(restaurants);
  const previousRestaurants=map.get("lifehub:v1:restaurants");
  const changed={...original,people:[]};
  restoreBackup(changed,"replace",storage,"people");
  expect(readBackup(storage).people).toEqual([]);
  expect(map.get("lifehub:v1:restaurants")).toBe(previousRestaurants);
  restoreBackup(people,"replace",storage);
  expect(readBackup(storage).people).toEqual(original.people);
  const tags=map.get("lifehub:v1:person-tags"),persons=map.get("lifehub:v1:people");
  restoreBackup({...original,restaurants:[]},"replace",storage,"restaurants");
  expect(readBackup(storage).restaurants).toEqual([]);
  restoreBackup(restaurants,"replace",storage);
  expect(readBackup(storage).restaurants).toEqual(original.restaurants);
  expect(map.get("lifehub:v1:people")).toBe(persons);
  expect(map.get("lifehub:v1:person-tags")).toBe(tags);
  expect(()=>restoreBackup(restaurants,"replace",storage,"people")).toThrow();
  map.set("lifehub:v1:restaurants","bad json");
  expect(createScopedBackup("people",storage)).toEqual({...people,exportedAt:expect.any(String)});
  restoreBackup(restaurants,"replace",storage);
  const csv=exportRestaurantCsv(original.restaurants);
  expect(parseRestaurantCsv(csv,stamp)).toEqual(original.restaurants.map(r=>({...r,createdAt:stamp,updatedAt:stamp})));
});


test("전체 백업에서 필요한 항목만 선택하고 구버전 파일의 범위를 유지한다",()=>{
  const hub = {format:"lifehub-backup" as const,version:1 as const,exportedAt:stamp,
    people:[],restaurants:[],personTags:{tags:[],sourceTags:[]}};
  const file:Archive = {format:"lifehub-backup",version:3,exportedAt:stamp,hub,notes:[],schedules:[]};
  expect(available(parseArchive(JSON.stringify(hub)))).toEqual(["people","restaurants"]);
  for(const key of ["notes","schedules","people","restaurants"] as const){
    const selected=selectArchive(file,key);
    expect(available(parseArchive(JSON.stringify(selected)))).toEqual([key]);
  }
  expect(()=>parseArchive(JSON.stringify({...file,notes:[{}]}))).toThrow();
});

test("노트는 같은 ID의 상태 변경을 충돌로 구분하고 Google 일정은 현재 시간을 유지한다",()=>{
  const note = {id:crypto.randomUUID(),kind:"todo" as const,content:"갱신",due:"2027-01-01",
    pinned:true,done:false,tags:["행정"],version:1,createdAt:stamp,updatedAt:stamp};
  expect(compare([note],[{...note,version:2}],noteFields).duplicates).toBe(1);
  expect(compare([note],[{...note,done:true}],noteFields).conflicts).toHaveLength(1);
  const event = {...newSchedule("2025-01-01","기록"),google:true,id:"google:example",memo:"원본"};
  const current = {...event,title:"변경",start:"2025-01-02T10:00",end:"2025-01-02T11:00",memo:"현재",etag:"latest"};
  expect(restoredEvent(event,current)).toEqual({...current,memo:"원본"});
  expect(restoredEvent(event).removed).toBe(true);
});

test("만남 예정과 방문 집계는 종료 시각, 취소, 삭제를 반영한다",()=>{
  const person=mockPeople()[0];
  const event={...newSchedule("2026-01-01"),kind:"점심",people:[person.id,"other"],restaurantId:"place"};
  const solo={...event,id:"solo",people:[],kind:""};
  const events=[event,solo,{...event,id:"cancelled",cancelled:true},{...event,id:"removed",removed:true}];
  expect(personTimeline(person,events,event.start)).toEqual({past:[],upcoming:[event]});
  expect(timeline(events,event.start).past).toHaveLength(0);
  expect(personTimeline(person,events,event.end)).toEqual({past:[event],upcoming:[]});
  expect(timeline(events,event.end)).toEqual({past:[event,solo],upcoming:[]});
  expect(visitedWith(events,event.start,person.id).size).toBe(0);
  expect(visitedWith([...events,{...event,restaurantId:"future",end:"2026-02-01T13:00"},
    {...solo,restaurantId:"solo"},{...event,restaurantId:"cancelled",cancelled:true},
    {...event,restaurantId:"removed",removed:true}],event.end,person.id)).toEqual(new Set(["place"]));
  expect(restoredEvent(event).restaurantId).toBe("place");
});

test("카카오맵 검색은 주소를 우선하고 지역 별칭을 변환한다",()=>{
  const place=mockRestaurants()[0];
  const query=(area:string,subLocation="",address="")=>mapSearchQuery({...place,area,subLocation,details:{...place.details,address}});
  expect(query("대전청사","서현관 남쪽")).toBe(place.name+" 대전");
  expect(query("천안","불당동")).toBe(place.name+" 천안 불당동");
  expect(query("불당동")).toBe(place.name+" 천안 불당동");
  expect(query("천안")).toBe(place.name+" 천안");
  expect(query("우리 동네")).toBe(place.name);
  expect(query("대전청사","","대전 서구 한밭대로")).toBe(place.name+" 대전 서구 한밭대로");
});

test("방문 정렬은 종료된 일정만 집계하고 기록 없는 식당은 최근 등록순으로 뒤에 둔다",()=>{
  const [a,b,c,d]=mockRestaurants();
  c.createdAt="2024-01-01";
  d.createdAt="2025-01-01";
  const event={...newSchedule("2025-01-01"),restaurantId:a.id};
  const events=[event,{...event,id:"second"},{...newSchedule("2025-02-01"),restaurantId:b.id},
    {...event,restaurantId:c.id,cancelled:true},{...event,restaurantId:d.id,removed:true},
    {...newSchedule("2027-01-01"),restaurantId:c.id}];
  const stats=restaurantVisits(timeline(events,"2026-01-01T00:00").past);
  expect([a,b,c,d].sort((x,y)=>compareRestaurants(x,y,"recent",stats))).toEqual([b,a,d,c]);
  expect([a,b,c,d].sort((x,y)=>compareRestaurants(x,y,"frequency",stats))).toEqual([a,b,d,c]);
  expect([a,b,c,d].sort((x,y)=>compareRestaurants(x,y,"oldest",stats))).toEqual([a,b,d,c]);
});

import {birthdays,seoul,type Schedule} from "@/lib/schedule"
import {displayBirthday} from "@/lib/birthdays"
import {createHash} from "node:crypto"
import type {Person} from "@/types/entities"
import {isDeepStrictEqual} from "node:util"
import {db} from "@/lib/data/database"
import {decrypt,encrypt} from "@/lib/google-contacts"

export const account="ywoong7@gmail.com"
function tokenConfig(){
  const key=Buffer.from(process.env.GOOGLE_CONTACTS_KEY??"","base64")
  if(key.length!==32)throw Error("Calendar key")
  return {key,email:"calendar:"+account}
}
export function protectToken(token:string){
  return encrypt(tokenConfig(),token)
}

type Event = {
  extendedProperties?:{private?:{lifehubLunar?:string}},
  id:string,summary?:string,status:string,etag:string,
  start:{date?:string,dateTime?:string},end:{date?:string,dateTime?:string},
  organizer?:{self?:boolean},attendees?:{email:string,self?:boolean,responseStatus?:string}[],
  attendeesOmitted?:boolean,locked?:boolean,eventType?:string
}

function merge(item:Event,old?:Schedule):Schedule {
  if(item.status==="cancelled" && old)return {...old,removed:true}
  const allDay=!!item.start.date
  const guests=(item.attendees??[]).filter(a=>!a.self)
  return {
    id:"google:"+item.id,google:true,removed:false,allDay,
    etag:item.etag,readOnly:!item.organizer?.self||!!item.locked||!!item.attendeesOmitted||guests.length>0||item.eventType!=="default",
    guests:guests.filter(a=>a.responseStatus!=="declined"&&a.email).map(a=>a.email),
    title:item.summary || "제목 없는 일정",
    start:allDay?item.start.date+"T00:00":seoul(item.start.dateTime!),
    end:allDay?item.end.date+"T00:00":seoul(item.end.dateTime!),
    restaurantId:old?.restaurantId??null,
    cancelled:old?.cancelled??false,kind:old?.kind??"",people:old?.people??[],
    ...(old?.attendeeNames ? {attendeeNames:old.attendeeNames} : {}),
    memo:old?.memo??"",personal:old?.personal??{},version:old?.version??0
  }
}

export class CalendarAuthorizationRequired extends Error {}

async function calendar(encrypted:string){
  const refresh_token=decrypt(tokenConfig(),encrypted)
  const token=await fetch("https://oauth2.googleapis.com/token",{method:"POST",signal:AbortSignal.timeout(10000),body:new URLSearchParams({
    client_id:process.env.GOOGLE_CLIENT_ID!,client_secret:process.env.GOOGLE_CLIENT_SECRET!,
    refresh_token,grant_type:"refresh_token"
  })})
  if(!token.ok){
    if(token.status===400&&(await token.json()).error==="invalid_grant")throw new CalendarAuthorizationRequired()
    throw Error("Calendar token request failed")
  }
  const {access_token,scope}=await token.json()
  if(scope&&!scope.split(" ").includes("https://www.googleapis.com/auth/calendar.events.owned"))throw new CalendarAuthorizationRequired()
  const api="https://www.googleapis.com/calendar/v3/calendars/primary/events"
  return async (path:string,init:RequestInit={})=>{
    const response=await fetch(api+path,{...init,headers:{Authorization:"Bearer "+access_token,...init.headers},cache:"no-store",signal:AbortSignal.timeout(12000)})
    if(response.status===401)throw new CalendarAuthorizationRequired()
    return response
  }
}

export class CalendarConflict extends Error {}

export async function readGoogle(token:string,id:string){
  const request=await calendar(token)
  const response=await request("/"+encodeURIComponent(id.slice(7)))
  if(response.status===404||response.status===410)throw new CalendarConflict()
  if(!response.ok)throw Error()
  const item=await response.json()
  if(item.status==="cancelled")throw new CalendarConflict()
  return merge(item)
}

export async function writeGoogle(token:string,event:Schedule,action:"create"|"update"|"delete"){
  const request=await calendar(token)
  const id=event.id.slice(7)
  const path="/"+encodeURIComponent(id)
  const headers:Record<string,string>={"Content-Type":"application/json"}
  if(action!=="create"){
    if(!event.etag||event.readOnly)throw new CalendarConflict()
    headers["If-Match"]=event.etag
  }
  if(action==="delete"){
    const response=await request(path,{method:"DELETE",headers})
    if(response.status===412)throw new CalendarConflict()
    if(!response.ok&&response.status!==410)throw Error()
    return {...event,removed:true}
  }
  const body={
    summary:event.title,
    start:{dateTime:event.start+":00+09:00",timeZone:"Asia/Seoul"},
    end:{dateTime:event.end+":00+09:00",timeZone:"Asia/Seoul"}
  }
  const create=action==="create"
  let response=await request(create?"":path,{method:create?"POST":"PATCH",headers,body:JSON.stringify(create?{id,...body}:body)})
  // A retry after an interrupted insert must reuse the same Google event.
  if(create&&response.status===409)response=await request(path)
  if([404,409,410,412].includes(response.status))throw new CalendarConflict()
  if(!response.ok)throw Error()
  const result=merge(await response.json(),event)
  if(result.removed||result.title!==event.title||result.start!==event.start||result.end!==event.end)throw new CalendarConflict()
  return result
}

async function syncLunarBirthdays(request:Awaited<ReturnType<typeof calendar>>){
  const people=await db()`select id,name,birthday from people where birthday->>'calendar'='lunar'` as unknown as Person[]
  const year=Number(seoul().slice(0,4))
  const expected=new Map<string,{summary:string,start:{date:string},end:{date:string}}>()
  for(const y of [year,year+1]){
    for(let m=1;m<=12;m++){
      for(const [date,persons] of birthdays(people,y+"-"+String(m).padStart(2,"0"))){
        for(const person of persons){
          const key=createHash("sha256").update(person.id+":"+y).digest("hex")
          expected.set(key,{summary:person.name+" 생일 · "+displayBirthday(person.birthday!),
            start:{date},end:{date:new Date(Date.parse(date)+86400000).toISOString().slice(0,10)}})
        }
      }
    }
  }
  const query=new URLSearchParams({privateExtendedProperty:"lifehubBirthday=1",timeMin:year+"-01-01T00:00:00+09:00",
    timeMax:(year+2)+"-01-01T00:00:00+09:00",fields:"nextPageToken,items(id,etag,summary,start,end,extendedProperties)",maxResults:"2500"})
  const existing:Event[]=[]
  do{
    const response=await request("?"+query)
    if(!response.ok)throw Error("birthday list")
    const page=await response.json()
    existing.push(...(page.items??[]))
    if(!page.nextPageToken)break
    query.set("pageToken",page.nextPageToken)
  }while(true)
  for(const event of existing){
    const key=event.extendedProperties?.private?.lifehubLunar
    if(!key)continue
    const desired=expected.get(key)
    expected.delete(key)
    if(desired&&desired.summary===event.summary&&desired.start.date===event.start.date&&desired.end.date===event.end.date)continue
    const response=await request("/"+encodeURIComponent(event.id),{
      method:desired?"PATCH":"DELETE",headers:{"Content-Type":"application/json","If-Match":event.etag},
      body:desired?JSON.stringify(desired):undefined
    })
    if(!response.ok&&!(response.status===410&&!desired))throw Error("birthday update")
  }
  for(const [key,desired] of expected){
    const response=await request("",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({...desired,id:"lifehub"+key,extendedProperties:{private:{lifehubBirthday:"1",lifehubLunar:key}}})})
    if(!response.ok&&response.status!==409)throw Error("birthday create")
  }
}

export async function syncGoogle(refresh_token:string,month:string,stored:Schedule[],readOnly=false,to?:string){
  const get=await calendar(refresh_token)
  if(!readOnly)await syncLunarBirthdays(get)
  const [year,m]=month.split("-").map(Number)
  const query=new URLSearchParams({
    singleEvents:"true",timeZone:"Asia/Seoul",maxResults:"2500",
    // Include the adjacent days of weeks that cross a month boundary.
    timeMin:new Date(Date.UTC(year,m-1,1-6)).toISOString().slice(0,10)+"T00:00:00+09:00",
    timeMax:to?new Date(Date.parse(to)+86400000).toISOString().slice(0,10)+"T00:00:00+09:00":new Date(Date.UTC(year,m,7)).toISOString().slice(0,10)+"T00:00:00+09:00",
    fields:"nextPageToken,items(id,summary,status,start,end,etag,organizer(self),attendees(email,self,responseStatus),attendeesOmitted,locked,eventType,extendedProperties)"
  })
  const results=new Map<string,Schedule>()
  const saved=new Map(stored.map(e=>[e.id,e]))
  do{
    const response=await get("?"+query)
    if(!response.ok)throw Error()
    const page=await response.json()
    for(const item of page.items ?? []){
      if(item.status==="cancelled"||item.extendedProperties?.private?.lifehubLunar)continue
      const event=merge(item,saved.get("google:"+item.id))
      results.set(event.id,event)
    }
    if(!page.nextPageToken)break
    query.set("pageToken",page.nextPageToken)
  }while(true)
  for(const old of stored){
    if(!old.google || results.has(old.id))continue
    if(old.removed){results.set(old.id,old);continue}
    const response=await get("/"+encodeURIComponent(old.id.slice(7)))
    if(response.status===404 || response.status===410)results.set(old.id,{...old,removed:true})
    else if(response.ok)results.set(old.id,merge(await response.json(),old))
    else throw Error()
  }
  // PostgreSQL JSONB can reorder object keys without changing the event.
  const changed=stored.filter(e=>e.google && !isDeepStrictEqual(results.get(e.id),e))
  if(!readOnly&&changed.length)await db().begin(async sql=>{
    for(const old of changed){
      const event=results.get(old.id)!
      const {restaurantId,...payload}=event
      const update=await sql`update schedules set data=${JSON.stringify(payload)}::text::jsonb, version=version+1 where id=${old.id} and version=${old.version} returning version`
      if(!update.length)throw new CalendarConflict()
      event.version=update[0].version
    }
  })
  return [...stored.filter(e=>!e.google),...results.values()]
}

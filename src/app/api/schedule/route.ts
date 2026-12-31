import {authenticated,sameOrigin} from "@/lib/auth"
import {db} from "@/lib/data/database"
import {seoul,validSchedule,type Schedule} from "@/lib/schedule"
import {koreanHolidaysForMonth} from "@/lib/korean-holidays"
import {CalendarAuthorizationRequired,CalendarConflict,readGoogle,syncGoogle,writeGoogle} from "./google"

import { storedSchedule } from "@/lib/data/stored-schedule"

let ready:Promise<void>|undefined
async function prepare(){
  if(!ready)ready=db().begin(async sql=>{
    await sql`create table if not exists calendar_connection(singleton boolean primary key default true check(singleton),refresh_token text not null)`
    await sql`create table if not exists schedules(id text primary key,version integer not null default 1,data jsonb not null)`
  }).catch(error=>{ready=undefined;throw error})
  await ready
}

export async function GET(req:Request){
  if(!await authenticated())return new Response(null,{status:401})
  const month=new URL(req.url).searchParams.get("month")||seoul().slice(0,7)
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return new Response(null,{status:400})
  await prepare()
  const [connection]=await db()`select refresh_token from calendar_connection`
  let events:Schedule[]=[]
  let error=false
  let authorizationRequired=false
  for(let attempt=0;attempt<2;attempt++){
    const rows=await db()`select data,version,restaurant_id from schedules`
    events=rows.map(row=>storedSchedule({data:row.data,version:row.version,restaurant_id:row.restaurant_id}))
    if(!connection)break
    try{
      events=await syncGoogle(connection.refresh_token,month,events)
      break
    }catch(cause){
      authorizationRequired=cause instanceof CalendarAuthorizationRequired
      if(authorizationRequired||attempt===1){error=true;break}
      // Another sync can finish first. Retry against the latest saved versions.
      if(!(cause instanceof CalendarConflict))await new Promise(resolve=>setTimeout(resolve,600))
    }
  }
  const restaurants=await db()`select id,name,area,sub_location as "subLocation" from restaurants order by name`
  const holidays = koreanHolidaysForMonth(month)
  return Response.json({events,restaurants,holidays,error,authorizationRequired,connected:!!connection,configured:!!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI && process.env.GOOGLE_CONTACTS_KEY)},{headers:{"Cache-Control":"private, no-store"}})
}

export async function PUT(req:Request){
  if(!await authenticated())return new Response(null,{status:401})
  if(!sameOrigin(req))return new Response(null,{status:403})
  await prepare()
  const input:Schedule=await req.json()
  const {title,start,end,allDay,cancelled,kind,people,memo,personal,version,id}=input
  if(!validSchedule(input))return new Response(null,{status:400})
  const deleting=input.removed===true
  const google=id.startsWith("google:")
  try{
    await db().begin(async sql=>{
      const [row]=await sql`select data,version,restaurant_id from schedules where id=${id} for update`
      if((row?.version??0)!==version)throw new CalendarConflict()
      const previous=row?storedSchedule({data:row.data,version:row.version,restaurant_id:row.restaurant_id}):undefined
      const restaurantId=input.restaurantId===undefined ? previous?.restaurantId??null : input.restaurantId
      if(restaurantId){
        const [place]=await sql`select id from restaurants where id=${restaurantId} for key share`
        if(!place)throw new CalendarConflict()
      }
      const [connection]=await sql`select refresh_token from calendar_connection`
      const publish=!!connection&&!google&&!deleting&&!previous?.removed
      const target=publish?"google:lifehub"+id.replaceAll("-",""):id
      let event:Schedule={id:target,title:title.trim(),start,end,allDay,cancelled,kind,people,memo,personal,
        attendeeNames:input.attendeeNames,google:google||publish,removed:deleting||!!previous?.removed,version}
      if(google){
        if(!connection||typeof input.etag!=="string"||!input.etag)throw new CalendarConflict()
        const old=previous??await readGoogle(connection.refresh_token,id)
        if(!old||old.etag!==input.etag||old.allDay!==allDay)throw new CalendarConflict()
        event={...event,etag:old.etag,guests:old.guests,readOnly:old.readOnly}
        const changed=old.title!==event.title||old.start!==start||old.end!==end
        if(!old.removed&&(deleting||changed)){
          if(old.readOnly||old.allDay&&changed)throw new CalendarConflict()
          if(previous){
            const current=await readGoogle(connection.refresh_token,id)
            if(current.etag!==old.etag||current.readOnly)throw new CalendarConflict()
          }
          event=await writeGoogle(connection.refresh_token,event,deleting?"delete":"update")
        }
      }else if(publish){
        event=await writeGoogle(connection.refresh_token,event,"create")
      }
      const {restaurantId:_, ...payload}=event
      const data=JSON.stringify(payload)
      if(row){
        await sql`update schedules set id=${target},restaurant_id=${restaurantId},data=${data}::text::jsonb,version=version+1 where id=${id}`
      }else{
        await sql`insert into schedules(id,restaurant_id,data) values(${target},${restaurantId},${data}::text::jsonb)`
      }
    })
    return new Response(null,{status:204})
  }catch(error){
    return new Response(null,{status:error instanceof CalendarConflict?409:503})
  }
}

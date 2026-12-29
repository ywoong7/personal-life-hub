import {authenticated,sameOrigin} from "@/lib/auth"
import {db} from "@/lib/data/database"
import {kinds,seoul,type Schedule} from "@/lib/schedule"
import {koreanHolidaysForMonth} from "@/lib/korean-holidays"
import {CalendarAuthorizationRequired,CalendarConflict,readGoogle,syncGoogle,writeGoogle} from "./google"

let ready:Promise<void>|undefined
// Earlier writes stored a JSON string inside JSONB. Preserve the original data and version.
function storedSchedule(row:{data:unknown,version:number}):Schedule{
  const data=typeof row.data==="string"?JSON.parse(row.data):row.data
  if(typeof data?.start!=="string"||typeof data?.end!=="string")throw Error("Invalid schedule")
  return {...data,version:row.version}
}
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
    const rows=await db()`select data,version from schedules`
    events=rows.map(row=>storedSchedule({data:row.data,version:row.version}))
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
  const holidays = koreanHolidaysForMonth(month)
  return Response.json({events,holidays,error,authorizationRequired,connected:!!connection,configured:!!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI && process.env.GOOGLE_CONTACTS_KEY)},{headers:{"Cache-Control":"private, no-store"}})
}

export async function PUT(req:Request){
  if(!await authenticated())return new Response(null,{status:401})
  if(!sameOrigin(req))return new Response(null,{status:403})
  await prepare()
  const input:Schedule=await req.json()
  const {title,start,end,allDay,cancelled,kind,people,memo,personal,version,id}=input
  const validDate=(date:string)=>typeof date==="string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(date) && Number.isFinite(Date.parse(date+"Z")) && new Date(date+"Z").toISOString().slice(0,16)===date
  if(typeof id!=="string" || !/^(google:[a-zA-Z0-9_-]+|[a-f0-9-]{36})$/.test(id) ||
    !Number.isInteger(version) || version<0 || typeof title!=="string" || !title.trim() ||
    !validDate(start) || !validDate(end) || start>=end || typeof allDay!=="boolean" ||
    typeof cancelled!=="boolean" || (kind!==""&&!kinds.includes(kind)) ||
    !Array.isArray(people) || !people.every(p=>typeof p==="string") ||
    typeof memo!=="string" || !personal || Array.isArray(personal) || typeof personal!=="object" ||
    !Object.values(personal).every(v=>typeof v==="string"))return new Response(null,{status:400})
  const deleting=input.removed===true
  const google=id.startsWith("google:")
  try{
    await db().begin(async sql=>{
      const [row]=await sql`select data,version from schedules where id=${id} for update`
      if((row?.version??0)!==version)throw new CalendarConflict()
      const previous=row?storedSchedule({data:row.data,version:row.version}):undefined
      const [connection]=await sql`select refresh_token from calendar_connection`
      const publish=!!connection&&!google&&!deleting&&!previous?.removed
      const target=publish?"google:lifehub"+id.replaceAll("-",""):id
      let event:Schedule={id:target,title:title.trim(),start,end,allDay,cancelled,kind,people,memo,personal,
        google:google||publish,removed:deleting||!!previous?.removed,version}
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
      const data=JSON.stringify(event)
      if(row){
        await sql`update schedules set id=${target},data=${data}::text::jsonb,version=version+1 where id=${id}`
      }else{
        await sql`insert into schedules(id,data) values(${target},${data}::text::jsonb)`
      }
    })
    return new Response(null,{status:204})
  }catch(error){
    return new Response(null,{status:error instanceof CalendarConflict?409:503})
  }
}

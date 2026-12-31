import type {Person} from "@/types/entities"

export const kinds = ["점심","저녁","회의","아침","커피","기타"]
export type Schedule = {
  id:string
  restaurantId?:string|null
  title:string
  start:string
  end:string
  allDay:boolean
  google:boolean
  removed:boolean
  cancelled:boolean
  kind:string
  people:string[]
  memo:string
  personal:Record<string,string>
  version:number
  etag?:string
  readOnly?:boolean
  guests?:string[]
  attendeeNames?:Record<string,string>
}

function date(value: string) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value+"Z")) && new Date(value+"Z").toISOString().slice(0,16) === value;
}

export function dictionary(value: unknown) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.entries(value).every(([key, text]) => !!key && typeof text === "string");
}

export function validSchedule(event: Schedule) {
  return event && typeof event.id === "string" &&
    /^(google:[a-zA-Z0-9_-]+|[a-f0-9-]{36})$/.test(event.id) &&
    event.google === event.id.startsWith("google:") &&
    Number.isSafeInteger(event.version) && event.version >= 0 &&
    (event.restaurantId == null || typeof event.restaurantId === 'string' && !!event.restaurantId.trim()) &&
    typeof event.title === "string" && !!event.title.trim() &&
    date(event.start) && date(event.end) && event.start < event.end &&
    [event.allDay, event.removed, event.cancelled].every(v => typeof v === "boolean") &&
    (event.kind === "" || kinds.includes(event.kind)) &&
    Array.isArray(event.people) && event.people.every(id => typeof id === "string" && !!id) &&
    typeof event.memo === "string" && dictionary(event.personal) &&
    (event.attendeeNames === undefined || dictionary(event.attendeeNames));
}

export function newSchedule(date: string, content = ""): Schedule {
  return {
    id: crypto.randomUUID(), restaurantId:null, title: content.split("\n")[0].slice(0, 200),
    start: date + "T12:00", end: date + "T13:00", allDay: false,
    google: false, removed: false, cancelled: false, kind: "", people: [],
    memo: content, personal: {}, version: 0,
  };
}

export function suggestedPeople(event:Schedule,people:Person[]){
  const emails=new Set(event.guests?.map(email=>email.trim().toLowerCase()))
  return people.filter(p=>p.emails.some(email=>emails.has(email.trim().toLowerCase())))
}

export function seoul(time:number|string = Date.now()){
  return new Date(new Date(time).getTime()+32400000).toISOString().slice(0,16)
}

export function moveStart(event:Pick<Schedule,"start"|"end">,start:string){
  const duration=Date.parse(event.end+"Z")-Date.parse(event.start+"Z")
  const nextEnd=Date.parse(start+"Z")+duration
  if(!Number.isFinite(nextEnd)||duration<=0)return {start}
  return {start,end:new Date(nextEnd).toISOString().slice(0,16)}
}

export type ScheduleRestaurant = {id:string; name:string; area:string; subLocation:string}

export function restaurantLabel(place:ScheduleRestaurant){
  const location = [place.area,place.subLocation].filter(Boolean).join(" · ")
  return location ? place.name+" ("+location+")" : place.name
}

export function timeline(events:Schedule[], now:string){
  const active = events.filter(e=>!e.cancelled && !e.removed)
  return {
    upcoming:active.filter(e=>e.end>now).sort((a,b)=>a.start.localeCompare(b.start)),
    past:active.filter(e=>e.end<=now).sort((a,b)=>b.start.localeCompare(a.start))
  }
}

export function visitedWith(events:Schedule[], now:string, personId:string){
  const ids=new Set<string>()
  for(const event of timeline(events,now).past){
    if(event.restaurantId && event.people.includes(personId))ids.add(event.restaurantId)
  }
  return ids
}

export function personTimeline(person:Person, events:Schedule[], now:string){
  return timeline(events.filter(e=>e.kind && e.people.includes(person.id)),now)
}

export function history(person:Person, events:Schedule[], now:string){
  return personTimeline(person,events,now).past
}

export function birthdays(people:Person[], month:string){
  const dates = new Map<string,Person[]>()
  const lunar = new Intl.DateTimeFormat("en-u-ca-dangi",{month:"numeric",day:"numeric",timeZone:"UTC"})
  const [year,m]=month.split("-").map(Number)
  for(let day=1;day<=new Date(Date.UTC(year,m,0)).getUTCDate();day++){
    const date=new Date(Date.UTC(year,m-1,day))
    const parts=lunar.formatToParts(date)
    const lm=parts.find(p=>p.type==="month")?.value ?? ""
    const ld=Number(parts.find(p=>p.type==="day")?.value)
    const matches=people.filter(({birthday:b})=>{
      if(!b || (b.year && b.year>year))return false
      return b.calendar==="solar" ? b.month===m && b.day===day :
        b.month===parseInt(lm) && b.day===ld && b.leapMonth===lm.endsWith("bis")
    })
    if(matches.length)dates.set(date.toISOString().slice(0,10),matches)
  }
  return dates
}

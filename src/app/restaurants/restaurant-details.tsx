import Link from "next/link";
import {timeline,type Schedule} from "@/lib/schedule";
import type { Restaurant } from "@/types/entities";

export function RestaurantExtra({ restaurant }: {restaurant:Restaurant}) {
  const d=restaurant.details;
  const verification=d.businessVerification.trim();
  const items=[
    ["주소",d.address],["전화번호",d.phone],["가격",d.priceInfo],["추천인",d.recommendedBy],
    ["특징 메모",d.featureNotes],["태그",d.tags.join(", ")],["지도 링크",d.mapLink],
    ["최근 영업 확인일",d.businessCheckedOn],
    ["영업 확인",verification && verification!=="미확인" ? verification : d.businessCheckedOn ? "" : "미확인"],
  ].filter(([,value])=>!!value);
  if(!items.length)return null;
  return <details className="mt-2 rounded-lg border border-line bg-canvas p-2.5 text-xs">
    <summary className="cursor-pointer font-semibold text-brand-700">상세 정보</summary>
    <dl className="mt-2 space-y-2">{items.map(([key,value])=><div key={key} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2"><dt className="font-semibold text-muted">{key}</dt><dd className="min-w-0 whitespace-pre-wrap break-words text-ink">{value}</dd></div>)}</dl>
  </details>;
}

export function VisitTimeline({events,now,names,open}:{
  events:Schedule[]; now:string; names:Map<string,string>; open:boolean
}){
  const {past,upcoming}=timeline(events,now);
  return <details open={open} className="mt-3 space-y-2 text-sm">
    <summary className="cursor-pointer py-2 font-semibold text-brand-700">
      방문·만남 이력 <span className="rounded-full bg-brand-50 px-2 py-1 text-xs">방문 일정 {past.length}건</span>
      {upcoming.length>0&&<span className="ml-2 text-xs">방문 예정 {upcoming.length}건</span>}
    </summary>
    {([["방문 예정",upcoming],["지난 방문",past]] as const).map(([label,entries])=>entries.length>0&&
      <section key={label} className="space-y-2">
        <h3 className="font-semibold">{label}</h3>
        {entries.map(e=><div key={e.id} className="rounded-xl bg-canvas p-3">
          <strong className="break-words">{e.start.slice(0,10)} {e.allDay?"종일":e.start.slice(11)} · {e.kind||e.title}</strong>
          <div className="flex flex-wrap gap-x-3">
            {!e.people.length&&<span className="text-muted">함께한 사람 없음</span>}
            {Array.from(new Set(e.people)).map(id=>names.has(id)?
              <Link key={id} className="py-2 text-brand-700 underline" href={"/people?person="+encodeURIComponent(id)}>{names.get(id)}</Link>:
              <span key={id}>{e.attendeeNames?.[id]??"연결되지 않은 사람"}</span>)}
          </div>
          {e.memo&&<p className="line-clamp-2 whitespace-pre-wrap break-words">{e.memo}</p>}
        </div>)}
      </section>)}
    {!past.length&&!upcoming.length&&<p className="text-muted">연결된 일정이 없습니다.</p>}
  </details>;
}

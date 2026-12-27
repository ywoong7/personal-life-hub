import type { Restaurant } from "@/types/entities";

export function RestaurantExtra({ restaurant }: {restaurant:Restaurant}) {
  const d=restaurant.details;
  const items=[
    ["주소",d.address],["전화번호",d.phone],["가격",d.priceInfo],["추천인",d.recommendedBy],
    ["특징 메모",d.featureNotes],["태그",d.tags.join(", ")],["지도 링크",d.mapLink],
    ["정보 기준일",d.informationDate],["영업 확인",d.businessVerification],["자료 구분",d.sourceLabel],
    ["원본 번호",d.sourceRowId],
  ].filter(([,value])=>!!value);
  if(!items.length)return null;
  return <details className="mt-2 rounded-lg border border-line bg-canvas p-2.5 text-xs">
    <summary className="cursor-pointer font-semibold text-brand-700">상세 정보</summary>
    <dl className="mt-2 space-y-2">{items.map(([key,value])=><div key={key} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2"><dt className="font-semibold text-muted">{key}</dt><dd className="min-w-0 whitespace-pre-wrap break-words text-ink">{value}</dd></div>)}</dl>
  </details>;
}

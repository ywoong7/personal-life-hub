"use client";
import { useState, type FormEvent } from "react";
import {localDate} from "@/lib/dates";
import {FeatureButtons} from "./feature-buttons";
import {food} from "@/lib/data";
import { Star } from "lucide-react";
import type { Rating, Restaurant, RestaurantInput, CuisineCategory, RoomAvailability, RestaurantDetails } from "@/types/entities";
import { Modal } from "@/components/dialog";
import { FormFooter, splitTags } from "@/components/form-fields";
import { mapAddress, ROOM_OPTIONS, VISIT_OPTIONS, emptyRestaurantDetails } from "@/lib/restaurants";

export function RestaurantForm({ places,restaurant, hasVisit, onClose, onSave }: { places:Restaurant[]; hasVisit: boolean;restaurant: Restaurant | null; onClose: () => void; onSave: (input: RestaurantInput, id?: string) => Promise<void> }) {
  const {categories:CUISINE_CATEGORIES,areas:QUICK_AREAS,cuisines:choices}=food();
  const [name, setName] = useState(restaurant?.name ?? "");
  const [area, setArea] = useState(restaurant?.area ?? "");
  const [subLocation, setSubLocation] = useState(restaurant?.subLocation ?? "");
  const locations=[...new Set(places.filter(p=>p.area.trim()===area.trim()).map(p=>p.subLocation.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ko"));
  const [cuisineCategory,setCuisineCategory]=useState<CuisineCategory>(restaurant?.cuisineCategory??CUISINE_CATEGORIES[0]);
  const [cuisines, setCuisines] = useState(restaurant?.cuisines.filter(c=>c!==restaurant.cuisineCategory).join(", ") ?? "");
  const [roomAvailability,setRoomAvailability]=useState<RoomAvailability>(restaurant?.roomAvailability??"unknown");
  const [details,setDetails]=useState<RestaurantDetails>(restaurant?.details??emptyRestaurantDetails());
  const [detailTags,setDetailTags]=useState(details.tags.join(", "));
  function changeDetail(key:Exclude<keyof RestaurantDetails,"tags">,value:string) {setDetails(old=>({...old,[key]:value}));}
  const [status, setStatus] = useState<RestaurantInput["status"]>(restaurant?.status ?? "visited");
  const [rating, setRating] = useState<Rating | null>(restaurant?.rating ?? null);
  const [review, setReview] = useState(restaurant?.review ?? "");
  const [recommendedMenu, setRecommendedMenu] = useState(restaurant?.recommendedMenu ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const tags = [...new Set([cuisineCategory,...splitTags(cuisines)])];
    if (!name.trim() || !area.trim() ) { setError("식당 이름과 지역을 입력해 주세요."); return; }
    if(details.mapLink.trim()&&!mapAddress(details.mapLink)){setError("지도 링크에 http:// 또는 https://로 시작하는 주소를 입력해 주세요.");return;}
    setBusy(true); setError("");
    try { await onSave({ name: name.trim(), area: area.trim(), subLocation: subLocation.trim(), cuisineCategory, cuisines: tags, roomAvailability, status, rating: hasVisit || status === "visited" ? rating : null, review: review.trim(), recommendedMenu: recommendedMenu.trim(), details: {...details,mapLink:details.mapLink.trim(),tags:splitTags(detailTags)} }, restaurant?.id); onClose(); }
    catch { setError("저장하지 못했습니다. DB 연결을 확인한 후 다시 시도해 주세요."); setBusy(false); }
  }
  return <Modal title={restaurant ? "식당 수정" : "새 식당 등록"} onClose={onClose} busy={busy}>
    <form className="space-y-4" onSubmit={submit}>
      <div><label className="label" htmlFor="restaurant-name">식당 이름 *</label><input id="restaurant-name" autoFocus required maxLength={100} className="field" value={name} onChange={e => setName(e.target.value)} placeholder="식당 이름"/></div>
      <div className="space-y-2">
        <label className="label" htmlFor="restaurant-area">지역 (area) *</label>
        <div className="flex flex-wrap gap-1.5">{QUICK_AREAS.map(value => <button key={value} type="button" aria-pressed={area === value} onClick={()=>{if(area!==value&&!restaurant)setSubLocation("");setArea(value)}} className={`min-h-10 rounded-lg px-3 text-xs font-semibold ${area === value ? "bg-brand-100 text-brand-700" : "bg-canvas text-muted"}`}>{value}</button>)}</div>
        <input id="restaurant-area" required maxLength={180} className="field" value={area} onChange={e => {setArea(e.target.value);if(!restaurant)setSubLocation("")}} placeholder="예: 대전청사, 천안"/>
      </div>
      <div><label className="label" htmlFor="restaurant-subLocation">세부 위치 (subLocation) · 선택</label><input id="restaurant-subLocation" maxLength={180} className="field" value={subLocation} onChange={e => setSubLocation(e.target.value)} placeholder="예: 서현관, 불당동"/>{locations.length>0&&<div className="mt-2 flex flex-wrap gap-1.5">{locations.map(v=><button key={v} type="button" aria-pressed={v===subLocation} className="rounded-lg bg-canvas px-3 py-2 text-sm aria-pressed:bg-action aria-pressed:text-white" onClick={()=>setSubLocation(v)}>{v}</button>)}</div>}</div>
      <fieldset><legend className="label">음식 종류 *</legend>
        <div className="flex flex-wrap gap-2">{CUISINE_CATEGORIES.map(category=><label key={category} className={`flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold ${cuisineCategory===category?"border-brand-600 bg-brand-50 text-brand-700":"border-line text-muted"}`}><input type="radio" name="cuisine-category" className="accent-brand-700" checked={cuisineCategory===category} onChange={()=>setCuisineCategory(category)}/>{category}</label>)}</div>
      </fieldset>
      <div><label className="label" htmlFor="restaurant-cuisine">음식 종류 태그 · 세부 (선택)</label><input id="restaurant-cuisine" maxLength={160} className="field" value={cuisines} onChange={e=>setCuisines(e.target.value)} placeholder="고기, 카페, 디저트 등"/><div className="mt-2 flex flex-wrap gap-2">{choices.map(t=><button type="button" key={t} className="tag" onClick={()=>setCuisines([...new Set([...splitTags(cuisines),t])].join(", "))}>{t}</button>)}</div></div>
      <fieldset><legend className="label">룸(별도 방) 구비 여부</legend><div className="grid grid-cols-3 gap-2">
        {ROOM_OPTIONS.map(option=><label key={option.value} className={`flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold ${roomAvailability===option.value?"border-brand-600 bg-brand-50 text-brand-700":"border-line text-muted"}`}><input type="radio" name="room-availability" className="accent-brand-700" value={option.value} checked={roomAvailability===option.value} onChange={()=>setRoomAvailability(option.value)}/>{option.label}</label>)}
      </div></fieldset>
      <details className="rounded-xl border border-line p-3">
        <summary className="cursor-pointer text-sm font-semibold">특징{detailTags.trim()&&" · "+detailTags}</summary>
        <div className="mt-3 space-y-2">
          <FeatureButtons selected={splitTags(detailTags)} onChange={tags=>setDetailTags(tags.join(", "))}/>
          <label className="label" htmlFor="detail-tags">태그 직접 입력</label>
          <input id="detail-tags" className="field" value={detailTags} onChange={e=>setDetailTags(e.target.value)}
            placeholder="쉼표로 구분해 주세요"/>
        </div>
      </details>
      {hasVisit ? <div>
        <p className="label">방문 여부</p>
        <p className="text-sm font-semibold text-brand-700">가본 곳 · 종료된 일정 기준</p>
      </div> : <fieldset><legend className="label">방문 여부</legend><div className="grid grid-cols-3 gap-2">
        {VISIT_OPTIONS.map(option => <label key={option.value} className={`flex min-h-12 cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold ${status === option.value ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line text-muted"}`}><input type="radio" name="visit-status" className="accent-brand-700" value={option.value} checked={status === option.value} onChange={() => setStatus(option.value)}/>{option.label}</label>)}
      </div></fieldset>}
      {(hasVisit || status === "visited") && <fieldset><legend className="label">별점</legend><div className="flex flex-wrap items-center gap-1">
        {([1,2,3,4,5] as Rating[]).map(n => <button key={n} className="grid h-11 w-11 place-items-center rounded-lg hover:bg-amber-50 dark:hover:bg-amber-950" type="button" aria-label={`별점 ${n}점`} aria-pressed={rating === n} onClick={() => setRating(n)}><Star size={28} fill={rating && n <= rating ? "currentColor" : "none"} className={rating && n <= rating ? "text-amber-500 dark:text-amber-400" : "text-gray-300 dark:text-gray-500"}/></button>)}
        <button type="button" className="min-h-11 px-2 text-xs font-semibold text-muted hover:underline" onClick={() => setRating(null)}>미평가</button>
      </div></fieldset>}
      <div><label className="label" htmlFor="restaurant-review">한줄평 · 메모</label><textarea id="restaurant-review" maxLength={1000} rows={2} className="field resize-y" value={review} onChange={e => setReview(e.target.value)} placeholder="분위기, 맛, 가보고 싶은 이유"/></div>
      <div><label className="label" htmlFor="restaurant-menu">추천 메뉴</label><input id="restaurant-menu" maxLength={200} className="field" value={recommendedMenu} onChange={e => setRecommendedMenu(e.target.value)} placeholder="추천 메뉴 또는 주문할 메뉴"/></div>
      <div>
        <label className="label" htmlFor="detail-mapLink">지도 링크 (선택)</label>
        <input id="detail-mapLink" className="field" placeholder="카카오맵 또는 네이버지도 공유 링크" value={details.mapLink} onChange={e=>changeDetail("mapLink",e.target.value)}/>
      </div>
      <details className="rounded-xl border border-line p-3">
        <summary className="cursor-pointer text-sm font-semibold">상세 정보</summary>
        <div className="mt-3 space-y-3">
          {([{key:"address",label:"주소"},{key:"phone",label:"전화번호"},{key:"priceInfo",label:"가격 정보"},{key:"recommendedBy",label:"추천인"}] as const).map(field=><div key={field.key}><label className="label" htmlFor={`detail-${field.key}`}>{field.label}</label><input id={`detail-${field.key}`} className="field" value={details[field.key]} onChange={e=>changeDetail(field.key,e.target.value)}/></div>)}
          <div><label className="label" htmlFor="detail-features">특징 메모</label><textarea id="detail-features" rows={3} className="field resize-y" value={details.featureNotes} onChange={e=>changeDetail("featureNotes",e.target.value)}/></div>
          <div>
            <label className="label" htmlFor="detail-businessVerification">영업 확인</label>
            <input id="detail-businessVerification" className="field" value={details.businessVerification==="미확인"?"":details.businessVerification}
              placeholder="미확인" onChange={e=>changeDetail("businessVerification",e.target.value)}/>
          </div>
          <div>
            <label className="label" htmlFor="detail-businessCheckedOn">최근 영업 확인일 (선택)</label>
            <input id="detail-businessCheckedOn" type="date" className="field" max={localDate()}
              value={details.businessCheckedOn??""} onChange={e=>changeDetail("businessCheckedOn",e.target.value)}/>
          </div>
        </div>
      </details>
      <FormFooter busy={busy} error={error} onClose={onClose}/>
    </form>
  </Modal>;
}

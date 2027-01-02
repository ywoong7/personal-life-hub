"use client";
import { useEffect, useMemo, useState } from "react";
import { UserRoundSearch, X, Bookmark, CheckCircle2, MapPin, Utensils, Soup, Coffee, ChefHat, Pizza, DoorOpen, LayoutGrid, List } from "lucide-react";
import type { Restaurant } from "@/types/entities";
import {FeatureButtons} from "./feature-buttons";
import { repositories,features } from "@/lib/data";
import { useCollection } from "@/lib/use-collection";
import { EmptyState, ErrorState, LoadingCards, PageHeader, SearchBox, StatTiles } from "@/components/page-ui";
import { RecordActions } from "@/components/record-actions";
import { ConfirmDelete } from "@/components/dialog";
import { Stars } from "@/components/rating";
import { RestaurantForm } from "./restaurant-form";
import {MapActions} from "@/components/map-actions";
import {Editor} from "../schedule/editor";
import {newSchedule,timeline,visitedWith,type Schedule} from "@/lib/schedule";
import {useSchedule} from "@/lib/use-schedule";
import {VisitTimeline, RestaurantExtra } from "./restaurant-details";
import { displayLocation, displayVisitStatus, ROOM_OPTIONS, VISIT_OPTIONS, roomLabel, visitLabel, compareRestaurants, restaurantVisits, type RestaurantSort } from "@/lib/restaurants";

function VisitBadge({restaurant:r}:{restaurant:Restaurant}) {
  return <span className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${r.status==="visited"?"bg-brand-50 text-brand-700":r.status==="planned"?"bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-200":"bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-200"}`}>{visitLabel(r.status)}</span>;
}
function RoomBadge({restaurant:r}:{restaurant:Restaurant}) {
  return <span className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold ${r.roomAvailability==="yes"?"bg-brand-50 text-brand-700":r.roomAvailability==="no"?"bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-200":"bg-[#EDF1EF] text-[#46564E] dark:bg-[#2C3531] dark:text-[#C0CBC5]"}`}><DoorOpen size={14}/>룸 {roomLabel(r.roomAvailability)}</span>;
}
function CuisineTags({restaurant:r}:{restaurant:Restaurant}) {
  return <div className="flex flex-wrap items-center gap-1.5"><span className="tag">{r.cuisineCategory}</span>{r.cuisines.filter(c=>c!==r.cuisineCategory).map(c=><span key={c} className="rounded-md bg-canvas px-2 py-1 text-xs font-semibold text-muted">{c}</span>)}</div>;
}
function CardFeatures({tags,selectedTags}:{tags:string[];selectedTags:string[]}){
  const [expanded,setExpanded]=useState(false);
  const ordered=[...new Set([...selectedTags.filter(tag=>tags.includes(tag)),...tags])];
  const remaining=ordered.length-2;
  return <>
    {(expanded?ordered:ordered.slice(0,2)).map(tag=>
      <span key={tag} className="max-w-full break-words rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs text-slate-700 dark:text-slate-200">{tag}</span>)}
    {remaining>0&&<button type="button" aria-expanded={expanded}
      aria-label={expanded?"특징 태그 접기":"특징 태그 "+remaining+"개 더 보기"}
      className="min-h-9 rounded-md px-2 text-xs font-semibold text-brand-700 hover:bg-brand-50"
      onClick={()=>setExpanded(!expanded)}>{expanded?"접기":"+"+remaining}</button>}
  </>;
}

type Visits = (restaurant:Restaurant)=>React.ReactNode;
function RestaurantCard({ selectedTags, visits, restaurant, onEdit, onDelete }: { selectedTags:string[]; visits:Visits; restaurant: Restaurant; onEdit: () => void; onDelete: () => void }) {
  const Icon = restaurant.cuisines.some(c => ["카페","디저트","브런치"].includes(c)) ? Coffee : restaurant.cuisineCategory==="일식" ? Soup : restaurant.cuisineCategory==="양식" ? Pizza : Utensils;
  return <article id={"restaurant-"+restaurant.id} className="scroll-mt-24 card-panel flex min-w-0 flex-col p-5 transition-shadow hover:shadow-md">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 flex-1 basis-32 items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#f5eadc] text-[#8a5b30] dark:bg-brand-50 dark:text-brand-700"><Icon size={22} strokeWidth={1.85}/></span>
        <div className="min-w-0"><h2 className="break-words text-lg font-bold tracking-tight">{restaurant.name}</h2><p className="mt-1.5 flex items-start gap-1 text-sm text-muted"><MapPin size={15} className="mt-0.5 shrink-0"/><span className="break-words">{displayLocation(restaurant) || "위치 미등록"}</span></p></div>
      </div>
      <div className="flex max-w-full flex-wrap items-center justify-end gap-1">
        <VisitBadge restaurant={restaurant}/>
        <MapActions restaurant={restaurant}/>
      </div>
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <CuisineTags restaurant={restaurant}/>
      <RoomBadge restaurant={restaurant}/>
      <CardFeatures tags={restaurant.details.tags} selectedTags={selectedTags}/>
    </div>
    <div className="mt-3"><Stars rating={restaurant.rating}/></div>
    {restaurant.review&&<p className="mt-4 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">{restaurant.review}</p>}
    {restaurant.details.featureNotes&&<p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">{restaurant.details.featureNotes}</p>}
    <div className="mt-3 flex items-start gap-2 text-sm text-muted"><ChefHat size={17} className="mt-0.5 shrink-0"/><span className="min-w-0 break-words"><span className="font-semibold text-ink">추천 메뉴 </span>{restaurant.recommendedMenu || "미등록"}</span></div>
    {restaurant.details.priceInfo&&<p className="mt-2 break-words text-sm text-muted"><span className="font-semibold text-ink">가격 </span>{restaurant.details.priceInfo}</p>}
    <RestaurantExtra restaurant={restaurant}/>
    {visits(restaurant)}
    <div className="mt-auto pt-4"><div className="flex justify-end border-t border-line pt-2"><RecordActions name={restaurant.name} onEdit={onEdit} onDelete={onDelete}/></div></div>
  </article>;
}
function RestaurantTable({visits,items,onEdit,onDelete}:{visits:Visits;items:Restaurant[];onEdit:(r:Restaurant)=>void;onDelete:(r:Restaurant)=>void}) {
  return <div className="card-panel max-w-full overflow-x-auto" role="region" aria-label="식당 표 목록" tabIndex={0}>
    <table className="w-full min-w-[1000px] border-collapse text-left text-sm">
      <thead className="border-b border-line bg-canvas text-xs text-muted"><tr>{["식당명","지역 · 위치","음식 종류","별도 방","방문 상태","추천 메뉴 · 가격","별점","관리"].map(label=><th key={label} scope="col" className="whitespace-nowrap px-3 py-3.5 font-semibold">{label}</th>)}</tr></thead>
      <tbody className="divide-y divide-line">{items.map(r=><tr id={"restaurant-"+r.id} key={r.id} className="scroll-mt-24 align-top hover:bg-brand-50/20">
        <td className="max-w-[210px] min-w-[160px] px-3 py-3"><h2 className="break-words font-bold text-ink">{r.name}</h2>{r.review&&<p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted">{r.review}</p>}<RestaurantExtra restaurant={r}/>{visits(r)}</td>
        <td className="max-w-[150px] px-3 py-3 text-muted break-words">{displayLocation(r)||"위치 미등록"}</td>
        <td className="max-w-[130px] px-3 py-3"><CuisineTags restaurant={r}/></td>
        <td className="whitespace-nowrap px-3 py-3"><RoomBadge restaurant={r}/></td>
        <td className="whitespace-nowrap px-3 py-3"><VisitBadge restaurant={r}/><MapActions restaurant={r}/></td>
        <td className="max-w-[200px] px-3 py-3 break-words"><p>{r.recommendedMenu||"—"}</p>{r.details.priceInfo&&<p className="mt-1 text-xs text-muted">{r.details.priceInfo}</p>}</td>
        <td className="whitespace-nowrap px-3 py-3"><Stars rating={r.rating}/></td>
        <td className="px-1 py-1"><RecordActions name={r.name} onEdit={()=>onEdit(r)} onDelete={()=>onDelete(r)}/></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

import {food} from "@/lib/data";
import {FoodManager} from "./food-manager";
const VIEW_KEY="lifehub:v1:restaurant-view";
export function RestaurantsScreen() {
  const { items, loaded, loadError, reload, save, remove } = useCollection(repositories.restaurants);
  const {areas:QUICK_AREAS,categories:CUISINE_CATEGORIES}=food();
  const calendar=useSchedule("");
  const {items:people,loaded:peopleLoaded,loadError:peopleError}=useCollection(repositories.people);
  const names=useMemo(()=>new Map(people.map(p=>[p.id,p.name])),[people]);
  const [target,setTarget]=useState<string|null>(null);
  useEffect(()=>setTarget(new URLSearchParams(location.search).get("restaurant")),[]);
  useEffect(()=>{
    if(target&&loaded)document.getElementById("restaurant-"+target)?.scrollIntoView();
  },[target,loaded,!!calendar.data]);
  const [draft,setDraft]=useState<Schedule>();
  const visits:Visits=restaurant=><div className="mt-3 space-y-2">
    <button type="button" className="secondary-button" disabled={!calendar.data||!peopleLoaded||!!peopleError}
      onClick={()=>setDraft({...newSchedule(calendar.now.slice(0,10)),restaurantId:restaurant.id,title:restaurant.name})}>
      이 식당으로 일정 잡기
    </button>
    {calendar.data&&<VisitTimeline open={restaurant.id===target} names={names} now={calendar.now}
      events={calendar.data.events.filter(e=>e.restaurantId===restaurant.id)}/>}
  </div>;
  const [companionId,setCompanionId]=useState("");
  const [companionSearch,setCompanionSearch]=useState("");
  const [choosing,setChoosing]=useState(false);
  const [exclude,setExclude]=useState(false);
  const companion=people.find(p=>p.id===companionId);
  const matches=choosing?people.filter(p=>p.name.toLowerCase().includes(companionSearch.trim().toLowerCase()))
    .sort((a,b)=>a.name.localeCompare(b.name,"ko")):[];
  const sharedVisits=useMemo(()=>companion&&calendar.data
    ? visitedWith(calendar.data.events,calendar.now,companion.id)
    : null,[companion,calendar.data,calendar.now]);
  function selectCompanion(id:string){
    setCompanionId(id);
    setCompanionSearch("");
    setChoosing(false);
    setExclude(false);
  }
  const [showFeatures,setShowFeatures]=useState(false);
  const [selectedTags,setSelectedTags]=useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [area, setArea] = useState("");
  const [subLocation, setSubLocation] = useState("");
  const [rating, setRating] = useState("");
  const [cuisine,setCuisine]=useState("");
  const [room,setRoom]=useState("");
  const [sort, setSort] = useState<RestaurantSort>("created");
  const [view,setView]=useState<"card"|"table">("card");
  const [form, setForm] = useState<{ restaurant: Restaurant | null } | null>(null);
  const [deleting, setDeleting] = useState<Restaurant | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(()=>{try{if(window.localStorage.getItem(VIEW_KEY)==="table")setView("table");}catch{}},[]);
  function chooseView(value:"card"|"table") {setView(value);try{window.localStorage.setItem(VIEW_KEY,value);}catch{}}
  const areas = useMemo(() => [...new Set([...QUICK_AREAS, ...items.map(r=>r.area).filter(Boolean)])], [items,QUICK_AREAS]);
  const subLocations = useMemo(() => [...new Set(items.filter(r=>!area || r.area===area).map(r=>r.subLocation).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ko")), [items,area]);
  function chooseArea(value: string) { setArea(value); setSubLocation(""); }
  const visitStats=useMemo(()=>restaurantVisits(timeline(calendar.data?.events??[],calendar.now).past),[calendar.data,calendar.now]);
  const displayItems = useMemo(() => items.map(restaurant => {
    const status = displayVisitStatus(restaurant, visitStats);
    return status === restaurant.status ? restaurant : { ...restaurant, status };
  }), [items, visitStats]);
  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return displayItems.filter(r => selectedTags.every(tag=>r.details.tags.includes(tag)) && (!sharedVisits || sharedVisits.has(r.id)!==exclude) && (!area || r.area===area) && (!subLocation || r.subLocation===subLocation) && (!status || status === r.status) && (!cuisine||cuisine===r.cuisineCategory) && (!room||room===r.roomAvailability) && (!rating || (rating === "unrated" ? r.rating === null : r.rating !== null && r.rating >= Number(rating))) && [r.name,r.area,r.subLocation,r.cuisineCategory,...r.cuisines,r.review,r.recommendedMenu,...Object.values(r.details).flat()].join(" ").toLocaleLowerCase().includes(needle))
      .sort((a,b) => compareRestaurants(a,b,sort,visitStats));
  }, [displayItems, query, area, subLocation, status, rating, cuisine, room, sort, sharedVisits, exclude, visitStats,selectedTags]);
  const counts=useMemo(()=>{
    const totals=new Map<string,number>();
    for(const r of visible){
      for(const tag of new Set(r.details.tags))totals.set(tag,(totals.get(tag)??0)+1);
    }
    return totals;
  },[visible]);
  function reset() { setSelectedTags([]);setShowFeatures(false);selectCompanion(""); setQuery(""); chooseArea(""); setStatus(""); setRating(""); setCuisine("");setRoom("");setSort("created"); }
  function openAdd() { setForm({ restaurant: null }); }
  function openEdit(r:Restaurant){
    const original = items.find(item => item.id === r.id);
    if (original) setForm({restaurant:original});
  }
  function openDelete(r:Restaurant){setDeleting(r);setDeleteError("");}
  async function confirmDelete() {
    if (!deleting || busy) return;
    setBusy(true); setDeleteError("");
    try { await remove(deleting.id); setDeleting(null); setMessage("기록을 삭제했습니다."); }
    catch { setDeleteError("삭제하지 못했습니다. 다시 시도해 주세요."); }
    finally { setBusy(false); }
  }
  const filtered=!!(selectedTags.length||companion||query||area||subLocation||status||rating||cuisine||room);
  return <section className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-7 sm:py-9 lg:space-y-8 lg:px-10 lg:py-11">
    <PageHeader title="식당 관리" description="좋았던 맛집과 가보고 싶은 곳을 모아보세요." action="식당 추가" onAdd={openAdd} disabled={!loaded || !!loadError}/>
    {loaded&&!loadError&&<FoodManager items={items} reload={async()=>{await reload();setSelectedTags([]);}}/>}
    {peopleError&&<p role="alert" className="text-red-700 dark:text-red-300">{peopleError}</p>}
    {(calendar.failed||calendar.data?.error)&&<p role="alert" className="text-red-700 dark:text-red-300">일정 동기화에 실패했습니다. 일정 관리에서 다시 시도해 주세요.</p>}
    <StatTiles stats={[{label:"전체 식당",value:items.length,icon:Utensils},{label:"가본 곳",value:displayItems.filter(r=>r.status==="visited").length,icon:CheckCircle2},{label:"갈 곳",value:displayItems.filter(r=>r.status==="planned").length,icon:Bookmark}]}/>
    <div className="space-y-3">
      {loaded&&!loadError&&items.some(r=>r.details.sourceRowId)&&
        <p className="rounded-xl border border-line bg-surface px-3 py-2.5 text-xs leading-relaxed text-muted">가져온 식당의 영업 상태·룸·가격은 원본 자료 기준입니다. 방문 전에 최신 정보를 확인하세요.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={!area} className={`min-h-10 rounded-xl px-3.5 text-sm font-semibold ${!area ? "bg-action text-white" : "border border-line bg-surface text-muted"}`} onClick={()=>chooseArea("")}>전체</button>
        {QUICK_AREAS.map(value=><button key={value} type="button" aria-pressed={area===value} onClick={()=>chooseArea(value)} className={`min-h-10 rounded-xl px-3.5 text-sm font-semibold ${area===value ? "bg-action text-white" : "border border-line bg-surface text-muted"}`}>{value}</button>)}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className="secondary-button shrink-0 px-3 sm:px-4" aria-expanded={choosing}
          aria-label="동행인 검색" title="동행인 검색"
          disabled={!peopleLoaded||!!peopleError||!calendar.data}
          onClick={()=>{setChoosing(!choosing);setShowFeatures(false);setCompanionSearch("")}}>
          <UserRoundSearch size={20} aria-hidden/>
          <span className="hidden sm:inline">동행인 검색</span>
        </button>
        <SearchBox value={query} onChange={setQuery} placeholder="식당, 지역, 음식 종류, 메뉴 검색"/>
        <button type="button" className="secondary-button shrink-0 px-3" aria-expanded={showFeatures}
          onClick={()=>{setShowFeatures(!showFeatures);setChoosing(false)}}>
          특징{selectedTags.length>0&&" "+selectedTags.length}
        </button>
      </div>
      {showFeatures&&<div className="space-y-2 rounded-xl border border-line bg-surface p-3">
        <p className="text-xs text-muted">선택한 특징을 모두 갖춘 식당만 표시합니다.</p>
        <FeatureButtons selected={selectedTags} onChange={setSelectedTags} counts={counts}/>
        {!features().some(f=>!f.hidden)&&<p className="text-sm">분류 관리에서 표시할 특징을 추가해 주세요.</p>}
      </div>}
      {!showFeatures&&selectedTags.length>0&&<div className="flex flex-wrap gap-2">
        {selectedTags.map(tag=><button type="button" className="tag min-h-10" key={tag}
          onClick={()=>setSelectedTags(selectedTags.filter(t=>t!==tag))}>{tag} ×</button>)}
      </div>}
      {!choosing&&companion&&<div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="flex min-h-10 max-w-full items-center gap-1 rounded-xl bg-brand-50 px-3 text-sm font-semibold text-brand-700"
            aria-label={companion.name+" 동행인 해제"} onClick={()=>selectCompanion("")}>
            <span className="break-words min-w-0">{companion.name}</span><X size={16} className="shrink-0" aria-hidden/>
          </button>
            <div role="group" aria-label="동행인 방문 필터" className="flex flex-wrap gap-1">
              {["함께 간 곳만","함께 간 곳 제외"].map((label,index)=>
                <button type="button" key={label} aria-pressed={exclude===Boolean(index)}
                  className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-semibold aria-pressed:bg-action aria-pressed:text-white"
                  onClick={()=>setExclude(Boolean(index))}>{label}</button>)}
            </div>
        </div>
        {exclude&&<p className="text-xs text-muted">함께 간 일정이 기록되지 않은 식당도 포함됩니다.</p>}
      </div>}
      {choosing&&<div className="rounded-xl border border-line bg-surface p-3">
          <input autoFocus className="field" type="search" aria-label="동행인 이름 검색" placeholder="이름 검색"
            value={companionSearch} onChange={e=>setCompanionSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Escape")setChoosing(false)}}/>
          <div className="mt-2 max-h-48 overflow-auto">
            {matches.map(p=><button key={p.id} type="button" className="block min-h-11 w-full break-words px-2 text-left hover:bg-canvas"
              onClick={()=>selectCompanion(p.id)}>{p.name} <small className="text-muted">{p.company||p.tags.join(" · ")}</small></button>)}
            {!matches.length&&<p className="p-2 text-sm text-muted">검색 결과가 없습니다.</p>}
          </div>
      </div>}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        <select aria-label="지역 필터" className="filter-field min-w-0" value={area} onChange={e=>chooseArea(e.target.value)}><option value="">지역</option>{area&&!areas.includes(area)&&<option value={area}>{area}</option>}{areas.map(value=><option key={value}>{value}</option>)}</select>
        <select aria-label="세부 위치 필터" className="filter-field min-w-0" value={subLocation} onChange={e=>setSubLocation(e.target.value)}><option value="">세부 위치</option>{subLocation&&!subLocations.includes(subLocation)&&<option value={subLocation}>{subLocation}</option>}{subLocations.map(value=><option key={value}>{value}</option>)}</select>
        <select className="filter-field min-w-0" aria-label="음식 종류 필터" value={cuisine} onChange={e=>setCuisine(e.target.value)}><option value="">음식 종류</option>{CUISINE_CATEGORIES.map(value=><option key={value}>{value}</option>)}</select>
        <select className="filter-field min-w-0" aria-label="룸 구비 여부 필터" value={room} onChange={e=>setRoom(e.target.value)}><option value="">룸 여부</option>{ROOM_OPTIONS.map(o=><option value={o.value} key={o.value}>룸 {o.label}</option>)}</select>
        <select className="filter-field min-w-0" aria-label="방문 여부 필터" value={status} onChange={e=>setStatus(e.target.value)}><option value="">방문 상태</option>{VISIT_OPTIONS.map(o=><option value={o.value} key={o.value}>{o.label}</option>)}</select>
        <select className="filter-field min-w-0" aria-label="별점 필터" value={rating} onChange={e=>setRating(e.target.value)}><option value="">별점</option>{[5,4,3,2,1].map(n=><option value={n} key={n}>{n}점 이상</option>)}<option value="unrated">미평가</option></select>
        <select className="filter-field min-w-0 col-span-2 sm:col-span-1 lg:col-span-2" aria-label="정렬" value={sort} onChange={e=>setSort(e.target.value as RestaurantSort)}>
          <optgroup label="방문 기록" disabled={!calendar.data}>
            <option value="recent">최근 방문순</option>
            <option value="frequency">방문 횟수순</option>
            <option value="oldest">오래전 방문순</option>
          </optgroup>
          <optgroup label="식당 정보">
            <option value="created">최근 등록순</option>
            <option value="name">이름순</option>
            <option value="location">위치순</option>
            <option value="rating">별점 높은순</option>
          </optgroup>
        </select>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3"><p className="text-sm font-semibold text-muted">총 <span className="text-ink tabular-nums">{visible.length}</span>곳</p>{(filtered||sort!=="created")&&<button className="min-h-10 text-sm font-semibold text-brand-700 hover:underline" onClick={reset}>초기화</button>}</div>
        <div className="flex rounded-xl border border-line bg-surface p-1" role="group" aria-label="식당 보기 방식">
          {([{value:"card",label:"카드형식",Icon:LayoutGrid},{value:"table",label:"표형식",Icon:List}] as const).map(({value,label,Icon})=><button key={value} type="button" aria-pressed={view===value} onClick={()=>chooseView(value)} className={`flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold ${view===value?"bg-brand-100 text-brand-700":"text-muted"}`}><Icon size={16}/>{label}</button>)}
        </div><p className="sr-only" role="status">{message}</p>
      </div>
      {!loaded ? <LoadingCards/> : loadError ? <ErrorState error={loadError} onRetry={()=>void reload()}/> : visible.length===0 ? <EmptyState icon={Utensils} filtered={filtered} title={filtered?"조건에 맞는 식당이 없어요.":"아직 등록된 식당이 없어요."} addLabel="첫 식당 추가" onReset={reset} onAdd={openAdd}/> :
        view==="table"?<RestaurantTable visits={visits} items={visible} onEdit={openEdit} onDelete={openDelete}/>:<div className="grid gap-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3">{visible.map(r=><RestaurantCard selectedTags={selectedTags} visits={visits} key={r.id} restaurant={r} onEdit={()=>openEdit(r)} onDelete={()=>openDelete(r)}/>)}</div>}
    </div>

    {draft&&<Editor event={draft} people={people} connected={!!calendar.data?.connected}
      close={()=>setDraft(undefined)} saved={()=>{setDraft(undefined);calendar.reload();setMessage("일정을 저장했습니다.");}}/>}
    {form&&<RestaurantForm places={items} restaurant={form.restaurant} hasVisit={!!form.restaurant && visitStats.has(form.restaurant.id)} onClose={()=>setForm(null)} onSave={async(input,id)=>{await save(input,id);reset();setMessage(id?"식당을 수정했습니다.":"식당을 추가했습니다.");}}/>}
    {deleting&&<ConfirmDelete name={deleting.name} onClose={()=>setDeleting(null)} onConfirm={()=>void confirmDelete()} busy={busy} error={deleteError}/>}
  </section>;
}

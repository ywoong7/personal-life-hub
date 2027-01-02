import type {Schedule} from "./schedule";
import type { CuisineCategory, Restaurant, RestaurantDetails, RestaurantLocation, RoomAvailability, VisitStatus } from "@/types/entities";


export const CUISINE_CATEGORIES = ["한식", "일식", "중식", "양식", "기타"] as const;
export type RestaurantSort = "name" | "location" | "created" | "recent" | "frequency" | "oldest" | "rating";
export const ROOM_OPTIONS = [
  {value:"yes",label:"있음"}, {value:"no",label:"없음"}, {value:"unknown",label:"미확인"}
] as const;
export const VISIT_OPTIONS = [
  {value:"visited",label:"가본 곳"}, {value:"planned",label:"갈 곳"}, {value:"unknown",label:"미확인"}
] as const;
export const roomLabel=(value:RoomAvailability)=>ROOM_OPTIONS.find(o=>o.value===value)?.label??"미확인";
export const visitLabel=(value:VisitStatus)=>VISIT_OPTIONS.find(o=>o.value===value)?.label??"미확인";
export function isCuisineCategory(value: unknown): value is CuisineCategory {
  return typeof value==="string" && !!value.trim();
}
export function categorizeCuisine(cuisines: string[]): CuisineCategory {
  return cuisines.find(v=>CUISINE_CATEGORIES.some(c=>c===v)) ?? "기타";
}
export function mapAddress(value:string){
  const address=value.trim()
  if(!/^https?:\/\/[^\s\\]+$/i.test(address))return ""
  try{
    const url=new URL(address)
    return url.username||url.password?"":address
  }catch{
    return ""
  }
}

const mapRegions = new Set([
  "서울","부산","대구","인천","광주","대전","울산","세종","경기","강원","충북","충남",
  "전북","전남","경북","경남","제주","천안","아산","포천","수원","성남","고양","용인",
  "청주","전주","창원","포항","경주","여수","순천","춘천","강릉","원주","속초","안동",
  "김해","양산","평택","부천","안산","안양","하남","파주","김포","화성","구미","목포"
]);

export function mapSearchQuery(restaurant:Restaurant){
  const {name,area,subLocation,details}=restaurant;
  const address=details.address.trim();
  if(address)return [name,address].join(" ");

  const region=area.trim();
  const district=subLocation.trim();
  if(region==="대전청사"||office.has(region))return name+" 대전";
  if(region==="불당동"||(!region&&district==="불당동"))return name+" 천안 불당동";
  if(daejeon.has(region))return [name,"대전",region==="도룡동"?region:""].filter(Boolean).join(" ");

  const parts=region.split(/\s+/);
  const valid=parts.every(part=>mapRegions.has(part)||/^[가-힣]{1,10}(?:시|군|구|도)$/.test(part));
  if(!valid)return name;
  const neighborhood=/^[가-힣]+[0-9]*동$/.test(district)?district:"";
  return [name,region,neighborhood].filter(Boolean).join(" ");
}

export function emptyRestaurantDetails(): RestaurantDetails {
  return {address:"",phone:"",priceInfo:"",recommendedBy:"",featureNotes:"",tags:[],mapLink:"",informationDate:"",businessVerification:"",sourceLabel:"",sourceRowId:""};
}

const office = new Set(["서현관 남쪽", "서현관", "남현관", "북현관 서쪽", "북현관"]);
const daejeon = new Set(["법원/시청", "유성", "도룡동"]);
const knownAreas = ["대전청사", "서울", "대전", "세종", "천안", "인천", "아산", "포천"];

export function migrateLocation(location: string): RestaurantLocation {
  const value = location.trim();
  if (office.has(value)) return { area: "대전청사", subLocation: value };
  if (daejeon.has(value)) return { area: "대전", subLocation: value };
  const prefix = knownAreas.find(area => value.startsWith(area + " "));
  if (prefix) return { area: prefix, subLocation: value.slice(prefix.length).trim() };
  // Never guess a region for an unknown legacy value; preserve its complete text.
  return { area: value, subLocation: "" };
}

export function displayLocation(location: RestaurantLocation): string {
  return [location.area, location.subLocation].filter(Boolean).join(" · ");
}

type VisitStats = {count:number; lastDate:string};

export function restaurantVisits(past:Schedule[]){
  const visits=new Map<string,VisitStats>();
  for(const event of past){
    if(!event.restaurantId)continue;
    const date=event.start.slice(0,10);
    const previous=visits.get(event.restaurantId);
    visits.set(event.restaurantId,{
      count:(previous?.count??0)+1,
      lastDate:previous && previous.lastDate>date ? previous.lastDate : date
    });
  }
  return visits;
}

export function displayVisitStatus(restaurant: Restaurant, visits: Map<string, VisitStats>): VisitStatus {
  return visits.has(restaurant.id) ? "visited" : restaurant.status;
}

export function compareRestaurants(a: Restaurant,b: Restaurant,sort: RestaurantSort,visits:Map<string,VisitStats>) {
  const name=()=>a.name.localeCompare(b.name,"ko");
  if(sort==="name")return name();
  if(sort==="location")return a.area.localeCompare(b.area,"ko")||a.subLocation.localeCompare(b.subLocation,"ko")||name();
  if(sort==="rating")return (b.rating??0)-(a.rating??0)||name();
  if(sort!=="created"){
    const first=visits.get(a.id);
    const second=visits.get(b.id);
    if(first&&!second)return -1;
    if(second&&!first)return 1;
    if(first&&second){
      if(sort==="frequency"&&first.count!==second.count)return second.count-first.count;
      const recent=second.lastDate.localeCompare(first.lastDate);
      return (sort==="oldest"?-recent:recent)||name();
    }
  }
  return b.createdAt.localeCompare(a.createdAt)||name();
}

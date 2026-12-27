import type { CuisineCategory, Restaurant, RestaurantDetails, RestaurantLocation, RoomAvailability, VisitStatus } from "@/types/entities";

export const QUICK_AREAS = ["대전청사", "천안", "대전"] as const;
export const CUISINE_CATEGORIES = ["한식", "일식", "중식", "양식", "기타"] as const;
export type RestaurantSort = "name" | "location" | "created" | "updated" | "rating";
export const ROOM_OPTIONS = [
  {value:"yes",label:"있음"}, {value:"no",label:"없음"}, {value:"unknown",label:"미확인"}
] as const;
export const VISIT_OPTIONS = [
  {value:"visited",label:"가본 곳"}, {value:"planned",label:"갈 곳"}, {value:"unknown",label:"미확인"}
] as const;
export const roomLabel=(value:RoomAvailability)=>ROOM_OPTIONS.find(o=>o.value===value)?.label??"미확인";
export const visitLabel=(value:VisitStatus)=>VISIT_OPTIONS.find(o=>o.value===value)?.label??"미확인";
export function isCuisineCategory(value: unknown): value is CuisineCategory {
  return CUISINE_CATEGORIES.includes(value as CuisineCategory);
}
export function categorizeCuisine(cuisines: string[]): CuisineCategory {
  return cuisines.find(isCuisineCategory) ?? "기타";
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

export function compareRestaurants(a: Restaurant,b: Restaurant,sort: RestaurantSort) {
  const name=()=>a.name.localeCompare(b.name,"ko");
  if(sort==="name")return name();
  if(sort==="location")return a.area.localeCompare(b.area,"ko")||a.subLocation.localeCompare(b.subLocation,"ko")||name();
  if(sort==="rating")return (b.rating??0)-(a.rating??0)||name();
  if(sort==="updated")return b.updatedAt.localeCompare(a.updatedAt)||name();
  return b.createdAt.localeCompare(a.createdAt)||name();
}

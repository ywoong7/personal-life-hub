import type { Person, Restaurant } from "@/types/entities";
import { daysAgo } from "@/lib/dates";
import { migratePerson, migrateRestaurant } from "./migrations";

/** Fictional records. No real personal details. UUIDs remain deterministic. */
const stamp = "2025-01-01T00:00:00.000Z";
const base = (id: string) => ({ id, createdAt: stamp, updatedAt: stamp });
export const mockPeople = (): Person[] => [
  { ...base("10000000-0000-4000-8000-000000000001"), name: "김민준", tags: ["친구", "대학"], contact: "minjun@example.com", lastMet: daysAgo(3), notes: "축구와 커피를 좋아함. 다음에 같이 전시회 가기로 함." },
  { ...base("10000000-0000-4000-8000-000000000002"), name: "이지우", tags: ["친구"], contact: "jiwoo@example.com", lastMet: daysAgo(12), notes: "여행 이야기 나누기. 디저트 맛집에 관심이 많음." },
  { ...base("10000000-0000-4000-8000-000000000003"), name: "박서연", tags: ["가족"], contact: "", lastMet: daysAgo(24), notes: "가족 모임 준비 중. 한식과 산책을 좋아함." },
  { ...base("10000000-0000-4000-8000-000000000004"), name: "최도윤", tags: ["회사"], contact: "", lastMet: daysAgo(35), notes: "관심사: 기술, 책, 새로운 프로젝트." },
  { ...base("10000000-0000-4000-8000-000000000005"), name: "정하린", tags: ["대학", "친구"], contact: "", lastMet: null, notes: "스터디에서 만남. 다음 만남 날짜 정하기." },
  { ...base("10000000-0000-4000-8000-000000000006"), name: "한유진", tags: ["지인"], contact: "", lastMet: daysAgo(62), notes: "사진 찍기와 등산을 즐김." }
 ].map(migratePerson);
export const mockRestaurants = (): Restaurant[] => [
  { ...base("20000000-0000-4000-8000-000000000001"), name: "담소 식탁", location: "서울 성수", cuisines: ["한식"], rating: 5, status: "visited", review: "정갈한 한 끼, 편안한 분위기.", recommendedMenu: "솥밥, 들기름 막국수" },
  { ...base("20000000-0000-4000-8000-000000000002"), name: "라운드 파스타", location: "서울 연남", cuisines: ["양식", "이탈리안"], rating: 4, status: "visited", review: "데이트하기 좋은 차분한 공간.", recommendedMenu: "트러플 크림 파스타" },
  { ...base("20000000-0000-4000-8000-000000000003"), name: "소금과 온기", location: "세종 나성동", cuisines: ["카페", "디저트"], rating: null, status: "planned", review: "조용하게 커피 마시기 좋은 곳을 찾던 중.", recommendedMenu: "소금빵" },
  { ...base("20000000-0000-4000-8000-000000000004"), name: "하루 라멘", location: "대전 둔산", cuisines: ["일식"], rating: 4, status: "visited", review: "진한 육수와 쫄깃한 면.", recommendedMenu: "돈코츠 라멘" },
  { ...base("20000000-0000-4000-8000-000000000005"), name: "초록 정원", location: "천안 불당", cuisines: ["브런치"], rating: null, status: "planned", review: "주말 브런치 후보.", recommendedMenu: "아보카도 오픈 샌드위치" },
  { ...base("20000000-0000-4000-8000-000000000006"), name: "골목 화로", location: "인천 송도", cuisines: ["한식", "고기"], rating: 5, status: "visited", review: "친구들과 식사하기 좋았던 곳.", recommendedMenu: "숯불구이" }
].map(migrateRestaurant);

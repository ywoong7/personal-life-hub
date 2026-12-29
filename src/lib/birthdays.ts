import type { Birthday } from "@/types/entities";

export function isBirthday(value: unknown): value is Birthday {
  if (!value || typeof value !== "object") return false;
  const b = value as Birthday;
  if ((b.calendar !== "solar" && b.calendar !== "lunar") ||
      (b.year !== null && (!Number.isInteger(b.year) || b.year < 1 || b.year > 9999)) ||
      !Number.isInteger(b.month) || b.month < 1 || b.month > 12 ||
      !Number.isInteger(b.day) || b.day < 1 ||
      typeof b.leapMonth !== "boolean" || (b.calendar === "solar" && b.leapMonth)) return false;
  if (b.calendar === "lunar") return b.day <= 30;
  const year = b.year ?? 2000;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return b.day <= [31,leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31][b.month - 1];
}

export function displayBirthday(b: Birthday) {
  const prefix = b.calendar === "solar" ? "양력" : b.leapMonth ? "음력 · 윤달" : "음력";
  return `${prefix} ${b.year ? b.year + "년 " : ""}${b.month}월 ${b.day}일`;
}
export function solarVCardBirthday(b: Birthday | null) {
  if (!b || b.calendar !== "solar" || b.year === null) return null;
  return `${String(b.year).padStart(4,"0")}-${String(b.month).padStart(2,"0")}-${String(b.day).padStart(2,"0")}`;
}

export function lunarContactField(b: Birthday | null) {
  return b?.calendar==="lunar" ? {key:"음력 생일",value:displayBirthday(b)} : undefined;
}

export function readLunarContactField(fields: {key:string;value:string}[] = []): Birthday | null {
  const text = fields.find(field => field.key === "음력 생일")?.value;
  const match = text?.match(/^음력( · 윤달)? (?:(\d{1,4})년 )?(\d{1,2})월 (\d{1,2})일$/);
  if (!match) return null;
  const birthday: Birthday = {
    calendar: "lunar", leapMonth: !!match[1], year: match[2] ? Number(match[2]) : null,
    month: Number(match[3]), day: Number(match[4]),
  };
  return isBirthday(birthday) ? birthday : null;
}
export function mergeBirthdays(a: Birthday | null, b: Birthday | null) {
  if(!a || !b) return {birthday:a ?? b,conflict:false};
  const same = a.calendar===b.calendar && a.month===b.month && a.day===b.day && a.leapMonth===b.leapMonth;
  if(!same || (a.year!==null && b.year!==null && a.year!==b.year)) return {birthday:a,conflict:true};
  return {birthday:{...a,year:a.year??b.year},conflict:false};
}

import {validFeatures} from "./hub";
import { valid, type Note } from "../notes";
import { validSchedule, type Schedule } from "../schedule";
import { parseBackup, validateBackup, type AnyBackup, type BackupScope } from "./backup";

export const sections = ["people", "restaurants", "notes", "schedules"] as const;
export type Section = typeof sections[number];
export type Selection = Section | "all";
export const names = { all: "전체", people: "사람", restaurants: "식당", notes: "노트/할 일", schedules: "일정" };
export type SavedNote = Note & { updatedAt: string; url?: string | null };
export type Archive = {
  format: "lifehub-backup";
  version: 3;
  exportedAt: string;
  hub?: AnyBackup;
  notes?: SavedNote[];
  schedules?: Schedule[];
};
export type Snapshot = { archive: Archive; stamp: string };

export function available(file: Archive): Section[] {
  return sections.filter(key => key === "notes" || key === "schedules" ? !!file[key] : !!file.hub && key in file.hub);
}

export function selectArchive(file: Archive, scope: Selection): Archive {
  const result: Archive = { format: "lifehub-backup", version: 3, exportedAt: file.exportedAt };
  if (scope === "all") result.hub = file.hub;
  if (scope === "people" || scope === "restaurants") {
    const hub = file.hub!;
    const base = { format:"lifehub-backup" as const, version:2 as const, exportedAt: file.exportedAt };
    if (scope === "people" && "people" in hub) result.hub = { ...base, scope, people:hub.people, personTags:hub.personTags };
    if (scope === "restaurants" && "restaurants" in hub) {
      const data = { ...base, scope, restaurants:hub.restaurants };
      result.hub = "food" in hub ? { ...data, food:hub.food } as AnyBackup : data;
    }
  }
  if (scope === "all" || scope === "notes") result.notes = file.notes;
  if (scope === "all" || scope === "schedules") result.schedules = file.schedules;
  return result;
}

export function legacy(hub: AnyBackup): Archive {
  return { format: "lifehub-backup", version: 3, exportedAt: hub.exportedAt, hub };
}

function timestamp(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value));
}

function records<T extends {id:string}>(items: T[], check: (item:T) => boolean) {
  return Array.isArray(items) && items.every(check) && new Set(items.map(item => item.id)).size === items.length;
}

export function validateArchive(file: Archive) {
  if (!file || file.format !== "lifehub-backup" || file.version !== 3 || !timestamp(file.exportedAt) ||
    !available(file).length) throw Error("지원하지 않는 백업 형식입니다.");
  if (file.hub !== undefined) {
    validateBackup(file.hub);
    if ("food" in file.hub) {
      const food = file.hub.food as Record<string, unknown>;
      if (food?.features!==undefined&&!validFeatures(food.features))throw Error("식당 특징 형식 오류");
      if (!food || !["areas","categories","cuisines"].every(key => {
        const items = food[key];
        return Array.isArray(items) && items.every(item => typeof item === "string" && item.trim());
      })) throw Error("식당 분류 형식을 확인해 주세요.");
    }
  }
  if (file.notes !== undefined) {
    if (!records(file.notes, n => valid(n) && timestamp(n.createdAt) && timestamp(n.updatedAt)))
      throw Error("노트의 내용, 날짜 또는 ID를 확인해 주세요.");
    file.notes = file.notes.map(n => ({ ...n, id:n.id.toLowerCase() }));
    if (new Set(file.notes.map(n => n.id)).size !== file.notes.length) throw Error("중복된 노트 ID입니다.");
  }
  if (file.schedules !== undefined && !records(file.schedules, validSchedule))
    throw Error("일정의 내용, 날짜 또는 ID를 확인해 주세요.");
  return file;
}

export function parseArchive(text: string) {
  const file = JSON.parse(text.replace(/^\uFEFF/, ""));
  return validateArchive(file?.version === 3 ? file : legacy(parseBackup(text)));
}

export function hubScope(selected: Section[]): BackupScope | undefined {
  if (selected.includes("people")) return selected.includes("restaurants") ? "all" : "people";
  if (selected.includes("restaurants")) return "restaurants";
}

export function noteFields(n: SavedNote) {
  return { kind:n.kind, content:n.content, title:n.title ?? null, tags:n.tags, due:n.due, done:n.done, pinned:n.pinned };
}

export function meeting(e: Schedule) {
  return { restaurantId:e.restaurantId??null, kind:e.kind, people:e.people, memo:e.memo, personal:e.personal, cancelled:e.cancelled };
}

export function scheduleFields(e: Schedule) {
  return { title:e.title, start:e.start, end:e.end, allDay:e.allDay, removed:e.removed, ...meeting(e) };
}

export function restoredEvent(incoming: Schedule, current?: Schedule): Schedule {
  const attendeeNames = incoming.attendeeNames;
  if(incoming.restaurantId===undefined)incoming={...incoming,restaurantId:current?.restaurantId??null};
  if (incoming.google && current) return { ...current, ...meeting(incoming), attendeeNames };
  return {
    id:incoming.id, google:incoming.google, version:current?.version ?? 0,
    ...scheduleFields(incoming), attendeeNames,
    removed:incoming.google || incoming.removed,
  };
}

function canonical(value: object) {
  return JSON.stringify(value, (_, v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a],[b]) => a.localeCompare(b))) : v);
}

export function compare<T extends {id:string}>(incoming:T[], current:T[], fields:(item:T)=>object) {
  const byId = new Map(current.map(item => [item.id, item]));
  const added:T[] = [];
  const conflicts:{old:T; next:T}[] = [];
  let duplicates = 0;
  for (const next of incoming) {
    const old = byId.get(next.id);
    if (!old) added.push(next);
    else if (canonical(fields(old)) === canonical(fields(next))) duplicates++;
    else conflicts.push({ old, next });
  }
  return { added, conflicts, duplicates };
}

import { db, readHub } from "@/lib/data/database";
import { findPhoneMatches, normalizePhone, uniquePhones, uniqueStrings } from "@/lib/contacts";
import { UNTAGGED, normalizeRelationTag } from "@/lib/person-tags";
import { emptyRestaurantDetails, roomLabel } from "@/lib/restaurants";
import { mergeRestaurants, restaurantKey } from "@/lib/data/backup";
import {
  newSchedule,
  validSchedule,
  restaurantLabel,
  seoul,
  history,
  kinds,
  moveStart,
  type Schedule,
} from "@/lib/schedule";
import type { Person, Restaurant, Rating } from "@/types/entities";
import { loadSchedules } from "../schedule/service";

const definitions = {
  search_people: [
    "이름, 소속, 관계 태그 검색. 최근 만남·경조사 요약은 요청할 때만",
    "name company tag recent events",
  ],
  search_restaurants: [
    "식당 검색. 근처는 area 또는 subLocation에 해당하는 location으로 검색",
    "name area subLocation location cuisine room rating minRating",
  ],
  list_schedules: [
    "기간 내 일정 조회. 참석자 또는 식당으로 필터. 수정할 때 먼저 조회해 id 확인",
    "from to person restaurant title",
  ],
  list_person_events: [
    "경조사·인사 기록 및 인사 대상 조회. 금액은 요청할 때만",
    "person from to type amount",
  ],
  create_person: ["사람 등록 제안. tags는 쉼표로 구분", "name company jobTitle phone tags"],
  create_restaurant: [
    "식당 등록 제안. cuisine은 음식 종류, category는 대분류",
    "name area subLocation cuisine category room rating",
  ],
  create_schedule: [
    "일정 등록 제안. 제목, 시작, 종료 필수. people은 참석자 이름을 쉼표로 구분. 동명이인은 검색한 ID 사용",
    "title start end people restaurant kind memo",
  ],
  update_schedule: [
    "일정 수정 제안. 조회한 id 필수. 변경할 필드만 지정. people 또는 restaurant 빈 문자열은 연결 해제",
    "id title start end people restaurant kind memo",
  ],
} as const;
type Tool = keyof typeof definitions;
const required: Partial<Record<Tool, string[]>> = {
  create_person: ["name"],
  create_restaurant: ["name", "area"],
  create_schedule: ["title", "start", "end"],
  update_schedule: ["id"],
};
const fields: Record<string, object> = {
  from: { type: "string", description: "YYYY-MM-DD 시작일 포함" },
  to: { type: "string", description: "YYYY-MM-DD 종료일 포함" },
  start: { type: "string", description: "한국 시간 YYYY-MM-DDTHH:mm" },
  end: { type: "string", description: "한국 시간 YYYY-MM-DDTHH:mm" },
  room: { type: "string", enum: ["yes", "no", "unknown"] },
  kind: { type: "string", enum: ["", ...kinds] },
  type: { type: "string", enum: ["경조사", "인사", "새해인사", "명절인사", "조의금", "축의금", "선물"] },
  rating: { type: "integer", minimum: 1, maximum: 5 },
  minRating: { type: "integer", minimum: 1, maximum: 5 },
  recent: { type: "boolean" },
  events: { type: "boolean" },
  amount: { type: "boolean" },
};
export const tools = Object.entries(definitions).map(([name, [description, keys]]) => ({
  type: "function",
  function: {
    name,
    description,
    parameters: {
      type: "object",
      properties: Object.fromEntries(keys.split(" ").map((k) => [k, fields[k] ?? { type: "string" }])),
      required: required[name as Tool] ?? [],
    },
  },
}));
export class InvalidTool extends Error {}
export class LookupError extends Error {}
function validate(name: string, raw: string) {
  if (!Object.hasOwn(definitions, name) || typeof raw !== "string" || raw.length > 5000)
    throw new InvalidTool();
  const tool = name as Tool;
  let args;
  try {
    args = JSON.parse(raw);
  } catch {
    throw new InvalidTool();
  }
  if (!args || typeof args !== "object" || Array.isArray(args)) throw new InvalidTool();
  for (const [key, value] of Object.entries(args)) {
    if (!definitions[tool][1].split(" ").includes(key)) throw new InvalidTool();
    const field = fields[key] as { type: string; enum?: string[] } | undefined;
    if (field?.type === "integer") {
      if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5)
        throw new InvalidTool();
    } else if (field?.type === "boolean") {
      if (typeof value !== "boolean") throw new InvalidTool();
    } else {
      if (
        typeof value !== "string" ||
        value.length > (key === "memo" ? 1000 : 200) ||
        /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value)
      )
        throw new InvalidTool();
      args[key] = value.trim();
      if (field?.enum && !field.enum.includes(args[key])) throw new InvalidTool();
      if (
        ["from", "to"].includes(key) &&
        (!/^\d{4}-\d\d-\d\d$/.test(value) ||
          !Number.isFinite(Date.parse(value)) ||
          new Date(value).toISOString().slice(0, 10) !== value)
      )
        throw new InvalidTool();
    }
  }
  if (args.from && args.to && args.from > args.to) throw new InvalidTool();
  return {
    tool,
    args: args as Record<string, string> & {
      rating?: Rating;
      minRating?: Rating;
      recent?: boolean;
      events?: boolean;
      amount?: boolean;
    },
  };
}
export type EventInput = {
  personId: string;
  title: string;
  type: string;
  direction: string;
  date: string;
  amount: number | null;
  memo: string;
  subject: "개인";
};
type Change =
  | { kind: "note"; item: import("@/lib/notes").Note }
  | { kind: "personUpdate"; item: import("../ext/updates").PersonUpdate }
  | { kind: "restaurantUpdate"; item: Restaurant }
  | { kind: "greeting"; item: import("../ext/greetings").Greeting }
  | { kind: "event"; item: EventInput }
  | { kind: "person"; item: Person }
  | { kind: "restaurant"; item: Restaurant }
  | { kind: "schedule"; item: Schedule; connected: boolean };
export type Proposal = Change & { revision: string; label: string; before?: string; after: string };
const includes = (text: string, q?: string) => !q || text.toLowerCase().includes(q.toLowerCase());
const list = (value?: string) => uniqueStrings((value ?? "").split(/[,，]/));
const personLabel = (p: Person) =>
  [p.name, p.company, p.jobTitle, p.tags.join(", ")].filter(Boolean).join(" · ");
const summary = (lines: Record<string, string>) =>
  Object.entries(lines)
    .filter(([, v]) => v)
    .map(([k, v]) => k + "  " + v)
    .join("\n");
const limited = <T>(items: T[]) => ({ count: items.length, results: items.slice(0, 12) });
function resolve<T extends { id: string; name: string }>(
  items: T[],
  query: string,
  label: (v: T) => string,
) {
  const matches = items.filter((v) => v.id === query || v.name === query);
  if (matches.length === 1) return matches[0].id;
  const options = matches.length ? matches : items.filter((v) => includes(v.name, query));
  if (options.length === 1) return options[0].id;
  throw new Clarify(
    options.length
      ? query +
        " 후보를 선택해 주세요.\n" +
        options
          .slice(0, 10)
          .map((v, i) => i + 1 + ". " + label(v))
          .join("\n")
      : query + "에 해당하는 기록이 없습니다. 이름을 확인해 주세요.",
  );
}
class Clarify extends Error {}
async function records(
  personId: string | undefined,
  from?: string,
  to?: string,
  type?: string,
  amount = false,
) {
  const sql = db();
  const rows =
    await sql`select e.person_name as name,e.event_date::text as date,e.event_type as type,e.direction,o.title,
  case when ${amount} then e.amount end as amount from person_events e join person_occasions o on o.id=e.occasion_id
  where (${personId ?? null}::text is null or e.person_id=${personId ?? null})
  and (${from ?? null}::date is null or e.event_date>=${from ?? null}::date)
  and (${to ?? null}::date is null or e.event_date<=${to ?? null}::date)
  order by e.event_date desc nulls last`;
  const entries = rows.filter(
    (r) =>
      !type ||
      r.type === type ||
      (type === "경조사" && !r.type.endsWith("인사")) ||
      (type === "인사" && r.type.endsWith("인사")),
  );
  const targets =
    type && type !== "인사" && type !== "새해인사"
      ? []
      : await sql`select p.name,o.title,o.greeting_year as year from greeting_targets t
  join people p on p.id=t.person_id join person_occasions o on o.id=t.occasion_id
  where o.greeting_kind='신정' and (${personId ?? null}::text is null or p.id=${personId ?? null})
  and (${from ?? null}::date is null or o.greeting_year>=extract(year from ${from ?? null}::date))
  and (${to ?? null}::date is null or o.greeting_year<=extract(year from ${to ?? null}::date)) order by o.greeting_year desc`;
  return { records: limited(entries), newYearTargets: limited(targets) };
}
export async function callTool(
  name: string,
  raw: string,
  external?: { version?: number; etag?: string },
): Promise<
  | { data: unknown }
  | { proposal: Proposal }
  | { question: string; existingIds?: string[]; conflict?: boolean; missing?: boolean }
> {
  const { tool, args: a } = validate(name, raw);
  const missing = required[tool]?.filter((k) => !a[k]);
  if (missing?.length)
    return {
      question:
        "필수 정보를 알려 주세요. " +
        missing
          .map(
            (k) =>
              ({
                name: "이름",
                area: "지역",
                title: "제목",
                start: "시작 날짜와 시간",
                end: "종료 날짜와 시간",
                id: "수정할 일정",
              })[k],
          )
          .join(", "),
    };
  const { people, restaurants, revision, categories } = await readHub();
  const person = (q: string) => {
    if (external && !people.some((p) => p.id === q)) throw new Clarify("사람 ID를 확인해 주세요.");
    return resolve(people, q, personLabel);
  };
  const place = (q: string) => {
    if (external && !restaurants.some((r) => r.id === q)) throw new Clarify("식당 ID를 확인해 주세요.");
    return resolve(restaurants, q, restaurantLabel);
  };
  const stamp = new Date().toISOString();
  const base = { id: crypto.randomUUID(), createdAt: stamp, updatedAt: stamp };
  try {
    if (tool === "search_people") {
      const found = people.filter(
        (p) =>
          includes(p.name, a.name) &&
          includes(p.company, a.company) &&
          (!a.tag || p.tags.includes(normalizeRelationTag(a.tag))),
      );
      if (a.name && found.length > 1 && (a.recent || a.events)) {
        return { question: "어느 분을 찾으시나요?\n" + found.slice(0, 10).map(personLabel).join("\n") };
      }
      const events = a.recent ? await schedules(seoul().slice(0, 7)) : undefined;
      const results = await Promise.all(
        found.slice(0, 12).map(async (p) => ({
          id: p.id,
          name: p.name,
          company: p.company,
          jobTitle: p.jobTitle,
          tags: p.tags,
          ...(a.recent
            ? {
                lastMet: p.lastMet,
                meetings: history(p, events!.events, seoul())
                  .slice(0, 3)
                  .map((e) => ({ title: e.title, date: e.start.slice(0, 10) })),
              }
            : {}),
          ...(a.events
            ? {
                events: (await records(p.id, undefined, undefined, "경조사")).records.results.slice(
                  0,
                  3,
                ),
              }
            : {}),
        })),
      );
      return { data: { count: found.length, results } };
    }
    if (tool === "search_restaurants") {
      return {
        data: limited(
          restaurants
            .filter(
              (r) =>
                includes(r.name, a.name) &&
                includes(r.area, a.area) &&
                includes(r.subLocation, a.subLocation) &&
                (includes(r.area, a.location) || includes(r.subLocation, a.location)) &&
                r.cuisines.some((c) => includes(c, a.cuisine)) &&
                (!a.room || r.roomAvailability === a.room) &&
                (!a.rating || r.rating === a.rating) &&
                (!a.minRating || (r.rating ?? 0) >= a.minRating),
            )
            .map((r) => ({
              id: r.id,
              name: r.name,
              area: r.area,
              subLocation: r.subLocation,
              cuisines: r.cuisines,
              room: roomLabel(r.roomAvailability),
              rating: r.rating,
            })),
        ),
      };
    }
    if (tool === "list_person_events")
      return {
        data: await records(a.person ? person(a.person) : undefined, a.from, a.to, a.type, a.amount),
      };
    if (tool === "create_person") {
      if (a.name.length > 80) return { question: "이름은 80자 이내로 입력해 주세요." };
      if (list(a.tags).includes(UNTAGGED)) return { question: "다른 태그 이름을 사용해 주세요." };
      const phones = uniquePhones(list(a.phone));
      if (phones.some((p) => !normalizePhone(p))) return { question: "전화번호를 확인해 주세요." };
      const duplicates = findPhoneMatches(phones, people);
      if (external && !duplicates.length) {
        const name = a.name.normalize("NFC").toLowerCase();
        const sameName = people.filter((p) => p.name.trim().normalize("NFC").toLowerCase() === name);
        if (sameName.length)
          return {
            question: "같은 이름의 사람이 있습니다. 기존 ID를 확인해 주세요.",
            existingIds: sameName.map((p) => p.id),
          };
      }
      if (duplicates.length)
        return {
          question: "같은 전화번호가 등록되어 있습니다. " + duplicates.map(personLabel).join(", "),
          existingIds: duplicates.map((p) => p.id),
        };
      const item: Person = {
        ...base,
        name: a.name,
        company: a.company ?? "",
        jobTitle: a.jobTitle ?? "",
        phoneNumbers: phones,
        tags: uniqueStrings(list(a.tags).map(normalizeRelationTag)),
        sourceTags: [],
        emails: [],
        contact: "",
        birthday: null,
        lastMet: null,
        notes: [],
      };
      return {
        proposal: {
          kind: "person",
          revision,
          label: "사람 등록",
          item,
          after: summary({
            이름: item.name,
            소속: item.company,
            직함: item.jobTitle,
            전화: phones.join(", "),
            태그: item.tags.join(", "),
            저장: "Lifehub에만 등록",
          }),
        },
      };
    }
    if (tool === "create_restaurant") {
      if (a.name.length > 100 || a.area.length > 180 || a.subLocation?.length > 180)
        return { question: "식당 이름과 위치의 길이를 확인해 주세요." };
      const category =
        a.category ??
        (categories.includes(a.cuisine)
          ? a.cuisine
          : categories.includes("기타")
            ? "기타"
            : categories[0]);
      if (!categories.includes(category))
        return { question: "음식 대분류를 선택해 주세요. " + categories.join(", ") };
      const item: Restaurant = {
        ...base,
        name: a.name,
        area: a.area,
        subLocation: a.subLocation ?? "",
        cuisineCategory: category,
        cuisines: uniqueStrings([category, ...list(a.cuisine)]),
        roomAvailability: (a.room || "unknown") as Restaurant["roomAvailability"],
        rating: a.rating ?? null,
        status: a.rating ? "visited" : "unknown",
        details: emptyRestaurantDetails(),
        review: "",
        recommendedMenu: "",
      };
      if (mergeRestaurants(restaurants, [item]).skipped)
        return {
          question: "같은 이름과 위치의 식당이 이미 등록되어 있습니다.",
          existingIds: restaurants
            .filter((r) => restaurantKey(r) === restaurantKey(item))
            .map((r) => r.id),
        };
      return {
        proposal: {
          kind: "restaurant",
          revision,
          label: "식당 등록",
          item,
          after: summary({
            식당: restaurantLabel(item),
            음식: item.cuisines.join(", "),
            룸: roomLabel(item.roomAvailability),
            별점: item.rating ? String(item.rating) : "",
            방문: item.rating ? "가본 곳" : "미확인",
          }),
        },
      };
    }
    if (a.start && !/^\d{4}-(0[1-9]|1[0-2])-\d\dT\d\d:\d\d$/.test(a.start))
      return { question: "시작 날짜와 시간을 확인해 주세요." };
    const month = (a.from || a.start || a.to || seoul()).slice(0, 7);
    const { events, connected } = await schedules(
      month,
      tool === "list_schedules" ? a.to : undefined,
      tool === "update_schedule" ? a.id : undefined,
    );
    const describe = (e: Schedule) => {
      const restaurant = restaurants.find((r) => r.id === e.restaurantId);
      return summary({
        제목: e.title,
        시작: e.start.replace("T", " "),
        종료: e.end.replace("T", " "),
        유형: e.kind || "일반",
        참석자:
          e.people
            .map((id) => {
              const p = people.find((x) => x.id === id);
              return p ? personLabel(p) : (e.attendeeNames?.[id] ?? "연결 해제된 사람");
            })
            .join(", ") || "없음",
        장소: restaurant ? restaurantLabel(restaurant) : "없음",
        메모: e.memo || "없음",
      });
    };
    if (tool === "list_schedules") {
      const pid = a.person ? person(a.person) : null;
      const rid = a.restaurant ? place(a.restaurant) : null;
      return {
        data: limited(
          events
            .filter(
              (e) =>
                !e.removed &&
                (!a.from || e.end > a.from + "T00:00") &&
                (!a.to || e.start < a.to + "T24:00") &&
                (!pid || e.people.includes(pid)) &&
                (!rid || e.restaurantId === rid) &&
                includes(e.title, a.title),
            )
            .sort((x, y) => x.start.localeCompare(y.start))
            .map((e) => ({
              id: e.id,
              title: e.title,
              start: e.start,
              end: e.end,
              cancelled: e.cancelled,
              allDay: e.allDay,
              readOnly: e.readOnly,
              people: e.people.map(
                (id) => people.find((p) => p.id === id)?.name ?? e.attendeeNames?.[id],
              ),
              restaurant: restaurants.find((r) => r.id === e.restaurantId)?.name,
            })),
        ),
      };
    }
    const old = tool === "update_schedule" ? events.find((e) => e.id === a.id) : undefined;
    if (tool === "update_schedule" && !old)
      return { question: "수정할 일정을 먼저 조회해 선택해 주세요.", missing: true };
    if (
      external &&
      old &&
      (external.version !== old.version || (old.etag ?? "") !== (external.etag ?? ""))
    )
      return { question: "일정 버전이나 etag가 변경되었습니다. 다시 조회해 주세요.", conflict: true };
    if (old?.readOnly || old?.allDay || old?.removed || old?.cancelled)
      return { question: "읽기 전용, 종일, 삭제 또는 취소된 일정은 여기서 수정할 수 없습니다." };
    const item = { ...(old ?? newSchedule(a.start.slice(0, 10))) };
    if (a.people !== undefined) item.attendeeNames = undefined;
    if (a.start && external) item.start = a.start;
    else if (a.start) Object.assign(item, moveStart(item, a.start));
    if (a.end !== undefined) item.end = a.end;
    if (a.title !== undefined) item.title = a.title;
    if (a.kind !== undefined) item.kind = a.kind;
    if (a.memo !== undefined) item.memo = a.memo;
    if (a.people !== undefined) item.people = uniqueStrings(list(a.people).map(person));
    if (a.restaurant !== undefined) item.restaurantId = a.restaurant ? place(a.restaurant) : null;
    if (!validSchedule(item))
      return {
        question: "제목과 시작·종료 날짜 및 시간을 확인해 주세요. 종료는 시작보다 늦어야 합니다.",
      };
    if (old && describe(old) === describe(item)) return { question: "변경할 내용을 알려 주세요." };
    const duplicates = events.filter(
      (e) =>
        !e.removed &&
        !e.cancelled &&
        e.id !== item.id &&
        e.title === item.title &&
        e.start === item.start &&
        e.end === item.end,
    );
    if (duplicates.length && (!old || external))
      return {
        question: "같은 제목과 시간의 일정이 이미 있습니다.",
        existingIds: duplicates.map((e) => e.id),
      };
    const google =
      connected &&
      (!old?.google || old.title !== item.title || old.start !== item.start || old.end !== item.end);
    return {
      proposal: {
        kind: "schedule",
        revision,
        item,
        connected,
        label: old ? "일정 수정" : "일정 등록",
        before: old ? describe(old) : undefined,
        after: describe(item) + "\nGoogle Calendar  " + (google ? "반영" : "변경 없음"),
      },
    };
  } catch (error) {
    if (error instanceof Clarify) return { question: error.message };
    throw error;
  }
}
async function schedules(month: string, to?: string, id?: string) {
  const result = await loadSchedules(month, true, to, id);
  if (result.error)
    throw new LookupError("Google Calendar를 조회하지 못했습니다. 연결을 확인해 주세요.");
  return result;
}

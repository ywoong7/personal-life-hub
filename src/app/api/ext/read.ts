import { db, readHub } from "@/lib/data/database";
import { normalizePhone } from "@/lib/contacts";
import { normalizeRelationTag } from "@/lib/person-tags";
import { seoul, type Schedule } from "@/lib/schedule";
import { proposalId } from "@/lib/external-auth";
import { loadSchedules } from "../schedule/service";
import { ApiError, allowed, date, directions, eventTypes, invalid, missing, text } from "./common";

import { readNotes } from "./notes";
import { listGreetings } from "./greetings";

const includes = (value: string, q?: string) =>
  !q || value.normalize("NFC").toLowerCase().includes(q.normalize("NFC").toLowerCase());

function summary(s: Schedule) {
  return {
    id: s.id,
    title: s.title,
    start: s.start,
    end: s.end,
    kind: s.kind,
    personIds: s.people,
    restaurantId: s.restaurantId ?? null,
    version: s.version,
    etag: s.etag ?? null,
    google: s.google,
    allDay: s.allDay,
    cancelled: s.cancelled,
    readOnly: !!s.readOnly || s.allDay || s.cancelled,
  };
}
function fields(query: Record<string, string>, names: string[], detail: boolean) {
  allowed(query, ["fields"]);
  if (!query.fields) return [];
  const selected = query.fields.split(",");
  if (new Set(selected).size !== selected.length || selected.some((f) => !names.includes(f)))
    invalid("상세 조회 항목을 확인해 주세요.");
  if (!detail) throw new ApiError(403, "detail_forbidden", "이 키에는 상세 정보 조회 권한이 없습니다.");
  return selected;
}
function range(q: Record<string, string>) {
  if ((q.from && !date(q.from)) || (q.to && !date(q.to)) || (q.from && q.to && q.from > q.to))
    invalid("날짜 범위를 확인해 주세요.");
}
function page<T>(items: T[], q: Record<string, string>) {
  if ([q.limit, q.offset].some((v) => v && !/^\d+$/.test(v)))
    invalid("페이지 번호는 정수로 입력해 주세요.");
  const limit = Number(q.limit ?? 20),
    offset = Number(q.offset ?? 0);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50 ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 2147483647
  )
    invalid("limit은 1~50, offset은 0 이상의 정수입니다.");
  return { items: items.slice(offset, offset + limit), total: items.length, limit, offset };
}
export async function read(
  resource: string,
  id: string | undefined,
  params: URLSearchParams,
  detail: boolean,
) {
  const q: Record<string, string> = Object.create(null);
  for (const [k, v] of params) {
    if (Object.hasOwn(q, k)) invalid("중복된 검색 조건입니다.");
    q[k] = text(v);
  }
  if (id) text(id);
  const paging = ["limit", "offset"];
  if (resource === "notes") {
    const selected = id ? fields(q, ["body"], detail) : [];
    if (!id) allowed(q, [...paging, "kind"]);
    const notes = await readNotes(id, q.kind, selected.includes("body"));
    return id ? (notes[0] ?? missing()) : page(notes, q);
  }
  if (resource === "greetings") {
    if (id) missing();
    return page(await listGreetings(q), q);
  }
  if (resource === "people") {
    const { people } = await readHub();
    const describe = (p: (typeof people)[number]) => ({
      id: p.id,
      name: p.name,
      company: p.company,
      jobTitle: p.jobTitle,
      tags: p.tags,
      lastMet: p.lastMet,
    });
    if (id) {
      const selected = fields(q, ["phoneNumbers", "notes"], detail);
      const item = people.find((p) => p.id === id) ?? missing();
      return {
        ...describe(item),
        ...(selected.includes("phoneNumbers") ? { phoneNumbers: item.phoneNumbers } : {}),
        ...(selected.includes("notes")
          ? { notes: item.notes.map((n) => ({ date: n.date, text: n.text })) }
          : {}),
      };
    }
    allowed(q, [...paging, "q", "company", "tag", "phone"]);
    if (q.phone && !normalizePhone(q.phone)) invalid("전화번호를 확인해 주세요.");
    return page(
      people
        .filter(
          (p) =>
            includes(p.name, q.q) &&
            includes(p.company, q.company) &&
            (!q.tag || p.tags.includes(normalizeRelationTag(q.tag))) &&
            (!q.phone || p.phoneNumbers.some((n) => normalizePhone(n) === normalizePhone(q.phone))),
        )
        .map(describe),
      q,
    );
  }
  if (resource === "restaurants") {
    const { restaurants } = await readHub();
    const describe = (r: (typeof restaurants)[number]) => ({
      id: r.id,
      name: r.name,
      area: r.area,
      subLocation: r.subLocation,
      cuisineCategory: r.cuisineCategory,
      cuisines: r.cuisines,
      room: r.roomAvailability,
      rating: r.rating,
    });
    if (id) {
      const selected = fields(q, ["phone", "review", "address", "mapUrl"], detail);
      const item = restaurants.find((r) => r.id === id) ?? missing();
      return {
        ...describe(item),
        ...(selected.includes("phone") ? { phone: item.details.phone } : {}),
        ...(selected.includes("review") ? { review: item.review } : {}),
        ...(selected.includes("address") ? { address: item.details.address } : {}),
        ...(selected.includes("mapUrl") ? { mapUrl: item.details.mapLink } : {}),
      };
    }
    allowed(q, [...paging, "q", "area", "subLocation", "cuisine", "room", "minRating", "rating"]);
    if (q.room && !["yes", "no", "unknown"].includes(q.room)) invalid("룸 여부를 확인해 주세요.");
    if ([q.minRating, q.rating].some((r) => r && !/^[1-5]$/.test(r))) invalid("별점은 1~5입니다.");
    return page(
      restaurants
        .filter(
          (r) =>
            includes(r.name, q.q) &&
            includes(r.area, q.area) &&
            includes(r.subLocation, q.subLocation) &&
            (!q.cuisine || r.cuisines.some((c) => includes(c, q.cuisine))) &&
            (!q.room || q.room === r.roomAvailability) &&
            (!q.rating || r.rating === Number(q.rating)) &&
            (!q.minRating || (r.rating ?? 0) >= Number(q.minRating)),
        )
        .map(describe),
      q,
    );
  }
  if (resource === "schedules") {
    const selected = id ? fields(q, ["memo"], detail) : [];
    if (!id) {
      allowed(q, [...paging, "from", "to", "personId", "restaurantId", "q"]);
      range(q);
      if (!q.from || !q.to) invalid("일정 조회에는 from과 to가 필요합니다.");
    }
    const { events, error } = await loadSchedules((q.from ?? seoul()).slice(0, 7), true, q.to, id);
    if (error) throw new ApiError(503, "calendar_unavailable", "캘린더 연결을 확인해 주세요.");
    if (id) {
      const item = events.find((e) => !e.removed && e.id === id) ?? missing();
      return { ...summary(item), ...(selected.includes("memo") ? { memo: item.memo } : {}) };
    }
    return page(
      events
        .filter(
          (e) =>
            !e.removed &&
            e.start < q.to + "T24:00" &&
            e.end > q.from + "T00:00" &&
            (!q.personId || e.people.includes(q.personId)) &&
            (!q.restaurantId || e.restaurantId === q.restaurantId) &&
            includes(e.title, q.q),
        )
        .sort((a, b) => a.start.localeCompare(b.start))
        .map(summary),
      q,
    );
  }
  if (resource !== "events") missing();
  const selected = id ? fields(q, ["amount", "memo"], detail) : [];
  if (id && !proposalId(id)) missing();
  if (!id) {
    allowed(q, [...paging, "personId", "from", "to", "event_type", "direction", "q"]);
    range(q);
    if (
      (q.event_type && !eventTypes.includes(q.event_type)) ||
      (q.direction && !directions.includes(q.direction))
    )
      invalid();
  }
  const rows =
    await db()`select e.id,e.person_id as "personId",e.person_name as name,o.title,e.subject_kind as subject,
    e.event_type,e.direction,e.event_date::text as date,
    case when ${selected.includes("amount")} then e.amount end as amount,
    case when ${selected.includes("memo")} then e.memo end as memo
    from person_events e join person_occasions o on o.id=e.occasion_id
    where (${id ?? null}::uuid is null or e.id=${id ?? null}::uuid)
    and (${q.personId ?? null}::text is null or e.person_id=${q.personId ?? null})
    and (${q.event_type ?? null}::text is null or e.event_type=${q.event_type ?? null})
    and (${q.direction ?? null}::text is null or e.direction=${q.direction ?? null})
    and (${q.from ?? null}::date is null or e.event_date>=${q.from ?? null}::date)
    and (${q.to ?? null}::date is null or e.event_date<=${q.to ?? null}::date)
    order by e.event_date desc nulls last,e.created_at desc,e.id`;
  const items = rows
    .filter((r) => includes(r.title, q.q) || includes(r.name, q.q))
    .map(({ amount, memo, ...r }) => ({
      ...r,
      ...(selected.includes("amount") ? { amount } : {}),
      ...(selected.includes("memo") ? { memo } : {}),
    }));
  return id ? (items[0] ?? missing()) : page(items, q);
}

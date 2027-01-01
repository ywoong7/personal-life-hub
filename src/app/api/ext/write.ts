import { createHash } from "node:crypto";
import { db, readHub } from "@/lib/data/database";
import { callTool, type EventInput, type Proposal } from "../assistant/tools";
import {
  allowed,
  ApiError,
  date,
  directions,
  duplicate,
  eventTypes,
  invalid,
  missing,
  status,
  text,
} from "./common";

import { restaurantChanges, restaurantDetails, restaurantFields, updatePerson, updateRestaurant } from "./updates";
import { proposeNote } from "./notes";
import { proposeGreeting } from "./greetings";

type Input = Record<string, unknown>;
function strings(value: unknown, max: number) {
  if (!Array.isArray(value) || value.length > 20) invalid("목록은 최대 20개까지 입력해 주세요.");
  return value
    .map((v) => {
      const item = text(v, max);
      if (/[,，]|:::/.test(item)) invalid();
      return item;
    })
    .join(",");
}
async function event(input: Input): Promise<Proposal> {
  allowed(input, ["personId", "title", "event_type", "direction", "date", "amount", "memo"]);
  const type = text(input.event_type);
  const direction = text(input.direction);
  const amount = input.amount ?? null;
  if (!eventTypes.slice(0, 3).includes(type) || !directions.includes(direction))
    invalid("경조사 유형과 방향을 확인해 주세요.");
  if (
    (type !== "선물" || amount !== null) &&
    (typeof amount !== "number" || !Number.isInteger(amount) || amount < 1 || amount > 2147483647)
  )
    invalid("금액은 양의 정수로 입력해 주세요. 선물은 생략할 수 있습니다.");
  if (!date(input.date)) invalid("날짜를 확인해 주세요.");
  const item: EventInput = {
    personId: text(input.personId),
    title: text(input.title),
    type,
    direction,
    date: input.date as string,
    amount: amount as number | null,
    memo: input.memo === undefined ? "" : text(input.memo, 1000),
    subject: "개인",
  };
  const hub = await readHub();
  const person = hub.people.find((p) => p.id === item.personId) ?? missing();
  const existing =
    await db()`select e.id from person_events e join person_occasions o on e.occasion_id=o.id
    where e.person_id=${item.personId} and o.title=${item.title} and e.event_type=${item.type}
    and e.direction=${item.direction} and e.event_date=${item.date}::date`;
  if (existing.length) duplicate(existing.map((e) => e.id));
  const [occasion] =
    await db()`select id from person_occasions where title=${item.title} and greeting_year is not null`;
  if (occasion) invalid("인사 행사와 다른 제목을 입력해 주세요.");
  return {
    kind: "event",
    revision: hub.revision,
    item,
    label: "경조사 등록",
    after: [
      "대상  " + person.name + " · " + person.company + " (" + person.id + ")",
      "행사  " + item.title,
      "날짜  " + item.date,
      "유형  " + type + " · " + (direction === "given" ? "전달" : "수령"),
      "금액  " + (amount === null ? "미입력" : amount + "원"),
      "메모  " + (item.memo || "없음"),
    ].join("\n"),
  };
}

async function prepare(resource: string, id: string | undefined, input: Input): Promise<Proposal> {
  if (resource === "notes") return proposeNote(input, id);
  if (id && (resource === "people" || resource === "personNote"))
    return updatePerson(id, input, resource === "personNote");
  if (id && resource === "restaurants") return updateRestaurant(id, input);
  if (resource === "greetings") return proposeGreeting(input);
  if (resource === "events") return event(input);
  const args: Input = { ...input };
  let tool: string;
  if (resource === "people") {
    allowed(input, ["name", "company", "jobTitle", "phoneNumbers", "tags"]);
    tool = "create_person";
    if (input.phoneNumbers !== undefined) {
      args.phone = strings(input.phoneNumbers, 40);
      delete args.phoneNumbers;
    }
    if (input.tags !== undefined) args.tags = strings(input.tags, 80);
  } else if (resource === "restaurants") {
    allowed(input, ["name", "area", "subLocation", "category", "cuisine", ...restaurantFields]);
    for (const key of restaurantDetails) delete args[key];
    tool = "create_restaurant";
  } else {
    const keys = ["title", "start", "end", "personIds", "restaurantId", "kind", "memo"];
    allowed(input, id ? [...keys, "version", "etag"] : keys);
    tool = id ? "update_schedule" : "create_schedule";
    if (id) {
      if (
        !Number.isSafeInteger(input.version) ||
        Number(input.version) < 0 ||
        Number(input.version) > 2147483647 ||
        !keys.some((k) => k in input)
      )
        invalid("version과 변경할 항목을 지정해 주세요.");
      if (input.etag !== undefined && input.etag !== null) text(input.etag);
      args.id = id;
      delete args.version;
      delete args.etag;
    }
    if (input.personIds !== undefined) {
      args.people = strings(input.personIds, 200);
      delete args.personIds;
    }
    if (input.restaurantId !== undefined) {
      args.restaurant = input.restaurantId === null ? "" : text(input.restaurantId);
      delete args.restaurantId;
    }
  }
  for (const [key, value] of Object.entries(args)) {
    if (
      key === "rating" ||
      (["memo", "kind", "people", "restaurant", "tags", "phone", "subLocation"].includes(key) &&
        value === "")
    )
      continue;
    args[key] = text(value, key === "memo" ? 1000 : 200);
  }
  const result = await callTool(tool, JSON.stringify(args), {
    version: input.version as number,
    etag: input.etag as string,
  });
  if ("question" in result) {
    if (result.existingIds) duplicate(result.existingIds);
    if (result.conflict) throw new ApiError(409, "version_conflict", result.question);
    if (result.missing) missing();
    invalid(result.question);
  }
  if (!("proposal" in result)) invalid();
  const proposal = result.proposal;
  if (proposal.kind !== "restaurant" || !restaurantDetails.some((key) => key in input))
    return proposal;
  const details = Object.fromEntries(restaurantDetails.map((key) => [key, input[key]]));
  const changes = restaurantChanges(proposal.item, details);
  return {
    ...proposal,
    item: changes.item,
    after: proposal.after + "\n" + changes.after.split("\n").slice(1).join("\n"),
  };
}

export async function proposeExternal(req: Request, scope: string, resource: string, id?: string) {
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    invalid("application/json 형식이 필요합니다.");
  const raw = await req.text();
  if (raw.length > 12000) invalid("요청 본문이 너무 큽니다.");
  const input = JSON.parse(raw);
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const { requestId, ...data } = input;
  if (typeof requestId !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(requestId))
    invalid("고유 requestId를 지정해 주세요.");
  const hash = createHash("sha256")
    .update(
      JSON.stringify([
        req.method,
        resource,
        id,
        Object.entries(data).sort(([a], [b]) => a.localeCompare(b)),
      ]),
    )
    .digest("hex");
  const sql = db();
  const find = async () => {
    const [row] =
      await sql`select id,expires_at,result_id,greeting_results,request_hash,case when expires_at<=now() and state in ('pending','retry') then 'expired' else state end as state
      from assistant_proposals where session_hash=${scope} and request_id=${requestId}`;
    if (row && row.request_hash !== hash)
      throw new ApiError(409, "request_id_conflict", "다른 요청에는 새 requestId를 사용해 주세요.");
    return row;
  };
  const previous = await find();
  if (previous) return status(req, previous);
  const proposal = await prepare(resource, id, data);
  await sql`delete from assistant_proposals where expires_at<now()-interval '1 day'`;
  const [created] =
    await sql`insert into assistant_proposals(id,session_hash,payload,request_id,request_hash)
    values(${crypto.randomUUID()},${scope},${JSON.stringify(proposal)}::text::jsonb,${requestId},${hash})
    on conflict(session_hash,request_id) where request_id is not null do nothing
    returning id,state,expires_at,result_id`;
  return status(req, created ?? (await find()));
}

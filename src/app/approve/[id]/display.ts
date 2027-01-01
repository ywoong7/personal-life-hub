import type { Proposal } from "@/app/api/assistant/tools";
import type { GreetingResult } from "@/app/api/ext/greetings";
import { db } from "@/lib/data/database";
import { storedSchedule } from "@/lib/data/stored-schedule";
import type { Schedule, ScheduleRestaurant } from "@/lib/schedule";
import type { Person } from "@/types/entities";

type Contact = Pick<Person, "id" | "name" | "company" | "tags">;

function personName(people: Contact[], id: string, fallback: string) {
  const person = people.find((p) => p.id === id);
  if (!person) return fallback;
  const matches = people.filter((p) => p.name === person.name);
  if (matches.length === 1) return person.name;
  const detail = (p: Contact) => [p.tags.join(", "), p.company].filter(Boolean).join(" · ");
  const info = detail(person);
  const ambiguous = matches.some((p) => p.id !== id && detail(p) === info);
  const suffix = [info, ambiguous ? id.slice(-8) : ""].filter(Boolean).join(" · ");
  return person.name + " (" + suffix + ")";
}

function restaurantName(places: ScheduleRestaurant[], place: ScheduleRestaurant) {
  const title = (p: ScheduleRestaurant) => [p.name, p.area, p.subLocation].filter(Boolean).join(" · ");
  const name = title(place);
  const ambiguous = places.some((p) => p.id !== place.id && title(p) === name);
  return ambiguous ? name + " (" + place.id.slice(-8) + ")" : name;
}

function heading(summary: string, title: string) {
  const end = summary.indexOf("\n");
  return end < 0 ? title : title + summary.slice(end);
}

function scheduleSummary(
  summary: string,
  event: Pick<Schedule, "people" | "attendeeNames" | "restaurantId">,
  people: Contact[],
  places: ScheduleRestaurant[],
) {
  const names = event.people.map((id) =>
    personName(people, id, event.attendeeNames?.[id] ?? "연결 해제된 사람"),
  );
  const place = places.find((p) => p.id === event.restaurantId);
  const start = summary.indexOf("\n참석자  ");
  const end = summary.lastIndexOf("\n메모  ");
  if (start < 0 || end <= start) return summary;
  return [
    summary.slice(0, start),
    "참석자  " + (names.join(", ") || "없음"),
    "장소  " + (place ? restaurantName(places, place) : "없음"),
    summary.slice(end + 1),
  ].join("\n");
}

export async function approvalDisplay(proposal?: Proposal, results?: GreetingResult[]) {
  const { before, after } = proposal ?? {};
  const display = { before, after, names: {} as Record<string, string> };
  const kind = proposal?.kind;
  if (!results && (!kind || kind === "note" || kind === "person")) return display;
  const sql = db();
  const people = kind === "restaurant" || kind === "restaurantUpdate"
    ? []
    : await sql<Contact[]>`select p.id, p.name, coalesce(p.profile->>'company','') as company,
      array(select t.name from person_tags x join tags t on t.id=x.tag_id
        where x.person_id=p.id and t.kind='tags' order by t.position,t.id) as tags
      from people p`;
  const places = kind === "restaurant" || kind === "restaurantUpdate" || kind === "schedule"
    ? await sql<ScheduleRestaurant[]>`select id, name, area, sub_location as "subLocation" from restaurants`
    : [];

  if (proposal?.kind === "greeting" || results) {
    const recipients = proposal?.kind === "greeting" ? proposal.item.recipients : [];
    display.names = Object.fromEntries([...recipients, ...(results ?? [])].map((p) =>
      [p.personId, personName(people, p.personId, p.name)],
    ));
  } else if (proposal?.kind === "personUpdate" || proposal?.kind === "event") {
    const id = proposal.kind === "event" ? proposal.item.personId : proposal.item.id;
    const original = proposal.after.split("\n", 1)[0].replace(/ \([^()]+\)$/, "");
    const name = personName(people, id, original.replace(/^대상  /, ""));
    if (before) display.before = heading(before, name);
    display.after = heading(proposal.after, proposal.kind === "event" ? "대상  " + name : name);
  } else if (proposal?.kind === "restaurant" || proposal?.kind === "restaurantUpdate") {
    const name = restaurantName(places, proposal.item);
    if (proposal.kind === "restaurant") {
      display.after = heading(proposal.after, "식당  " + name);
    } else {
      const original = places.find((p) => p.id === proposal.item.id);
      if (before) display.before = heading(before, restaurantName(places, original ?? proposal.item));
      display.after = heading(proposal.after, name);
    }
  } else if (proposal?.kind === "schedule") {
    display.after = scheduleSummary(proposal.after, proposal.item, people, places);
    if (before) {
      const [row] = await sql`select data, version, restaurant_id from schedules where id=${proposal.item.id}`;
      if (row && row.version === proposal.item.version) {
        const previous = storedSchedule({
          data: row.data,
          version: row.version,
          restaurant_id: row.restaurant_id,
        });
        display.before = scheduleSummary(before, previous, people, places);
      } else if (!row && proposal.item.id.startsWith("google:") && proposal.item.version === 0) {
        // Google 단독 일정은 최초 연결 전에는 허브 참석자와 식당이 없다.
        display.before = scheduleSummary(before, { people: [] }, people, places);
      }
    }
  }
  return display;
}

import { restaurantKey } from "@/lib/data/backup";
import { readHub } from "@/lib/data/database";
import { findPhoneMatches, normalizePhone, uniquePhones, uniqueStrings } from "@/lib/contacts";
import { normalizeRelationTag, UNTAGGED } from "@/lib/person-tags";
import { mapAddress } from "@/lib/restaurants";
import type { Person, PersonNote, Restaurant } from "@/types/entities";
import { allowed, date, duplicate, invalid, missing, text } from "./common";

type Input = Record<string, unknown>;
export type PersonUpdate = Pick<Person, "id"> &
  Partial<Pick<Person, "company" | "jobTitle" | "phoneNumbers" | "tags">> & { note?: PersonNote };

function additions(value: unknown, max: number) {
  if (!Array.isArray(value) || !value.length || value.length > 20) invalid();
  return value.map((v) => text(v, max));
}

export async function updatePerson(id: string, input: Input, note: boolean) {
  const { people, revision } = await readHub();
  const person = people.find((p) => p.id === id) ?? missing();
  const item: PersonUpdate = { id };
  const identity = person.name + " · " + person.company + " (" + id + ")";
  if (note) {
    allowed(input, ["date", "text"]);
    if (!date(input.date)) invalid();
    const body = text(input.text, 1000);
    const existing = person.notes.filter((n) => n.date === input.date && n.text === body);
    if (existing.length) duplicate(existing.map((n) => n.id));
    item.note = { id: crypto.randomUUID(), date: String(input.date), text: body };
    return {
      kind: "personUpdate" as const,
      revision,
      item,
      label: "사람 메모 추가",
      after: identity + "\n" + input.date + "\n" + body,
    };
  }
  allowed(input, ["company", "jobTitle", "phoneNumbers", "tags"]);
  if (!Object.keys(input).length) invalid();
  const before = [identity],
    after = [identity];
  for (const key of ["company", "jobTitle"] as const) {
    if (input[key] === undefined) continue;
    const label = key === "company" ? "소속" : "직함";
    const value = text(input[key]);
    if (value === person[key]) continue;
    item[key] = value;
    before.push(label + "  " + person[key]);
    after.push(label + "  " + item[key]);
  }
  if (input.phoneNumbers !== undefined) {
    const values = additions(input.phoneNumbers, 40);
    if (values.some((v) => !normalizePhone(v))) invalid();
    const matches = findPhoneMatches(values, people, id);
    if (matches.length) duplicate(matches.map((p) => p.id));
    const existing = new Set(person.phoneNumbers.map(normalizePhone));
    const added = uniquePhones(values).filter((v) => !existing.has(normalizePhone(v)));
    if (added.length) {
      item.phoneNumbers = added;
      after.push("전화 추가  " + added.join(", "));
    }
  }
  if (input.tags !== undefined) {
    const tags = additions(input.tags, 80).map(normalizeRelationTag);
    if (tags.includes(UNTAGGED)) invalid();
    const added = uniqueStrings(tags).filter((t) => !person.tags.includes(t));
    if (added.length) {
      item.tags = added;
      after.push("태그 추가  " + added.join(", "));
    }
  }
  if (after.length === 1) duplicate([id]);
  return {
    kind: "personUpdate" as const,
    revision,
    item,
    label: "사람 수정",
    before: before.join("\n"),
    after: after.join("\n"),
  };
}

export const restaurantDetails = ["phone", "address", "mapUrl", "review"];
export const restaurantFields = [...restaurantDetails, "room", "rating"];

export function restaurantChanges(original: Restaurant, input: Input) {
  const item = {
    ...original,
    details: { ...original.details },
    updatedAt: new Date().toISOString(),
  };
  const before = [item.name + " · " + item.area + " (" + item.id + ")"],
    after = [...before];
  const change = (label: string, old: unknown, value: unknown) => {
    before.push(label + "  " + (old ?? "없음"));
    after.push(label + "  " + value);
  };
  if (input.name !== undefined) {
    item.name = text(input.name, 100);
    change("식당 이름", original.name, item.name);
  }
  if (input.category !== undefined) {
    item.cuisineCategory = text(input.category);
    change("음식 대분류", original.cuisineCategory, item.cuisineCategory);
  }
  if (input.addCuisines !== undefined && input.replaceCuisines !== undefined)
    invalid("세부 음식 태그는 추가와 전체 교체 중 하나만 선택해 주세요.");
  if (
    input.category !== undefined ||
    input.addCuisines !== undefined ||
    input.replaceCuisines !== undefined
  ) {
    const current = original.cuisines.filter((tag) => tag !== original.cuisineCategory);
    const requested = input.replaceCuisines !== undefined ? input.replaceCuisines : input.addCuisines;
    const clear = Array.isArray(input.replaceCuisines) && input.replaceCuisines.length === 0;
    const tags = requested === undefined || clear ? [] : additions(requested, 80);
    if (tags.some((tag) => /[,，]/.test(tag) || tag === item.cuisineCategory))
      invalid("세부 음식 태그는 대분류를 제외하고 한 항목씩 지정해 주세요.");
    const next = uniqueStrings(input.replaceCuisines === undefined ? [...current, ...tags] : tags)
      .filter((tag) => tag !== item.cuisineCategory);
    item.cuisines = [item.cuisineCategory, ...next];
    if (requested !== undefined || current.includes(item.cuisineCategory))
      change("세부 음식 태그", current.join(", ") || "없음", next.join(", ") || "없음");
  }
  if (input.phone !== undefined) {
    item.details.phone = text(input.phone, 40);
    if (!normalizePhone(item.details.phone)) invalid();
    change("전화", original.details.phone, item.details.phone);
  }
  if (input.address !== undefined) {
    item.details.address = text(input.address, 300);
    change("주소", original.details.address, item.details.address);
  }
  if (input.mapUrl !== undefined) {
    item.details.mapLink = mapAddress(text(input.mapUrl, 2000));
    if (!item.details.mapLink) invalid();
    change("지도", original.details.mapLink, item.details.mapLink);
  }
  if (input.review !== undefined) {
    item.review = text(input.review, 1000);
    change("후기", original.review, item.review);
  }
  if (input.room !== undefined) {
    if (input.room !== "yes" && input.room !== "no" && input.room !== "unknown") invalid();
    item.roomAvailability = input.room;
    change("룸", original.roomAvailability, item.roomAvailability);
  }
  if (input.rating !== undefined) {
    if (
      typeof input.rating !== "number" ||
      !Number.isInteger(input.rating) ||
      input.rating < 1 ||
      input.rating > 5
    )
      invalid();
    item.rating = input.rating as Restaurant["rating"];
    item.status = "visited";
    change("별점", original.rating, item.rating);
  }
  return { item, before: before.join("\n"), after: after.join("\n") };
}

export async function updateRestaurant(id: string, input: Input) {
  allowed(input, [...restaurantFields, "name", "category", "addCuisines", "replaceCuisines"]);
  if (!Object.keys(input).length) invalid();
  const { restaurants, categories, revision } = await readHub();
  const original = restaurants.find((r) => r.id === id) ?? missing();
  const changes = restaurantChanges(original, input);
  if (input.category !== undefined && !categories.includes(changes.item.cuisineCategory))
    invalid("등록된 음식 대분류를 선택해 주세요. " + categories.join(", "));
  if (changes.item.name !== original.name) {
    const key = restaurantKey(changes.item);
    const matches = restaurants.filter((r) => r.id !== id && restaurantKey(r) === key);
    if (matches.length) duplicate(matches.map((r) => r.id));
  }
  return {
    kind: "restaurantUpdate" as const,
    revision,
    label: "식당 수정",
    ...changes,
  };
}

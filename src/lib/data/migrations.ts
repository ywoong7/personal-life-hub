import type { Person, Restaurant } from "@/types/entities";
import { normalizePhone, uniqueStrings, uniquePhones } from "@/lib/contacts";
import { migrateLocation, categorizeCuisine, emptyRestaurantDetails, isCuisineCategory } from "@/lib/restaurants";
import { normalizeRelationTag } from "@/lib/person-tags";
import { isBirthday } from "@/lib/birthdays";
import { localDate } from "@/lib/dates";

type LegacyPerson = Omit<Person, "notes" | "phoneNumbers" | "emails" | "company" | "jobTitle" | "sourceTags"> & Partial<Pick<Person, "phoneNumbers" | "emails" | "company" | "jobTitle" | "sourceTags">> & { notes: Person["notes"] | string };
type LegacyRestaurant = Partial<Pick<Restaurant, "area" | "subLocation">> & Omit<Restaurant, "area" | "subLocation"> & { location?: string };

export function migratePerson(value: unknown): Person {
  const old = value as LegacyPerson;
  const original = old.contact ?? "";
  const contactIsPhone = !old.phoneNumbers && !!normalizePhone(original);
  const contactIsEmail = !old.emails && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(original.trim());
  const notes = Array.isArray(old.notes) ? old.notes : old.notes?.trim() ? [{
    id: old.id,
    date: old.lastMet ?? (old.createdAt ? old.createdAt.slice(0, 10) : localDate()),
    text: old.notes,
  }] : [];
  return {
    ...old,
    contact: contactIsPhone || contactIsEmail ? "" : original,
    phoneNumbers: uniquePhones([...(old.phoneNumbers ?? []), ...(contactIsPhone ? [original] : [])]),
    emails: uniqueStrings([...(old.emails ?? []), ...(contactIsEmail ? [original] : [])]),
    company: old.company ?? "", jobTitle: old.jobTitle ?? "",
    sourceTags: Array.isArray(old.sourceTags) ? uniqueStrings(old.sourceTags) : ["기본"],
    tags: uniqueStrings((old.tags ?? []).map(normalizeRelationTag)),
    birthday: isBirthday(old.birthday) ? old.birthday : null,
    notes,
  };
}

export function migrateRestaurant(value: unknown): Restaurant {
  const { location, ...old } = value as LegacyRestaurant;
  const migrated = migrateLocation(location ?? (!old.subLocation?old.area:"") ?? "");
  return {
    ...old, area: !old.subLocation && !location && migrated.subLocation ? migrated.area : old.area ?? migrated.area, subLocation: old.subLocation || migrated.subLocation,
    cuisineCategory: isCuisineCategory(old.cuisineCategory) ? old.cuisineCategory : categorizeCuisine(old.cuisines ?? []),
    roomAvailability: old.roomAvailability === "yes" || old.roomAvailability === "no" ? old.roomAvailability : "unknown",
    details: { ...emptyRestaurantDetails(), ...old.details },
  };
}

import type { Person, PersonInput, PersonNote } from "@/types/entities";
import { mergeBirthdays } from "./birthdays";

export const DEFAULT_SOURCES = ["기본", "해외파견", "기타"] as const;
export const uniqueStrings = (values: string[]) => [...new Set(values.map(v => v.trim()).filter(Boolean))];

/** Match Korean domestic/international formats, but never guess another country's code. */
export function normalizePhone(raw: string): string {
  const value = raw.trim().replace(/[\s().-]/g, "").replace(/^00/, "+");
  if (!/^\+?\d{7,15}$/.test(value)) return "";
  if (/^\+82[1-9]\d{6,10}$/.test(value)) return "0" + value.slice(3);
  return value;
}

function uniquePhones(values: string[]): string[] {
  const seen = new Set<string>();
  return uniqueStrings(values).filter(value => {
    const key = normalizePhone(value) || value;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}

export function findPhoneMatches(phoneNumbers: string[], people: Person[], excludeId?: string) {
  const keys = new Set(phoneNumbers.map(normalizePhone).filter(Boolean));
  return people.filter(p => p.id !== excludeId && p.phoneNumbers.some(phone => keys.has(normalizePhone(phone))));
}

export function mergeNotes(a: PersonNote[], b: PersonNote[]): PersonNote[] {
  const seen = new Set<string>();
  return [...a, ...b].filter(note => {
    const key = JSON.stringify([note.date, note.text.trim()]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((x, y) => y.date.localeCompare(x.date));
}

/** Future import adapter: preserve existing values; return conflicting scalar fields for review.
 * Do not automatically apply this to shared/ambiguous phone matches.
 */
export function mergePersonInputs(existing: PersonInput, incoming: PersonInput) {
  const conflicts: Array<"name" | "company" | "jobTitle" | "contact" | "birthday"> = [];
  const scalar = (key: "name" | "company" | "jobTitle" | "contact") => {
    const old = existing[key].trim(), next = incoming[key].trim();
    if (old && next && old !== next) conflicts.push(key);
    return old || next;
  };
  const birthdayResult = mergeBirthdays(existing.birthday,incoming.birthday);
  if(birthdayResult.conflict) conflicts.push("birthday");
  const input: PersonInput = {
    birthday: birthdayResult.birthday,
    name: scalar("name"), company: scalar("company"), jobTitle: scalar("jobTitle"), contact: scalar("contact"),
    phoneNumbers: uniquePhones([...existing.phoneNumbers, ...incoming.phoneNumbers]),
    emails: uniqueStrings([...existing.emails, ...incoming.emails]),
    tags: uniqueStrings([...existing.tags, ...incoming.tags]),
    sourceTags: uniqueStrings([...existing.sourceTags, ...incoming.sourceTags]),
    lastMet: [existing.lastMet, incoming.lastMet].filter((v): v is string => !!v).sort().at(-1) ?? null,
    notes: mergeNotes(existing.notes, incoming.notes),
  };
  return { input, conflicts };
}

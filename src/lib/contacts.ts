import type { Person, PersonInput, PersonNote } from "@/types/entities";
import { mergeBirthdays } from "./birthdays";

export const DEFAULT_SOURCES = ["기본", "부동산", "제네바", "두바이"] as const;
export const uniqueStrings = (values: string[]) => [
  ...new Set(values.map((v) => v.trim()).filter(Boolean)),
];

/** Match Korean domestic/international formats, but never guess another country's code. */
export function normalizePhone(raw: string): string {
  const value = raw
    .trim()
    .replace(/[\s().-]/g, "")
    .replace(/^00/, "+");
  if (!/^\+?\d{7,15}$/.test(value)) return "";
  if (/^\+82[1-9]\d{6,10}$/.test(value)) return "0" + value.slice(3);
  return value;
}

export function formatPhone(value: string) {
  const raw = value.trim();
  if (!/^[0-9 ().-]+$/.test(raw)) return raw;
  const digits = raw.replace(/[^0-9]/g, "");
  return digits.match(/^010\d{8}$/)
    ? digits.replace(/^(010)(\d{4})(\d{4})$/, "$1-$2-$3")
    : /^02\d{7,8}$/.test(digits)
      ? digits.replace(/^(02)(\d{3,4})(\d{4})$/, "$1-$2-$3")
      : /^(0(?:1[16789]|3[1-3]|4[1-4]|5[1-5]|6[1-4]|70))\d{7,8}$/.test(digits)
        ? digits.replace(/^(0\d{2})(\d{3,4})(\d{4})$/, "$1-$2-$3")
        : raw;
}
export function uniquePhones(values: string[]): string[] {
  const seen = new Set<string>();
  return uniqueStrings(
    values.flatMap((v) => v.split(":::")).map(formatPhone),
  ).filter((value) => {
    const key = normalizePhone(value) || value;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function findPhoneMatches(
  phoneNumbers: string[],
  people: Person[],
  excludeId?: string,
) {
  const keys = new Set(phoneNumbers.map(normalizePhone).filter(Boolean));
  return people.filter(
    (p) =>
      p.id !== excludeId &&
      p.phoneNumbers.some((phone) => keys.has(normalizePhone(phone))),
  );
}

export function mergeNotes(a: PersonNote[], b: PersonNote[]): PersonNote[] {
  const seen = new Set<string>();
  return [...a, ...b]
    .filter((note) => {
      const key = JSON.stringify([note.date, note.text.trim(), note.original]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((x, y) => y.date.localeCompare(x.date));
}

/** Future import adapter: preserve existing values; return conflicting scalar fields for review.
 * Do not automatically apply this to shared/ambiguous phone matches.
 */
export function mergePersonInputs(
  existing: PersonInput,
  incoming: PersonInput,
) {
  const conflicts: Array<
    "name" | "company" | "jobTitle" | "contact" | "birthday"
  > = [];
  const scalar = (key: "name" | "company" | "jobTitle" | "contact") => {
    const old = existing[key].trim(),
      next = incoming[key].trim();
    if (old && next && old !== next) conflicts.push(key);
    return old || next;
  };
  const birthdayResult = mergeBirthdays(existing.birthday, incoming.birthday);
  if (birthdayResult.conflict) conflicts.push("birthday");
  const input: PersonInput = {
    birthday: birthdayResult.birthday,
    name: scalar("name"),
    company: scalar("company"),
    jobTitle: scalar("jobTitle"),
    contact: scalar("contact"),
    phoneLabels: { ...incoming.phoneLabels, ...existing.phoneLabels },
    phoneNumbers: uniquePhones([
      ...existing.phoneNumbers,
      ...incoming.phoneNumbers,
    ]),
    emails: uniqueStrings([...existing.emails, ...incoming.emails]),
    tags: uniqueStrings([...existing.tags, ...incoming.tags]),
    sourceTags: uniqueStrings([...existing.sourceTags, ...incoming.sourceTags]),
    lastMet:
      [existing.lastMet, incoming.lastMet]
        .filter((v): v is string => !!v)
        .sort()
        .at(-1) ?? null,
    notes: mergeNotes(existing.notes, incoming.notes),
  };
  return { input, conflicts };
}

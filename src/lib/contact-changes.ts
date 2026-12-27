import type { Person } from "@/types/entities";
import { normalizePhone } from "./contacts";

const fields = ["name", "phoneNumbers", "emails", "company", "jobTitle", "birthday"] as const;
type Field = typeof fields[number];
type ContactValues = Pick<Person, Field>;
type Baseline = Record<Field, string>;
type Decision = "unchanged" | "review" | "toGoogle" | "toHub";

export function contactBaseline(person: ContactValues): Baseline {
  const text = (value: string) => value.trim().normalize("NFC");
  const phones = person.phoneNumbers.map(value => normalizePhone(value) || text(value));
  const emails = person.emails.map(value => text(value).toLowerCase());
  const birthday = person.birthday;
  return {
    name: text(person.name),
    phoneNumbers: JSON.stringify([...new Set(phones)].sort()),
    emails: JSON.stringify([...new Set(emails)].sort()),
    company: text(person.company),
    jobTitle: text(person.jobTitle),
    birthday: birthday ? JSON.stringify([birthday.calendar, birthday.year, birthday.month, birthday.day, birthday.leapMonth]) : "",
  };
}

// A field needs a shared starting value before unilateral changes can be propagated.
export function decideChanges(hub: ContactValues, google: ContactValues, previous: Partial<Baseline>) {
  const local = contactBaseline(hub);
  const remote = contactBaseline(google);
  return fields.map(field => {
    const a = local[field], b = remote[field], initial = previous[field];
    let decision: Decision = "review";
    if (a === b) decision = "unchanged";
    else if (initial !== undefined && (a === initial || b === initial) && (a === initial ? b : a) !== "" && (a === initial ? b : a) !== "[]") {
      const list = field === "phoneNumbers" || field === "emails";
      const removesValue = list && (JSON.parse(initial) as string[]).some(value =>
        !JSON.parse(a).includes(value) || !JSON.parse(b).includes(value));
      if (!removesValue && a === initial) decision = "toHub";
      if (!removesValue && b === initial) decision = "toGoogle";
    }
    return { field, decision };
  });
}

import type { Person } from "@/types/entities";
import { isBirthday, mergeBirthdays, readLunarContactField } from "./birthdays";
import { normalizePhone } from "./contacts";
import type { Contact } from "./google-contacts";

export const categories = ["자동 연결 후보", "검토 필요", "Google 전용", "허브 전용"] as const;
type Category = typeof categories[number];
type RecordView = Pick<Person, "id" | "name" | "phoneNumbers" | "emails" | "company" | "jobTitle" | "birthday">;
export type Comparison = {
  category: Category;
  reason: string;
  google: RecordView[];
  hub: RecordView[];
};

export function fromGoogle(contact: Contact): RecordView {
  const job = contact.organizations?.find(item => item.metadata?.primary) ?? contact.organizations?.[0];
  const date = contact.birthdays?.find(item => item.metadata?.primary)?.date ?? contact.birthdays?.[0]?.date;
  const birthday = date && { ...date, year: date.year || null, calendar: "solar", leapMonth: false };
  return {
    id: contact.resourceName,
    name: contact.names?.find(n => n.metadata?.primary)?.displayName ?? contact.names?.[0]?.displayName ?? "",
    phoneNumbers: contact.phoneNumbers?.map(p => p.value).filter(Boolean) ?? [],
    emails: contact.emailAddresses?.map(e => e.value).filter(Boolean) ?? [],
    company: job?.name ?? "",
    jobTitle: job?.title ?? "",
    birthday: readLunarContactField(contact.userDefined) ?? (isBirthday(birthday) ? birthday : null),
  };
}

const clean = (text: string) => text.trim().normalize("NFC").toLowerCase();
const phones = (person: RecordView) => person.phoneNumbers.map(normalizePhone).filter(Boolean);
const emails = (person: RecordView) => person.emails.map(clean).filter(Boolean);
const sameValues = (a: string[], b: string[]) => a.every(x => b.includes(x)) && b.every(x => a.includes(x));

function reason(a: RecordView, b: RecordView) {
  const differences = [];
  if (!clean(a.name) || clean(a.name) !== clean(b.name)) differences.push("이름 확인");
  if (!phones(a).some(p => phones(b).includes(p))) differences.push("전화번호 일치 없음");
  else if (!sameValues(phones(a), phones(b))) differences.push("전화번호 차이");
  if (!sameValues(emails(a), emails(b))) differences.push("이메일 차이");
  if (clean(a.company) !== clean(b.company)) differences.push("회사 차이");
  if (clean(a.jobTitle) !== clean(b.jobTitle)) differences.push("직책 차이");
  if (mergeBirthdays(a.birthday, b.birthday).conflict || !!a.birthday !== !!b.birthday) differences.push("생일 차이");
  return differences.join(" · ");
}

export function compareContacts(contacts: Contact[], people: Person[]): Comparison[] {
  const google = contacts.map(fromGoogle);
  const hub = people.map(({ id, name, phoneNumbers, emails, company, jobTitle, birthday }) =>
    ({ id, name, phoneNumbers, emails, company, jobTitle, birthday }));
  const records = [...google, ...hub];
  const keys = records.map(person => [
    ...phones(person).map(p => "phone:" + p),
    ...emails(person).map(e => "email:" + e),
  ]);
  const index = new Map<string, number[]>();
  keys.forEach((values, id) => {
    for (const key of values) {
      if (!index.has(key)) index.set(key, []);
      index.get(key)!.push(id);
    }
  });
  const seen = new Set<number>();
  const groups: Comparison[] = [];
  records.forEach((_, start) => {
    if (seen.has(start)) return;
    const ids = [start];
    seen.add(start);
    const group: Comparison = { category: "검토 필요", reason: "", google: [], hub: [] };
    for (const id of ids) {
      (id < google.length ? group.google : group.hub).push(records[id]);
      for (const key of keys[id]) {
        for (const other of index.get(key) ?? []) {
          if (!seen.has(other)) {
            ids.push(other);
            seen.add(other);
          }
        }
        index.delete(key);
      }
    }
    if (ids.length > 2 || group.google.length > 1 || group.hub.length > 1) {
      group.reason = "전화번호 또는 이메일을 공유하는 기록";
    } else if (ids.length === 1) {
      group.category = group.google.length ? "Google 전용" : "허브 전용";
      group.reason = "일치하는 전화번호나 이메일 없음";
    } else {
      group.reason = reason(group.google[0], group.hub[0]);
      if (!group.reason) {
        group.category = "자동 연결 후보";
        group.reason = "이름과 전화번호 일치";
      }
    }
    groups.push(group);
  });
  return groups;
}

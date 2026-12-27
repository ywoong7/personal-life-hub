import { createHash } from "node:crypto";
import { db, readHub } from "./data/database";
import { configuration, connection, accessToken, readGoogle, writeScope, type Contact } from "./google-contacts";
import { fromGoogle } from "./compare-contacts";
import { normalizePhone } from "./contacts";
import { displayBirthday } from "./birthdays";

const labels = { name: "이름", phoneNumbers: "전화번호", emails: "이메일", company: "회사", jobTitle: "직책", birthday: "생일" };
type Field = keyof typeof labels;
const fields = Object.keys(labels) as Field[];
const mask = "metadata,names,phoneNumbers,emailAddresses,organizations,birthdays";

export async function syncView(id: string) {
  const config = configuration();
  const row = config && await connection();
  if (!config || !row || row.account_email !== config.email) throw Error("account");
  const [links, hub] = await Promise.all([
    db()`select person_id,resource_name,auto_baseline,auto_status,auto_checked from google_contact_links where account_email=${config.email}`, readHub()
  ]);
  const people = hub.people.filter(p => links.some(l => l.person_id === p.id)).map(p => ({id:p.id,name:p.name, status:links.find(l => l.person_id === p.id)?.auto_status}));
  const person: import("@/types/entities").Person | undefined = hub.people.find(p => p.id === id);
  const link = links.find(l => l.person_id === id);
  if (!person || !link || link.auto_status === "missing") return { people };
  if (!/^people\/[a-zA-Z0-9_-]+$/.test(link.resource_name)) throw Error("resource");
  const token = await accessToken(config, row.encrypted_token);
  const url = "https://people.googleapis.com/v1/" + link.resource_name;
  const contact: Contact = await readGoogle(url + "?personFields=" + mask + "&sources=READ_SOURCE_TYPE_CONTACT", token.access_token);
  const source = contact.metadata?.sources?.find(s => s.type === "CONTACT");
  if (!source?.etag || contact.resourceName !== link.resource_name) throw Error("source");
  const google = fromGoogle(contact);
  const snapshot = createHash("sha256").update(JSON.stringify([id,hub.revision,contact.resourceName,source.etag])).digest("hex");
  const differences = fields.flatMap(field => {
    const format = (record: typeof google) => {
      const value = record[field];
      if (Array.isArray(value)) return value.join(" · ");
      if (typeof value === "string") return value;
      return value ? displayBirthday(value) : "";
    };
    const left = format(google), right = format(person);
    if (field === "phoneNumbers" && google.phoneNumbers.map(normalizePhone).join("|") === person.phoneNumbers.map(normalizePhone).join("|") && google.phoneNumbers.every(normalizePhone) && person.phoneNumbers.every(normalizePhone)) return [];
    if (left === right) return [];
    const complex =
      ((field === "company" || field === "jobTitle") && (contact.organizations?.length ?? 0) > 1) ||
      (field === "birthday" && ((contact.birthdays?.length ?? 0) > 1 || person.birthday?.calendar === "lunar"));
    return [{field,label:labels[field],left,right,fromGoogle:!!left && !complex,toGoogle:!!right && !complex && (field !== "name" || !contact.names?.some(n => n.familyName || n.middleName || n.honorificPrefix || n.honorificSuffix) && (contact.names?.length ?? 0) <= 1)}];
  });
  return { people, person, paused:row.auto_paused, automatic:link.auto_baseline, checked:link.auto_checked, google, contact, source, snapshot, differences, row, revision:hub.revision, url, token,
    writable: token.scope?.split(" ").includes(writeScope) === true };
}

export async function applySync(form: FormData) {
  const id = String(form.get("id") ?? "");
  const view = await syncView(id);
  if (!view.person || view.snapshot !== form.get("snapshot")) return "stale";
  return saveField(view, form.get("field"), form.get("direction"));
}

export async function saveField(view: Awaited<ReturnType<typeof syncView>>, key: unknown, direction: unknown, automatic = false) {
  if (!view.person || !view.differences) return "stale";
  const { person, google, contact, source, token, url, revision, row } = view;
  const id = person.id;
  const change = view.differences.find(item => item.field === key);
  if (!change) return "stale";
  const field = change.field;

  if (direction === "hub" && change.fromGoogle) {
    return db().begin(async sql => {
      const [current] = await sql`update hub_state set revision=revision+1 where revision=${revision} returning revision`;
      if (!current) return "stale";
      const [linked] = await sql`select person_id from google_contact_links where person_id=${id}
        and account_email=${row.account_email} and resource_name=${contact.resourceName} and (not ${automatic} or exists(select 1 from google_contacts_connection where account_email=${row.account_email} and not auto_paused)) for update`;
      if (!linked) throw Error("link");
      if (field === "name") await sql`update people set name=${google.name},updated_at=now() where id=${id}`;
      else if (field === "birthday") await sql`update people set birthday=${JSON.stringify(google.birthday)}::text::jsonb,updated_at=now() where id=${id}`;
      else {
        const patch: Record<string, unknown> = { [field]: google[field] };
        if (field === "phoneNumbers") {
          patch.phoneLabels = Object.fromEntries(google.phoneNumbers.map(number => {
            const old = person.phoneNumbers.find(value => normalizePhone(value) === normalizePhone(number));
            return [number, old ? person.phoneLabels?.[old] : undefined];
          }).filter(([,label]) => label));
          const keys = google.phoneNumbers.map(normalizePhone).filter(Boolean);
          await sql`update people set phone_keys=${keys},profile=profile || ${JSON.stringify(patch)}::text::jsonb,updated_at=now() where id=${id}`;
        } else await sql`update people set profile=profile || ${JSON.stringify(patch)}::text::jsonb,updated_at=now() where id=${id}`;
      }
      return "hub";
    });
  }
  if (direction !== "google" || !change.toGoogle || !view.writable) return "blocked";
  return db().begin(async sql => {
  const [current] = await sql`select revision::text from hub_state for update`;
  const [linked] = await sql`select person_id from google_contact_links where person_id=${id}
    and account_email=${row.account_email} and resource_name=${contact.resourceName}
    and (not ${automatic} or exists(select 1 from google_contacts_connection where account_email=${row.account_email} and not auto_paused)) for update`;
  if (!linked) return "stale";
  if (current.revision !== revision) return "stale";
  const target = { name:"names", emails:"emailAddresses", phoneNumbers:"phoneNumbers", company:"organizations", jobTitle:"organizations", birthday:"birthdays" }[field];
  const list = (values:string[], existing?: {value:string;type?:string}[]) => values.map(value => ({
    value, type:existing?.find(item => item.value === value || !!normalizePhone(value) && normalizePhone(item.value) === normalizePhone(value))?.type,
  }));
  const values = field === "name" ? [{givenName:person.name}] :
    field === "emails" ? list(person.emails,contact.emailAddresses) :
    field === "phoneNumbers" ? list(person.phoneNumbers,contact.phoneNumbers) :
    field === "birthday" ? [{date:{year:person.birthday?.year ?? undefined,month:person.birthday?.month,day:person.birthday?.day}}] :
    [{...contact.organizations?.[0], metadata:undefined, [field === "company" ? "name" : "title"]:person[field]}];
  const response = await fetch(url + ":updateContact?updatePersonFields=" + target, {
    method:"PATCH", cache:"no-store", signal:AbortSignal.timeout(10000),
    headers:{Authorization:"Bearer " + token.access_token,"Content-Type":"application/json"},
    body:JSON.stringify({resourceName:contact.resourceName,metadata:{sources:[source]},[target]:values}),
  });
  if (response.status === 400 && (await response.json()).error?.details?.some((d:{reason:string}) => d.reason === "failedPrecondition")) return "stale";
  return response.ok ? "google" : "failed";
  });
}

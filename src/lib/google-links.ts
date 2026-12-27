import { createHash, randomUUID } from "node:crypto";
import { db, readHub } from "./data/database";
import { allContacts, configuration, connection } from "./google-contacts";
import { compareContacts, fromGoogle } from "./compare-contacts";
import { normalizePhone, uniquePhones } from "./contacts";

export async function review() {
  const config = configuration();
  const row = config && await connection();
  if (!config || !row || row.account_email !== config.email) throw Error("connection");
  const [contacts, hub, links] = await Promise.all([
    allContacts(config, row.encrypted_token), readHub(),
    db()`select resource_name, person_id from google_contact_links where account_email = ${config.email}`,
  ]);
  const linkedGoogle = new Set(links.map(link => link.resource_name));
  const linkedHub = new Set(links.map(link => link.person_id));
  const available = contacts.filter(c => !linkedGoogle.has(c.resourceName));
  const people = hub.people.filter(p => !linkedHub.has(p.id));
  const groups = compareContacts(available, people);
  const byGoogle = new Map(available.map(c => [c.resourceName, c]));

  const snapshot = createHash("sha256").update(JSON.stringify([
    config.email, hub.revision, groups.map(g => [g.google, g.hub]),
  ])).digest("hex");
  return { contacts, hub, links, groups, byGoogle, snapshot, row };
}

export async function saveSelection(form: FormData) {
  const data = await review();
  if (form.get("snapshot") !== data.snapshot) return "stale";
  const imports = form.getAll("import");
  const google = form.get("google");
  const hub = form.get("hub");
  const linking = typeof google === "string" && typeof hub === "string";
  if (linking ? imports.length > 0 : !imports.length || google !== null || hub !== null) return "invalid";
  const selected = linking ? [google] : imports;
  if (new Set(selected).size !== selected.length) return "invalid";
  const candidates = new Set(data.groups.filter(g => g.category === "Google 전용").map(g => g.google[0].id));
  if (linking && !data.groups.some(g => g.google.some(p => p.id === google) && g.hub.some(p => p.id === hub))) return "invalid";
  const records: { contact: import("./google-contacts").Contact; personId: string }[] = [];
  for (const id of selected) {
    if (typeof id !== "string" || !id || (!linking && !candidates.has(id))) return "invalid";
    const contact = data.byGoogle.get(id);
    if (!contact || (!linking && !fromGoogle(contact).name.trim())) return "invalid";
    records.push({ contact, personId: linking ? hub : randomUUID() });
  }
  return db().begin(async sql => {
    const [active] = await sql`select singleton from google_contacts_connection
      where account_email = ${data.row.account_email} and encrypted_token = ${data.row.encrypted_token} for update`;
    if (!active) return "stale";
    const [revision] = await sql`update hub_state set revision=revision+1 where revision=${data.hub.revision} returning revision`;
    if (!revision) return "stale";
    for (const { contact, personId } of records) {
      if (!linking) {
        const person = fromGoogle(contact);
        const phoneNumbers = uniquePhones(person.phoneNumbers);
        const profile = { phoneNumbers, emails: person.emails, company: person.company,
          jobTitle: person.jobTitle, contact: "", phoneLabels: {} };
        await sql`insert into people (id,name,phone_keys,profile,birthday,notes,created_at,updated_at)
          values (${personId},${person.name.trim()},${phoneNumbers.map(normalizePhone).filter(Boolean)},
          ${JSON.stringify(profile)}::jsonb,nullif(${JSON.stringify(person.birthday)}::jsonb, 'null'::jsonb),'[]'::jsonb,now(),now())`;
      }
      await sql`insert into google_contact_links (account_email,resource_name,person_id)
        values (${data.row.account_email},${contact.resourceName},${personId})`;
    }
    return linking ? "linked" : "imported";
  });
}

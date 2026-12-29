import { fingerprint, mergeAdditional } from "./google-additions";
import { lunarContactField } from "./birthdays";
import { contactBaseline } from "./contact-changes";
import { createHash, randomUUID } from "node:crypto";
import { db, readHub } from "./data/database";
import { accessToken, allContacts, accountConfig, writeScope } from "./google-contacts";
import { compareContacts, fromGoogle } from "./compare-contacts";
import { normalizePhone, uniquePhones } from "./contacts";

export async function review(source = "기본") {
  const {config,row} = await accountConfig(source);
  const [contacts, hub, links, additions, removed, allLinks] = await Promise.all([
    allContacts(config, row.encrypted_token), readHub(),
    db()`select resource_name, person_id, auto_baseline, auto_status, label_baseline from google_contact_links where account_email = ${config.email}`,
    db()`select resource_name, fingerprint from google_contact_additions where account_email = ${config.email}`,
    db()`select resource_name from google_contact_removed where account_email = ${config.email}`,
    db()`select person_id from google_contact_links`,
  ]);
  const linkedGoogle = new Set(links.map(link => link.resource_name));
  const linkedHub = new Set(allLinks.map(link => link.person_id));
  const currentHub = new Set(links.map(link => link.person_id));
  const handled = new Map(additions.map(a => [a.resource_name, a.fingerprint]));
  const available = contacts.filter(c => !linkedGoogle.has(c.resourceName) && handled.get(c.resourceName) !== fingerprint(c));
  const people = hub.people.filter(p => !linkedHub.has(p.id) && (!p.sourceTags.length || p.sourceTags.includes(source)));
  const groups = compareContacts(available, people);
  const names = new Set(hub.people.map(p => p.name.trim().normalize("NFC").toLowerCase()));
  const fullGroups = compareContacts(contacts, hub.people);
  const ambiguous = new Set(fullGroups.filter(g => g.category !== "Google 전용").flatMap(g => g.google.map(p => p.id)));
  for (const group of groups) {
    if (group.category !== "Google 전용") continue;
    const person = group.google[0];
    const name = person.name.trim().normalize("NFC").toLowerCase();
    if (!name || names.has(name) || ambiguous.has(person.id) || removed.some(r => r.resource_name === person.id)) {
      group.category = "검토 필요";
      group.reason = !name ? "이름 확인" : names.has(name) ? "허브에 같은 이름이 있습니다" :
        ambiguous.has(person.id) ? "기존 연결과 연락처가 겹칩니다" : "허브에서 삭제한 연결입니다";
    }
  }
  const byGoogle = new Map(available.map(c => [c.resourceName, c]));

  const snapshot = createHash("sha256").update(JSON.stringify([
    config.email, hub.revision, groups.map(g => [g.google, g.hub]),
  ])).digest("hex");
  return { config, contacts, hub, links, linkedHub, currentHub, groups, byGoogle, snapshot, row, removed: new Set(removed.map(r => r.resource_name)) };
}

export async function saveSelection(form: FormData) {
  const data = await review(String(form.get("source") ?? "기본"));
  if (form.get("snapshot") !== data.snapshot) return "stale";
  const extra = form.get("additional");
  if (typeof extra === "string") {
    const personId = form.get("hub");
    const contact = data.byGoogle.get(extra);
    if (!contact || typeof personId !== "string" || !data.links.some(l => l.person_id === personId)) return "invalid";
    return mergeAdditional(personId, contact, data.hub.revision, data.row.source_name);
  }
  const batch = form.get("batch");
  if (batch !== null) return linkCandidates(data, batch);
  const send = form.get("send");
  if (typeof send === "string") return sendToGoogle(data, send);
  const imports = form.getAll("import");
  const google = form.get("google");
  const hub = form.get("hub");
  const linking = typeof google === "string" && typeof hub === "string";
  if (linking ? imports.length > 0 : !imports.length || google !== null || hub !== null) return "invalid";
  const selected = linking ? [google] : imports;
  if (new Set(selected).size !== selected.length) return "invalid";
  const candidates = new Set(data.groups.filter(g => g.category === "Google 전용" || g.category === "검토 필요").flatMap(g => g.google.map(p => p.id)));
  if (linking && (!data.byGoogle.has(google) || !data.hub.people.some(p => p.id === hub) || data.linkedHub.has(hub))) return "invalid";
  const records: { contact: import("./google-contacts").Contact; personId: string }[] = [];
  for (const id of selected) {
    if (typeof id !== "string" || !id || (!linking && !candidates.has(id))) return "invalid";
    const contact = data.byGoogle.get(id);
    if (!contact || (!linking && !fromGoogle(contact).name.trim())) return "invalid";
    records.push({ contact, personId: linking ? hub : randomUUID() });
  }
  return db().begin(async sql => {
    const [active] = await sql`select account_email from google_contacts_connection
      where account_email = ${data.row.account_email} and encrypted_token = ${data.row.encrypted_token} for update`;
    if (!active) return "stale";
    const [revision] = await sql`update hub_state set revision=revision+1 where revision=${data.hub.revision} returning revision`;
    if (!revision) return "stale";
    for (const { contact, personId } of records) {
      if (!linking) {
        const person = fromGoogle(contact);
        await insertPerson(sql, personId, person);
      }
      await assignSource(sql, personId, data.row.source_name);
      const remote = contactBaseline(fromGoogle(contact));
      const local = linking ? contactBaseline(data.hub.people.find(p => p.id === personId)!) : remote;
      const baseline = Object.fromEntries(Object.entries(remote).filter(([key,value]) => local[key as keyof typeof local] === value));
      const status = Object.keys(baseline).length === Object.keys(remote).length ? "ok" : "review";
      await sql`insert into google_contact_links (account_email,resource_name,person_id,auto_baseline,auto_status,auto_checked)
        values (${data.row.account_email},${contact.resourceName},${personId},${JSON.stringify(baseline)}::text::jsonb,${status},now())`;
    }
    return linking ? "linked" : "imported";
  });
}

async function linkCandidates(data: Awaited<ReturnType<typeof review>>, count: FormDataEntryValue) {
  const pairs = data.groups.filter(group => group.category === "자동 연결 후보")
    .map(group => ({ resource_name: group.google[0].id, person_id: group.hub[0].id }));
  if (!pairs.length || String(pairs.length) !== count || pairs.some(pair => !pair.resource_name || !pair.person_id)) return "stale";
  return db().begin(async sql => {
    const [active] = await sql`select account_email from google_contacts_connection
      where account_email=${data.row.account_email} and encrypted_token=${data.row.encrypted_token} for update`;
    if (!active) return "stale";
    const [revision] = await sql`update hub_state set revision=revision+1 where revision=${data.hub.revision} returning revision`;
    if (!revision) return "stale";
    for (const pair of pairs) await assignSource(sql, pair.person_id, data.row.source_name);
    const result = await sql`insert into google_contact_links (account_email,resource_name,person_id)
      select ${data.row.account_email}, resource_name, person_id
      from jsonb_to_recordset(${JSON.stringify(pairs)}::text::jsonb) as pair(resource_name text, person_id text)`;
    if (result.count !== pairs.length) throw Error("Incomplete batch");
    return "batch-" + result.count;
  });
}

export async function sendToGoogle(data: Awaited<ReturnType<typeof review>>, id: string, direct = false) {
  const candidate = data.groups.some(group => group.category === "허브 전용" && group.hub[0].id === id);
  const person: import("@/types/entities").Person | undefined = data.hub.people.find(p => p.id === id);
  if (!person?.name.trim() || data.linkedHub.has(id) || (!direct && !candidate)) return "invalid";
  if (direct && (data.row.auto_paused || person.sourceTags.length !== 1 || person.sourceTags[0] !== data.row.source_name)) return "blocked";
  const {config} = await accountConfig(data.row.source_name);
  if (!config || config.email !== data.row.account_email) return "stale";
  const token = await accessToken(config, data.row.encrypted_token);
  if (!token.scope?.split(" ").includes(writeScope)) return "permission";
  const birthday = person.birthday;
  const lunar = lunarContactField(birthday);
  const payload = {
    userDefined: lunar ? [lunar] : undefined,
    names: [{ givenName: person.name.trim() }],
    phoneNumbers: uniquePhones(person.phoneNumbers).map(value => ({ value, type:person.phoneLabels?.[value] })),
    emailAddresses: person.emails.map(value => ({ value })),
    organizations: person.company || person.jobTitle ? [{ name: person.company, title: person.jobTitle }] : undefined,
    birthdays: birthday?.calendar === "solar" ? [{ date: {
      year: birthday.year ?? undefined, month: birthday.month, day: birthday.day,
    } }] : undefined,
  };
  return db().begin(async sql => {
    const [active] = await sql`select account_email from google_contacts_connection
      where account_email=${config.email} and encrypted_token=${data.row.encrypted_token} for update`;
    if (!active) return "stale";
    const [revision] = await sql`update hub_state set revision=revision+1 where revision=${data.hub.revision} returning revision`;
    if (!revision) return "stale";
    const [existing] = await sql`select person_id from google_contact_links where account_email=${config.email} and person_id=${id}`;
    if (existing) return "stale";
    const response = await fetch("https://people.googleapis.com/v1/people:createContact?personFields=names", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000),
      headers: { Authorization: "Bearer " + token.access_token, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (response.status === 403) throw Error("permission");
    if (!response.ok) throw Error("create");
    const { resourceName } = await response.json();
    if (typeof resourceName !== "string" || !resourceName.startsWith("people/")) throw Error("resource");
    await sql`insert into google_contact_links (account_email,resource_name,person_id)
      values (${config.email},${resourceName},${id})`;
    await assignSource(sql, id, data.row.source_name);
    return "sent";
  });
}

export async function insertPerson(sql: import("postgres").TransactionSql, personId: string, person: ReturnType<typeof fromGoogle>) {
        const phoneNumbers = uniquePhones(person.phoneNumbers);
        const profile = { phoneNumbers, emails: person.emails, company: person.company,
          jobTitle: person.jobTitle, contact: "", phoneLabels: {} };
        await sql`insert into people (id,name,phone_keys,profile,birthday,notes,created_at,updated_at)
          values (${personId},${person.name.trim()},${phoneNumbers.map(normalizePhone).filter(Boolean)},
          ${JSON.stringify(profile)}::text::jsonb,nullif(${JSON.stringify(person.birthday)}::text::jsonb, 'null'::jsonb),'[]'::jsonb,now(),now())`;
}

export async function assignSource(sql: import("postgres").TransactionSql, id:string, source:string) {
  await sql`insert into tags(kind,name) values ('sourceTags',${source}) on conflict (kind,name) do nothing`;
  await sql`insert into person_tags(person_id,tag_id) select ${id},id from tags
    where kind='sourceTags' and name=${source} on conflict do nothing`;
}

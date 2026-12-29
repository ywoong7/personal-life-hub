import { createHash } from "node:crypto";
import { contactBaseline } from "./contact-changes";
import { fromGoogle } from "./compare-contacts";
import { union } from "./contact-merge";
import { normalizePhone } from "./contacts";
import { accountConfig, readGoogle, type Contact } from "./google-contacts";
import { db } from "./data/database";
import { syncView } from "./google-sync";

export function fingerprint(contact: Contact) {
  return createHash("sha256").update(JSON.stringify(contactBaseline(fromGoogle(contact)))).digest("hex");
}

export async function mergeAdditional(personId:string, source:Contact, revision:string, account:string) {
  const view = await syncView(personId, account);
  if (!view.person || view.revision !== revision || !view.writable) return "stale";
  const {person,contact,token,url,row} = view;
  if (source.resourceName === contact.resourceName || !/^people\/[a-zA-Z0-9_-]+$/.test(source.resourceName)) return "invalid";
  const {config} = await accountConfig(account);
  if (!config || config.email !== row.account_email) return "stale";
  const latest: Contact = await readGoogle("https://people.googleapis.com/v1/" + source.resourceName +
    "?personFields=names,phoneNumbers,emailAddresses,organizations,birthdays,userDefined&sources=READ_SOURCE_TYPE_CONTACT",token.access_token);
  if (latest.resourceName !== source.resourceName || fingerprint(latest) !== fingerprint(source)) return "stale";
  const extra = fromGoogle(latest);
  if (!extra.phoneNumbers.length && !extra.emails.length) return "invalid";
  const phoneNumbers = union("phoneNumbers",person.phoneNumbers,extra.phoneNumbers);
  const emails = union("emails",person.emails,extra.emails);
  const local = contactBaseline(person), remote = contactBaseline(view.google);
  const merged = contactBaseline({...person,phoneNumbers,emails});
  const payload: Record<string,unknown> = {};
  const phones = [...(contact.phoneNumbers ?? []),...(latest.phoneNumbers ?? [])];
  const label = (value:string) => {
    const key = normalizePhone(value);
    return phones.find(p => p.value === value || (key && normalizePhone(p.value) === key))?.type;
  };
  if (local.phoneNumbers !== remote.phoneNumbers || local.emails !== remote.emails) return "conflict";
  if (merged.phoneNumbers !== remote.phoneNumbers) payload.phoneNumbers = phoneNumbers.map(value => ({
    value, type: label(value) ?? person.phoneLabels?.[value],
  }));
  if (merged.emails !== remote.emails) payload.emailAddresses = emails.map(value => ({
    value, type:[...(contact.emailAddresses ?? []),...(latest.emailAddresses ?? [])].find(e => e.value.toLowerCase() === value.toLowerCase())?.type,
  }));
  const phoneLabels = {...person.phoneLabels};
  for (const value of phoneNumbers) {
    const type = label(value);
    if (type && !phoneLabels[value]) phoneLabels[value] = type;
  }
  return db().begin(async sql => {
    const [active] = await sql`select singleton from google_contacts_connection where account_email=${row.account_email}
      and encrypted_token=${row.encrypted_token} for update`;
    if (!active) return "stale";
    const [state] = await sql`select revision::text from hub_state for update`;
    if (state.revision !== revision) return "stale";
    const [link] = await sql`select person_id from google_contact_links where account_email=${row.account_email}
      and person_id=${personId} and resource_name=${contact.resourceName} for update`;
    if (!link) return "stale";
    const [used] = await sql`select person_id from google_contact_links where account_email=${row.account_email}
      and resource_name=${source.resourceName}`;
    if (used) return "stale";
    if (Object.keys(payload).length) {
      const response = await fetch(url + ":updateContact?updatePersonFields=" + Object.keys(payload).join(","), {
        method:"PATCH", cache:"no-store", signal:AbortSignal.timeout(10000),
        headers:{Authorization:"Bearer " + token.access_token,"Content-Type":"application/json"},
        body:JSON.stringify({resourceName:contact.resourceName,metadata:{sources:[view.source]},...payload}),
      });
      if (!response.ok) return response.status === 400 ? "stale" : "failed";
      await sql`update people set profile=profile || ${JSON.stringify({phoneNumbers,emails,phoneLabels})}::text::jsonb,
        phone_keys=${phoneNumbers.map(normalizePhone).filter(Boolean)},updated_at=now() where id=${personId}`;
    }
    const baseline = {...view.automatic,phoneNumbers:merged.phoneNumbers,emails:merged.emails};
    await sql`update google_contact_links set auto_baseline=${JSON.stringify(baseline)}::text::jsonb,auto_checked=now()
      where account_email=${row.account_email} and person_id=${personId}`;
    await sql`insert into google_contact_additions (account_email,resource_name,person_id,fingerprint)
      values (${row.account_email},${source.resourceName},${personId},${fingerprint(latest)})
      on conflict (account_email, resource_name) do update set person_id=excluded.person_id,
      fingerprint=excluded.fingerprint,merged_at=now()`;
    await sql`update hub_state set revision=revision+1`;
    return "combined";
  });
}

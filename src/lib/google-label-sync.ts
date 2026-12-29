import { db } from "./data/database";
import { accountConfig, accessToken, readGoogle, writeScope, type Contact } from "./google-contacts";
import { addLabels, assignLabels, contactLabels, googleLabels, hubLabels, sendLabels, type Label } from "./google-labels";
import type { Person, PersonTagCatalog } from "@/types/entities";

export function labelChanges(local:string[], remote:string[], prior:string[] | null) {
  const before = prior ?? [];
  const toHub = remote.filter(name => !local.includes(name) && !before.includes(name));
  const toGoogle = local.filter(name => !remote.includes(name) && !before.includes(name));
  const remove = before.filter(name => remote.includes(name) && !local.includes(name));
  const review = before.some(name => local.includes(name) && !remote.includes(name));
  return {toHub,toGoogle,remove,review};
}

export async function syncLabels(source:string, person:Person, catalog:PersonTagCatalog, revision:string,
  resource:string, prior:string[] | null, remoteContact?:Contact, known?:Label[]) {
  const {config,row} = await accountConfig(source);
  if (row.auto_paused || !row.labels_enabled) return false;
  const token = await accessToken(config,row.encrypted_token);
  if (!token.scope?.split(" ").includes(writeScope)) throw Error("permission");
  const labels = known ?? await googleLabels(token.access_token);
  const contact = remoteContact ?? await readGoogle("https://people.googleapis.com/v1/"+resource+
    "?personFields=memberships&sources=READ_SOURCE_TYPE_CONTACT",token.access_token) as Contact;
  if (contact.resourceName !== resource) throw Error("resource");
  const local = hubLabels(person.tags,catalog);
  const remote = contactLabels(contact,labels);
  const {toHub,toGoogle,remove,review} = labelChanges(local,remote,prior);
  if (!toHub.length && !toGoogle.length && !remove.length && !review && prior !== null &&
    JSON.stringify(prior) === JSON.stringify(local)) return false;
  return db().begin(async sql => {
    const [active] = await sql`select account_email from google_contacts_connection where account_email=${row.account_email}
      and encrypted_token=${row.encrypted_token} and not auto_paused for update`;
    if (!active) return false;
    const [state] = await sql`select revision::text from hub_state for update`;
    if (state.revision !== revision) throw Error("stale");
    const [link] = await sql`select person_id from google_contact_links where account_email=${row.account_email} and person_id=${person.id}
      and resource_name=${resource} and label_baseline is not distinct from ${prior === null ? null : JSON.stringify(prior)}::text::jsonb for update`;
    if (!link) throw Error("stale");
    if (toHub.length) {
      await addLabels(sql,toHub);
      await assignLabels(sql,person.id,toHub);
      await sql`update hub_state set revision=revision+1`;
    }
    if (toGoogle.length || remove.length) await sendLabels(token.access_token,resource,labels,toGoogle,remove);
    const next = [...new Set([...local,...toHub])].sort();
    await sql`update google_contact_links set label_baseline=${JSON.stringify(next)}::text::jsonb,
      auto_status=case when ${review} then 'review' else auto_status end where account_email=${row.account_email} and person_id=${person.id}`;
    return toHub.length > 0;
  });
}

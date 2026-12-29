import { googleLabels, contactLabels, addLabels, assignLabels, hubLabels } from "./google-labels";
import { syncLabels, labelChanges } from "./google-label-sync";

import { randomUUID } from "node:crypto";
import { db } from "./data/database";
import { accessToken, configuration, validSource } from "./google-contacts";
import { review, insertPerson, assignSource } from "./google-links";
import { syncView, saveField } from "./google-sync";
import { contactBaseline, decideChanges } from "./contact-changes";
import { fromGoogle, compareContacts } from "./compare-contacts";
import { lunarContactField } from "./birthdays";

type Baseline = Partial<ReturnType<typeof contactBaseline>>;
type Review = Awaited<ReturnType<typeof review>>;

export async function setAutomatic(form: FormData) {
  const account = String(form.get("source") ?? "기본");
  const action = form.get("automatic");
  if (!validSource(account) || (action !== "off" && action !== "on")) return "blocked";
  const result = await db()`update google_contacts_connection set auto_paused=${action === "off"} where source_name=${account}`;
  return result.count ? action : "blocked";
}

function agreed(hub: Parameters<typeof contactBaseline>[0], google: Parameters<typeof contactBaseline>[0], baseline: Baseline) {
  const values = contactBaseline(hub);
  const next = {...baseline};
  const decisions = decideChanges(hub, google, baseline);
  for (const {field, decision} of decisions) if (decision === "unchanged") next[field] = values[field];
  return {next, decisions};
}

export function planDiscovery(data: Review) {
  const linked = new Set(data.links.map(l => l.resource_name));
  const people = data.linkedHub;
  const names = new Set(data.hub.people.map(p => p.name.trim().normalize("NFC").toLowerCase()));
  const groups = compareContacts(data.contacts, data.hub.people);
  const excluded = new Set(data.groups.filter(g => g.category === "검토 필요").flatMap(g => g.google.map(p => p.id)));
  const candidates = [];
  if (data.row.labels_enabled) {
    return data.contacts.filter(c => data.byGoogle.has(c.resourceName) && !data.removed.has(c.resourceName))
      .map(c => ({contact:{...fromGoogle(c),name:fromGoogle(c).name.trim() || "이름 미등록"}, personId:randomUUID(), create:true}));
  }
  for (const group of groups) {
    const contact = group.google[0];
    if (!contact || !data.byGoogle.has(contact.id) || excluded.has(contact.id) || linked.has(contact.id) || data.removed.has(contact.id)) continue;
    if (group.category === "자동 연결 후보" && !people.has(group.hub[0].id)) {
      candidates.push({contact, personId: group.hub[0].id, create:false});
    } else if (group.category === "Google 전용" && contact.name.trim()) {
      const name = contact.name.trim().normalize("NFC").toLowerCase();
      if (names.has(name)) continue;
      names.add(name);
      candidates.push({contact, personId: randomUUID(), create:true});
    }
  }
  return candidates;
}

async function discover(data: Review) {
  const candidates = planDiscovery(data);
  const labels = data.row.labels_enabled ? await googleLabels((await accessToken(data.config, data.row.encrypted_token)).access_token) : [];
  const raw = new Map(data.contacts.map(c=>[c.resourceName,c]));
  const hub = new Map(data.hub.people.map(p => [p.id, p]));
  const google = new Map(data.contacts.map(c => [c.resourceName, fromGoogle(c)]));
  const updates: {person_id:string;resource_name:string;baseline:Baseline;status:string}[] = [];
  const pending = [];
  for (const link of data.links) {
    const person = hub.get(link.person_id);
    const contact = google.get(link.resource_name);
    const base: Baseline = link.auto_baseline ?? {};
    const {next, decisions} = person && contact ? agreed(person, contact, base) : {next:base, decisions:[]};
    const labelDiff = person && contact && data.row.labels_enabled ? labelChanges(hubLabels(person.tags,data.hub.personTags),contactLabels(raw.get(link.resource_name)!,labels),link.label_baseline) : null;
    const status = !contact || !person ? "missing" : decisions.some(d => d.decision !== "unchanged") ? "review" : "ok";
    if (decisions.some(d => d.decision === "toGoogle" || d.decision === "toHub") ||
      (labelDiff && (labelDiff.toHub.length || labelDiff.toGoogle.length || labelDiff.remove.length || labelDiff.review || link.label_baseline === null))) pending.push(link.person_id);
    updates.push({person_id:link.person_id, resource_name:link.resource_name, baseline:next, status});
  }
  const changed = await db().begin(async sql => {
    const [active] = await sql`select account_email from google_contacts_connection where account_email=${data.row.account_email}
      and encrypted_token=${data.row.encrypted_token} and not auto_paused for update`;
    if (!active) throw Error("inactive");
    const [state] = await sql`select revision::text from hub_state for update`;
    if (state.revision !== data.hub.revision) throw Error("stale");
    if (candidates.length) await sql`update hub_state set revision=revision+1`;
    if (data.row.labels_enabled && candidates.length) await addLabels(sql,labels.map(l=>l.name));
    for (const item of candidates) {
      if (item.create) await insertPerson(sql, item.personId, item.contact);
      await assignSource(sql, item.personId, data.row.source_name);
      const names = contactLabels(raw.get(item.contact.id)!,labels);
      await assignLabels(sql,item.personId,names);
      await sql`insert into google_contact_links (account_email,resource_name,person_id,auto_baseline,auto_status,auto_checked,label_baseline)
        values (${data.row.account_email},${item.contact.id},${item.personId},${JSON.stringify(contactBaseline(item.contact))}::text::jsonb,'ok',now(),${JSON.stringify(names)}::text::jsonb)`;
    }
    if (updates.length) await sql`update google_contact_links l set auto_baseline=u.baseline, auto_status=u.status, auto_checked=now()
      from jsonb_to_recordset(${JSON.stringify(updates)}::text::jsonb) as u(person_id text,resource_name text,baseline jsonb,status text)
      where l.account_email=${data.row.account_email} and l.person_id=u.person_id and l.resource_name=u.resource_name`;
    return candidates.some(c => c.create);
  });
  return {changed, pending};
}

async function reconcile(id: string, account: string, source:string) {
  let changed = false;
  for (let step = 0; step <= 6; step++) {
    const view = await syncView(id, source);
    if (!view.person || view.paused) return changed;
    const lunar = lunarContactField(view.person.birthday);
    const fields = view.contact.userDefined ?? [];
    const saved = fields.find(f=>f.key==="음력 생일");
    if (view.writable && lunar && saved?.value!==lunar.value) {
      const response = await fetch(view.url+":updateContact?updatePersonFields=userDefined", {
        method:"PATCH",signal:AbortSignal.timeout(10000),
        headers:{Authorization:"Bearer "+view.token.access_token,"Content-Type":"application/json"},
        body:JSON.stringify({resourceName:view.contact.resourceName,metadata:{sources:[view.source]},
          userDefined:[...fields.filter(f=>f.key!==lunar.key).map(({key,value})=>({key,value})),lunar]}),
      });
      if(!response.ok)throw Error("lunar birthday");
      continue;
    }
    const baseline: Baseline = view.automatic ?? {};
    const {next, decisions} = agreed(view.person, view.google, baseline);
    const pending = decisions.find(d => {
      const item = view.differences.find(x => x.field === d.field);
      return d.decision === "toGoogle" ? view.writable && item?.toGoogle : d.decision === "toHub" && item?.fromGoogle;
    });
    if (pending && step < 6) {
      const result = await saveField(view, pending.field, pending.decision === "toHub" ? "hub" : "google", true);
      if (result !== "hub" && result !== "google") throw Error("conflict");
      changed ||= result === "hub";
      continue;
    }
    const status = decisions.some(d => d.decision !== "unchanged") ? "review" : "ok";
    await db()`update google_contact_links set auto_baseline=${JSON.stringify(next)}::text::jsonb,
      auto_status=${status},auto_checked=now() where account_email=${account} and person_id=${id}
      and auto_baseline=${JSON.stringify(baseline)}::text::jsonb
      and exists(select 1 from hub_state where revision=${view.revision})`;
    if (view.row.labels_enabled && await syncLabels(source,view.person,view.catalog,view.revision,view.contact.resourceName,view.labelBaseline)) changed = true;
    return changed;
  }
  return changed;
}

export async function runAutomatic(id?: string) {
  if (!configuration()) return {changed:false};
  const accounts = await db()`select c.account_email,c.source_name from google_contacts_connection c
    where not c.auto_paused and (${id ?? ""} = '' or exists(
      select 1 from google_contact_links l where l.account_email=c.account_email and l.person_id=${id ?? ""}
    )) order by c.source_name`;
  let changed = false;
  for (const {account_email:account,source_name:source} of accounts) {
    try {
      let pending = id ? [id] : [];
      if (!id) {
        const result = await discover(await review(source));
        changed ||= result.changed;
        const lunar = await db()`select l.person_id from google_contact_links l join people p on p.id=l.person_id
          where l.account_email=${account} and p.birthday->>'calendar'='lunar'`;
        pending = [...new Set([...result.pending,...lunar.map(row=>String(row.person_id))])];
      }
      for (const personId of pending) {
        try {
          if (await reconcile(personId, account, source)) changed = true;
        } catch {
          await db()`update google_contact_links set auto_status='error',auto_checked=now()
            where account_email=${account} and person_id=${personId}`;
        }
      }
      await db()`update google_contacts_connection set sync_error=false,last_checked=now() where account_email=${account} and not auto_paused`;
    } catch {
      await db()`update google_contacts_connection set sync_error=true where account_email=${account}`;
    }
  }
  return {changed};
}

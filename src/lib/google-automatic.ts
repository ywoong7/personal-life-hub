import { db } from "./data/database";
import { configuration } from "./google-contacts";
import { syncView, saveField } from "./google-sync";
import { contactBaseline, decideChanges } from "./contact-changes";

type Baseline = Partial<ReturnType<typeof contactBaseline>>;

export async function setAutomatic(form: FormData) {
  const account = configuration()?.email;
  const id = String(form.get("id") ?? "");
  if (!account || !id) return "blocked";
  if (form.get("automatic") === "off") {
    await db()`update google_contact_links set auto_baseline=null, auto_status=null, auto_checked=null
      where person_id=${id} and account_email=${account}`;
    return "off";
  }
  const view = await syncView(id);
  if (!view.person || view.snapshot !== form.get("snapshot")) return "stale";
  if (!view.writable) return "blocked";
  const baseline: Baseline = {};
  const values = contactBaseline(view.person);
  const decisions = decideChanges(view.person, view.google, {});
  for (const {field, decision} of decisions) if (decision === "unchanged") baseline[field] = values[field];
  const status = decisions.some(d => d.decision === "review") ? "review" : "ok";
  const result = await db()`update google_contact_links set auto_baseline=${JSON.stringify(baseline)}::text::jsonb,
    auto_status=${status},auto_checked=now() where account_email=${account} and person_id=${id}
    and resource_name=${view.contact.resourceName} and auto_baseline is null
    and exists(select 1 from hub_state where revision=${view.revision})`;
  return result.count ? "on" : "stale";
}

async function reconcile(id: string, account: string) {
  let changed = false;
  for (let step = 0; step <= 6; step++) {
    const view = await syncView(id);
    if (!view.person || !view.automatic || !view.writable) throw Error("unavailable");
    const baseline: Baseline = view.automatic;
    const values = contactBaseline(view.person);
    const decisions = decideChanges(view.person, view.google, baseline);
    const next: Baseline = {...baseline};
    for (const {field, decision} of decisions) if (decision === "unchanged") next[field] = values[field];
    const pending = decisions.find(d => {
      const item = view.differences.find(x => x.field === d.field);
      return d.decision === "toGoogle" ? item?.toGoogle : d.decision === "toHub" && item?.fromGoogle;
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
    return changed;
  }
  return changed;
}

export async function runAutomatic(id?: string) {
  const account = configuration()?.email;
  if (!account) return {changed:false};
  const links = await db()`select person_id from google_contact_links where account_email=${account}
    and auto_baseline is not null and (${id ?? ""} = '' or person_id=${id ?? ""}) order by auto_checked nulls first`;
  let changed = false;
  for (const link of links) {
    try {
      if (await reconcile(link.person_id, account)) changed = true;
    } catch {
      await db()`update google_contact_links set auto_status='error',auto_checked=now()
        where account_email=${account} and person_id=${link.person_id} and auto_baseline is not null`;
    }
  }
  return {changed};
}

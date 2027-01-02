import { readGoogle, type Contact } from "./google-contacts";
import type { PersonTagCatalog } from "@/types/entities";
import type { TransactionSql } from "postgres";
import { UNTAGGED } from "./person-tags";

export type Label = { resourceName:string; name:string };

export function isSyncLabel(name:string) {
  const [group, tag, extra] = name.split("/");
  return ["개인","업무","생활","기타"].includes(group) && extra === undefined &&
    Boolean(tag?.trim()) && tag !== UNTAGGED && tag.trim() !== "미분류(자동)";
}

export async function googleLabels(access:string) {
  const result: Label[] = [];
  const params = new URLSearchParams({pageSize:"1000"});
  const seen = new Set<string>();
  while (true) {
    const page = await readGoogle("https://people.googleapis.com/v1/contactGroups?" + params,access);
    for (const group of page.contactGroups ?? []) {
      if (group.groupType === "USER_CONTACT_GROUP" && isSyncLabel(group.name))
        result.push({resourceName:group.resourceName, name:group.name});
    }
    if (!page.nextPageToken) return result;
    if (seen.has(page.nextPageToken)) throw Error("group pages");
    seen.add(page.nextPageToken);
    params.set("pageToken", page.nextPageToken);
  }
}

export function contactLabels(contact: Contact, labels:Label[]) {
  const ids = new Set(contact.memberships?.map(m => m.contactGroupMembership?.contactGroupResourceName));
  return labels.filter(l => ids.has(l.resourceName)).map(l => l.name).sort();
}

export function hubLabels(tags:string[], catalog:PersonTagCatalog) {
  return (catalog.relationGroups ?? []).flatMap(group => group.tags.filter(tag => tags.includes(tag))
    .map(tag => group.name + "/" + tag)).filter(isSyncLabel).sort();
}

export async function addLabels(sql:TransactionSql, names:string[]) {
  for (const name of new Set(names)) {
    const [group,tag] = name.split("/");
    if (!isSyncLabel(name)) throw Error("label");
    const id = ({개인:"personal",업무:"work",생활:"other"} as Record<string,string>)[group] ?? crypto.randomUUID();
    await sql`insert into relation_groups(id,name,position) values (${id},${group},(select coalesce(max(position),0)+1 from relation_groups))
      on conflict (name) do nothing`;
    const [item] = await sql`select id from relation_groups where name=${group}`;
    await sql`insert into tags(kind,name,group_id) values ('tags',${tag},${item.id}) on conflict (kind,name) do nothing`;
    const [matched] = await sql`select id from tags where kind='tags' and name=${tag} and group_id=${item.id}`;
    if (!matched) throw Error("tag conflict");
  }
}

export async function assignLabels(sql:TransactionSql, id:string, names:string[]) {
  if (!names.length) return;
  await sql`insert into person_tags(person_id,tag_id)
    select ${id},t.id from tags t join relation_groups g on g.id=t.group_id
    where t.kind='tags' and (g.name || '/' || t.name)=any(${names}::text[]) on conflict do nothing`;
}

export async function sendLabels(access:string, resource:string, labels:Label[], add:string[], remove:string[]) {
  for (const name of [...add,...remove]) {
    let group = labels.find(l => l.name === name);
    const headers = {Authorization:"Bearer "+access,"Content-Type":"application/json"};
    if (!group && add.includes(name)) {
      const created = await fetch("https://people.googleapis.com/v1/contactGroups",{
        method:"POST",headers,body:JSON.stringify({contactGroup:{name}}),signal:AbortSignal.timeout(10000),
      });
      if (!created.ok) throw Error("create group");
      group = await created.json() as Label;
      labels.push(group);
    }
    if (!group || !/^contactGroups\/[a-zA-Z0-9_-]+$/.test(group.resourceName)) throw Error("group");
    const result = await fetch("https://people.googleapis.com/v1/"+group.resourceName+"/members:modify", {
      method:"POST",headers,signal:AbortSignal.timeout(10000),
      body:JSON.stringify({[add.includes(name) ? "resourceNamesToAdd" : "resourceNamesToRemove"]:[resource]}),
    });
    if (!result.ok) throw Error("group membership");
    const body = await result.json();
    if (body.notFoundResourceNames?.length || body.canNotRemoveLastContactGroupResourceNames?.length) throw Error("group membership");
  }
}

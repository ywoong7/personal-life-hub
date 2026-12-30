import { randomUUID } from "node:crypto";
import { db } from "./data/database";
import { accountConfig, accessToken, allContacts, writeScope } from "./google-contacts";
import { contactBaseline } from "./contact-changes";
import { fromGoogle } from "./compare-contacts";
import { normalizePhone } from "./contacts";
import { googleLabels, contactLabels, addLabels } from "./google-labels";

export async function initialData(source = "기본") {
  const {config,row} = await accountConfig(source);
  const token = await accessToken(config,row.encrypted_token);
  if (!row.auto_paused || !token.scope?.split(" ").includes(writeScope)) throw Error("account");
  const [contacts,labels] = await Promise.all([allContacts(config,row.encrypted_token),googleLabels(token.access_token)]);
  if (!contacts.length || new Set(contacts.map(c=>c.resourceName)).size !== contacts.length) throw Error("contacts");
  const people = contacts.map(c => ({person:fromGoogle(c),labels:contactLabels(c,labels)}));
  if (people.some(p=>!p.person.name.trim() || !p.person.id)) throw Error("missing name");
  return {row,labels,people};
}

export async function initializeBasic(expectedRevision:string, expectedCount:number) {
  const {row,labels,people} = await initialData();
  if (people.length !== expectedCount || !labels.length || labels.some(label => !/^(개인|업무|생활)\/[^/]+$/.test(label.name))) throw Error("count");
  return db().begin(async sql => {
    const [active] = await sql`select account_email from google_contacts_connection where source_name='기본'
      and encrypted_token=${row.encrypted_token} and auto_paused for update`;
    if (!active) throw Error("account");
    const [state] = await sql`select revision::text from hub_state for update`;
    if (state.revision !== expectedRevision) throw Error("changed");
    const [scope] = await sql`select (select count(*)::int from google_contacts_connection) as accounts,
      (select count(*)::int from visit_people) as visits`;
    if (scope.accounts !== 1 || scope.visits) throw Error("scope");
    const [before] = await sql`select (select jsonb_agg(r order by id) from restaurants r) as restaurants,
      (select jsonb_agg(t order by id) from tags t where kind in ('areas','categories','cuisines')) as tags,
      (select jsonb_agg(rt order by restaurant_id,tag_id) from restaurant_tags rt) as links`;
    // Reuse the existing IDs for linked Google resources so their event history survives.
    const existing = await sql`select l.resource_name, p.id from google_contact_links l
      join people p on p.id=l.person_id where l.account_email=${row.account_email}`;
    const ids = new Map(existing.map(link => [link.resource_name,link.id]));
    const retained = people.map(({person}) => ids.get(person.id)).filter(Boolean);
    await sql`delete from people where not (id=any(${retained}::text[]))`;
    await sql`delete from google_contact_links where account_email=${row.account_email}`;
    await sql`delete from person_tags where person_id=any(${retained}::text[])`;
    await sql`delete from google_contact_removed`;
    await sql`delete from tags where kind='tags'`;
    await sql`delete from relation_groups`;
    await sql`insert into relation_groups(id,name,position) values ('personal','개인',1),('work','업무',2),('other','생활',3)`;
    await addLabels(sql,labels.map(l=>l.name));
    const records = people.map(({person,labels}) => ({
      id:ids.get(person.id) ?? randomUUID(), resource:person.id, name:person.name.trim(), labels,
      phoneNumbers:person.phoneNumbers, emails:person.emails, company:person.company, jobTitle:person.jobTitle,
      birthday:person.birthday, keys:person.phoneNumbers.map(normalizePhone).filter(Boolean),
      baseline:contactBaseline(person),
    }));
    const serialized = JSON.stringify(records);
    await sql`insert into people(id,name,phone_keys,profile,birthday,notes,created_at,updated_at)
      select id,name,keys,jsonb_build_object('phoneNumbers',phones,'emails',emails,'company',company,
        'jobTitle',title,'contact','','phoneLabels','{}'::jsonb),birthday,'[]'::jsonb,now(),now()
      from (select v->>'id' id,v->>'name' name,array(select jsonb_array_elements_text(v->'keys')) keys,
        v->'phoneNumbers' phones,v->'emails' emails,v->>'company' company,v->>'jobTitle' title,
        nullif(v->'birthday','null'::jsonb) birthday from jsonb_array_elements(${serialized}::text::jsonb) v) records
      on conflict(id) do update set name=excluded.name,phone_keys=excluded.phone_keys,
        profile=excluded.profile,birthday=excluded.birthday,updated_at=now()`;
    await sql`insert into person_tags(person_id,tag_id)
      select v->>'id',t.id from jsonb_array_elements(${serialized}::text::jsonb) v
      join tags t on t.kind='sourceTags' and t.name=${row.source_name}`;
    await sql`insert into person_tags(person_id,tag_id)
      select v->>'id',t.id from jsonb_array_elements(${serialized}::text::jsonb) v
      join tags t on t.kind='tags' join relation_groups g on g.id=t.group_id
      where (v->'labels') ? (g.name || '/' || t.name)`;
    await sql`insert into google_contact_links(account_email,resource_name,person_id,auto_baseline,auto_status,auto_checked,label_baseline)
      select ${row.account_email},v->>'resource',v->>'id',v->'baseline','ok',now(),v->'labels'
      from jsonb_array_elements(${serialized}::text::jsonb) v`;

    const [after] = await sql`select (select jsonb_agg(r order by id) from restaurants r) as restaurants,
      (select jsonb_agg(t order by id) from tags t where kind in ('areas','categories','cuisines')) as tags,
      (select jsonb_agg(rt order by restaurant_id,tag_id) from restaurant_tags rt) as links`;
    if (JSON.stringify(before) !== JSON.stringify(after)) throw Error("restaurant check");
    const [check] = await sql`select count(*)::int as total,count(*) filter(where jsonb_typeof(profile->'phoneNumbers')='array'
      and jsonb_typeof(profile->'emails')='array')::int as valid,
      (select count(*)::int from google_contact_links) as linked,
      (select count(*)::int from person_tags x join tags t on x.tag_id=t.id where t.kind='tags') as tags,
      (select count(*)::int from person_tags x join tags t on x.tag_id=t.id where t.kind='sourceTags' and t.name='기본') as sources
      from people`;
    if (check.total !== expectedCount || check.valid !== expectedCount || check.linked !== expectedCount ||
      check.sources !== expectedCount || check.tags !== people.reduce((n,p)=>n+p.labels.length,0)) throw Error("verification");
    await sql`update hub_state set revision=revision+1`;
    await sql`update google_contacts_connection set last_checked=now(),sync_error=false,labels_enabled=true where account_email=${row.account_email}`;
    return {...check,restaurants:before.restaurants?.length ?? 0};
  });
}

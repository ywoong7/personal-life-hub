import postgres from "postgres";
import { DEFAULT_SOURCES, normalizePhone } from "@/lib/contacts";
import type { Restaurant } from "@/types/entities";
import {validFeatures,type Hub} from "./hub";
import { validateBackup } from "./backup";
import { relationGroups } from "../person-tags";

let pool: ReturnType<typeof postgres> | undefined;
export function db() {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL");
  return (pool ??= postgres(process.env.DATABASE_URL, {
    prepare: false,
    max: 3,
    idle_timeout: 15,
    connect_timeout: 10,
    ssl: "verify-full",
  }));
}

export async function readHub(transaction?: postgres.TransactionSql) {
  if (transaction) return readSnapshot(transaction);
  return db().begin(
    "isolation level repeatable read read only",
    readSnapshot,
  );
}

async function readSnapshot(sql: postgres.TransactionSql): Promise<Hub> {
      const [[state], groups, tags, people, restaurants, accounts] = await Promise.all([
        sql`select revision::text,restaurant_features from hub_state`,
        sql`select id,name from relation_groups order by position`,
        sql`select kind,name,group_id from tags order by position,id`,
        sql`select p.id,p.name,profile,birthday,last_met::text as "lastMet",notes,created_at as "createdAt",updated_at as "updatedAt",
        array(select name from person_tags x join tags t on t.id=x.tag_id where x.person_id=p.id and kind='tags' order by t.position,t.id) tags,
        array(select name from person_tags x join tags t on t.id=x.tag_id where x.person_id=p.id and kind='sourceTags' order by t.position,t.id) as "sourceTags"
        from people p order by created_at desc`,
        sql<Omit<Restaurant, 'cuisineCategory'>[]>`select r.id,r.name,area,sub_location as "subLocation",rating,status,review,recommended_menu as "recommendedMenu",
        details,room_availability as "roomAvailability",created_at as "createdAt",updated_at as "updatedAt",
        array(select name from restaurant_tags x join tags t on t.id=x.tag_id where x.restaurant_id=r.id order by kind,t.position,t.id) cuisines
        from restaurants r order by created_at desc`,
        sql`select source_name from google_contacts_connection order by source_name`,
      ]);
      const names = (kind: string) =>
        tags.filter((t) => t.kind === kind).map((t) => t.name);
      return {
        format: "lifehub-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        revision: state.revision,
        features: state.restaurant_features,
        areas: names("areas"),
        categories: names("categories"),
        cuisines: names("cuisines"),
        personTags: {
          tags: names("tags"),
          sourceTags: [...new Set([...DEFAULT_SOURCES, ...accounts.map(a => String(a.source_name)), ...names("sourceTags")])],
          relationGroups: groups.map((g) => ({
            id: String(g.id), name: String(g.name),
            tags: tags.filter((t) => t.group_id === g.id).map((t) => t.name),
          })),
        },
        people: people.map(({ profile, ...p }) => ({
          ...profile, ...p,
          createdAt: new Date(p.createdAt).toISOString(),
          updatedAt: new Date(p.updatedAt).toISOString(),
        })),
        restaurants: restaurants.map((r) => ({
          ...r,
          createdAt: new Date(r.createdAt).toISOString(),
          updatedAt: new Date(r.updatedAt).toISOString(),
          cuisineCategory: r.cuisines[0],
        })),
      };
}

export async function writeHub(h: Hub, transaction?: postgres.TransactionSql) {
  validateBackup(h);
  if (h.version !== 1 || !h.categories.length || !h.personTags.relationGroups)
    throw Error();
  const groups = relationGroups(h.personTags);
  const tags = [
    ...groups.flatMap((g) =>
      g.tags.map((name) => ({ name, kind: "tags", parent: g.id })),
    ),
    ...h.personTags.sourceTags.map((name) => ({
      name,
      kind: "sourceTags",
      parent: null,
    })),
    ...(["areas", "categories", "cuisines"] as const).flatMap((kind) =>
      h[kind].map((name) => ({ name, kind, parent: null })),
    ),
  ];
  const known = new Set(tags.map((t) => t.kind + ":" + t.name));
  if (
    tags.some((t) => typeof t.name !== "string" || !t.name.trim()) ||
    h.people.some(
      (p) =>
        p.tags.some((t) => !known.has("tags:" + t)) ||
        p.sourceTags.some((t) => !known.has("sourceTags:" + t)),
    ) ||
    h.restaurants.some(
      (r) =>
        !h.categories.includes(r.cuisineCategory) ||
        r.cuisines.some(
          (t) => t !== r.cuisineCategory && !h.cuisines.includes(t),
        ),
    )
  )
    throw Error();

  if(h.features!==undefined&&!validFeatures(h.features))throw Error("식당 특징 형식 오류");
  async function save(sql: postgres.TransactionSql) {
    const [row] =
      await sql`update hub_state set revision=revision+1,restaurant_features=coalesce(${h.features?JSON.stringify(h.features):null}::text::jsonb,restaurant_features) where revision=${h.revision} returning revision::text`;
    if (!row) return null;
    // Bind serialized JSON as text so the driver does not JSON-encode it twice.
    const groupData = JSON.stringify(groups);
    const tagData = JSON.stringify(tags.map((tag,position)=>({...tag,position})));
    const persons = JSON.stringify(
      h.people.map((p) => ({
        ...p,
        keys: p.phoneNumbers.map(normalizePhone).filter(Boolean),
      })),
    );
    const places = JSON.stringify(h.restaurants);
    await sql`insert into relation_groups select v->>'id',v->>'name',i from jsonb_array_elements(${groupData}::text::jsonb) with ordinality a(v,i)
      on conflict(id) do update set name=excluded.name,position=excluded.position`;
    await sql`insert into tags(kind,name,group_id,position) select kind,name,parent,position from jsonb_to_recordset(${tagData}::text::jsonb) t(kind text,name text,parent text,position integer)
      on conflict(kind,name) do update set group_id=excluded.group_id,position=excluded.position`;
    await sql`delete from tags t where not exists(select 1 from jsonb_to_recordset(${tagData}::text::jsonb) v(kind text,name text) where v.kind=t.kind and v.name=t.name)`;
    await sql`delete from relation_groups where id not in (select v->>'id' from jsonb_array_elements(${groupData}::text::jsonb) v)`;
    await sql`delete from people where id not in (select v->>'id' from jsonb_array_elements(${persons}::text::jsonb) v)`;
    await sql`delete from restaurants where id not in (select v->>'id' from jsonb_array_elements(${places}::text::jsonb) v)`;
    await sql`insert into people(id,name,phone_keys,profile,birthday,last_met,notes,created_at,updated_at) select v->>'id',v->>'name',array(select jsonb_array_elements_text(v->'keys')),
      jsonb_build_object('phoneLabels',coalesce(v->'phoneLabels','{}'::jsonb),'contact',v->'contact','company',v->'company','jobTitle',v->'jobTitle','phoneNumbers',v->'phoneNumbers','emails',v->'emails'),
      nullif(v->'birthday','null'::jsonb),(v->>'lastMet')::date,v->'notes',(v->>'createdAt')::timestamptz,(v->>'updatedAt')::timestamptz
      from jsonb_array_elements(${persons}::text::jsonb) v on conflict(id) do update set
      name=excluded.name,phone_keys=excluded.phone_keys,profile=excluded.profile,birthday=excluded.birthday,last_met=excluded.last_met,notes=excluded.notes,created_at=excluded.created_at,updated_at=excluded.updated_at
      where (people.name,people.phone_keys,people.profile,people.birthday,people.last_met,people.notes,people.created_at,people.updated_at)
        is distinct from (excluded.name,excluded.phone_keys,excluded.profile,excluded.birthday,excluded.last_met,excluded.notes,excluded.created_at,excluded.updated_at)`;
    await sql`insert into restaurants select v->>'id',v->>'name',v->>'area',v->>'subLocation',(v->>'rating')::smallint,v->>'status',v->>'review',v->>'recommendedMenu',v->'details',v->>'roomAvailability',(v->>'createdAt')::timestamptz,(v->>'updatedAt')::timestamptz
      from jsonb_array_elements(${places}::text::jsonb) v on conflict(id) do update set
      name=excluded.name,area=excluded.area,sub_location=excluded.sub_location,rating=excluded.rating,status=excluded.status,review=excluded.review,recommended_menu=excluded.recommended_menu,details=excluded.details,room_availability=excluded.room_availability,created_at=excluded.created_at,updated_at=excluded.updated_at
      where restaurants is distinct from excluded`;
    await sql`merge into person_tags x using (
      select v->>'id' pid,t.id tid from jsonb_array_elements(${persons}::text::jsonb) v join tags t on t.kind in ('tags','sourceTags') and (v->t.kind) ? t.name
    ) s on x.person_id=s.pid and x.tag_id=s.tid when not matched then insert values(s.pid,s.tid) when not matched by source then delete`;
    await sql`merge into restaurant_tags x using (
      select v->>'id' rid,t.id tid from jsonb_array_elements(${places}::text::jsonb) v join tags t on
      (t.kind='categories' and v->>'cuisineCategory'=t.name) or (t.kind='cuisines' and v->>'cuisineCategory'<>t.name and (v->'cuisines') ? t.name)
    ) s on x.restaurant_id=s.rid and x.tag_id=s.tid when not matched then insert values(s.rid,s.tid) when not matched by source then delete`;
    return row.revision as string;
  }
  return transaction ? save(transaction) : db().begin(save);
}

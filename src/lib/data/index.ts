import {uniquePhones} from "../contacts";
import type { Person, Restaurant } from "@/types/entities";
import { planPeopleImport } from "@/lib/contact-backup";
import {
  normalizeRelationTag,
  collectPersonTags,
  planTagChange,
  type TagChange,
} from "@/lib/person-tags";
import type { Repository } from "./repository";
import type { Hub, FoodCatalog } from "./hub";
import {
  readBackup,
  restoreBackup,
  createScopedBackup,
  type BackupScope,
  type AnyBackup,
  type RestoreMode,
} from "./backup";

let current: Hub;
let busy = false;
let generation = 0;
async function request(init?: RequestInit) {
  const response = await fetch("/api/hub", { cache: "no-store", ...init });
  if (response.status === 401) location.replace("/login");
  if (response.status === 409) {
    alert(
      "다른 화면에서 데이터가 변경되었습니다. 입력 내용을 복사한 후 새로고침해 주세요.",
    );
    throw Error("새로고침 후 다시 시도해 주세요.");
  }
  if (!response.ok) throw Error("Neon 연결과 입력 내용을 확인해 주세요.");
  return response.json();
}
export async function loadHub(): Promise<Hub> {
  const id = ++generation;
  const hub = await request();
  if (id === generation && !busy) current = hub;
  return current ?? hub;
}
export const catalog = () => current.personTags;
export async function googlePerson(action:"create"|"delete", id:string, source:string) {
  const response = await fetch("/api/google-contacts/person", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,id,source,revision:current.revision}),
  });
  if (!response.ok) throw Error("Google");
  return (await response.json()).status as string;
}
export const food = (): FoodCatalog =>
  current ?? { areas: [], categories: [], cuisines: [] };
async function edit<T>(fn: (draft: Hub) => T) {
  if (busy || !current) throw Error("로딩 후 다시 시도해 주세요.");
  busy = true;
  generation++;
  try {
    const draft = structuredClone(current);
    const result = fn(draft);
    for(const p of draft.people)p.phoneNumbers=uniquePhones(p.phoneNumbers);
    for (const p of draft.people)
      p.tags = [...new Set(p.tags.map(normalizeRelationTag))];
    draft.personTags = collectPersonTags(draft.people, draft.personTags);
    draft.categories = [
      ...new Set([
        ...draft.categories,
        ...draft.restaurants.map((r) => r.cuisineCategory),
      ]),
    ];
    draft.cuisines = [
      ...new Set([
        ...draft.cuisines,
        ...draft.restaurants.flatMap((r) =>
          r.cuisines.filter((t) => t !== r.cuisineCategory),
        ),
      ]),
    ];
    const { revision } = await request({
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });
    current = { ...draft, revision };
    return result;
  } finally {
    busy = false;
  }
}
function repository<T extends Person | Restaurant>(
  get: (h: Hub) => T[],
): Repository<T> {
  return {
    async list() {
      return get(await loadHub());
    },
    create(input) {
      return edit((h) => {
        const now = new Date().toISOString();
        const item = {
          ...input,
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        } as T;
        get(h).unshift(item);
        return item;
      }).then(async item => {
        if ("phoneNumbers" in item && item.sourceTags.length === 1) {
          const status = await googlePerson("create",item.id,item.sourceTags[0]).catch(() => "failed");
          if (status !== "sent") alert("허브에 저장했지만 Google 등록을 확인하지 못했습니다. 계정 상태를 확인해 주세요.");
          await loadHub();
        }
        return item;
      });
    },
    update(id, input) {
      return edit((h) => {
        const items = get(h),
          i = items.findIndex((x) => x.id === id);
        if (i < 0) throw Error();
        return (items[i] = {
          ...items[i],
          ...input,
          updatedAt: new Date().toISOString(),
        });
      }).then(item => {
        if ("phoneNumbers" in item) window.dispatchEvent(new CustomEvent("hub-person-saved", { detail: id }));
        return item;
      });
    },
    remove(id) {
      return edit((h) => {
        const items = get(h),
          i = items.findIndex((x) => x.id === id);
        if (i < 0) throw Error();
        items.splice(i, 1);
      });
    },
  };
}
export const repositories = {
  people: repository((h) => h.people),
  restaurants: repository((h) => h.restaurants),
};
export function managePersonTag(change: TagChange) {
  return edit((h) => {
    const result = planTagChange(h.people, h.personTags, change);
    h.people = result.people;
    h.personTags = result.catalog;
    return result;
  });
}
export function importPeopleBackup(incoming: Person[]) {
  return edit((h) => {
    const { items, added, merged, conflicts } = planPeopleImport(
      h.people,
      incoming.map(p=>({...p,phoneNumbers:uniquePhones(p.phoneNumbers)})),
    );
    h.people = items;
    return { added, merged, conflicts };
  });
}

export function moveFood(kind:keyof FoodCatalog,name:string,by:number){
 return edit(h=>{const list=h[kind],i=list.indexOf(name);
 if(i<0||!list[i+by])throw Error("이동할 수 없습니다.");
 list.splice(i+by,0,...list.splice(i,1));});
}
export function changeFood(kind: keyof FoodCatalog, old: string, next: string) {
  return edit((h) => {
    const list = h[kind];
    if (
      next &&
      (/[,，\r\n]/.test(next) || list.includes(next) || next.length > 80)
    )
      throw Error("중복되거나 잘못된 이름입니다.");
    if (
      kind === "categories" &&
      !next &&
      (list.length === 1 ||
        h.restaurants.some((r) => r.cuisineCategory === old))
    )
      throw Error("사용 중이거나 마지막인 음식 종류는 이름을 변경해 주세요.");
    h[kind] = old
      ? list.flatMap((x) => (x === old ? (next ? [next] : []) : [x]))
      : [...list, next];
    if (!old) return;
    for (const r of h.restaurants) {
      const before = JSON.stringify(r);
      if (kind === "areas" && r.area === old && next) r.area = next;
      if (kind === "categories" && r.cuisineCategory === old) {
        r.cuisineCategory = next;
        r.cuisines = r.cuisines.map((t) => (t === old ? next : t));
      }
      if (kind === "cuisines")
        r.cuisines = r.cuisines.flatMap((t) =>
          t === old && t !== r.cuisineCategory ? (next ? [next] : []) : [t],
        );
      r.cuisines = [...new Set(r.cuisines)];
      if (before !== JSON.stringify(r)) r.updatedAt = new Date().toISOString();
    }
  });
}
// Reuse the existing backup validators and merge rules without writing browser storage.
function memory(h: Hub) {
  const map = new Map([
    ["lifehub:v1:people", JSON.stringify(h.people)],
    ["lifehub:v1:restaurants", JSON.stringify(h.restaurants)],
    ["lifehub:v1:person-tags", JSON.stringify(h.personTags)],
  ]);
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => map.set(k, v),
    removeItem: (k: string) => map.delete(k),
  };
}
export function exportHub(scope: BackupScope) {
  const data = createScopedBackup(scope, memory(current));
  if (scope === "people") return data;
  const { areas, categories, cuisines } = current;
  return { ...data, food: { areas, categories, cuisines } };
}
export function restoreHub(
  data: AnyBackup,
  mode: RestoreMode,
  scope: BackupScope,
) {
  return edit((h) => {
    const adapter = memory(h);
    const result = restoreBackup(data, mode, adapter, scope);
    Object.assign(h, readBackup(adapter));
    if (scope !== "people" && "food" in data) {
      const extra = data.food as FoodCatalog;
      for (const k of ["areas", "categories", "cuisines"] as const) {
        if (
          !Array.isArray(extra[k]) ||
          !extra[k].every((x) => typeof x === "string" && x.trim())
        )
          throw Error("식당 분류 형식 오류");
        h[k] =
          mode === "merge" ? [...new Set([...h[k], ...extra[k]])] : extra[k];
      }
    }
    return result;
  });
}

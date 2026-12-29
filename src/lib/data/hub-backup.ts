import type { Hub, FoodCatalog } from "./hub";
import { readBackup, restoreBackup, createScopedBackup, type BackupScope, type AnyBackup, type RestoreMode } from "./backup";
import { collectPersonTags } from "../person-tags";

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
export function exportHub(current: Hub, scope: BackupScope) {
  const data = createScopedBackup(scope, memory(current));
  if (scope === "people") return data;
  const { areas, categories, cuisines } = current;
  return { ...data, food: { areas, categories, cuisines } };
}
export function restoreHub(
  h: Hub,
  data: AnyBackup,
  mode: RestoreMode,
  scope: BackupScope,
) {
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
  h.personTags = collectPersonTags(h.people, h.personTags);
  h.categories = [...new Set([...h.categories, ...h.restaurants.map(r => r.cuisineCategory)])];
  h.cuisines = [...new Set([...h.cuisines, ...h.restaurants.flatMap(r => r.cuisines.filter(t => t !== r.cuisineCategory))])];
  return result;
}

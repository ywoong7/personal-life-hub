import type { Person, PersonTagCatalog } from "@/types/entities";
import { collectPersonTags, planTagChange, validRelationGroups, type TagChange } from "@/lib/person-tags";

export const PERSON_TAGS_KEY = "lifehub:v1:person-tags";
type Tagged = Pick<Person, "tags" | "sourceTags">;
type StorageAdapter = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function readCatalog(storage: StorageAdapter): PersonTagCatalog | undefined {
  const raw = storage.getItem(PERSON_TAGS_KEY);
  if (raw === null) return undefined;
  const catalog: unknown = JSON.parse(raw);
  if (!catalog || typeof catalog !== "object" || !("tags" in catalog) || !("sourceTags" in catalog)
      || ![catalog.tags, catalog.sourceTags].every(values => Array.isArray(values) && values.every(v => typeof v === "string")) || ("relationGroups" in catalog && !validRelationGroups(catalog.relationGroups))) {
    throw new Error("저장된 태그 목록을 읽지 못했습니다.");
  }
  return catalog as PersonTagCatalog;
}

/** Read-only view: the repository, not the screen, reconciles tags on data writes. */
export function getPersonTagCatalog(storage: StorageAdapter = window.localStorage): PersonTagCatalog {
  return collectPersonTags([], readCatalog(storage));
}

/** Preserve unused tags and register tags already present in older/contact-import data. */
export function rememberPersonTags(people: Tagged[], storage: StorageAdapter = window.localStorage): PersonTagCatalog {
  const catalog = collectPersonTags(people, readCatalog(storage));
  const serialized = JSON.stringify(catalog);
  if (storage.getItem(PERSON_TAGS_KEY) !== serialized) storage.setItem(PERSON_TAGS_KEY, serialized);
  return catalog;
}

type BatchRepository = { applyBatch(transform: (people: Person[]) => Person[]): Promise<void> };

/** A tag change updates the catalogue and all matching person records in one synchronous storage pass.
 * If writing people fails, restore the previous catalogue instead of leaving a half-completed change.
 */
export async function changeStoredPersonTag(repository: BatchRepository, change: TagChange, storage: StorageAdapter = window.localStorage) {
  let previous: string | null | undefined;
  let wrote = false;
  let result: ReturnType<typeof planTagChange> | undefined;
  try {
    await repository.applyBatch(people => {
      previous = storage.getItem(PERSON_TAGS_KEY);
      const catalog = collectPersonTags(people, readCatalog(storage));
      result = planTagChange(people, catalog, change);
      storage.setItem(PERSON_TAGS_KEY, JSON.stringify(result.catalog));
      wrote = true;
      return result.people;
    });
    if (!result) throw new Error("태그를 변경하지 못했습니다.");
    return result;
  } catch (error) {
    if (wrote) {
      if (previous === null) storage.removeItem(PERSON_TAGS_KEY);
      else if (previous !== undefined) storage.setItem(PERSON_TAGS_KEY, previous);
    }
    throw error;
  }
}

import type { Person, Restaurant } from "@/types/entities";
import { planPeopleImport } from "@/lib/contact-backup";
import { normalizeRelationTag, type TagChange } from "@/lib/person-tags";
import type { LifeHubRepositories, Repository } from "./repository";
import { createLocalRepository } from "./local-storage";
import { mockPeople, mockRestaurants } from "./mock";
import { migratePerson, migrateRestaurant } from "./migrations";
import { changeStoredPersonTag, rememberPersonTags } from "./person-tags";

const peopleStorage = createLocalRepository("people", mockPeople, migratePerson);
const peopleRepository: Repository<Person> = {
  async list() {
    const people = await peopleStorage.list();
    rememberPersonTags(people);
    return people;
  },
  async create(input) {
    input={...input,tags:[...new Set(input.tags.map(normalizeRelationTag))]};
    rememberPersonTags([input]);
    return peopleStorage.create(input);
  },
  async update(id, input) {
    input={...input,tags:[...new Set(input.tags.map(normalizeRelationTag))]};
    rememberPersonTags([input]);
    return peopleStorage.update(id, input);
  },
  async remove(id) {
    // Keep even a tag assigned only to the person being removed.
    rememberPersonTags(await peopleStorage.list());
    return peopleStorage.remove(id);
  },
};
const restaurantRepository = createLocalRepository<Restaurant>("restaurants", mockRestaurants, migrateRestaurant);

export const repositories: LifeHubRepositories = {
  people: peopleRepository,
  restaurants: restaurantRepository,
};

export function managePersonTag(change: TagChange) {
  return changeStoredPersonTag(peopleStorage, change);
}

export async function importPeopleBackup(incoming: Person[]) {
  let counts = { added: 0, merged: 0, conflicts: 0 };
  await peopleStorage.applyBatch(current => {
    const plan = planPeopleImport(current, incoming.map(migratePerson));
    rememberPersonTags(plan.items);
    counts = { added: plan.added, merged: plan.merged, conflicts: plan.conflicts };
    return plan.items;
  });
  return counts;
}

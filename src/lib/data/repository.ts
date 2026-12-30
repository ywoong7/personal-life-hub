import type { BaseEntity, EntityId, NewEntity, Person, Restaurant } from "@/types/entities";

import type { GreetingChoice } from "./greetings";

/** UI consumes this contract. Replace browser storage with an authenticated API adapter later. */
export interface Repository<T extends BaseEntity> {
  list(): Promise<T[]>;
  create(input: NewEntity<T>, eventIds?: string[], greeting?: GreetingChoice): Promise<T>;
  update(id: EntityId, input: NewEntity<T>, greeting?: GreetingChoice): Promise<T>;
  remove(id: EntityId): Promise<void>;
}
export interface LifeHubRepositories {
  people: Repository<Person>;
  restaurants: Repository<Restaurant>;
}

import type { BaseEntity, EntityId, NewEntity } from "@/types/entities";
import type { Repository } from "./repository";

export function createLocalRepository<T extends BaseEntity>(
  collection: string,
  seed: () => T[],
  migrate: (value: unknown) => T,
): Repository<T> & { applyBatch(transform: (items: T[]) => T[]): Promise<void> } {
  const key = `lifehub:v1:${collection}`;
  function write(items: T[]): void {
    window.localStorage.setItem(key, JSON.stringify(items));
  }
  function read(): T[] {
    const saved = window.localStorage.getItem(key);
    if (saved === null) {
      const items = seed();
      write(items);
      return items;
    }
    const items: unknown = JSON.parse(saved);
    if (!Array.isArray(items)) throw new Error("저장된 데이터 형식이 잘못되었습니다.");
    // Keep the original storage key so already-saved records migrate in place.
    const migrated = items.map(migrate);
    if (JSON.stringify(migrated) !== JSON.stringify(items)) write(migrated);
    return migrated;
  }
  return {
    async list() { return read(); },
    async applyBatch(transform) { write(transform(read())); },
    async create(input: NewEntity<T>) {
      const now = new Date().toISOString();
      const item = { ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now } as T;
      write([item, ...read()]);
      return item;
    },
    async update(id: EntityId, input: NewEntity<T>) {
      const items = read();
      const previous = items.find(item => item.id === id);
      if (!previous) throw new Error("해당 기록을 찾을 수 없습니다.");
      const item = { ...previous, ...input, id, updatedAt: new Date().toISOString() } as T;
      write(items.map(value => value.id === id ? item : value));
      return item;
    },
    async remove(id: EntityId) {
      const items = read();
      write(items.filter(item => item.id !== id));
    },
  };
}

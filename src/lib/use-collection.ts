"use client";
import { useCallback, useEffect, useState } from "react";
import type { BaseEntity, NewEntity } from "@/types/entities";
import type { GreetingChoice } from "@/lib/data/greetings";
import type { Repository } from "@/lib/data/repository";

export function useCollection<T extends BaseEntity>(repository: Repository<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const reload = useCallback(async () => {
    try {
      const result = await repository.list();
      setItems(result);
      setLoadError("");
    } catch {
      setLoadError("기록을 불러오지 못했습니다. DB 연결를 확인한 후 다시 시도해 주세요.");
    } finally {
      setLoaded(true);
    }
  }, [repository]);
  useEffect(() => {
    void reload();
    const sync = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith("lifehub:v1:")) void reload();
    };
    window.addEventListener("storage", sync);
    const refresh = () => void reload();
    window.addEventListener("hub-contacts-updated", refresh);
    return () => {
      window.removeEventListener("hub-contacts-updated", refresh);
      window.removeEventListener("storage", sync);
    };
  }, [reload]);
  const save = async (input: NewEntity<T>, id?: string, eventIds?: string[], greeting?: GreetingChoice) => {
    const item = id ? await repository.update(id, input, greeting) : await repository.create(input, eventIds, greeting);
    setItems(previous => id ? previous.map(value => value.id === id ? item : value) : [item, ...previous]);
  };
  const remove = async (id: string) => {
    await repository.remove(id);
    setItems(previous => previous.filter(item => item.id !== id));
  };
  return { items, loaded, loadError, reload, save, remove };
}

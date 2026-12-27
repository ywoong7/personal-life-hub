import type { BackupData } from "./backup";
export type FoodCatalog = {
  areas: string[];
  categories: string[];
  cuisines: string[];
};
export type Hub = BackupData & FoodCatalog & { revision: string };

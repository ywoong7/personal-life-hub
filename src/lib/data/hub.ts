import type { BackupData } from "./backup";
export type Feature = {name:string; hidden:boolean};

export function validFeatures(value:unknown):value is Feature[]{
  return Array.isArray(value) && value.every(f=>f && typeof f.name==="string" &&
    f.name.trim()===f.name && f.name.length>0 && f.name.length<=80 &&
    !/[,，\r\n]/.test(f.name) && typeof f.hidden==="boolean") &&
    new Set(value.map(f=>f.name)).size===value.length;
}

export type FoodCatalog = {
  areas: string[];
  categories: string[];
  cuisines: string[];
};
export type Hub = BackupData & FoodCatalog & { revision: string; features:Feature[] };

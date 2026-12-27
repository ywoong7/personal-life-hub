import { normalizePhone } from "./contacts";

export type MergeField = "name" | "phoneNumbers" | "emails" | "company" | "jobTitle" | "birthday";
export type MergeItem = {
  field: MergeField; label:string; left:string; right:string;
  fromGoogle:boolean; toGoogle:boolean; combined?:string;
};

export function union(field: "phoneNumbers" | "emails", hub:string[], google:string[]) {
  const seen = new Set<string>();
  return [...hub,...google].filter(value => {
    const key = field === "phoneNumbers" ? normalizePhone(value) || value.trim() : value.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function defaultChoice(item: MergeItem) {
  if (item.combined !== undefined) return "union";
  if (!item.right && item.fromGoogle) return "google";
  if (!item.left && item.toGoogle) return "hub";
  return "later";
}

export function valueFor(item: MergeItem, choice:string) {
  if (choice === "union" && item.combined !== undefined) return item.combined;
  if (choice === "google" && item.fromGoogle) return item.left;
  if (choice === "hub" && item.toGoogle) return item.right;
  return null;
}

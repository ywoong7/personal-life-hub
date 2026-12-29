export type Kind = "memo" | "todo" | "link";
export type Note = {
  id: string;
  kind: Kind;
  content: string;
  tags: string[];
  due: string;
  done: boolean;
  pinned: boolean;
  version: number;
  createdAt: string;
};

export const labels = { memo: "메모", todo: "할 일", link: "링크" };

export function links(content: string) {
  const urls = new Set<string>();
  for (const match of content.match(/https?:\/\/[^\s<>"']+/gi) ?? []) {
    const raw = match.replace(/[.,!?;]+$/, "");
    try {
      const url = new URL(raw);
      if (!url.username && !url.password) urls.add(raw);
    } catch {
      continue;
    }
  }
  return Array.from(urls);
}

export function classify(content: string): Kind {
  return links(content)[0] === content.trim() ? "link" : "memo";
}

export function site(address: string) {
  const host = new URL(address).hostname;
  return /(^|\.)(youtube\.com|youtu\.be)$/.test(host) ? "YouTube" : host;
}

export function valid(note: Note) {
  return note && typeof note.id === "string" &&
    /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(note.id) &&
    Number.isSafeInteger(note.version) && note.version >= 0 &&
    Object.hasOwn(labels, note.kind) && typeof note.content === "string" &&
    !!note.content.trim() && note.content.length <= 10000 && !note.content.includes("\0") &&
    (note.kind !== "link" || links(note.content).length > 0) &&
    Array.isArray(note.tags) && note.tags.length <= 30 &&
    note.tags.every(tag => typeof tag === "string" && tag.trim() && tag.length <= 50 && !tag.includes("\0")) &&
    typeof note.done === "boolean" && typeof note.pinned === "boolean" &&
    typeof note.due === "string" && (!note.due || (/^[1-9]\d{3}-\d\d-\d\d$/.test(note.due) &&
      Number.isFinite(Date.parse(note.due)) && new Date(note.due).toISOString().slice(0,10) === note.due)) &&
    (note.kind === "todo" || (!note.due && !note.done));
}

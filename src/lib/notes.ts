export const MAX_PHOTO_BYTES = 4_200_000;

export type Kind = "memo" | "todo" | "link";
export type Note = {
  id: string;
  title?: string | null;
  imageUrl?: string | null;
  imageIds?: string[];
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
  const words = content.trim().split(/\s+/);
  return words.every(word => links(word)[0] === word) ? "link" : "memo";
}

export function site(address: string) {
  const host = new URL(address).hostname;
  return /(^|\.)(youtube\.com|youtu\.be)$/.test(host) ? "YouTube" : host;
}

const checklistLine = /^- \[([ xX])\]\s+(.*)$/;

export function tasks(note: Note) {
  return note.content.split("\n").flatMap((line, index) => {
    const match = line.trim().match(checklistLine);
    const text = (match?.[2] ?? line).trim();
    if (!text) return [];
    return [{ index, text, done: match ? match[1] !== " " : note.done }];
  });
}

export function appendNoteLines(note: Note, lines: string[]) {
  let content = note.content;
  if (note.kind === "todo") {
    // Plain lines inherit the card's completion state until explicitly marked.
    if (note.done) {
      content = content.split("\n").map(line =>
        line.trim() && !checklistLine.test(line.trim()) ? "- [x] " + line : line
      ).join("\n");
    }
    lines = lines.map(line => checklistLine.test(line) ? line : "- [ ] " + line);
  }
  const separator = content.endsWith("\n") ? "" : "\n";
  const updated = { ...note, content: content + separator + lines.join("\n") };
  if (note.kind === "todo") updated.done = tasks(updated).every(item => item.done);
  return updated;
}

export function updateTasks(note: Note, items: ReturnType<typeof tasks>) {
  return {
    ...note,
    content: items.map(item => (item.done ? "- [x] " : "- [ ] ") + item.text).join("\n"),
    done: items.length > 0 && items.every(item => item.done),
  };
}

export function linkInfo(address: string, content: string) {
  const url = new URL(address);
  const host = site(address);
  const parts = url.pathname.split("/").filter(Boolean);
  const candidate = url.hostname.endsWith("youtu.be") ? parts[0] :
    ["shorts", "embed", "live"].includes(parts[0]) ? parts[1] : url.searchParams.get("v");
  const video = host === "YouTube" && candidate && /^[\w-]{11}$/.test(candidate) ? candidate : "";
  const line = content.split("\n").find(text => links(text).includes(address)) ?? "";
  const description = links(line).length === 1 ? line.replace(address, "").trim().replace(/^[:\s-]+|[:\s-]+$/g, "") : "";
  const label = description || host + " · " + (video || url.pathname + url.search);
  return { label, video: description ? "" : video };
}

export function removeLink(content: string, address: string) {
  return content.split("\n").map(line => {
    if (!links(line).includes(address)) return line;
    return line.replace(/https?:\/\/[^\s<>"']+/gi, raw =>
      raw.replace(/[.,!?;]+$/, "") === address ? "" : raw).trim();
  }).filter(Boolean).join("\n");
}

export function valid(note: Note) {
  return note && typeof note.id === "string" &&
    /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(note.id) &&
    Number.isSafeInteger(note.version) && note.version >= 0 &&
    (note.title == null || (typeof note.title === "string" && note.title.length <= 120 && !note.title.includes("\0"))) &&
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

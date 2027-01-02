import type { TransactionSql } from "postgres";
import { db } from "@/lib/data/database";
import { appendNoteLines, labels, links, valid, type Note } from "@/lib/notes";
import { proposalId } from "@/lib/external-auth";
import { allowed, ApiError, duplicate, invalid, missing, text } from "./common";

export async function readNotes(id: string | undefined, kind: string | undefined, body: boolean) {
  if (id && !proposalId(id)) missing();
  if (kind && !Object.hasOwn(labels, kind)) invalid();
  const rows =
    await db()`select id,kind,title,tags,due_date::text as "dueDate",is_done as done,version,
    case when ${body} then content end as body
    from notes where (${id ?? null}::uuid is null or id=${id ?? null}::uuid)
    and (${kind ?? null}::text is null or kind=${kind ?? null})
    order by is_pinned desc,updated_at desc,id`;
  return rows.map(({ body: content, ...row }) => (body ? { ...row, body: content } : row));
}

export async function proposeNote(input: Record<string, unknown>, id?: string) {
  const keys = ["title", "body", "tags", "dueDate", "done"];
  if (id) keys.push("appendLines");
  allowed(input, id ? [...keys, "version"] : [...keys, "kind"]);
  if (id && (!keys.some((k) => k in input) || !Number.isInteger(input.version))) invalid();
  const previous = id ? ((await readNotes(id, undefined, true))[0] ?? missing()) : undefined;
  if (previous && previous.version !== input.version)
    throw new ApiError(409, "version_conflict", "최신 노트 버전을 확인해 주세요.");
  const title =
    input.title === undefined
      ? (previous?.title ?? null)
      : input.title === null
        ? null
        : text(input.title, 120);
  const due =
    input.dueDate === undefined
      ? (previous?.dueDate ?? "")
      : input.dueDate === null
        ? ""
        : input.dueDate;
  if (!id && typeof input.kind !== "string") invalid();
  if (typeof input.body === "string" && /[\u202a-\u202e\u2066-\u2069]/.test(input.body)) invalid();
  let item: Note = {
    id: id ?? crypto.randomUUID(),
    kind: previous?.kind ?? input.kind,
    title,
    content: input.body === undefined ? previous?.body : input.body,
    tags: input.tags === undefined ? (previous?.tags ?? []) : input.tags,
    due,
    done: input.done === undefined || "appendLines" in input ? (previous?.done ?? false) : input.done,
    version: previous?.version ?? 0,
    pinned: false,
    createdAt: "",
  };
  if ("appendLines" in input) {
    const lines = input.appendLines;
    if ("body" in input || !Array.isArray(lines) || !lines.length || lines.length > 10000) invalid();
    item = appendNoteLines(item, lines.map(line => text(line, 10000)));
    if ("done" in input && input.done !== item.done) invalid("추가 후 체크리스트의 완료 상태와 done이 일치해야 합니다.");
  }
  if (!valid(item) || (item.kind !== "todo" && ("done" in input || "dueDate" in input))) invalid();
  if (!id) {
    const existing =
      await db()`select id from notes where kind=${item.kind} and content=${item.content}
      and title is not distinct from ${item.title ?? null} and due_date is not distinct from ${item.due || null}::date
      and is_done=${item.done} and tags=${item.tags}::text[]`;
    if (existing.length) duplicate(existing.map((n) => n.id));
  }
  const describe = (
    title: string | null,
    body: string,
    tags: string[],
    due: string | null,
    done: boolean,
  ) =>
    [
      "제목  " + (title || "없음"),
      "본문  " + body,
      "태그  " + tags.join(", "),
      ...(item.kind === "todo" ? ["마감일  " + (due || "없음"), done ? "완료" : "미완료"] : []),
    ].join("\n");
  return {
    kind: "note" as const,
    revision: "",
    item,
    label: labels[item.kind] + (id ? " 수정" : " 등록"),
    before: previous
      ? describe(previous.title, previous.body, previous.tags, previous.dueDate, previous.done)
      : undefined,
    after: describe(title, item.content, item.tags, item.due, item.done),
  };
}

export async function saveNote(tx: TransactionSql, item: Note) {
  const { id, kind, content, title, tags, due, done, version } = item;
  const url = links(content)[0] ?? null;
  if (version) {
    const result =
      await tx`update notes set title=${title ?? null},content=${content},url=${url},tags=${tags},
      due_date=${due || null},is_done=${done},updated_at=now(),version=version+1
      where id=${id} and version=${version}`;
    return result.count === 1;
  }
  await tx`select pg_advisory_xact_lock(hashtextextended(${JSON.stringify([kind, content])},0))`;
  const result = await tx`insert into notes(id,kind,title,content,url,tags,due_date,is_done)
    select ${id},${kind},${title ?? null},${content},${url},${tags}::text[],${due || null}::date,${done}
    where not exists(select 1 from notes where kind=${kind} and content=${content}
      and title is not distinct from ${title ?? null} and due_date is not distinct from ${due || null}::date
      and is_done=${done} and tags=${tags}::text[]) on conflict do nothing`;
  return result.count === 1;
}

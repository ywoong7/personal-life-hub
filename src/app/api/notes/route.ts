import { authenticated, sameOrigin } from "@/lib/auth";
import { db } from "@/lib/data/database";
import { links, valid, type Note } from "@/lib/notes";

export async function GET() {
  if (!await authenticated()) return new Response(null, { status: 401 });
  const notes = await db()`select id, kind, content, tags, coalesce(due_date::text,'') as due,
    is_done as done, is_pinned as pinned, version, created_at as "createdAt"
    from notes order by is_pinned desc, created_at desc, id`;
  return Response.json(notes, { headers: { "Cache-Control": "private, no-store" } });
}

async function change(request: Request) {
  if (!await authenticated()) return new Response(null, { status: 401 });
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const note: Note = await request.json().catch(() => null);
  if (!valid(note)) return new Response(null, { status: 400 });
  const sql = db();
  const { id, kind, content, tags, due, done, pinned, version } = note;
  const url = links(content)[0] ?? null;
  if (request.method === "DELETE") {
    const result = await sql`delete from notes where id=${id} and version=${version}`;
    return new Response(null, { status: result.count ? 204 : 409 });
  }
  const [saved] = version === 0
    ? await sql`insert into notes(id,kind,content,url,tags,due_date,is_done,is_pinned)
        values(${id},${kind},${content},${url},${tags},${due || null},${done},${pinned})
        on conflict do nothing returning version,created_at as "createdAt"`
    : await sql`update notes set kind=${kind},content=${content},url=${url},tags=${tags},
        due_date=${due || null},is_done=${done},is_pinned=${pinned},updated_at=now(),version=version+1
        where id=${id} and version=${version} returning version,created_at as "createdAt"`;
  return saved ? Response.json({ ...note, ...saved }) : new Response(null, { status: 409 });
}

export const PUT = change;
export const DELETE = change;

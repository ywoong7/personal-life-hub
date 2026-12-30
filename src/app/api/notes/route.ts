import sharp from "sharp";
import { authenticated, sameOrigin } from "@/lib/auth";
import { db } from "@/lib/data/database";
import { MAX_PHOTO_BYTES, links, valid, type Note } from "@/lib/notes";

export async function GET(request: Request) {
  if (!await authenticated()) return new Response(null, { status: 401 });
  const headers = { "Cache-Control": "private, no-store" };
  const params = new URL(request.url).searchParams;
  const video = params.get("video");
  if (video) {
    if (!/^[\w-]{11}$/.test(video)) return new Response(null, { status: 400 });
    const endpoint = new URL("https://www.youtube.com/oembed");
    endpoint.searchParams.set("url", "https://www.youtube.com/watch?v=" + video);
    endpoint.searchParams.set("format", "json");
    try {
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(4000), redirect: "error" });
      if (response.ok) {
        const { title } = await response.json();
        if (typeof title === "string") return Response.json({ title }, { headers: { "Cache-Control": "private, max-age=3600" } });
      }
    } catch {
      // The client displays the video ID when metadata is unavailable.
    }
    return new Response(null, { status: 204, headers });
  }
  const id = params.get("image");
  const sql = db();
  if (id) {
    if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
      return new Response(null, { status: 400 });
    }
    const thumb = params.has("thumb");
    const [image] = thumb
      ? await sql`select thumbnail as data from note_images where image_id=${id}`
      : await sql`select original as data, mime from note_images where image_id=${id}`;
    if (!image) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(image.data), {
      headers: { ...headers, "Content-Type": thumb ? "image/webp" : image.mime,
        "X-Content-Type-Options": "nosniff" },
    });
  }
  const notes = await sql`select id, kind, content, title, image_url as "imageUrl", tags,
    array(select image_id from note_images where note_id=notes.id order by position) as "imageIds",
    coalesce(due_date::text,'') as due, is_done as done, is_pinned as pinned,
    version, created_at as "createdAt" from notes order by is_pinned desc, created_at desc, id`;
  return Response.json(notes, { headers });
}

async function preparePhoto(file: File) {
  if (!file.size || file.size > MAX_PHOTO_BYTES) throw Error();
  const original = Buffer.from(await file.arrayBuffer());
  const image = sharp(original, { limitInputPixels: 40_000_000 });
  const { format } = await image.metadata();
  if (!format || !["jpeg", "png", "webp", "gif"].includes(format)) throw Error();
  const thumbnail = await image.rotate().resize(480, 360, {
    fit: "inside", withoutEnlargement: true,
  }).webp().toBuffer();
  return { original, thumbnail, mime: "image/" + format };
}

export async function POST(request: Request) {
  if (!await authenticated()) return new Response(null, { status: 401 });
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("photo");
  const id = form?.get("id");
  if (!(file instanceof File) || typeof id !== "string" || !isId(id)) {
    return new Response(null, { status: 400 });
  }
  const photo = await preparePhoto(file).catch(() => null);
  if (!photo) return new Response(null, { status: 400 });
  const sql = db();
  await sql`delete from pending_note_images where created_at < now() - interval '1 hour'`;
  const [row] = await sql`insert into pending_note_images(note_id,original,thumbnail,mime)
    values(${id},${photo.original},${photo.thumbnail},${photo.mime}) returning image_id as id`;
  return Response.json(row);
}

function isId(value: string) {
  return /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
}

async function change(request: Request) {
  if (!await authenticated()) return new Response(null, { status: 401 });
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const bad = () => new Response(null, { status: 400 });
  const note: Note = await request.json().catch(() => null);
  if (!valid(note)) return bad();
  const sql = db();
  const { id, kind, content, tags, due, done, pinned, version } = note;
  if (request.method === "DELETE") {
    const result = await sql`delete from notes where id=${id} and version=${version}`;
    return new Response(null, { status: result.count ? 204 : 409 });
  }
  const ids = note.imageIds;
  if (!Array.isArray(ids) || ids.length > 5 || new Set(ids).size !== ids.length ||
      !ids.every(value => typeof value === "string" && isId(value))) return bad();
  const title = note.title?.trim() || null;
  const imageUrl = ids.length ? "/api/notes?image=" + ids[0] : null;
  const url = links(content)[0] ?? null;
  const invalidImages = new Error("Invalid image selection");
  const saved = await sql.begin(async tx => {
    const [row] = version === 0
      ? await tx`insert into notes(id,kind,content,title,image_url,url,tags,due_date,is_done,is_pinned)
          values(${id},${kind},${content},${title},${imageUrl},${url},${tags},${due || null},${done},${pinned})
          on conflict do nothing returning version,created_at as "createdAt"`
      : await tx`update notes set kind=${kind},content=${content},title=${title},url=${url},tags=${tags},
          image_url=${imageUrl},due_date=${due || null},is_done=${done},is_pinned=${pinned},
          updated_at=now(),version=version+1 where id=${id} and version=${version}
          returning version,created_at as "createdAt"`;
    if (!row) return null;
    const existing = await tx`select image_id from note_images where note_id=${id} order by position`;
    const kept = existing.filter(item => ids.includes(item.image_id));
    if (kept.some((item,index) => item.image_id !== ids[index])) throw invalidImages;
    if (kept.length !== existing.length) {
      await tx`delete from note_images where note_id=${id} and not (image_id = any(${ids}::uuid[]))`;
      for (const [index,item] of kept.entries()) {
        await tx`update note_images set position=${index + 1} where image_id=${item.image_id}`;
      }
    }
    for (let index = kept.length; index < ids.length; index++) {
      const added = await tx`with pending as (
        delete from pending_note_images where note_id=${id} and image_id=${ids[index]}
          and created_at >= now() - interval '1 hour' returning *
      ) insert into note_images(note_id,image_id,position,original,thumbnail,mime)
        select note_id,image_id,${index + 1},original,thumbnail,mime from pending`;
      if (!added.count) throw invalidImages;
    }
    return { version: row.version, createdAt: row.createdAt };
  }).catch(error => {
    if (error === invalidImages) return false as const;
    throw error;
  });
  if (saved === false) return bad();
  return saved ? Response.json({ ...note, title, imageUrl, ...saved }) : new Response(null, { status: 409 });
}

export const PUT = change;
export const DELETE = change;

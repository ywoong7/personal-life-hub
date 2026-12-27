import { authenticated, sameOrigin } from "@/lib/auth";
import { readHub, writeHub } from "@/lib/data/database";
export async function GET() {
  if (!(await authenticated())) return new Response(null, { status: 401 });
  try {
    return Response.json(await readHub(), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
export async function PUT(req: Request) {
  if (!(await authenticated())) return new Response(null, { status: 401 });
  if (!sameOrigin(req)) return new Response(null, { status: 403 });
  try {
    const revision = await writeHub(await req.json());
    return revision
      ? Response.json({ revision })
      : new Response(null, { status: 409 });
  } catch {
    return new Response(null, { status: 400 });
  }
}

import { authenticated, sameOrigin } from "@/lib/auth";
import { clientLabel, proposalId } from "@/lib/external-auth";
import { db } from "@/lib/data/database";
import { approve } from "../approval";

export async function POST(request: Request) {
  if (!sameOrigin(request) || !(await authenticated())) return new Response(null, { status: 403 });
  const body = await request.json().catch(() => null);
  if (
    !proposalId(body?.id) ||
    !["execute", "cancel"].includes(body.action) ||
    Object.keys(body).length !== 2
  )
    return new Response(null, { status: 400 });
  const [row] =
    await db()`select session_hash from assistant_proposals where id=${body.id} and request_id is not null`;
  if (!row || !clientLabel(row.session_hash)) return new Response(null, { status: 404 });
  const result = await approve(row.session_hash, body.id, body.action);
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
}

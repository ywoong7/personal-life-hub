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
    Object.keys(body).some((key) => !["id", "action", "personIds"].includes(key)) ||
    (body.personIds !== undefined &&
      (body.action !== "execute" ||
        !Array.isArray(body.personIds) ||
        !body.personIds.length ||
        body.personIds.length > 50 ||
        new Set(body.personIds).size !== body.personIds.length ||
        body.personIds.some((id: unknown) => typeof id !== "string")))
  )
    return new Response(null, { status: 400 });
  const [row] =
    await db()`select session_hash from assistant_proposals where id=${body.id} and request_id is not null`;
  if (!row || !clientLabel(row.session_hash)) return new Response(null, { status: 404 });
  const result = await approve(row.session_hash, body.id, body.action, body.personIds);
  return Response.json(result, {
    status: result.state === "conflict" ? 409 : result.state === "invalid" ? 400 : 200,
    headers: { "Cache-Control": "private, no-store" },
  });
}

import { externalClient, proposalId } from "@/lib/external-auth";
import { db } from "@/lib/data/database";
import { InvalidTool, LookupError } from "../../assistant/tools";
import { ApiError, invalid, missing, status } from "../common";
import { read } from "../read";
import { proposeExternal } from "../write";

type Context = { params: Promise<{ path: string[] }> };
function response(body: object, code = 200) {
  return Response.json(body, {
    status: code,
    headers: {
      "Cache-Control": "private, no-store",
      ...(code === 401 ? { "WWW-Authenticate": "Bearer" } : {}),
    },
  });
}
async function handle(req: Request, context: Context) {
  const client = externalClient(req);
  if (!client)
    return response(
      { error: { code: "unauthorized", message: "Bearer 인증을 확인해 주세요." } },
      401,
    );
  try {
    const { path } = await context.params;
    const [root, id, subresource] = path;
    const personNote = root === "people" && !!id && subresource === "notes" && path.length === 3;
    const resource = personNote ? "personNote" : root;
    if (
      (path.length > 2 && !personNote) ||
      (!personNote &&
        ![
          "people",
          "restaurants",
          "schedules",
          "events",
          "greetings",
          "notes",
          "proposals",
        ].includes(resource))
    )
      missing();
    if (id && (id.length > 200 || !id.trim())) invalid();
    const params = new URL(req.url).searchParams;
    if (req.method === "GET") {
      if (personNote) missing();
      if (resource === "proposals") {
        if (!proposalId(id)) missing();
        if (params.size) invalid();
        const [row] =
          await db()`select id,expires_at,result_id,greeting_results,case when expires_at<=now() and state in ('pending','retry') then 'expired' else state end as state
          from assistant_proposals where id=${id} and session_hash=${client.scope} and request_id is not null`;
        if (!row) missing();
        return response(status(req, row));
      }
      return response(await read(resource, id, params, client.detail));
    }
    if (
      (req.method === "POST" && !id && resource !== "proposals") ||
      (req.method === "POST" && personNote) ||
      (req.method === "PATCH" &&
        ["schedules", "people", "restaurants", "notes"].includes(resource) &&
        id)
    ) {
      if (params.size) invalid();
      const result = await proposeExternal(req, client.scope, resource, id);
      return response(result, result.status === "pending" ? 202 : 200);
    }
    throw new ApiError(405, "method_not_allowed", "허용되지 않는 작업입니다.");
  } catch (e) {
    if (e instanceof ApiError)
      return response(
        { error: { code: e.code, message: e.message, existingIds: e.existingIds } },
        e.status,
      );
    if (e instanceof SyntaxError || e instanceof InvalidTool)
      return response(
        { error: { code: "invalid_request", message: "입력 형식을 확인해 주세요." } },
        400,
      );
    return response(
      {
        error: {
          code: "unavailable",
          message:
            e instanceof LookupError
              ? e.message
              : "데이터를 처리할 수 없습니다. 잠시 후 다시 시도해 주세요.",
        },
      },
      503,
    );
  }
}
export {
  handle as GET,
  handle as POST,
  handle as PATCH,
  handle as PUT,
  handle as DELETE,
  handle as OPTIONS,
  handle as HEAD,
};

import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/data/database";
import { callback, chatgptClient, mcpConfig, supportedScopes } from "./config";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const secret = () => randomBytes(32).toString("base64url");

export function authorization(query: string) {
  const config = mcpConfig();
  if (!config || !query || query.length > 4000) return null;
  const params = new URLSearchParams(query);
  for (const name of params.keys()) if (params.getAll(name).length !== 1) return null;
  const challenge = params.get("code_challenge") ?? "";
  const state = params.get("state") ?? "";
  const scope = params.get("scope")?.trim().split(/\s+/) ?? ["lifehub.read"];
  if (
    params.get("client_id") !== chatgptClient ||
    params.get("redirect_uri") !== callback ||
    params.get("response_type") !== "code" ||
    params.get("resource") !== config.resource ||
    params.get("code_challenge_method") !== "S256" ||
    !/^[a-zA-Z0-9_-]{43}$/.test(challenge) ||
    !state ||
    state.length > 1024 ||
    !scope.includes("lifehub.read") ||
    scope.some((s) => !supportedScopes.includes(s))
  )
    return null;
  return { config, challenge, state, scope: [...new Set(scope)].join(" ") };
}

export async function authorize(query: string, accepted: boolean) {
  const auth = authorization(query);
  if (!auth) return new Response("잘못된 연결 요청입니다.", { status: 400 });
  const url = new URL(callback);
  url.searchParams.set("state", auth.state);
  url.searchParams.set("iss", auth.config.origin);
  if (accepted) {
    // Only the pinned ChatGPT metadata document is fetched. Never fetch caller-supplied URLs.
    const result = await fetch(chatgptClient, {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 3600 },
    });
    const metadata = await result.json();
    if (
      !result.ok ||
      metadata.client_id !== chatgptClient ||
      !Array.isArray(metadata.redirect_uris) ||
      !metadata.redirect_uris.includes(callback) ||
      !Array.isArray(metadata.token_endpoint_auth_methods_supported) ||
      !metadata.token_endpoint_auth_methods_supported.includes("none")
    )
      throw Error("Invalid client metadata");
    const code = secret();
    const sql = db();
    await sql`delete from mcp_grants where coalesce(refresh_expires_at,code_expires_at) < now()`;
    const [row] =
      await sql`insert into mcp_grants(client_id,resource,scope,password_version,code_hash,challenge)
      select ${chatgptClient},${auth.config.resource},${auth.scope},version,${hash(code)},${auth.challenge}
      from hub_password where singleton returning id`;
    if (!row) throw Error("Missing credentials");
    url.searchParams.set("code", code);
  } else {
    url.searchParams.set("error", "access_denied");
  }
  return new Response(null, {
    status: 303,
    headers: { Location: url.href, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}

export function oauthResponse(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
}

export async function exchange(form: URLSearchParams) {
  const config = mcpConfig();
  const error = (error: string) => oauthResponse({ error }, 400);
  if (!config || form.get("client_id") !== chatgptClient) return error("invalid_client");
  if (form.get("resource") !== config.resource) return error("invalid_target");
  const type = form.get("grant_type");
  if (type !== "authorization_code" && type !== "refresh_token") return error("unsupported_grant_type");
  const access = secret(),
    refresh = secret();
  const sql = db();
  const lookup = type === "authorization_code" ? form.get("code") : form.get("refresh_token");
  if (!lookup || !/^[a-zA-Z0-9_-]{43}$/.test(lookup)) return error("invalid_grant");
  const verifier = form.get("code_verifier") ?? "";
  if (
    type === "authorization_code" &&
    (form.get("redirect_uri") !== callback || !/^[a-zA-Z0-9._~-]{43,128}$/.test(verifier))
  )
    return error("invalid_grant");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const requestedScope = form.get("scope");
  const [grant] = await sql`update mcp_grants set code_hash=null, challenge=null,
    access_hash=${hash(access)},access_expires_at=now()+interval '1 hour',
    refresh_hash=${hash(refresh)},refresh_expires_at=now()+interval '30 days'
    where client_id=${chatgptClient} and resource=${config.resource}
    and password_version=(select version from hub_password where singleton)
    and (${requestedScope}::text is null or scope=${requestedScope})
    and ((${type}='authorization_code' and code_hash=${hash(lookup)} and challenge=${challenge} and code_expires_at>now())
    or (${type}='refresh_token' and refresh_hash=${hash(lookup)} and refresh_expires_at>now()))
    returning scope`;
  if (!grant) return error("invalid_grant");
  return oauthResponse({
    access_token: access,
    token_type: "Bearer",
    expires_in: 3600,
    refresh_token: refresh,
    scope: grant.scope,
  });
}

export async function accessScopes(req: Request) {
  const config = mcpConfig();
  const value = req.headers.get("authorization")?.match(/^Bearer ([a-zA-Z0-9_-]{43})$/i)?.[1];
  if (!config || !value) return null;
  const [grant] = await db()`select scope from mcp_grants where access_hash=${hash(value)}
    and access_expires_at>now() and resource=${config.resource} and client_id=${chatgptClient}
    and password_version=(select version from hub_password where singleton)`;
  return grant ? new Set<string>(grant.scope.split(" ")) : null;
}

export async function revoke(form: URLSearchParams) {
  const config = mcpConfig();
  const value = form.get("token");
  if (!config || form.get("client_id") !== chatgptClient)
    return oauthResponse({ error: "invalid_client" }, 400);
  if (value)
    await db()`delete from mcp_grants where resource=${config.resource} and client_id=${chatgptClient}
    and (access_hash=${hash(value)} or refresh_hash=${hash(value)})`;
  return new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}

export async function formRequest(req: Request, handler: (form: URLSearchParams) => Promise<Response>) {
  const config = mcpConfig();
  if (
    !config ||
    req.headers.get("host") !== config.host ||
    req.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded"
  )
    return oauthResponse({ error: "invalid_request" }, 400);
  const raw = await req.text();
  const params = new URLSearchParams(raw);
  if (raw.length > 8192 || [...params.keys()].some((k) => params.getAll(k).length !== 1))
    return oauthResponse({ error: "invalid_request" }, 400);
  try {
    return await handler(params);
  } catch {
    return oauthResponse({ error: "server_error" }, 503);
  }
}

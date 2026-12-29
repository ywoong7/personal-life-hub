import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { authenticated, equal, key, sameOrigin } from "@/lib/auth";
import { authorization, configuration, connect, connection, disconnect, validSource } from "@/lib/google-contacts";

const stateCookie = "lifehub_google_state";
function finish(request: Request, status: string, source = "기본") {
  const url = new URL("/people/google", request.url);
  url.searchParams.set("status", status);
  url.searchParams.set("source", source);
  return Response.redirect(url, 303);
}

async function sessionState(state: string) {
  const session = (await cookies()).get(key)?.value;
  return createHash("sha256").update(state + ":" + session).digest("hex");
}

export async function POST(request: Request) {
  if (!sameOrigin(request) || !(await authenticated())) return new Response(null, { status: 403 });
  const config = configuration();
  if (!config || new URL(config.redirect_uri).origin !== request.headers.get("origin")) return finish(request, "setup");
  const form = await request.formData();
  const source = String(form.get("source") ?? "기본").trim();
  if (!validSource(source)) return finish(request,"failed");
  try {
    const action = form.get("action");
    const row = await connection(source);
    if (action === "disconnect") {
      await disconnect(source);
      return finish(request, "removed", source);
    }
    const upgrade = action === "upgrade";
    if (upgrade ? !row : action !== "connect" || row) return finish(request, "exists", source);
    const state = [Buffer.from(source).toString("base64url"), upgrade ? "write" : "connect", randomBytes(32).toString("hex")].join(".");
    (await cookies()).set(stateCookie, await sessionState(state), {
      httpOnly: true, sameSite: "lax", secure: config.redirect_uri.startsWith("https:"),
      path: "/api/google-contacts", maxAge: 600,
    });
    return Response.redirect(authorization(config, state, upgrade || source !== "기본", row?.account_email ?? (source === "기본" ? config.email : "")), 303);
  } catch {
    return finish(request, "failed", source);
  }
}

export async function GET(request: Request) {
  if (!(await authenticated())) return new Response(null, { status: 401 });
  const params = new URL(request.url).searchParams;
  const state = params.get("state");
  const jar = await cookies();
  const expected = jar.get(stateCookie)?.value;
  if (!state || !expected || !equal(expected, await sessionState(state))) return finish(request, "expired");
  jar.set(stateCookie, "", { path: "/api/google-contacts", maxAge: 0 });
  const [encoded, action] = state.split(".");
  const source = Buffer.from(encoded, "base64url").toString("utf8");
  const config = configuration();
  const code = params.get("code");
  if (!config || !validSource(source) || !code || params.has("error")) return finish(request, "cancelled", source);
  try {
    return finish(request, await connect(config, code, action === "write", source), source);
  } catch {
    return finish(request, "failed", source);
  }
}

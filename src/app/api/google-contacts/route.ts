import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { authenticated, equal, key, sameOrigin } from "@/lib/auth";
import { authorization, configuration, connect, connection, disconnect } from "@/lib/google-contacts";

const stateCookie = "lifehub_google_state";
function finish(request: Request, status: string) {
  return Response.redirect(new URL("/people/google?status=" + status, request.url), 303);
}

async function sessionState(state: string) {
  const session = (await cookies()).get(key)?.value;
  return createHash("sha256").update(state + ":" + session).digest("hex");
}

export async function POST(request: Request) {
  if (!sameOrigin(request) || !(await authenticated())) return new Response(null, { status: 403 });
  const config = configuration();
  if (!config || new URL(config.redirect_uri).origin !== request.headers.get("origin")) return finish(request, "setup");
  try {
    const action = (await request.formData()).get("action");
    if (action === "disconnect") {
      await disconnect(config);
      return finish(request, "removed");
    }
    const upgrade = action === "upgrade";
    const row = await connection();
    if (upgrade ? row?.account_email !== config.email : action !== "connect" || row) return finish(request, "exists");
    const state = (upgrade ? "write-" : "") + randomBytes(32).toString("hex");
    (await cookies()).set(stateCookie, await sessionState(state), {
      httpOnly: true, sameSite: "lax", secure: config.redirect_uri.startsWith("https:"),
      path: "/api/google-contacts", maxAge: 600,
    });
    return Response.redirect(authorization(config, state, upgrade), 303);
  } catch {
    return finish(request, "failed");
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
  const config = configuration();
  const code = params.get("code");
  if (!config || !code || params.has("error")) return finish(request, "cancelled");
  try {
    return finish(request, await connect(config, code, state.startsWith("write-")));
  } catch {
    return finish(request, "failed");
  }
}

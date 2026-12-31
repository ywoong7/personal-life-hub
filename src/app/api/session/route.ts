import { db } from "@/lib/data/database";
import { cookies } from "next/headers";
import {
  authenticated,
  credentials,
  derive,
  check,
  key,
  lifetime,
  sameOrigin,
  token,
} from "@/lib/auth";
import { NextResponse } from "next/server";
import {proposalId} from "@/lib/external-auth";
import {authorization} from "@/lib/mcp/oauth";

const attempts = new Map<string, { count: number; end: number }>();
export async function POST(request: Request) {
  const go = (path: string) =>
    new NextResponse(null, { status: 303, headers: { Location: path } });
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const form = await request.formData();
  const jar = await cookies();
  if (form.has("logout")) {
    jar.delete(key);
    return go("/login");
  }
  const change = form.has("change");
  if (change && !(await authenticated())) return go("/login");
  const approvalId = form.get("approvalId");
  const approval = !change && proposalId(approvalId) ? approvalId : null;
  const mcp = form.get("mcp");
  const connect = !change && typeof mcp==="string" && authorization(mcp) ? mcp : null;
  const fail = (error: string) =>
    go((change ? "/settings" : "/login") + "?error=" + error + (approval ? "&approvalId=" + approval : "") +
      (connect ? "&mcp="+encodeURIComponent(connect) : ""));
  const password = process.env.APP_PASSWORD;
  if (!password?.trim()) return go("/login?error=config");
  const now = Date.now();
  const ip = process.env.VERCEL
    ? (request.headers.get("x-real-ip") ?? "local")
    : "local";
  for (const [k, v] of attempts) if (v.end <= now) attempts.delete(k);
  const entry = attempts.get(ip) ?? { count: 0, end: now + 60000 };
  if (entry.count >= 8) return fail("limit");
  const { version, hash } = await credentials();
  const current = String(form.get("password") ?? "");
  if (current.length > 1024 || !(await check(current, hash))) {
    entry.count++;
    attempts.set(ip, entry);
    return fail("password");
  }
  attempts.delete(ip);

  if (change) {
    const next = String(form.get("next") ?? "");
    if (next.trim().length < 12 || next.length > 256 || next === current)
      return fail("length");
    if (next !== form.get("confirm")) return fail("confirm");
    const encoded = await derive(next);
    const updated =
      await db()`update hub_password set password_hash=${encoded},version=version+1 where singleton and version=${version} returning version`;
    if (!updated.length) return go("/login");
    jar.delete(key);
    return go("/login?changed=1");
  }
  jar.set(key, token(now + lifetime * 1000, version, hash), {
    httpOnly: true,
    sameSite: "lax",
    secure: !!process.env.VERCEL || request.url.startsWith("https:"),
    path: "/",
    maxAge: lifetime,
  });
  if (connect) return go("/mcp/authorize?"+new URLSearchParams(connect).toString());
  return go(approval ? "/approve/" + approval : "/people");
}

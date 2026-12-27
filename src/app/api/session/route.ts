import { cookies } from "next/headers";
import { equal, key, lifetime, sameOrigin, token } from "@/lib/auth";
import { NextResponse } from "next/server";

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
  const password = process.env.APP_PASSWORD;
  if (!password?.trim()) return go("/login?error=config");
  const now = Date.now();
  const ip = process.env.VERCEL
    ? (request.headers.get("x-real-ip") ?? "local")
    : "local";
  for (const [k, v] of attempts) if (v.end <= now) attempts.delete(k);
  const entry = attempts.get(ip) ?? { count: 0, end: now + 60000 };
  if (entry.count >= 8) return go("/login?error=limit");
  if (!equal(String(form.get("password") ?? ""), password)) {
    entry.count++;
    attempts.set(ip, entry);
    return go("/login?error=password");
  }
  attempts.delete(ip);
  jar.set(key, token(now + lifetime * 1000), {
    httpOnly: true,
    sameSite: "lax",
    secure: !!process.env.VERCEL || request.url.startsWith("https:"),
    path: "/",
    maxAge: lifetime,
  });
  return go("/people");
}

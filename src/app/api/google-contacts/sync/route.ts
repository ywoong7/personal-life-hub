import { authenticated, sameOrigin } from "@/lib/auth";
import { applySync } from "@/lib/google-sync";

export async function POST(request: Request) {
  if (!sameOrigin(request) || !(await authenticated())) return new Response(null, { status: 403 });
  const form = await request.formData();
  const status = await applySync(form).catch(() => "failed");
  const url = new URL("/people/google/sync", request.url);
  url.searchParams.set("source", String(form.get("source") ?? "기본"));
  url.searchParams.set("id", String(form.get("id") ?? ""));
  url.searchParams.set("status", status);
  return Response.redirect(url, 303);
}

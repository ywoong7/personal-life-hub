import { authenticated, sameOrigin } from "@/lib/auth";
import { saveSelection } from "@/lib/google-links";

export async function POST(request: Request) {
  if (!sameOrigin(request) || !(await authenticated())) return new Response(null, { status: 403 });
  const form = await request.formData();
  const status = await saveSelection(form).catch(error => error.message === "permission" ? "permission" : form.has("send") ? "uncertain" : "failed");
  if (status === "linked") {
    const url = new URL("/people/google/sync", request.url);
    url.searchParams.set("source", String(form.get("source") ?? "기본"));
    url.searchParams.set("id", String(form.get("hub")));
    return Response.redirect(url, 303);
  }
  return Response.redirect(new URL("/people/google/compare?source=" + encodeURIComponent(String(form.get("source") ?? "기본")) + "&status=" + status, request.url), 303);
}

import { authenticated, sameOrigin } from "@/lib/auth";
import { runAutomatic, setAutomatic } from "@/lib/google-automatic";

export async function POST(request: Request) {
  if (!sameOrigin(request) || !(await authenticated())) return new Response(null, {status:403});
  const form = await request.formData();
  const id = String(form.get("id") ?? "");
  if (form.has("automatic")) {
    const status = await setAutomatic(form).catch(() => "failed");
    const url = new URL("/people/google", request.url);

    url.searchParams.set("source", String(form.get("source") ?? "기본"));
    url.searchParams.set("status", status);
    return Response.redirect(url, 303);
  }
  return Response.json(await runAutomatic(id), {headers:{"Cache-Control":"private, no-store"}});
}

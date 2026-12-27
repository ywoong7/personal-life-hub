import { authenticated, sameOrigin } from "@/lib/auth";
import { saveSelection } from "@/lib/google-links";

export async function POST(request: Request) {
  if (!sameOrigin(request) || !(await authenticated())) return new Response(null, { status: 403 });
  const status = await saveSelection(await request.formData()).catch(() => "failed");
  return Response.redirect(new URL("/people/google/compare?status=" + status, request.url), 303);
}

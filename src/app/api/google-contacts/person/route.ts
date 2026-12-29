import { authenticated, sameOrigin } from "@/lib/auth";
import { createContact, deleteContact } from "@/lib/google-person";

export async function POST(request: Request) {
  if (!sameOrigin(request) || !await authenticated()) return new Response(null,{status:403});
  const {action,id,source,revision} = await request.json();
  if (typeof id !== "string" || typeof source !== "string" || typeof revision !== "string") return new Response(null,{status:400});
  const status = await (action === "create" ? createContact(id,source) :
    action === "delete" ? deleteContact(id,source,revision) : Promise.resolve("blocked")).catch(() => "failed");
  return Response.json({status},{headers:{"Cache-Control":"private, no-store"}});
}

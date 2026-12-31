import { authenticated, sameOrigin } from "@/lib/auth";
import { authorize } from "@/lib/mcp/oauth";
import { mcpConfig } from "@/lib/mcp/config";

export async function POST(req: Request) {
  if (req.headers.get("host") !== mcpConfig()?.host || !sameOrigin(req) || !(await authenticated()))
    return new Response(null, { status: 403 });
  const form = await req.formData();
  const query = form.get("query"),
    decision = form.get("decision");
  if (typeof query !== "string" || (decision !== "allow" && decision !== "deny"))
    return new Response(null, { status: 400 });
  try {
    return await authorize(query, decision === "allow");
  } catch {
    return new Response("ChatGPT 연결 정보를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.", {
      status: 503,
    });
  }
}

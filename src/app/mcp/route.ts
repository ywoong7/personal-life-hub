import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { mcpConfig } from "@/lib/mcp/config";
import { accessScopes } from "@/lib/mcp/oauth";
import { createServer } from "@/lib/mcp/tools";

export const runtime = "nodejs";

async function handle(req: Request) {
  const config = mcpConfig();
  if (!config || req.headers.get("host") !== config.host) return new Response(null, { status: 404 });
  const origin = req.headers.get("origin");
  if (origin && origin !== config.origin && origin !== "https://chatgpt.com")
    return new Response(null, { status: 403 });
  const scopes = await accessScopes(req).catch(() => undefined);
  if (scopes === undefined)
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!scopes?.has("lifehub.read")) {
    return new Response(null, {
      status: 401,
      headers: {
        "WWW-Authenticate":
          'Bearer resource_metadata="' + config.origin + '/.well-known/oauth-protected-resource/mcp"',
        "Cache-Control": "no-store",
      },
    });
  }
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const server = createServer(scopes);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: 32000,
  });
  try {
    await server.connect(transport);
    const result = await transport.handleRequest(req);
    result.headers.set("Cache-Control", "private, no-store");
    return result;
  } finally {
    await server.close();
  }
}
export { handle as POST, handle as GET, handle as DELETE };

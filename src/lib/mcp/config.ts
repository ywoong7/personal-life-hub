export const chatgptClient = "https://chatgpt.com/oauth/client.json";
export const callback = "https://chatgpt.com/connector_platform_oauth_redirect";
export const supportedScopes = ["lifehub.read", "lifehub.detail", "lifehub.propose"];

export function mcpConfig() {
  const value = process.env.LIFEHUB_MCP_ORIGIN?.trim();
  if (!value || !process.env.EXTERNAL_API_KEY_CHATGPT?.trim() || !process.env.APP_PASSWORD?.trim())
    return null;
  try {
    const url = new URL(value);
    const local =
      process.env.NODE_ENV === "development" &&
      url.protocol === "http:" &&
      ["127.0.0.1", "localhost"].includes(url.hostname);
    if (url.origin !== value || (!local && url.protocol !== "https:")) return null;
    return { origin: url.origin, host: url.host, resource: url.origin + "/mcp" };
  } catch {
    return null;
  }
}

export function metadata(type: "resource" | "server") {
  const config = mcpConfig();
  if (!config) return new Response(null, { status: 404 });
  const { origin, resource } = config;
  return Response.json(
    type === "resource"
      ? {
          resource,
          authorization_servers: [origin],
          scopes_supported: supportedScopes,
          bearer_methods_supported: ["header"],
        }
      : {
          issuer: origin,
          authorization_endpoint: origin + "/mcp/authorize",
          token_endpoint: origin + "/mcp/token",
          revocation_endpoint: origin + "/mcp/revoke",
          response_types_supported: ["code"],
          grant_types_supported: ["authorization_code", "refresh_token"],
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["none"],
          revocation_endpoint_auth_methods_supported: ["none"],
          client_id_metadata_document_supported: true,
          authorization_response_iss_parameter_supported: true,
          scopes_supported: supportedScopes,
        },
  );
}

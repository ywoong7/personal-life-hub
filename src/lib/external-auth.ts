import { createHash } from "node:crypto";
import { equal } from "./auth";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const proposalId = (id: unknown): id is string =>
  typeof id === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);

function clients() {
  const enabled = (process.env.EXTERNAL_API_DETAIL_CLIENTS ?? "").split(",").map((s) => s.trim());
  return [
    { name: "default", key: process.env.EXTERNAL_API_KEY },
    { name: "pickle", key: process.env.EXTERNAL_API_KEY_PICKLE },
    { name: "chatgpt", key: process.env.EXTERNAL_API_KEY_CHATGPT },
  ]
    .filter((c) => c.key?.trim())
    .map((c) => ({
      name: c.name,
      key: c.key!.trim(),
      scope: "ext:" + digest(c.key!.trim()),
      detail: enabled.includes(c.name),
    }));
}

export function externalClient(request: Request) {
  const value = request.headers.get("authorization")?.match(/^Bearer ([^\s,]+)$/i)?.[1];
  if (!value || value.length > 512) return null;
  const matches = clients().filter((c) => equal(c.key, value));
  return matches.length === 1 ? matches[0] : null;
}

export function clientLabel(scope: string) {
  return clients().find((c) => c.scope === scope)?.name;
}

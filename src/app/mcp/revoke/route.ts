import { revoke, formRequest } from "@/lib/mcp/oauth";
export function POST(req: Request) {
  return formRequest(req, revoke);
}

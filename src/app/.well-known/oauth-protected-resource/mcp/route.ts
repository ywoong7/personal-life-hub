import { metadata } from "@/lib/mcp/config";
export function GET() {
  return metadata("resource");
}

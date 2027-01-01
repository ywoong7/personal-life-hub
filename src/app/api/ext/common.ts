import {mcpConfig} from "@/lib/mcp/config";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public existingIds?: string[],
  ) {
    super(message);
  }
}
export function invalid(message = "요청 항목과 형식을 확인해 주세요."): never {
  throw new ApiError(400, "invalid_request", message);
}
export function missing(): never {
  throw new ApiError(404, "not_found", "해당 기록을 찾을 수 없습니다.");
}
export function duplicate(ids: string[]): never {
  throw new ApiError(409, "duplicate", "기존 기록을 확인하고 해당 ID를 사용해 주세요.", ids);
}
export function allowed(input: object, keys: string[]) {
  if (Object.keys(input).some((k) => !keys.includes(k))) invalid("허용되지 않은 항목이 있습니다.");
}
export function date(value: unknown) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function text(value: unknown, max = 200) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > max ||
    /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value)
  )
    invalid();
  return value.trim();
}
export const eventTypes = ["조의금", "축의금", "선물", "새해인사", "명절인사"];
export const directions = ["given", "received"];
export function approvalUrl(req: Request, id: string) {
  const host = req.headers.get("host") ?? "";
  const mcp=mcpConfig();
  if(mcp?.host===host)return mcp.origin+"/approve/"+id;
  const local =
    process.env.NODE_ENV === "development" && /^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(host);
  return (local ? "http://" + host : "https://personal-life-hub-green.vercel.app") + "/approve/" + id;
}
export function status(req: Request, row: Record<string, unknown>) {
  return {
    proposalId: row.id,
    approvalUrl: approvalUrl(req, String(row.id)),
    status: row.state,
    expiresAt: row.expires_at,
    recordId: row.result_id,
    ...(row.greeting_results ? { results: row.greeting_results } : {}),
  };
}

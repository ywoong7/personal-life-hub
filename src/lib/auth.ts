import { cookies } from "next/headers";
import { createHmac, timingSafeEqual, createHash } from "node:crypto";
export const lifetime = 7 * 86400;
export const key = "lifehub_session";
export function equal(a: string, b: string) {
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}
export function token(expires: number) {
  const signature = createHmac("sha256", process.env.APP_PASSWORD!)
    .update("lifehub:" + expires)
    .digest("hex");
  return expires + "." + signature;
}
export async function authenticated() {
  const value = (await cookies()).get(key)?.value ?? "";
  const expires = Number(value.split(".")[0]);
  return (
    !!process.env.APP_PASSWORD?.trim() &&
    expires > Date.now() &&
    equal(value, token(expires))
  );
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  try {
    return (
      !!origin &&
      new URL(origin).host === request.headers.get("host") &&
      (!process.env.VERCEL || origin.startsWith("https://"))
    );
  } catch {
    return false;
  }
}

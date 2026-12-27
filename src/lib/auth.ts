import { db } from "./data/database";
import { randomBytes, scrypt } from "node:crypto";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual, createHash } from "node:crypto";
export const lifetime = 7 * 86400;
export const key = "lifehub_session";
export function equal(a: string, b: string) {
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}
export function token(expires: number, version: number, hash: string | null) {
  const signature = createHmac("sha256", hash ?? process.env.APP_PASSWORD!)
    .update("lifehub:" + version + ":" + expires)
    .digest("hex");
  return expires + "." + signature;
}
export async function authenticated() {
  const value = (await cookies()).get(key)?.value ?? "";
  const expires = Number(value.split(".")[0]);
  if (!process.env.APP_PASSWORD?.trim() || !(expires > Date.now()))
    return false;
  const { version, hash } = await credentials();
  return equal(value, token(expires, version, hash));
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

export async function credentials() {
  const [row] =
    await db()`select version,password_hash from hub_password where singleton`;
  if (!row) throw Error("Missing credentials");
  return {
    version: Number(row.version),
    hash: row.password_hash as string | null,
  };
}
export async function derive(
  password: string,
  salt = randomBytes(16).toString("hex"),
) {
  const result = await new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
  return salt + "." + result.toString("hex");
}
export async function check(password: string, hash: string | null) {
  if (!hash)
    return (
      !!process.env.APP_PASSWORD && equal(password, process.env.APP_PASSWORD)
    );
  return equal(await derive(password, hash.split(".")[0]), hash);
}

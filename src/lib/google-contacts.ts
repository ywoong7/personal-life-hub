import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { db } from "./data/database";

export const writeScope = "https://www.googleapis.com/auth/contacts";
const scope = "https://www.googleapis.com/auth/contacts.readonly";
export function configuration() {
  const client_id = process.env.GOOGLE_CLIENT_ID;
  const client_secret = process.env.GOOGLE_CLIENT_SECRET;
  const email = process.env.GOOGLE_CONTACTS_EMAIL?.trim().toLowerCase();
  const key = Buffer.from(process.env.GOOGLE_CONTACTS_KEY ?? "", "base64");
  const redirect_uri = process.env.GOOGLE_CONTACTS_REDIRECT_URI;
  if (!client_id || !client_secret || !email || key.length !== 32 || !redirect_uri) return;
  if (!URL.canParse(redirect_uri)) return;
  const url = new URL(redirect_uri);
  if (url.username || url.password || url.pathname !== "/api/google-contacts" || url.search || url.hash ||
    (url.protocol !== "https:" && url.origin !== "http://127.0.0.1:3000")) return;
  return { client_id, client_secret, email, key, redirect_uri };
}
type Config = NonNullable<ReturnType<typeof configuration>>;

export function authorization(config: Config, state: string, upgrade = false) {
  const params = new URLSearchParams({
    client_id: config.client_id, redirect_uri: config.redirect_uri,
    response_type: "code", scope: "openid email " + (upgrade ? writeScope : scope),
    state, access_type: "offline", prompt: "consent select_account",
    login_hint: config.email,
  });
  return "https://accounts.google.com/o/oauth2/v2/auth?" + params;
}

function encrypt(config: Config, token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", config.key, iv);
  cipher.setAAD(Buffer.from(config.email));
  const data = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

function decrypt(config: Config, encrypted: string) {
  const data = Buffer.from(encrypted, "base64");
  const cipher = createDecipheriv("aes-256-gcm", config.key, data.subarray(0, 12));
  cipher.setAAD(Buffer.from(config.email));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString();
}

async function exchange(config: Config, params: Record<string, string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({ client_id: config.client_id, client_secret: config.client_secret, ...params }),
  });
  if (!response.ok) throw Error("token");
  return response.json();
}

export async function readGoogle(url: string, accessToken: string) {
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + accessToken },
    cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error("google");
  return response.json();
}

export async function connection() {
  const [row] = await db()`select account_email, encrypted_token, auto_paused from google_contacts_connection where singleton`;
  return row as { account_email: string; encrypted_token: string; auto_paused: boolean } | undefined;
}

export async function connect(config: Config, code: string, upgrade = false) {
  const token = await exchange(config, { code, grant_type: "authorization_code", redirect_uri: config.redirect_uri });
  const profile = await readGoogle("https://openidconnect.googleapis.com/v1/userinfo", token.access_token);
  if (!profile.email_verified || profile.email?.toLowerCase() !== config.email) return "account";
  if (!token.refresh_token || !token.scope?.split(" ").includes(upgrade ? writeScope : scope)) return "permission";
  const encrypted = encrypt(config, token.refresh_token);
  if (upgrade) {
    const result = await db()`update google_contacts_connection set encrypted_token=${encrypted} where account_email=${config.email}`;
    return result.count ? "upgraded" : "failed";
  }
  const result = await db()`insert into google_contacts_connection (account_email, encrypted_token)
    values (${config.email}, ${encrypted}) on conflict (singleton) do nothing`;
  return result.count ? "connected" : "exists";
}

export async function disconnect(config: Config) {
  const row = await connection();
  if (!row) return;
  const token = decrypt(config, row.encrypted_token);
  const response = await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST", body: new URLSearchParams({ token }), signal: AbortSignal.timeout(10000),
  });
  if (!response.ok && (response.status !== 400 || (await response.json()).error !== "invalid_token")) {
    throw Error("revoke");
  }
  await db()`delete from google_contacts_connection where encrypted_token = ${row.encrypted_token}`;
}

export type Contact = {
  resourceName: string;
  metadata?: {sources?: {type:string;etag:string}[]};
  organizations?: {name?: string; title?: string; metadata?: {primary?: boolean}}[];
  birthdays?: {date?: {year?: number; month: number; day: number}; metadata?: {primary?: boolean}}[];
  names?: {displayName: string; familyName?:string; middleName?:string; honorificPrefix?:string; honorificSuffix?:string; metadata?: {primary?: boolean}}[];
  phoneNumbers?: {value: string; type?:string}[];
  emailAddresses?: {value: string; type?:string}[];
};

export async function accessToken(config: Config, encrypted: string) {
  const token = await exchange(config, {
    grant_type: "refresh_token", refresh_token: decrypt(config, encrypted),
  });
  return token as {access_token:string;scope?:string};
}

export async function preview(config: Config, encrypted: string, page: string) {
  const {access_token: access} = await accessToken(config, encrypted);
  const params = new URLSearchParams({
    personFields: "names,phoneNumbers,emailAddresses",
    sources: "READ_SOURCE_TYPE_CONTACT", pageSize: "50",
  });
  if (page) params.set("pageToken", page);
  const data = await readGoogle("https://people.googleapis.com/v1/people/me/connections?" + params, access);
  return { contacts: (data.connections ?? []) as Contact[], next: data.nextPageToken as string | undefined };
}

export async function allContacts(config: Config, encrypted: string) {
  const {access_token: access} = await accessToken(config, encrypted);
  const params = new URLSearchParams({
    personFields: "names,phoneNumbers,emailAddresses,organizations,birthdays",
    sources: "READ_SOURCE_TYPE_CONTACT", pageSize: "1000",
  });
  const contacts: Contact[] = [];
  const seen = new Set<string>();
  while (true) {
    const data = await readGoogle("https://people.googleapis.com/v1/people/me/connections?" + params, access);
    contacts.push(...(data.connections ?? []));
    if (!data.nextPageToken) return contacts;
    if (seen.has(data.nextPageToken)) throw Error("Repeated page token");
    seen.add(data.nextPageToken);
    params.set("pageToken", data.nextPageToken);
  }
}

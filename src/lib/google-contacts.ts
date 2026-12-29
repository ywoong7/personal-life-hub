import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { db } from "./data/database";
import { DEFAULT_SOURCES } from "./contacts";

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

export function authorization(config: Config, state: string, upgrade = false, hint = config.email) {
  const params = new URLSearchParams({
    client_id: config.client_id, redirect_uri: config.redirect_uri,
    response_type: "code", scope: "openid email " + (upgrade ? writeScope : scope),
    state, access_type: "offline", prompt: "consent select_account",

  });
  if (hint) params.set("login_hint",hint);
  return "https://accounts.google.com/o/oauth2/v2/auth?" + params;
}

export function encrypt(config: Pick<Config, "key" | "email">, token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", config.key, iv);
  cipher.setAAD(Buffer.from(config.email));
  const data = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export function decrypt(config: Pick<Config, "key" | "email">, encrypted: string) {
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



export function validSource(source:string) {
  return source.trim() === source && source.length > 0 && source.length <= 40 &&
    !/[\x00-\x1f\x7f]/.test(source) && !["모든 계정","출처 미지정","__lifehub_untagged__"].includes(source);
}

export async function accountSources() {
  const rows = await db()`select source_name from google_contacts_connection order by source_name`;
  return [...new Set([...DEFAULT_SOURCES, ...rows.map(r => String(r.source_name))])];
}
type Connection = { account_email:string; encrypted_token:string; auto_paused:boolean; source_name:string; sync_error:boolean; last_checked:Date|null; labels_enabled:boolean };

export async function connection(source = "기본") {
  if (!validSource(source)) return;
  const [row] = await db()`select account_email, encrypted_token, auto_paused, source_name, sync_error, last_checked, labels_enabled
    from google_contacts_connection where source_name=${source}`;
  return row as Connection | undefined;
}

export async function accountConfig(source = "기본") {
  const base = configuration();
  const row = base && await connection(source);
  if (!base || !row || (source === "기본" && row.account_email !== base.email)) throw Error("account");
  return { config:{...base,email:row.account_email}, row };
}

export async function connect(config: Config, code: string, upgrade = false, source = "기본") {
  const token = await exchange(config, { code, grant_type: "authorization_code", redirect_uri: config.redirect_uri });
  const profile = await readGoogle("https://openidconnect.googleapis.com/v1/userinfo", token.access_token);
  const email = profile.email?.trim().toLowerCase();
  if (!validSource(source) || !email || !profile.email_verified || (source === "기본") !== (email === config.email)) return "account";
  if (!token.refresh_token || !token.scope?.split(" ").includes(upgrade || source !== "기본" ? writeScope : scope)) return "permission";
  const encrypted = encrypt({...config,email}, token.refresh_token);
  if (upgrade) {
    const result = await db()`update google_contacts_connection set encrypted_token=${encrypted},sync_error=false
      where account_email=${email} and source_name=${source}`;
    return result.count ? "upgraded" : "account";
  }
  return db().begin(async sql => {
    const result = await sql`insert into google_contacts_connection (account_email, encrypted_token, source_name, auto_paused, singleton)
      values (${email}, ${encrypted}, ${source}, true, ${source === "기본" ? true : null}) on conflict do nothing`;
    if (!result.count) return "exists";
    await sql`update hub_state set revision=revision+1`;
    await sql`insert into tags(kind,name) values ('sourceTags',${source}) on conflict (kind,name) do nothing`;
    return "connected";
  });
}

export async function disconnect(source:string) {
  const {config,row} = await accountConfig(source);

  const token = decrypt(config, row.encrypted_token);
  const response = await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST", body: new URLSearchParams({ token }), signal: AbortSignal.timeout(10000),
  });
  if (!response.ok && (response.status !== 400 || (await response.json()).error !== "invalid_token")) {
    throw Error("revoke");
  }
  await db().begin(async sql => {
    const result = await sql`delete from google_contacts_connection where account_email=${row.account_email} and encrypted_token = ${row.encrypted_token}`;
    if (!result.count) throw Error("changed");
    await sql`update hub_state set revision=revision+1`;
    if (!(DEFAULT_SOURCES as readonly string[]).includes(source)) {
      await sql`delete from tags t where t.kind='sourceTags' and t.name=${source}
        and not exists(select 1 from person_tags where tag_id=t.id)`;
    }
  });
}

export type Contact = {
  userDefined?: {key:string;value:string}[];
  resourceName: string;
  memberships?: {contactGroupMembership?: {contactGroupResourceName:string}}[];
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
    personFields: "names,phoneNumbers,emailAddresses,organizations,birthdays,memberships,userDefined",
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

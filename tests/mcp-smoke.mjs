import assert from "node:assert/strict";
import crypto from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "@playwright/test";
import env from "@next/env";
env.loadEnvConfig(process.cwd(), true);
const origin = process.env.LIFEHUB_MCP_ORIGIN;
const dburl = new URL(process.env.DATABASE_URL);
assert.equal(origin, "http://127.0.0.1:3000");
assert.ok(process.argv[2], "Pass the verified development database hostname.");
assert.equal(dburl.hostname, process.argv[2]);
const resource = origin + "/mcp";
const redirect_uri = "https://chatgpt.com/connector_platform_oauth_redirect";
const client_id = "https://chatgpt.com/oauth/client.json";
const verifier = crypto.randomBytes(32).toString("base64url");
const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
const state = crypto.randomUUID();
const scope = "lifehub.read lifehub.detail lifehub.propose";
const params = new URLSearchParams({
  response_type: "code",
  client_id,
  redirect_uri,
  resource,
  scope,
  state,
  code_challenge: challenge,
  code_challenge_method: "S256",
});
const form = async (path, values) =>
  fetch(origin + path, { method: "POST", body: new URLSearchParams(values), redirect: "manual" });
const token = async (values) => form("/mcp/token", { client_id, resource, ...values });
const guest = async (access, customOrigin) =>
  fetch(resource, {
    method: "POST",
    headers: {
      ...(access ? { Authorization: "Bearer " + access } : {}),
      ...(customOrigin ? { Origin: customOrigin } : {}),
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
const session = async (access) => {
  const client = new Client({ name: "Lifehub development test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(resource), {
      requestInit: { headers: { Authorization: "Bearer " + access } },
    }),
  );
  return client;
};
let browser, client, access, proposalId, refreshToken;
(async () => {
  const noauth = await guest();
  assert.equal(noauth.status, 401);
  assert.ok(noauth.headers.get("www-authenticate").includes("resource_metadata"));
  assert.equal((await guest(process.env.EXTERNAL_API_KEY_CHATGPT)).status, 401);
  assert.equal((await guest(null, "https://example.com")).status, 403);
  const auth = await (await fetch(origin + "/.well-known/oauth-authorization-server")).json();
  assert.equal(auth.issuer, origin);
  const metadata = await (await fetch(origin + "/.well-known/oauth-protected-resource/mcp")).json();
  assert.equal(metadata.resource, resource);
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(origin + "/mcp/authorize?" + params);
  assert.ok(page.url().includes("/login?mcp="));
  await page.locator("input[name=password]").fill(process.env.APP_PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.getByRole("button", { name: "연결 허용" }).waitFor({ timeout: 15000 });
  const cookie = (await page.context().cookies(origin)).map((c) => c.name + "=" + c.value).join("; ");
  // Keep the actual browser-generated Origin header, but never forward the test code to ChatGPT.
  let consentStatus, callback;
  await page.route("**/mcp/consent", async (route) => {
    const consent = await route.fetch({ maxRedirects: 0 });
    consentStatus = consent.status();
    if (consentStatus === 303) callback = new URL(consent.headers()["location"]);
    await route.fulfill({ status: 200, body: "Local test" });
  });
  const response = page.waitForResponse((r) => r.url() === origin + "/mcp/consent");
  await page.getByRole("button", { name: "연결 허용" }).click();
  await response;
  console.log("Consent", consentStatus);
  if (consentStatus !== 303) throw Error("Unexpected consent status");
  assert.equal(callback.origin, "https://chatgpt.com");
  assert.equal(callback.searchParams.get("iss"), origin);
  assert.equal(callback.searchParams.get("state"), state);
  const code = callback.searchParams.get("code");
  assert.ok(code);
  console.log("discovery, login, consent, callback OK");
  const exchange = { grant_type: "authorization_code", code, redirect_uri, code_verifier: verifier };
  assert.equal((await token({ ...exchange, code_verifier: "A".repeat(43) })).status, 400);
  assert.equal((await token({ ...exchange, resource: origin + "/other" })).status, 400);
  const res = await token(exchange);
  assert.equal(res.status, 200);
  const grant = await res.json();
  access = grant.access_token;
  refreshToken = grant.refresh_token;
  assert.equal((await token(exchange)).status, 400);
  client = await session(access);
  const tools = await client.listTools();
  console.log("tools", tools.tools.length);
  assert.equal(tools.tools.length, 23);
  const byName = new Map(tools.tools.map((t) => [t.name, t]));
  for (const name of [
    "proposeGreetings",
    "proposeNote",
    "proposeNoteUpdate",
    "proposePersonUpdate",
    "proposePersonNote",
    "proposeRestaurantUpdate",
  ]) {
    const tool = byName.get(name);
    assert.equal(tool.annotations.readOnlyHint, false);
    assert.deepEqual(tool._meta.securitySchemes[0].scopes, ["lifehub.read", "lifehub.propose"]);
  }
  const detailEnabled = (process.env.EXTERNAL_API_DETAIL_CLIENTS ?? "")
    .split(",")
    .some((key) => key.trim() === "chatgpt");
  const call = async (name, args) => {
    const r = await client.callTool({ name, arguments: args });
    assert.equal(r.isError, false);
    return JSON.parse(r.content[0].text);
  };
  const greetings = await call("listGreetings", { year: 2099, season: "신정" });
  assert.ok(Array.isArray(greetings.items));
  assert.ok(
    greetings.items.every(
      (person) => !Object.hasOwn(person, "phoneNumbers") && !Object.hasOwn(person, "amount"),
    ),
  );
  const notes = await call("listNotes", { kind: "todo", limit: 1 });
  assert.ok(notes.items.every((note) => note.kind === "todo" && !Object.hasOwn(note, "body")));
  if (notes.items.length) {
    const id = notes.items[0].id;
    assert.ok(!Object.hasOwn(await call("getNote", { id }), "body"));
    if (detailEnabled)
      assert.equal(typeof (await call("getNote", { id, fields: "body" })).body, "string");
  }
  const noteArgs = {
    requestId: crypto.randomUUID(),
    kind: "todo",
    body: "MCP 개발 테스트",
    dueDate: "2099-12-03",
  };
  const noteProposal = await call("proposeNote", noteArgs);
  assert.equal(noteProposal.status, "pending");
  assert.equal((await call("proposeNote", noteArgs)).proposalId, noteProposal.proposalId);
  assert.equal((await call("getProposal", { id: noteProposal.proposalId })).recordId, null);
  await page.goto(noteProposal.approvalUrl);
  await page.getByRole("button", { name: "취소", exact: true }).click({ timeout: 10000 });
  await page.getByText("취소했습니다.").waitFor({ timeout: 8000 });
  assert.equal((await call("getProposal", { id: noteProposal.proposalId })).status, "cancelled");
  const restaurants = await call("listRestaurants", { limit: 1 });
  assert.ok(Array.isArray(restaurants.items));
  const detailKeys = ["phone", "address", "mapUrl", "review"];
  assert.equal(!!byName.get("getNote").inputSchema.properties.fields, detailEnabled);
  assert.equal(!!byName.get("getRestaurant").inputSchema.properties.fields, detailEnabled);
  for (const item of restaurants.items) {
    assert.ok(detailKeys.every((key) => !Object.hasOwn(item, key)));
    const basic = await call("getRestaurant", { id: item.id });
    assert.ok(detailKeys.every((key) => !Object.hasOwn(basic, key)));
    if (detailEnabled) {
      const selected = await call("getRestaurant", { id: item.id, fields: "mapUrl,address" });
      assert.deepEqual(detailKeys.filter((key) => Object.hasOwn(selected, key)), ["address", "mapUrl"]);
      const full = await call("getRestaurant", { id: item.id, fields: detailKeys.join(",") });
      assert.ok(detailKeys.every((key) => Object.hasOwn(full, key)));
    }
  }
  const restaurant = {
    requestId: crypto.randomUUID(),
    name: "MCP 식당 테스트 " + crypto.randomUUID(),
    area: "테스트 지역",
    phone: "010-0000-0000",
    address: "테스트 주소",
    mapUrl: "https://example.com/map?place=test",
    review: "테스트 후기",
    room: "yes",
    rating: 4,
  };
  const proposed = await call("proposeRestaurant", restaurant);
  assert.equal(proposed.status, "pending");
  await page.goto(proposed.approvalUrl);
  for (const key of detailKeys) {
    await page.getByText(restaurant[key], { exact: false }).waitFor({ timeout: 8000 });
  }
  await page.getByRole("button", { name: "취소", exact: true }).click();
  await page.getByText("취소했습니다.").waitFor({ timeout: 8000 });
  assert.equal((await call("getProposal", { id: proposed.proposalId })).status, "cancelled");
  console.log("Restaurant detail fields and registration preview OK");
  const schedules = await call("listSchedules", { from: "2099-12-01", to: "2099-12-07" });
  assert.equal(schedules.total, 0);
  const result = await call("proposeSchedule", {
    requestId: crypto.randomUUID(),
    title: "MCP 개발 테스트",
    start: "2099-12-03T12:00",
    end: "2099-12-03T13:00",
  });
  proposalId = result.proposalId;
  assert.equal(result.status, "pending");
  assert.equal(result.approvalUrl, origin + "/approve/" + proposalId);
  await page.goto(result.approvalUrl);
  await page.getByRole("button", { name: "취소", exact: true }).click({ timeout: 10000 });
  await page.getByText("취소했습니다.").waitFor({ timeout: 8000 });
  const status = await call("getProposal", { id: proposalId });
  assert.equal(status.status, "cancelled");
  assert.equal(status.recordId, null);
  console.log("MCP REST reads, proposal link and cancel OK");
  const refresh = { grant_type: "refresh_token", refresh_token: grant.refresh_token };
  const next = await token(refresh);
  assert.equal(next.status, 200);
  const refreshed = await next.json();
  const newAccess = refreshed.access_token;
  refreshToken = refreshed.refresh_token;
  assert.equal((await guest(access)).status, 401);
  assert.equal((await token(refresh)).status, 400);
  assert.equal((await form("/mcp/revoke", { client_id, token: newAccess })).status, 200);
  assert.equal((await guest(newAccess)).status, 401);
  console.log("PKCE, replay prevention, refresh rotation and revocation OK");
  const limited = new URLSearchParams(params);
  limited.set("scope", "lifehub.read");
  const deny = await fetch(origin + "/mcp/consent", {
    method: "POST",
    body: new URLSearchParams({ query: limited.toString(), decision: "deny" }),
    headers: { origin, cookie },
    redirect: "manual",
  });
  assert.equal(new URL(deny.headers.get("location")).searchParams.get("error"), "access_denied");
  const readConsent = await fetch(origin + "/mcp/consent", {
    method: "POST",
    body: new URLSearchParams({ query: limited.toString(), decision: "allow" }),
    headers: { origin, cookie },
    redirect: "manual",
  });
  const readCode = new URL(readConsent.headers.get("location")).searchParams.get("code");
  const read = await (await token({ ...exchange, code: readCode })).json();
  refreshToken = read.refresh_token;
  await client.close();
  client = await session(read.access_token);
  const limitedTools = await client.listTools();
  assert.equal(limitedTools.tools.length, 11);
  assert.ok(limitedTools.tools.every((t) => t.annotations?.readOnlyHint));
  for (const name of ["getPerson", "getRestaurant", "getNote"]) {
    assert.ok(!limitedTools.tools.find((t) => t.name === name).inputSchema.properties.fields);
  }
  assert.ok(
    (
      await client.callTool({
        name: "getNote",
        arguments: { id: crypto.randomUUID(), fields: "body" },
      })
    ).isError,
  );
  assert.ok(
    (
      await client.callTool({
        name: "proposeNote",
        arguments: { requestId: crypto.randomUUID(), kind: "todo", body: "test" },
      })
    ).isError,
  );
  assert.equal((await form("/mcp/revoke", { client_id, token: refreshToken })).status, 200);
  console.log("read-only tools, detail restriction, consent denial OK");
})()
  .catch((e) => {
    console.log(e.name, e.stack?.split("\n").slice(1, 3));
    process.exitCode = 1;
  })
  .finally(async () => {
    await client?.close();
    await browser?.close();
    if (refreshToken) await form("/mcp/revoke", { client_id, token: refreshToken });
  });

import { redirect, notFound } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { authorization } from "@/lib/mcp/oauth";
import type { Metadata } from "next";

// Keep the Origin header on the same-site consent POST and omit the referrer on external redirects.
export const metadata: Metadata = { title: "ChatGPT 연결", referrer: "same-origin" };
export default async function Connect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) {
    if (typeof v !== "string") notFound();
    params.set(k, v);
  }
  const query = params.toString();
  const auth = authorization(query);
  if (!auth) notFound();
  if (!(await authenticated())) redirect("/login?mcp=" + encodeURIComponent(query));
  const scopes = auth.scope.split(" ");
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas p-5">
      <form action="/mcp/consent" method="post" className="card-panel w-full max-w-md space-y-5 p-6">
        <h1 className="text-xl font-bold">ChatGPT에 Lifehub 연결</h1>
        <p className="text-sm">
          연결하면 ChatGPT가 다음 정보를 요청할 수 있습니다. 요청하지 않은 연결이면 거절하세요.
        </p>
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li>사람, 식당, 일정, 경조사·인사 기록, 노트·할 일 목록 조회</li>
          {scopes.includes("lifehub.detail") && (
            <li>선택한 기록의 전화번호, 메모, 노트 본문, 식당 주소·지도·후기, 경조사 금액 등 상세 정보 조회</li>
          )}
          {scopes.includes("lifehub.propose") && (
            <li>등록·수정 제안과 승인 상태 조회. 저장은 Lifehub에서 직접 확인합니다.</li>
          )}
        </ul>
        <input type="hidden" name="query" value={query} />
        <div className="flex gap-3">
          <button type="submit" name="decision" value="deny" className="secondary-button flex-1">
            거절
          </button>
          <button type="submit" name="decision" value="allow" className="primary-button flex-1">
            연결 허용
          </button>
        </div>
      </form>
    </main>
  );
}

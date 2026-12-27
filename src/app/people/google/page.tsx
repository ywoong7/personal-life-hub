import { db } from "@/lib/data/database";
import Link from "next/link";
import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { configuration, connection, preview } from "@/lib/google-contacts";

const messages: Record<string, string> = {
  on: "자동 동기화를 재개했습니다.",
  off: "자동 동기화를 일시중지했습니다.",
  account: "설정된 주계정으로 다시 연결해 주세요.",
  permission: "연락처 읽기 권한을 허용하고 다시 연결해 주세요.",
  upgraded: "Google 쓰기 권한을 승인했습니다.",
  connected: "Google 연락처를 연결했습니다.",
  exists: "이미 연결된 계정이 있습니다.",
  removed: "Google 연결을 해제했습니다.",
  expired: "인증 시간이 지났거나 세션이 변경되었습니다. 다시 시도해 주세요.",
  cancelled: "Google 인증을 취소했습니다.",
  setup: "서버 설정과 접속 주소를 확인해 주세요.",
  failed: "요청을 처리하지 못했습니다. 서버 설정과 Google 연결을 확인해 주세요.",
};

export default async function GoogleContacts({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  if (!(await authenticated())) redirect("/login");
  const { status, page } = await searchParams;
  const config = configuration();
  const row = config ? await connection().catch(() => null) : null;
  const data = config && row && row.account_email === config.email
    ? await preview(config, row.encrypted_token, typeof page === "string" ? page : "").catch(() => null)
    : null;

  const [summary] = row ? await db()`select count(*) filter(where auto_status in ('review','missing','error'))::int as pending,
    max(auto_checked) as checked from google_contact_links where account_email=${row.account_email}` : [];
  return (
    <section className="mx-auto max-w-3xl space-y-5 px-4 py-8">
      <Link href="/people" className="secondary-button">사람 관리로 돌아가기</Link>
      <h1 className="text-2xl font-bold">Google 연락처</h1>
      <p className="text-sm text-muted">앱을 열어 둔 동안 5분마다 확인합니다. Google 전용 연락처는 자동으로 가져옵니다.</p>
      {status && Object.hasOwn(messages, status) && <p role="status">{messages[status]}</p>}
      {!config ? <p>Google 연결을 위한 서버 설정이 필요합니다.</p> :
        row === null ? <p>연결 정보를 읽을 수 없습니다. DB 설정을 확인해 주세요.</p> :
        <form method="post" action="/api/google-contacts" className="card-panel space-y-3 p-5">
          <p className="break-all">{row ? "연결된 계정" : "연결할 계정"} · {row?.account_email ?? config.email}</p>
          <button className="secondary-button" name="action" value={row ? "disconnect" : "connect"}>
            {row ? "연결 해제" : "Google 계정 연결"}
          </button>
        </form>}
      {row && !data && <p role="alert">연락처를 읽지 못했습니다. 계정 설정을 확인하고 권한이 만료됐다면 다시 연결해 주세요.</p>}
      {row && <form method="post" action="/api/google-contacts/automatic" className="card-panel space-y-2 p-4">
        <p>자동 동기화 {row.auto_paused ? "일시중지" : "사용 중"} · 연결 후 검토 {summary?.pending ?? 0}명</p>
        {summary?.checked && <p className="text-sm text-muted">최근 확인 · {new Date(summary.checked).toLocaleString("ko-KR", {timeZone:"Asia/Seoul"})}</p>}
        <button className="secondary-button" name="automatic" value={row.auto_paused ? "on" : "off"}>
          {row.auto_paused ? "자동 동기화 재개" : "자동 동기화 일시중지"}
        </button>
      </form>}
      {data && <>
        <Link href="/people/google/compare" prefetch={false} className="primary-button">연락처 정리 및 검토</Link>
        <Link href="/people/google/sync" prefetch={false} className="secondary-button">연락처 동기화</Link>
        <h2 className="font-bold">현재 페이지 · {data.contacts.length}명</h2>
        <ul className="space-y-2">
          {data.contacts.map((person, index) => (
            <li key={index} className="card-panel break-words p-4">
              <strong>{person.names?.[0]?.displayName || "이름 없음"}</strong>
              <p>{person.phoneNumbers?.map(phone => phone.value).join(" · ")}</p>
              <p>{person.emailAddresses?.map(email => email.value).join(" · ")}</p>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          {page && <Link className="secondary-button" href="/people/google">처음으로</Link>}
          {data.next && <Link className="secondary-button" href={"/people/google?page=" + encodeURIComponent(data.next)}>다음 50명</Link>}
        </div>
      </>}
    </section>
  );
}

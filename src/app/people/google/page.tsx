import { db } from "@/lib/data/database";
import Link from "next/link";
import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { configuration, connection, preview, accountSources } from "@/lib/google-contacts";

const messages: Record<string, string> = {
  blocked: "연결된 계정을 확인해 주세요.",
  on: "자동 동기화를 재개했습니다.",
  off: "자동 동기화를 일시중지했습니다.",
  account: "선택한 출처에 맞는 Google 계정으로 다시 연결해 주세요.",
  permission: "연락처 읽기 권한을 허용하고 다시 연결해 주세요.",
  upgraded: "Google 쓰기 권한을 승인했습니다.",
  connected: "Google 연락처를 연결했습니다.",
  exists: "이미 연결된 계정 또는 출처입니다.",
  removed: "Google 연결을 해제했습니다.",
  expired: "인증 시간이 지났거나 세션이 변경되었습니다. 다시 시도해 주세요.",
  cancelled: "Google 인증을 취소했습니다.",
  setup: "서버 설정과 접속 주소를 확인해 주세요.",
  failed: "요청을 처리하지 못했습니다. 서버 설정과 Google 연결을 확인해 주세요.",
};

export default async function GoogleContacts({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; source?:string }>;
}) {
  if (!(await authenticated())) redirect("/login");
  const { status, page, source:requested } = await searchParams;
  const sources = await accountSources();
  const source = requested && sources.includes(requested) ? requested : "기본";
  const query = "?source=" + encodeURIComponent(source);
  const config = configuration();
  const row = config ? await connection(source).catch(() => null) : null;
  const data = config && row && (source !== "기본" || row.account_email === config.email)
    ? await preview({...config,email:row.account_email}, row.encrypted_token, typeof page === "string" ? page : "").catch(() => null)
    : null;

  const [summary] = row ? await db()`select count(*) filter(where auto_status in ('review','missing','error'))::int as pending,
    max(auto_checked) as checked from google_contact_links where account_email=${row.account_email}` : [];
  return (
    <section className="mx-auto max-w-3xl space-y-5 px-4 py-8">
      <Link href="/people" className="secondary-button">사람 관리로 돌아가기</Link>
      <h1 className="text-2xl font-bold">Google 연락처</h1>
      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Google 계정 출처">
        {sources.map(item => <Link key={item} href={"/people/google?source="+encodeURIComponent(item)}
          prefetch={false} aria-current={source === item ? "page" : undefined}
          className={source === item ? "primary-button" : "secondary-button"}>{item}</Link>)}
      </nav>
      {config && <details className="card-panel p-4">
        <summary className="cursor-pointer font-semibold">Google 계정 추가</summary>
        <form method="post" action="/api/google-contacts" className="mt-3 space-y-2">
          <label className="label" htmlFor="new-source">계정 표시 이름</label>
          <input className="field" id="new-source" name="source" required maxLength={40} placeholder="예시 · 개인용" />
          <button className="primary-button" name="action" value="connect">Google 계정 선택</button>
        </form>
      </details>}
      <p className="text-sm text-muted">앱을 열어 둔 동안 5분마다 확인합니다. Google 전용 연락처는 자동으로 가져옵니다.</p>
      {status && Object.hasOwn(messages, status) && <p role="status">{messages[status]}</p>}
      {!config ? <p>Google 연결을 위한 서버 설정이 필요합니다.</p> :
        row === null ? <p>연결 정보를 읽을 수 없습니다. DB 설정을 확인해 주세요.</p> :
        <form method="post" action="/api/google-contacts" className="card-panel space-y-3 p-5">
          <input type="hidden" name="source" value={source} />
          <p className="break-all">{source} · {row?.account_email ?? (source === "기본" ? config.email : "Google 계정 선택")}</p>
          {row && <p className="text-sm text-muted">계정 연결을 삭제해도 허브 인물과 Google 원본은 유지됩니다.</p>}
          {row ? <details>
            <summary className="cursor-pointer text-sm font-semibold text-red-700 dark:text-red-300">계정 삭제 · 연결 해제</summary>
            <button className="secondary-button mt-3" name="action" value="disconnect">{source} 연결 해제 확인</button>
          </details> : <button className="secondary-button" name="action" value="connect">Google 계정 연결</button>}
        </form>}
      {row && !data && <p role="alert">연락처를 읽지 못했습니다. 계정 설정을 확인하고 권한이 만료됐다면 다시 연결해 주세요.</p>}
      {row && <form method="post" action="/api/google-contacts/automatic" className="card-panel space-y-2 p-4">
        <input type="hidden" name="source" value={source} />
        {row.sync_error && <p role="alert">동기화에 실패했습니다. 계정 연결을 확인해 주세요.</p>}
        {row.auto_paused && <p className="text-sm text-muted">계정을 확인한 후 동기화를 재개하면 Google 연락처를 가져옵니다.</p>}
        <p>자동 동기화 {row.auto_paused ? "일시중지" : "사용 중"} · 연결 후 검토 {summary?.pending ?? 0}명</p>
        {(row.last_checked || summary?.checked) && <p className="text-sm text-muted">최근 확인 · {new Date(row.last_checked ?? summary.checked).toLocaleString("ko-KR", {timeZone:"Asia/Seoul"})}</p>}
        <button className="secondary-button" name="automatic" value={row.auto_paused ? "on" : "off"}>
          {row.auto_paused ? "자동 동기화 재개" : "자동 동기화 일시중지"}
        </button>
      </form>}
      {data && <>
        {(summary?.pending > 0 || !row?.labels_enabled) && <Link href={"/people/google/compare"+query} prefetch={false} className="secondary-button">검토 필요 {summary?.pending ?? 0}건</Link>}
        <Link href={"/people/google/sync"+query} prefetch={false} className="primary-button">연락처 동기화</Link>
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
          {page && <Link className="secondary-button" href={"/people/google"+query}>처음으로</Link>}
          {data.next && <Link className="secondary-button" href={"/people/google"+query+"&page=" + encodeURIComponent(data.next)}>다음 50명</Link>}
        </div>
      </>}
    </section>
  );
}

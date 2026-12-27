import Link from "next/link";
import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { configuration, connection, preview } from "@/lib/google-contacts";

const messages: Record<string, string> = {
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

  return (
    <section className="mx-auto max-w-3xl space-y-5 px-4 py-8">
      <Link href="/people" className="secondary-button">사람 관리로 돌아가기</Link>
      <h1 className="text-2xl font-bold">Google 연락처</h1>
      <p className="text-sm text-muted">읽기 전용 미리보기입니다. 사람관리 기록은 그대로 유지됩니다.</p>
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
      {data && <>
        <Link href="/people/google/compare" prefetch={false} className="primary-button">전체 연락처 비교</Link>
        <Link href="/people/google/sync" prefetch={false} className="secondary-button">양방향 동기화 시험</Link>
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

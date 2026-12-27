import Link from "next/link";
import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { syncView } from "@/lib/google-sync";

const messages: Record<string,string> = {
  on:"자동 동기화를 켰습니다. 기존 차이는 직접 확인해 주세요.",
  off:"자동 동기화를 껐습니다.",
  hub:"Life Hub에 반영했습니다.", google:"Google 연락처에 반영했습니다.",
  stale:"기록이 바뀌었습니다. 최신 값을 확인해 주세요.",
  blocked:"권한 또는 항목을 확인해 주세요.",
  failed:"처리 결과를 확인하지 못했습니다. 최신 값을 확인해 주세요.",
};

export default async function SyncPage({searchParams}: {searchParams: Promise<{id?:string;status?:string}>}) {
  if (!await authenticated()) redirect("/login");
  const {id,status} = await searchParams;
  const data = await syncView(id ?? "").catch(() => null);
  return <section className="mx-auto max-w-3xl space-y-4 px-4 py-8">
    <Link className="secondary-button" href="/people/google">Google 연락처로 돌아가기</Link>
    <h1 className="text-2xl font-bold">연락처 동기화</h1>
    {status && Object.hasOwn(messages,status) && <p role="status">{messages[status]}</p>}
    {!data ? <p>연결된 연락처를 읽지 못했습니다. Google 연결을 확인해 주세요.</p> :
      !data.people.length ? <Link href="/people/google/compare">먼저 전체 비교에서 연락처를 연결하세요.</Link> :
      <form method="get" className="flex gap-2">
        <select className="field" name="id" aria-label="연결된 인물" defaultValue={id ?? ""} required>
          <option value="">인물 선택</option>
          {data.people.map(p => <option key={p.id} value={p.id}>{p.name}{p.status === "review" ? " · 검토 필요" : p.status === "error" ? " · 확인 실패" : p.status ? " · 자동" : ""}</option>)}
        </select>
        <button className="secondary-button">비교</button>
      </form>}
    {data?.person && data.differences && <>
      <form method="post" action="/api/google-contacts/automatic" className="card-panel space-y-2 p-4">
        <input type="hidden" name="id" value={data.person.id} />
        <input type="hidden" name="snapshot" value={data.snapshot} />
        <p>앱을 열어 둔 동안 5분마다 확인하고 허브에서 저장하면 바로 확인합니다.</p>
        {data.checked && <p className="text-sm text-muted">최근 확인 · {new Date(data.checked).toLocaleString("ko-KR", {timeZone:"Asia/Seoul"})}</p>}
        {(data.writable || data.automatic) && <button name="automatic" value={data.automatic ? "off" : "on"} className="secondary-button">
          {data.automatic ? "자동 동기화 끄기" : "자동 동기화 켜기"}
        </button>}
      </form>
      {!data.writable && <form method="post" action="/api/google-contacts">
        <button className="secondary-button" name="action" value="upgrade">Google 쓰기 권한 승인</button>
      </form>}
      <p className="text-sm text-muted">선택한 항목 전체를 반영합니다. 전화번호와 이메일은 목록 전체가 교체됩니다.</p>
      {!data.differences.length && <p>비교한 항목이 모두 일치합니다.</p>}
      {data.differences.map(item => <form key={item.field} action="/api/google-contacts/sync" method="post" className="card-panel space-y-3 p-4">
        <input type="hidden" name="id" value={data.person.id} />
        <input type="hidden" name="snapshot" value={data.snapshot} />
        <input type="hidden" name="field" value={item.field} />
        <h2 className="font-bold">{item.label}</h2>
        <div className="grid gap-3 break-words sm:grid-cols-2">
          <p>Google · {item.left || "없음"}</p>
          <p>Life Hub · {item.right || "없음"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {item.fromGoogle && <button name="direction" value="hub" className="secondary-button">Google → 허브</button>}
          {item.toGoogle && data.writable && <button name="direction" value="google" className="secondary-button">허브 → Google</button>}
          {!item.fromGoogle && !item.toGoogle && <p>원본에서 직접 확인해 주세요.</p>}
        </div>
      </form>)}
    </>}
  </section>;
}

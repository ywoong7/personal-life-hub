import Link from "next/link";
import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { review } from "@/lib/google-links";
import { Results } from "./results";

const messages: Record<string, string> = {
  combined: "기존 인물과 연결된 Google 연락처에 번호와 이메일을 합쳤습니다. 추가 원본은 유지됩니다.",
  conflict: "기존 연결의 전화번호나 이메일이 다릅니다. 먼저 연결 후 확인에서 정보 차이를 정리해 주세요.",
  sent: "Google에 새 연락처를 등록하고 연결했습니다.",
  permission: "Google 쓰기 권한을 먼저 승인해 주세요.",
  uncertain: "전송 결과를 확인하지 못했습니다. 다시 보내기 전에 Google 연락처에서 등록 여부를 확인해 주세요.",
  linked: "연결했습니다. 기존 인물 정보는 그대로 유지됩니다.",
  imported: "선택한 연락처를 가져와 연결했습니다.",
  stale: "기록이 변경되었습니다. 최신 목록에서 다시 선택해 주세요.",
  invalid: "선택한 기록을 확인해 주세요.",
  failed: "저장하지 못했습니다. 다시 시도해 주세요.",
};

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ status?: string; source?:string }> }) {
  if (!(await authenticated())) redirect("/login");
  const { status, source = "기본" } = await searchParams;
  const batch = /^batch-(\d+)$/.exec(status ?? "");
  const data = await review(source).catch(() => null);
  const linked = data?.linkedHub ?? new Set<string>();
  const pending = data?.links.filter(l => ["review","missing","error"].includes(l.auto_status)).map(l => ({
    id: l.person_id, name: data.hub.people.find(p => p.id === l.person_id)?.name ?? "이름 없음", status:l.auto_status,
  })) ?? [];
  return <section className="mx-auto max-w-4xl space-y-5 px-4 py-8">
    <Link href={"/people/google?source="+encodeURIComponent(source)} className="secondary-button">Google 연락처로 돌아가기</Link>
    <h1 className="text-2xl font-bold">{source} · 연락처 정리 및 검토</h1>
    {batch && <p role="status">자동 연결 후보 {batch[1]}건을 연결했습니다.</p>}
    {status && Object.hasOwn(messages, status) && <p role="status">{messages[status]}</p>}
    {status === "permission" && <form method="post" action="/api/google-contacts">
      <input type="hidden" name="source" value={source} />
      <button name="action" value="upgrade" className="secondary-button">Google 쓰기 권한 승인</button>
    </form>}
    {data ? <>
      <p>Google {data.contacts.length}명 · Life Hub {data.hub.people.length}명 · 연결 완료 {data.links.length}건</p>
      <Results source={source} key={data.snapshot} groups={data.groups} snapshot={data.snapshot} pending={pending}
        people={data.hub.people.map(({id,name,phoneNumbers,emails,company,jobTitle,birthday}) =>
          ({id,name,phoneNumbers,emails,company,jobTitle,birthday,linked:linked.has(id), otherAccount:linked.has(id) && !data.currentHub.has(id)}))} />
    </> : <p role="alert">전체 연락처를 읽지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.</p>}
  </section>;
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { review } from "@/lib/google-links";
import { Results } from "./results";

const messages: Record<string, string> = {
  linked: "연결했습니다. 기존 인물 정보는 그대로 유지됩니다.",
  imported: "선택한 연락처를 가져와 연결했습니다.",
  stale: "기록이 변경되었습니다. 최신 목록에서 다시 선택해 주세요.",
  invalid: "선택한 기록을 확인해 주세요.",
  failed: "저장하지 못했습니다. 다시 시도해 주세요.",
};

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  if (!(await authenticated())) redirect("/login");
  const { status } = await searchParams;
  const data = await review().catch(() => null);
  return <section className="mx-auto max-w-4xl space-y-5 px-4 py-8">
    <Link href="/people/google" className="secondary-button">Google 연락처로 돌아가기</Link>
    <h1 className="text-2xl font-bold">전체 연락처 비교</h1>
    {status && Object.hasOwn(messages, status) && <p role="status">{messages[status]}</p>}
    {data ? <>
      <p>Google {data.contacts.length}명 · Life Hub {data.hub.people.length}명 · 연결 완료 {data.links.length}건</p>
      <Results key={data.snapshot} groups={data.groups} snapshot={data.snapshot} />
    </> : <p role="alert">전체 연락처를 읽지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.</p>}
  </section>;
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { readHub } from "@/lib/data/database";
import { configuration, connection, allContacts } from "@/lib/google-contacts";
import { compareContacts } from "@/lib/compare-contacts";
import { Results } from "./results";

async function compare() {
  const config = configuration();
  const row = config && await connection();
  if (!config || !row || row.account_email !== config.email) return null;
  const [contacts, hub] = await Promise.all([allContacts(config, row.encrypted_token), readHub()]);
  return { google: contacts.length, hub: hub.people.length, groups: compareContacts(contacts, hub.people) };
}

export default async function ComparePage() {
  if (!(await authenticated())) redirect("/login");
  const data = await compare().catch(() => null);
  return <section className="mx-auto max-w-4xl space-y-5 px-4 py-8">
    <Link href="/people/google" className="secondary-button">Google 연락처로 돌아가기</Link>
    <h1 className="text-2xl font-bold">전체 연락처 비교</h1>
    {data ? <>
      <p>Google {data.google}명 · Life Hub {data.hub}명 · 읽기 전용</p>
      <Results groups={data.groups} />
    </> : <p role="alert">전체 연락처를 읽지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.</p>}
  </section>;
}

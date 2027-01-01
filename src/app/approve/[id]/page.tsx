import { redirect, notFound } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { clientLabel, proposalId } from "@/lib/external-auth";
import { db } from "@/lib/data/database";
import { ApprovalCard } from "./approval-card";

export default async function ApprovalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!proposalId(id)) notFound();
  if (!(await authenticated())) redirect("/login?approvalId=" + id);
  const [item] =
    await db()`select session_hash, payload, greeting_results, expires_at, case when expires_at<=now() and state in ('pending','retry') then 'expired' else state end as state
    from assistant_proposals where id=${id} and request_id is not null`;
  const client = item && clientLabel(item.session_hash);
  if (!client) notFound();
  const { label, before, after } = item.payload ?? {};
  return (
    <ApprovalCard
      id={id}
      client={client}
      recipients={item.payload?.kind === "greeting" ? item.payload.item.recipients : undefined}
      results={item.greeting_results}
      label={label}
      before={before}
      after={after}
      state={item.state}
      expires={new Date(item.expires_at).toISOString()}
    />
  );
}

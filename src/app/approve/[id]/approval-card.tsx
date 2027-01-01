"use client";
import type { Greeting, GreetingResult } from "@/app/api/ext/greetings";
import Link from "next/link";
import { useState } from "react";

const states: Record<string, string> = {
  done: "저장했습니다.",
  cancelled: "취소했습니다.",
  conflict: "기록이 변경되었습니다. 다시 조회하고 새 제안을 요청해 주세요.",
  expired: "확인 시간이 지났습니다.",
  retry: "저장 결과를 확인하려면 다시 실행해 주세요.",
  executing: "처리 중입니다. 결과를 확인하려면 다시 실행해 주세요.",
};

const outcomes = {
  applied: "반영됨",
  already_applied: "이미 반영됨",
  conflict: "충돌",
  unselected: "미선택",
};
type Props = {
  names: Record<string, string>;
  recipients?: Greeting["recipients"];
  results?: GreetingResult[];
  id: string;
  client: string;
  label?: string;
  before?: string;
  after?: string;
  state: string;
  expires: string;
};
export function ApprovalCard({
  id,
  client,
  label,
  before,
  after,
  state,
  expires,
  recipients,
  names,
  results,
}: Props) {
  const [result, setResult] = useState({ state, message: states[state], results });
  const [selected, setSelected] = useState(() => recipients?.map((p) => p.personId) ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = result.state === "pending";
  const actionable = pending || ["retry", "executing"].includes(result.state);
  async function submit(action: "execute" | "cancel") {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/assistant/external", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          action,
          personIds: recipients && action === "execute" ? selected : undefined,
        }),
      });
      if (response.status === 403) {
        location.replace("/login?approvalId=" + id);
        return;
      }
      if (!response.ok && response.status !== 409) throw Error();
      setResult(await response.json());
    } catch {
      setError("처리 상태를 확인하지 못했습니다. 새로고침해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mx-auto max-w-xl px-4 py-8">
      <div className="card-panel space-y-5 p-5 sm:p-7">
        <h1 className="text-xl font-bold">{label ?? "외부 AI 요청"}</h1>
        <p className="text-sm text-muted">
          요청 출처 {client === "pickle" ? "피클" : client === "chatgpt" ? "ChatGPT" : "외부 API"}
        </p>
        {actionable && (
          <>
            {before && (
              <div>
                <h2 className="mb-2 font-semibold">변경 전</h2>
                <p className="whitespace-pre-wrap break-words text-muted">{before}</p>
              </div>
            )}
            <div>
              <h2 className="mb-2 font-semibold">{before ? "변경 후" : "저장할 내용"}</h2>
              <p className="whitespace-pre-wrap break-words">{after}</p>
            </div>
            {recipients && (
              <fieldset disabled={busy} className="space-y-2">
                <legend className="font-semibold">
                  승인할 사람 {selected.length}명 / {recipients.length}명
                </legend>
                <label className="flex gap-2 py-2">
                  <input
                    type="checkbox"
                    checked={selected.length === recipients.length}
                    onChange={(event) =>
                      setSelected(event.target.checked ? recipients.map((p) => p.personId) : [])
                    }
                  />
                  전체 선택
                </label>
                {recipients.map((p) => (
                  <label key={p.personId} className="flex gap-2 py-2 break-words">
                    <input
                      type="checkbox"
                      checked={selected.includes(p.personId)}
                      onChange={(event) =>
                        setSelected(
                          event.target.checked
                            ? [...selected, p.personId]
                            : selected.filter((id) => id !== p.personId),
                        )
                      }
                    />
                    <span className="min-w-0">
                      {names[p.personId] ?? p.name}
                      {p.sent && " · 보냄 " + p.sent}
                      {p.received && " · 받음 " + p.received}
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            <p className="text-sm text-muted">
              {new Date(expires).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}까지 확인해
              주세요.
            </p>
          </>
        )}
        {result.message && (
          <p role="status" className="whitespace-pre-wrap break-words font-semibold">
            {result.message}
          </p>
        )}
        {result.results && (
          <ul className="space-y-2">
            {result.results.map((r) => (
              <li
                key={r.personId}
                className={r.status === "conflict" ? "text-red-700 dark:text-red-300 break-words" : "break-words"}
              >
                {outcomes[r.status]} · {names[r.personId] ?? r.name}
              </li>
            ))}
          </ul>
        )}
        {result.results?.some((r) => r.status === "conflict") && (
          <p>충돌한 사람만 다시 조회해 새 제안을 요청해 주세요.</p>
        )}
        {error && (
          <p role="alert" className="text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
        {actionable ? (
          <div className="flex gap-2">
            {pending && (
              <button
                className="secondary-button flex-1"
                disabled={busy}
                onClick={() => submit("cancel")}
              >
                취소
              </button>
            )}
            <button
              className="primary-button flex-1"
              disabled={busy || (!!recipients && !selected.length)}
              onClick={() => submit("execute")}
            >
              {busy ? "처리 중…" : pending ? "실행" : "다시 실행"}
            </button>
          </div>
        ) : (
          <Link className="secondary-button w-full" href="/people">
            Lifehub로 돌아가기
          </Link>
        )}
      </div>
    </section>
  );
}

import {proposalId} from "@/lib/external-auth";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string;changed?:string;approvalId?:string }>;
}) {
  const { error,changed,approvalId } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas p-5">
      <form
        action="/api/session"
        method="post"
        className="w-full max-w-sm space-y-5 rounded-2xl border border-line bg-white p-7 shadow-sm"
      >
        {proposalId(approvalId) && <input type="hidden" name="approvalId" value={approvalId}/>}
        <h1 className="text-3xl font-bold tracking-tight text-brand-700">
          lifehub.
        </h1>{changed&&<p role="status" className="text-sm text-brand-700">비밀번호가 변경되었습니다. 새 비밀번호로 로그인하세요.</p>}
        <label className="block text-sm font-semibold">
          개인 라이프 허브 비밀번호
          <input
            className="field mt-2"
            type="password"
            required
            name="password"
            autoComplete="current-password"
            autoFocus
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error === "config"
              ? "서버에서 APP_PASSWORD를 설정해 주세요."
              : error === "limit"
                ? "1분 후 다시 시도해 주세요."
                : "비밀번호가 일치하지 않습니다."}
          </p>
        )}
        <button className="w-full rounded-xl bg-brand-700 py-3 font-bold text-white">
          로그인
        </button>
      </form>
    </main>
  );
}

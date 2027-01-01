import { authenticated } from "@/lib/auth";
import { ThemeSettings } from "@/components/theme";
import { redirect } from "next/navigation";
const messages: Record<string, string> = {
  password: "현재 비밀번호를 확인해 주세요.",
  limit: "1분 후 다시 시도해 주세요.",
  length: "기존과 다른 12자 이상의 비밀번호를 입력하세요.",
  confirm: "새 비밀번호가 서로 다릅니다.",
};
export default async function Settings({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (!(await authenticated())) redirect("/login");
  const { error } = await searchParams;
  return (
    <section className="mx-auto max-w-xl space-y-6 px-4 py-8 sm:py-12">
      <h1 className="text-3xl font-bold tracking-tight">설정</h1>
      <ThemeSettings/>
      <form
        method="post"
        action="/api/session"
        className="card-panel space-y-5 p-5 sm:p-7"
      >
        <input type="hidden" name="change" value="1" />
        <h2 className="text-xl font-bold">비밀번호 변경</h2>
        {(
          [
            ["password", "현재 비밀번호"],
            ["next", "새 비밀번호 · 12자 이상"],
            ["confirm", "새 비밀번호 확인"],
          ] as const
        ).map(([name, label]) => (
          <label key={name} className="block text-sm font-semibold">
            {label}
            <input
              className="field mt-2"
              name={name}
              type="password"
              required
              minLength={name === "password" ? 1 : 12}
              maxLength={name === "password" ? 1024 : 256}
              autoComplete={
                name === "password" ? "current-password" : "new-password"
              }
            />
          </label>
        ))}
        {error && Object.hasOwn(messages, error) && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">
            {messages[error]}
          </p>
        )}
        <p className="text-sm leading-relaxed text-muted">
          변경하면 모든 기기에서 다시 로그인해야 합니다. 새 비밀번호는 안전한
          곳에 보관하세요.
        </p>
        <button className="primary-button w-full">비밀번호 변경</button>
      </form>
    </section>
  );
}

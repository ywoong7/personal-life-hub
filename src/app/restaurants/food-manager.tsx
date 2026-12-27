import { useState } from "react";
import { changeFood, food, moveFood } from "@/lib/data";
import type { FoodCatalog } from "@/lib/data/hub";
const labels = {
  areas: "빠른 지역",
  categories: "음식 종류",
  cuisines: "세부 음식 태그",
};
export function FoodManager({ reload }: { reload: () => Promise<void> }) {
  const [kind, setKind] = useState<keyof FoodCatalog>("areas"),
    [old, setOld] = useState(""),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  function reset() {
    setName("");
    setOld("");
    setError("");
  }
  async function save(remove = false) {
    if (busy || (!remove && !name.trim())) return;
    if (
      remove &&
      !confirm(
        kind === "areas"
          ? "빠른 버튼만 삭제하고 식당 위치는 유지합니다."
          : "해당 태그와 연결을 삭제할까요?",
      )
    )
      return;
    setBusy(true);
    try {
      await changeFood(kind, old, remove ? "" : name.trim());
      reset();
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장 실패");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="card-panel p-4 text-sm">
      <summary className="cursor-pointer font-bold text-brand-700">
        지역 · 음식 태그 관리
      </summary>
      <fieldset disabled={busy} className="mt-4 space-y-3">
        <select
          className="field"
          aria-label="편집할 분류"
          value={kind}
          onChange={(e) => {
            reset();
            setKind(e.target.value as keyof FoodCatalog);
          }}
        >
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-2">
          {food()[kind].map((t) => (
            <button
              key={t}
              className="tag"
              aria-pressed={old === t}
              onClick={() => {
                setOld(t);
                setName(t);
                setError("");
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {old && (
          <div className="flex flex-wrap items-center gap-2">
            <strong>{old}</strong>
            {[-1, 1].map((by) => (
              <button
                type="button"
                className="secondary-button disabled:opacity-30"
                disabled={!food()[kind][food()[kind].indexOf(old) + by]}
                key={by}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await moveFood(kind, old, by);
                    await reload();
                  } catch {
                    setError("순서 저장 실패");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {by < 0 ? "← 앞으로" : "뒤로 →"}
              </button>
            ))}
          </div>
        )}
        <input
          aria-label="분류 이름"
          className="field"
          maxLength={80}
          placeholder="새 이름을 입력하거나 위 항목을 선택하세요"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <button className="primary-button" onClick={() => save()}>
            {old ? "연결된 식당도 수정" : "추가"}
          </button>
          {old && (
            <>
              <button className="secondary-button" onClick={() => save(true)}>
                삭제
              </button>
              <button onClick={reset}>취소</button>
            </>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </details>
  );
}

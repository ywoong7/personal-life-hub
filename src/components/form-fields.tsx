"use client";
export function splitTags(raw: string): string[] {
  return [...new Set(raw.split(/[,，]/).map(tag => tag.trim()).filter(Boolean))];
}
export function FormFooter({ onClose, busy, error }: { onClose: () => void; busy: boolean; error: string }) {
  return <>
    {error && <p role="alert" className="rounded-lg bg-red-50 dark:bg-red-950 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    <div className="sticky bottom-0 flex gap-2 border-t border-line bg-surface py-3">
      <button type="button" className="secondary-button flex-1" disabled={busy} onClick={onClose}>취소</button>
      <button type="submit" className="primary-button flex-1" disabled={busy}>{busy ? "저장 중..." : "저장하기"}</button>
    </div>
  </>;
}

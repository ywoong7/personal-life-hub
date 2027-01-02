"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({ title, children, footer, onClose, busy = false, wide = false, medium = false, dismissible = false }: { title: string; children: ReactNode; footer?: ReactNode; onClose: () => void; busy?: boolean; wide?: boolean; medium?: boolean; dismissible?: boolean }) {
  const titleId = useId();
  const backdropPointer = useRef<number | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { dialog.close(); document.body.style.overflow = oldOverflow; };
  }, []);
  return <dialog ref={ref} aria-labelledby={titleId}
    onCancel={e => { e.preventDefault(); if (dismissible && !busy) onClose(); }}
    onPointerDown={e => {
      backdropPointer.current = dismissible && !busy && e.button === 0 && e.target === e.currentTarget
        ? e.pointerId : null;
    }}
    onPointerCancel={() => { backdropPointer.current = null; }}
    onPointerUp={e => {
      const startedOutside = backdropPointer.current === e.pointerId;
      backdropPointer.current = null;
      if (!startedOutside || busy || e.target !== e.currentTarget) return;
      // Touch pointers can stay captured by the dialog after moving inside.
      const rect = e.currentTarget.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX >= rect.right || e.clientY < rect.top || e.clientY >= rect.bottom) {
        onClose();
      }
    }}
    className={"fixed m-auto w-[calc(100%-1.5rem)] rounded-2xl bg-surface text-ink p-0 shadow-2xl " +
      (footer ? "max-h-[85dvh] max-w-4xl overflow-hidden" : "max-h-[90dvh] overflow-y-auto " +
        (wide ? "max-w-6xl" : medium ? "max-w-screen-sm" : "max-w-lg"))}>
    <div className={"px-5 pb-5 pt-4 sm:px-7 sm:pb-7 sm:pt-5 " + (footer ? "flex max-h-[85dvh] flex-col" : "")}>
      <div className="mb-5 flex shrink-0 items-center justify-between gap-4 border-b border-line pb-3">
        <h2 id={titleId} className={"min-w-0 break-words text-xl font-bold tracking-tight " + (footer ? "line-clamp-2" : "")}>{title}</h2>
        <button type="button" disabled={busy} className="icon-button" aria-label="닫기" onClick={onClose}><X size={22}/></button>
      </div>
      {footer ? <>
        <div className="min-h-0 overflow-y-auto overscroll-contain">{children}</div>
        <div className="mt-4 flex shrink-0 flex-wrap justify-end gap-2 border-t border-line pt-3">{footer}</div>
      </> : children}
    </div>
  </dialog>;
}
export function ConfirmDelete({ name, onClose, onConfirm, busy, error, account }: { account?:string; name: string; onClose: () => void; onConfirm: () => void; busy: boolean; error: string }) {
  return <Modal title="기록 삭제" onClose={onClose} busy={busy}>
    <p className="break-words leading-relaxed"><strong>{name}</strong> 기록을 삭제할까요?</p>
    <p className="mt-2 text-sm text-muted">{account ? account + " Google 연락처와 허브에서 함께 삭제합니다. 휴대폰에도 반영됩니다." : "삭제한 기록은 되돌릴 수 없습니다."}</p>
    {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    <div className="mt-6 flex gap-2">
      <button type="button" autoFocus className="secondary-button flex-1" disabled={busy} onClick={onClose}>취소</button>
      <button type="button" className="min-h-12 flex-1 rounded-xl bg-red-700 px-4 py-3 text-sm font-bold text-white hover:bg-red-800" disabled={busy} onClick={onConfirm}>{busy ? "삭제 중..." : "삭제"}</button>
    </div>
  </Modal>;
}

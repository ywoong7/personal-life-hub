"use client";
import { Search, X, Plus, type LucideIcon, RotateCcw } from "lucide-react";

export function PageHeader({ title, description, action, onAdd, disabled }: { title: string; description: string; action?: string; onAdd?: () => void; disabled?: boolean }) {
  return <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2">
    <h1 className="text-[28px] font-bold tracking-[-.05em] sm:text-4xl">{title}</h1>
    {action && onAdd && <button className="primary-button shrink-0 px-3 sm:row-span-2 sm:px-4" onClick={onAdd} disabled={disabled}><Plus size={19}/>{action}</button>}
    <p className="col-span-2 text-sm leading-relaxed text-muted sm:col-span-1 sm:row-start-2">{description}</p>
  </div>;
}
export function StatTiles({ stats, compact=false }: { compact?:boolean; stats: { label: string; value: number; icon: LucideIcon }[] }) {
  return <div className={`grid grid-cols-3 sm:gap-4 ${compact?"gap-1.5":"gap-2.5"}`}>
    {stats.map(({ label, value, icon: Icon }) => <div key={label} className={`card-panel flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-3 sm:py-5 ${compact?"px-1.5 sm:px-3 xl:px-5":"px-3 sm:px-5"}`}>
      <span className={`hidden h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 sm:h-12 sm:w-12 ${compact?"xl:grid":"sm:grid"}`}><Icon size={20} strokeWidth={1.9}/></span>
      <div className="min-w-0">
        <p className={`font-medium text-muted sm:text-sm ${compact?"whitespace-nowrap text-[11px] tracking-tight min-[375px]:text-xs":"text-xs"}`}>{label}</p>
        <p className="mt-0.5 text-2xl font-bold tabular-nums tracking-tight">{value}</p>
      </div>
    </div>)}
  </div>;
}
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <div className="relative flex-1 min-w-0">
    <Search size={19} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"/>
    <input aria-label="검색" className="field pl-10 pr-10" type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder}/>
    {value && <button type="button" className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-muted hover:text-ink" aria-label="검색어 지우기" onClick={() => onChange("")}><X size={18}/></button>}
  </div>;
}
export function EmptyState({ icon: Icon, filtered, title, addLabel, onReset, onAdd }: { icon: LucideIcon; filtered: boolean; title: string; addLabel: string; onReset: () => void; onAdd: () => void }) {
  return <div className="card-panel flex min-h-64 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
    <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Icon size={26}/></span>
    <p className="font-bold">{filtered ? "검색 조건에 맞는 기록이 없어요." : title}</p>
    <button className="secondary-button" onClick={filtered ? onReset : onAdd}>{filtered ? <RotateCcw size={16}/> : <Plus size={16}/>} {filtered ? "필터 초기화" : addLabel}</button>
  </div>;
}
export function LoadingCards() {
  return <div role="status" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
    <span className="sr-only">기록을 불러오는 중...</span>
    {[1, 2, 3].map(i => <div key={i} className="card-panel h-60 animate-pulse bg-surface"/>)}
  </div>;
}
export function ErrorState({ error, onRetry }: { error: string; onRetry: () => void }) {
  return <div role="alert" className="card-panel p-6 text-center"><p className="mb-3 text-sm text-red-700 dark:text-red-300">{error}</p><button className="secondary-button" onClick={onRetry}>다시 시도</button></div>;
}

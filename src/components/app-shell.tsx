"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Leaf, HardDrive } from "lucide-react";
import { navigation } from "@/lib/navigation";

function Brand() {
  return <Link href="/people" className="inline-flex items-center gap-2.5 rounded-lg">
    <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-700 text-white"><Leaf size={22} strokeWidth={2.1} /></span>
    <span className="text-2xl font-bold tracking-[-0.06em] text-ink">lifehub<span className="text-brand-600">.</span></span>
  </Link>;
}
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-line bg-white px-5 py-3.5 md:hidden">
        <Brand />
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted"><HardDrive size={14} /> 로컬 저장</span>
      </header>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[228px] flex-col border-r border-line bg-white px-5 pb-5 pt-8 md:flex">
        <div className="px-2"><Brand /></div>
        <nav aria-label="주 메뉴" className="mt-12 space-y-2">
          {navigation.map(({ href, title, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return <Link key={href} href={href} aria-current={active ? "page" : undefined}
              className={`flex min-h-12 items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition ${active ? "bg-brand-50 text-brand-700" : "text-muted hover:bg-canvas hover:text-ink"}`}>
              <Icon size={21} strokeWidth={1.85}/>{title}
              {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-brand-600" />}
            </Link>;
          })}
        </nav>
        <div className="mt-auto rounded-xl border border-line bg-canvas px-3.5 py-4">
          <div className="flex items-center gap-2 text-sm font-semibold"><HardDrive size={16} className="text-brand-700"/> 로컬 저장</div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">현재 브라우저에만 기록됩니다.</p>
        </div>
      </aside>
      <main className="safe-content md:ml-[228px] md:pb-10">{children}</main>
      <nav aria-label="모바일 메뉴" className="safe-tabbar fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white/95 px-3 pt-2 shadow-[0_-6px_24px_rgba(24,40,30,.04)] backdrop-blur md:hidden">
        {navigation.map(({ href, title, icon: Icon }) => {
          const active = pathname.startsWith(href);
          return <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold ${active ? "text-brand-700" : "text-muted"}`}>
            <span className={`grid h-8 w-16 place-items-center rounded-full ${active ? "bg-brand-50" : ""}`}><Icon size={22} /></span>{title}
          </Link>;
        })}
      </nav>
    </div>
  );
}

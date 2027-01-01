"use client";
import { Assistant } from "./assistant";
import { ContactTimer } from "./contact-timer";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Leaf, HardDrive } from "lucide-react";
import { navigation } from "@/lib/navigation";

function Brand() {
  return <Link href="/people" className="inline-flex items-center gap-2.5 rounded-lg">
    <span className="grid h-10 w-10 place-items-center rounded-xl bg-action text-white"><Leaf size={22} strokeWidth={2.1} /></span>
    <span className="text-2xl font-bold tracking-[-0.06em] text-ink">lifehub<span className="text-brand-600">.</span></span>
  </Link>;
}
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname(); if(pathname==="/login" || pathname.startsWith("/approve/") || pathname==="/mcp/authorize")return <>{children}</>; const logout=<form action="/api/session" method="post"><button name="logout" className="min-h-10 text-xs font-bold text-brand-700">로그아웃</button></form>;
  return (
    <div className="min-h-screen">
      <ContactTimer />
      <Assistant />
      <header className="flex items-center justify-between border-b border-line bg-surface px-5 py-3.5 md:hidden">
        <Brand />
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted"><HardDrive size={14} /> Neon DB</span>{logout}
      </header>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[228px] flex-col border-r border-line bg-surface px-5 pb-5 pt-8 md:flex">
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
          <div className="flex items-center gap-2 text-sm font-semibold"><HardDrive size={16} className="text-brand-700"/> Neon DB</div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">기기 간 공유 저장</p>{logout}
        </div>
      </aside>
      <main className="safe-content md:ml-[228px] md:pb-10">{children}</main>
      <nav aria-label="모바일 메뉴" className="safe-tabbar fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface/95 px-3 pt-2 shadow-[0_-6px_24px_rgba(24,40,30,.04)] backdrop-blur md:hidden">
        {navigation.map(({ href, title, icon: Icon }) => {
          const active = pathname.startsWith(href);
          return <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-[10px] min-[390px]:text-xs font-semibold ${active ? "text-brand-700" : "text-muted"}`}>
            <span className={`grid h-8 w-12 place-items-center rounded-full ${active ? "bg-brand-50" : ""}`}><Icon size={22} /></span>{title}
          </Link>;
        })}
      </nav>
    </div>
  );
}

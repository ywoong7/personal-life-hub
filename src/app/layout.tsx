import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Lifehub · 나의 라이프 허브", template: "%s | Lifehub" },
  description: "사람과 장소를 한 곳에 기록하는 개인 라이프 허브",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f8f5", viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko"><body suppressHydrationWarning><AppShell>{children}</AppShell></body></html>;
}

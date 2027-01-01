import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/app-shell";
import { ThemeHead, ThemeProvider } from "@/components/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Lifehub · 나의 라이프 허브", template: "%s | Lifehub" },
  description: "사람과 장소를 한 곳에 기록하는 개인 라이프 허브",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko" suppressHydrationWarning>
    <head><ThemeHead/></head>
    <body suppressHydrationWarning><ThemeProvider><AppShell>{children}</AppShell></ThemeProvider></body>
  </html>;
}

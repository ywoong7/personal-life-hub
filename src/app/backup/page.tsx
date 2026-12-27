import type { Metadata } from "next";
import { BackupScreen } from "./backup-screen";
export const metadata: Metadata = { title: "백업 · 복원" };
export default function BackupPage() { return <BackupScreen />; }

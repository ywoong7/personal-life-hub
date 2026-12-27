import {authenticated} from "@/lib/auth";
import {redirect} from "next/navigation";
import type { Metadata } from "next";
import { BackupScreen } from "./backup-screen";
export const metadata: Metadata = { title: "백업 · 복원" };
export default async function BackupPage() { if(!await authenticated())redirect("/login"); return <BackupScreen />; }

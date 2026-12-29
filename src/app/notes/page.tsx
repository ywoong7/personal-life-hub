import { authenticated } from "@/lib/auth";
import { redirect } from "next/navigation";
import { NotesScreen } from "./screen";

export const metadata = { title: "노트/할 일" };
export default async function NotesPage() {
  if (!await authenticated()) redirect("/login");
  return <NotesScreen />;
}

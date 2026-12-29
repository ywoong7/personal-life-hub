import { Settings, UsersRound, Utensils, ArchiveRestore, CalendarDays, NotebookPen } from "lucide-react";
// Add another App Router page and one entry here to expand the main menu.
export const navigation = [
  { href: "/schedule", title: "일정 관리", icon: CalendarDays },
  { href: "/notes", title: "노트/할 일", icon: NotebookPen },
  { href: "/people", title: "사람 관리", icon: UsersRound },
  { href: "/restaurants", title: "식당 관리", icon: Utensils },
  { href: "/backup", title: "백업 · 복원", icon: ArchiveRestore },
  { href: "/settings", title: "설정", icon: Settings },
];

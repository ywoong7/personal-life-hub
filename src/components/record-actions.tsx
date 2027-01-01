"use client";
import { Pencil, Trash2 } from "lucide-react";
export function RecordActions({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) {
  return <div className="flex items-center gap-1">
    <button type="button" aria-label={`${name} 수정`} title="수정" className="icon-button" onClick={onEdit}><Pencil size={17}/></button>
    <button type="button" aria-label={`${name} 삭제`} title="삭제" className="icon-button hover:bg-red-50 dark:hover:bg-red-950 hover:text-red-700 dark:hover:text-red-300" onClick={onDelete}><Trash2 size={17}/></button>
  </div>;
}

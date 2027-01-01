import { Star } from "lucide-react";
import type { Rating } from "@/types/entities";
export function Stars({ rating }: { rating: Rating | null }) {
  return <div className="flex items-center gap-1.5" aria-label={rating ? `별점 ${rating}점 / 5점` : "별점 없음"}>
    <span className="flex gap-0.5 text-amber-500 dark:text-amber-400" aria-hidden="true">
      {[1, 2, 3, 4, 5].map(n => <Star key={n} size={15} fill={rating && n <= rating ? "currentColor" : "none"} strokeWidth={1.8} className={rating && n <= rating ? "" : "text-gray-300 dark:text-gray-500"}/>)}
    </span>
    <span className="text-xs font-semibold text-muted">{rating ? rating.toFixed(1) : "미평가"}</span>
  </div>;
}

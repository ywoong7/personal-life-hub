"use client";

import { useState } from "react";
import { displayBirthday } from "@/lib/birthdays";
import { categories, type Comparison } from "@/lib/compare-contacts";

export function Results({ groups }: { groups: Comparison[] }) {
  const [category, setCategory] = useState<Comparison["category"]>("검토 필요");
  const [limit, setLimit] = useState(50);
  const visible = groups.filter(group => group.category === category);
  return <>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {categories.map(item => <button key={item} aria-pressed={item === category}
        className={item === category ? "primary-button" : "secondary-button"}
        onClick={() => { setCategory(item); setLimit(50); }}>
        {item} · {groups.filter(group => group.category === item).length}건
      </button>)}
    </div>
    <p className="text-sm text-muted">같은 번호나 이메일을 공유하는 기록은 한 건으로 묶었습니다. 이름만 같은 경우는 별도 표시됩니다.</p>
    {!visible.length && <p>이 분류에 해당하는 기록이 없습니다.</p>}
    {visible.slice(0, limit).map((group, index) => <article key={index} className="card-panel space-y-3 p-4">
      <p className="text-sm font-semibold">{group.reason}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {(["google", "hub"] as const).map(side => <div key={side} className="min-w-0 break-words">
          <h3 className="text-sm text-muted">{side === "google" ? "Google" : "Life Hub"}</h3>
          {!group[side].length && <p>일치 기록 없음</p>}
          {group[side].map((person, i) => <div key={i} className="mt-2">
            <strong>{person.name || "이름 없음"}</strong>
            <p>{person.phoneNumbers.join(" · ")}</p>
            <p>{person.emails.join(" · ")}</p>
            <p>{[person.company, person.jobTitle].filter(Boolean).join(" · ")}</p>
            {person.birthday && <p>{displayBirthday(person.birthday)}</p>}
          </div>)}
        </div>)}
      </div>
    </article>)}
    {limit < visible.length && <button className="secondary-button" onClick={() => setLimit(limit + 50)}>더 보기</button>}
  </>;
}

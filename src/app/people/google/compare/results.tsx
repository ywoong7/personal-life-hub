"use client";

import { useState } from "react";
import { displayBirthday } from "@/lib/birthdays";
import { categories, type Comparison } from "@/lib/compare-contacts";

export function Results({ groups, snapshot }: { groups: Comparison[]; snapshot: string }) {
  const [category, setCategory] = useState<Comparison["category"]>("검토 필요");
  const [limit, setLimit] = useState(50);
  const importing = category === "Google 전용";
  const visible = groups.filter(group => group.category === category);
  return <>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {categories.map(item => <button key={item} aria-pressed={item === category}
        className={item === category ? "primary-button" : "secondary-button"}
        onClick={() => { setCategory(item); setLimit(50); }}>
        {item} · {groups.filter(group => group.category === item).length}건
      </button>)}
    </div>
    <p className="text-sm text-muted">같은 번호나 이메일을 공유하는 기록은 한 건으로 묶었습니다. 이름만 같은 경우는 검토 대상으로 표시됩니다.</p>
    {!visible.length && <p>이 분류에 해당하는 기록이 없습니다.</p>}
    <form method="post" action="/api/google-contacts/links" key={category} className="space-y-3">
    <input type="hidden" name="snapshot" value={snapshot} />
    {category === "자동 연결 후보" && visible.length > 0 && <div className="space-y-2">
      <button className="primary-button" name="batch" value={visible.length}
        onClick={event => {
          if (!window.confirm("자동 연결 후보 전체 " + visible.length + "건을 연결할까요? 아직 화면에 표시되지 않은 후보도 포함됩니다. 기존 연락처는 그대로 유지됩니다.")) event.preventDefault();
        }}>
        자동 연결 후보 전체 {visible.length}건 연결
      </button>
      <p className="text-sm text-muted">검토 필요 항목은 제외합니다. 자동 동기화는 인물별로 따로 설정합니다.</p>
    </div>}
    {importing && visible.length > 0 && <button className="primary-button">선택한 연락처 가져오기</button>}
    {category === "허브 전용" && visible.length > 0 && <p className="text-sm text-muted">Google에 새 연락처를 만들고 연결합니다. 음력 생일과 개인 기록은 허브에만 보관합니다.</p>}
    {visible.slice(0, limit).map((group, index) => <article key={index} className="card-panel space-y-3 p-4">
      <p className="text-sm font-semibold">{group.reason}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {(["google", "hub"] as const).map(side => <div key={side} className="min-w-0 break-words">
          <h3 className="text-sm text-muted">{side === "google" ? "Google" : "Life Hub"}</h3>
          {!group[side].length && <p>일치 기록 없음</p>}
          {group[side].map((person, i) => <div key={i} className="mt-2">
            <label className="flex items-center gap-2">
              {group.google.length > 0 && group.hub.length > 0 && <input type="radio" name={side} form={"link-" + index} value={person.id} required defaultChecked={group[side].length === 1} />}
              {importing && side === "google" && <input type="checkbox" name="import" value={person.id} disabled={!person.name.trim()} />}
              <strong>{person.name || "이름 없음"}</strong>
            </label>
            <p>{person.phoneNumbers.join(" · ")}</p>
            <p>{person.emails.join(" · ")}</p>
            <p>{[person.company, person.jobTitle].filter(Boolean).join(" · ")}</p>
            {person.birthday && <p>{displayBirthday(person.birthday)}</p>}
          </div>)}
        </div>)}
      </div>
      {category === "검토 필요" && group.google.length === 1 && !group.hub.length && group.google[0].name.trim() && <button
        name="import" value={group.google[0].id} className="secondary-button"
        onClick={event => { if (!window.confirm("기존 인물과 다른 사람인지 확인했나요? 새 인물로 등록합니다.")) event.preventDefault(); }}>
        새 인물로 가져오기
      </button>}
      {category === "허브 전용" && <button name="send" value={group.hub[0].id} className="secondary-button"
        onClick={event => { if (!window.confirm(group.hub[0].name + " 님을 Google 연락처에 새로 등록할까요?")) event.preventDefault(); }}>
        Google에 보내기
      </button>}
      {group.google.length > 0 && group.hub.length > 0 && <button type="submit" className="secondary-button" form={ "link-" + index }>연결 확정</button>}
    </article>)}
    </form>
    {visible.slice(0, limit).map((group, index) => group.google.length > 0 && group.hub.length > 0 &&
      <form key={index} id={"link-" + index} method="post" action="/api/google-contacts/links">
        <input type="hidden" name="snapshot" value={snapshot} />
      </form>)}
    {limit < visible.length && <button className="secondary-button" onClick={() => setLimit(limit + 50)}>더 보기</button>}
  </>;
}

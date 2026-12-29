"use client";

import Link from "next/link";
import { useState } from "react";
import { displayBirthday } from "@/lib/birthdays";
import type { Comparison } from "@/lib/compare-contacts";

type Person = Comparison["hub"][number];
type Candidate = Person & { linked: boolean; otherAccount: boolean };
type Pending = {id:string;name:string;status:string};
const endpoint = "/api/google-contacts/links";
const clean = (value: string) => value.trim().normalize("NFC").toLowerCase();

function Details({person}: {person: Person}) {
  return <div className="min-w-0 break-words">
    <strong>{person.name || "이름 없음"}</strong>
    <p>{person.phoneNumbers.join(" · ")}</p>
    <p>{person.emails.join(" · ")}</p>
    <p>{[person.company, person.jobTitle].filter(Boolean).join(" · ")}</p>
    {person.birthday && <p>{displayBirthday(person.birthday)}</p>}
  </div>;
}

function ReviewRow({group, people, snapshot, source}: {group:Comparison;people:Candidate[];snapshot:string;source:string}) {
  const [query, setQuery] = useState("");
  const [google, setGoogle] = useState(group.google[0]?.id);
  const [selected, setSelected] = useState(group.hub.length === 1 ? group.hub[0].id : "");
  const [later, setLater] = useState(false);
  const record = group.google.find(p => p.id === google);
  const matches = people.filter(p => query.trim()
    ? clean([p.name, ...p.phoneNumbers, ...p.emails, p.company].join(" ")).includes(clean(query))
    : group.hub.some(h => h.id === p.id) || (!!record?.name && clean(record.name) === clean(p.name)));
  const target = people.find(p => p.id === selected);
  if (later) return <button type="button" className="secondary-button" onClick={() => setLater(false)}>
    {record?.name || group.hub[0]?.name} · 다시 검토
  </button>;
  return <article className="card-panel space-y-3 p-4">
    <p className="text-sm font-semibold">{group.reason}</p>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <h3 className="text-sm text-muted">Google</h3>
        {group.google.map(p => <div key={p.id} className="flex items-start gap-2">
          {group.google.length > 1 && <input type="radio" aria-label={p.name} checked={google === p.id}
            onChange={() => {setGoogle(p.id); setSelected(""); setQuery("");}} />}
          <Details person={p} />
        </div>)}
      </div>
      <div className="space-y-2">
        <h3 className="text-sm text-muted">Life Hub</h3>
        {record && <input className="field" type="search" placeholder="이름, 전화번호, 이메일, 회사 검색"
          aria-label="기존 인물 검색" value={query} onChange={e => {setQuery(e.target.value); setSelected("");}} />}
        {!matches.length && <p>일치하는 인물이 없습니다.</p>}
        {matches.slice(0, 10).map(p => <div key={p.id} className="flex items-start gap-2">
          {record && <input type="radio" aria-label={p.name} disabled={p.otherAccount} checked={selected === p.id} onChange={() => setSelected(p.id)} />}
          <div><Details person={p} />{p.linked && <p className="text-sm text-muted">{p.otherAccount ? "다른 계정에 연결됨" : "이미 연결됨 · 추가 연락처 합치기 가능"}</p>}</div>
        </div>)}
        {matches.length > 10 && <p className="text-sm">검색어를 더 구체적으로 입력해 주세요.</p>}
      </div>
    </div>
    <form method="post" action={endpoint} className="flex flex-wrap gap-2">
      <input type="hidden" name="snapshot" value={snapshot} />
      <input type="hidden" name="source" value={source} />
      {record && target?.linked && <>
        <input type="hidden" name="hub" value={target.id} />
        <button className="primary-button" name="additional" value={record.id}
          disabled={!record.phoneNumbers.length && !record.emails.length}
          onClick={e => {
            const current = [...target.phoneNumbers, ...target.emails].join(" · ");
            const added = [...record.phoneNumbers, ...record.emails].join(" · ");
            if (!confirm(target.name + " 님의 기존 연락처와 합칠까요?\n기존 · " + current + "\n추가 · " + added +
              "\n허브와 연결된 Google 연락처에 번호와 이메일을 합칩니다. 추가 원본은 유지됩니다.")) e.preventDefault();
          }}>기존 연락처에 합치기</button>
      </>}
      {record && target && !target.linked && <>
        <input type="hidden" name="google" value={record.id} />
        <input type="hidden" name="hub" value={target.id} />
        <button className="primary-button" onClick={e => {
          if (!confirm(record.name + " ↔ " + target.name + " 연결 후 정보 차이를 확인할까요?")) e.preventDefault();
        }}>기존 인물과 연결</button>
      </>}
      {record?.name.trim() && <button className="secondary-button" name="import" value={record.id}
        onClick={e => {
          if (!confirm(record.name + " 님을 새 인물로 등록할까요?")) e.preventDefault();
        }}>새 인물로 가져오기</button>}
      <button type="button" className="secondary-button" onClick={() => setLater(true)}>나중에 검토</button>
    </form>
  </article>;
}

export function Results({groups, snapshot, people, pending, source}: {
  groups:Comparison[];snapshot:string;people:Candidate[];pending:Pending[];source:string;
}) {
  const review = groups.filter(g => g.category === "검토 필요");
  const candidates = groups.filter(g => g.category === "자동 연결 후보");
  const google = groups.filter(g => g.category === "Google 전용");
  const hub = groups.filter(g => g.category === "허브 전용");
  const [limit, setLimit] = useState(50);
  return <div className="space-y-4">
    {candidates.length > 0 && <form action={endpoint} method="post">
      <input type="hidden" name="snapshot" value={snapshot} />
      <input type="hidden" name="source" value={source} />
      <button className="secondary-button" name="batch" value={candidates.length}
        onClick={e => {if (!confirm("자동 연결 후보 전체 " + candidates.length + "건을 연결할까요?")) e.preventDefault();}}>
        자동 연결 후보 전체 {candidates.length}건 연결
      </button>
    </form>}
    <details open className="card-panel space-y-3 p-4">
      <summary className="cursor-pointer font-bold">검토 필요 · {review.length + pending.length}건</summary>
      {pending.length > 0 && <h2 className="font-semibold">연결 후 확인 · {pending.length}명</h2>}
      {pending.map(p => <div key={p.id} className="flex flex-wrap items-center justify-between gap-2">
        <span>{p.name} · {p.status === "missing" ? "Google 연락처 없음" : p.status === "error" ? "확인 실패" : "정보 차이"}</span>
        <Link className="secondary-button" href={"/people/google/sync?id=" + encodeURIComponent(p.id)+"&source="+encodeURIComponent(source)} prefetch={false}>
          {p.status === "review" ? "정보 합치기" : "확인"}
        </Link>
      </div>)}
      {review.length > 0 && <h2 className="font-semibold">연결 전 확인 · {review.length}건</h2>}
      {review.slice(0,limit).map((group,i) => <ReviewRow key={i} group={group} people={people} source={source} snapshot={snapshot} />)}
      {review.length > limit && <button className="secondary-button" onClick={() => setLimit(limit+50)}>더 보기</button>}
      {!review.length && !pending.length && <p>검토할 연락처가 없습니다.</p>}
    </details>
    <details className="card-panel space-y-3 p-4">
      <summary className="cursor-pointer font-bold">Google 전용 · {google.length}건</summary>
      <p className="text-sm text-muted">중복이 없는 연락처는 자동으로 가져옵니다.</p>
      {google.map((group,i) => <ReviewRow key={i} group={group} people={people} source={source} snapshot={snapshot} />)}
    </details>
    <details className="card-panel space-y-3 p-4">
      <summary className="cursor-pointer font-bold">허브 전용 · {hub.length}건</summary>
      <p className="text-sm text-muted">선택한 사람만 Google로 보냅니다. 개인 기록과 음력 생일은 허브에 보관합니다.</p>
      {hub.map(group => <form key={group.hub[0].id} action={endpoint} method="post" className="space-y-2 border-t pt-3">
        <input type="hidden" name="snapshot" value={snapshot} />
      <input type="hidden" name="source" value={source} />
        <Details person={group.hub[0]} />
        <button className="secondary-button" name="send" value={group.hub[0].id}
          onClick={e => {if (!confirm(group.hub[0].name + " 님을 Google 연락처에 새로 등록할까요?")) e.preventDefault();}}>
          Google로 내보내기
        </button>
      </form>)}
    </details>
  </div>;
}

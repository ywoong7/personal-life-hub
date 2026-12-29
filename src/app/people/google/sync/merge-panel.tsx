"use client";
import { useState } from "react";
import { defaultChoice, valueFor, type MergeItem } from "@/lib/contact-merge";

export function MergePanel({items,id,snapshot,source}: {items:MergeItem[];id:string;snapshot:string;source:string}) {
  const [choices,setChoices] = useState<Record<string,string>>(() => Object.fromEntries(items.map(item => [item.field,defaultChoice(item)])));
  const [preview,setPreview] = useState(false);
  const changes = items.filter(item => valueFor(item,choices[item.field]) !== null);
  return <form method="post" action="/api/google-contacts/sync" className="space-y-4">
    <input type="hidden" name="source" value={source} />
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="snapshot" value={snapshot} />
    <input type="hidden" name="merge" value="1" />
    {items.map(item => {
      const choice = choices[item.field];
      const value = valueFor(item,choice);
      return <section key={item.field} className="card-panel space-y-3 p-4">
        <h2 className="font-bold">{item.label}</h2>
        <div className="grid gap-3 break-words sm:grid-cols-2">
          <p>Google · {item.left || "없음"}</p>
          <p>Life Hub · {item.right || "없음"}</p>
        </div>
        <input type="hidden" name={item.field} value={choice} />
        {!preview ? <select aria-label={item.label + " 처리 방법"} className="field" value={choice}
          onChange={e => setChoices({...choices,[item.field]:e.target.value})}>
          <option value="later">나중에 검토</option>
          {item.combined !== undefined && <option value="union">두 목록 합치기</option>}
          {item.fromGoogle && <option value="google">Google 값 사용</option>}
          {item.toGoogle && <option value="hub">Life Hub 값 사용</option>}
        </select> : value === null ? <p>검토 대기</p> :
          <div className="grid gap-3 break-words sm:grid-cols-2">
            <p>Google 반영 후 · {value}{item.left === value ? " (유지)" : ""}</p>
            <p>허브 반영 후 · {value}{item.right === value ? " (유지)" : ""}</p>
          </div>}
      </section>;
    })}
    {preview ? <div className="flex gap-2">
      <button type="button" className="secondary-button" onClick={() => setPreview(false)}>다시 선택</button>
      <button type="submit" className="primary-button">선택한 {changes.length}개 항목 저장</button>
    </div> : <button type="button" className="primary-button" disabled={!changes.length} onClick={() => setPreview(true)}>합친 결과 미리보기</button>}
  </form>;
}

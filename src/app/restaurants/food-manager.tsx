import { useState } from "react";
import { changeFood, food, moveFood, features, changeFeatures } from "@/lib/data";
import type { Restaurant } from "@/types/entities";
import type { FoodCatalog, Feature } from "@/lib/data/hub";
const labels = {
  areas: "빠른 지역",
  categories: "음식 종류",
  cuisines: "세부 음식 태그",
};
type Props = {items:Restaurant[]; reload:()=>Promise<void>};

function FeatureManager({items,reload}:Props){
  const list=features();
  const [old,setOld]=useState("");
  const [name,setName]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const index=list.findIndex(f=>f.name===old);
  const chosen=list[index];
  const count=items.filter(r=>r.details.tags.includes(old)).length;
  const next=name.trim();

  function select(value:string){
    setOld(value);
    setName(value);
    setError("");
  }

  async function save(updated:Feature[],rename?:{old:string;name:string}){
    setBusy(true);
    setError("");
    try{
      await changeFeatures(updated,rename);
      await reload();
      select(rename?.name??old);
      if(!old)select("");
    }catch{
      setError("특징을 저장하지 못했습니다. 새로고침 후 다시 시도해 주세요.");
    }finally{
      setBusy(false);
    }
  }

  function submit(){
    if(!next||/[,，\r\n]/.test(next)||list.some(f=>f.name===next)){
      setError("중복되지 않는 이름을 입력해 주세요. 쉼표는 사용할 수 없습니다.");
      return;
    }
    if(!chosen){
      void save([...list,{name:next,hidden:false}]);
      return;
    }
    if(!confirm("‘"+old+"’을(를) ‘"+next+"’(으)로 변경합니다. 기존 식당 "+count+"곳에도 적용됩니다."))return;
    void save(list.map(f=>f===chosen?{...f,name:next}:f),{old,name:next});
  }

  function move(by:number){
    const updated=[...list];
    updated.splice(index+by,0,...updated.splice(index,1));
    void save(updated);
  }

  return <fieldset disabled={busy} className="space-y-3">
    <div className="flex flex-wrap gap-2">
      {list.map(f=><button type="button" key={f.name} aria-pressed={old===f.name}
        className="tag min-h-10 aria-pressed:bg-brand-700 aria-pressed:text-white" onClick={()=>select(f.name)}>
        {f.name}{f.hidden?" (숨김)":""}
      </button>)}
    </div>
    {chosen&&<div className="flex flex-wrap gap-2">
      <button type="button" className="secondary-button" disabled={index===0} onClick={()=>move(-1)}>← 앞으로</button>
      <button type="button" className="secondary-button" disabled={index===list.length-1} onClick={()=>move(1)}>뒤로 →</button>
      <button type="button" className="secondary-button"
        onClick={()=>save(list.map(f=>f===chosen?{...f,hidden:!f.hidden}:f))}>{chosen.hidden?"다시 표시":"숨김"}</button>
    </div>}
    <input aria-label="특징 이름" maxLength={80} className="field" value={name}
      placeholder="새 특징 이름" onChange={e=>setName(e.target.value)}/>
    {chosen&&<p className="text-sm text-muted">이름을 바꾸면 기존 식당 {count}곳에도 적용됩니다. 숨겨도 식당에 붙은 태그는 유지됩니다.</p>}
    <div className="flex gap-2">
      <button type="button" className="primary-button" disabled={!next||next===old} onClick={submit}>{chosen?"이름 변경":"추가"}</button>
      {chosen&&<button type="button" onClick={()=>select("")}>취소</button>}
    </div>
    {error&&<p role="alert">{error}</p>}
  </fieldset>;
}

export function FoodManager({items,reload}:Props) {
  const [showFeatures,setShowFeatures]=useState(false);
  const [kind, setKind] = useState<keyof FoodCatalog>("areas"),
    [old, setOld] = useState(""),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  function reset() {
    setName("");
    setOld("");
    setError("");
  }
  async function save(remove = false) {
    if (busy || (!remove && !name.trim())) return;
    if (
      remove &&
      !confirm(
        kind === "areas"
          ? "빠른 버튼만 삭제하고 식당 위치는 유지합니다."
          : "해당 태그와 연결을 삭제할까요?",
      )
    )
      return;
    setBusy(true);
    try {
      await changeFood(kind, old, remove ? "" : name.trim());
      reset();
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장 실패");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="card-panel p-4 text-sm">
      <summary className="cursor-pointer font-bold text-brand-700">
        지역 · 음식 태그 · 식당 특징 관리
      </summary>
      <fieldset disabled={busy} className="mt-4 space-y-3">
        <select
          className="field"
          aria-label="편집할 분류"
          value={showFeatures?"features":kind}
          onChange={(e) => {
            reset();
            setShowFeatures(e.target.value==="features");
            if(e.target.value!=="features")setKind(e.target.value as keyof FoodCatalog);
          }}
        >
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
          <option value="features">식당 특징</option>
        </select>
        {showFeatures?<FeatureManager items={items} reload={reload}/>:<>
        <div className="flex flex-wrap gap-2">
          {food()[kind].map((t) => (
            <button
              key={t}
              className="tag"
              aria-pressed={old === t}
              onClick={() => {
                setOld(t);
                setName(t);
                setError("");
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {old && (
          <div className="flex flex-wrap items-center gap-2">
            <strong>{old}</strong>
            {[-1, 1].map((by) => (
              <button
                type="button"
                className="secondary-button disabled:opacity-30"
                disabled={!food()[kind][food()[kind].indexOf(old) + by]}
                key={by}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await moveFood(kind, old, by);
                    await reload();
                  } catch {
                    setError("순서 저장 실패");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {by < 0 ? "← 앞으로" : "뒤로 →"}
              </button>
            ))}
          </div>
        )}
        <input
          aria-label="분류 이름"
          className="field"
          maxLength={80}
          placeholder="새 이름을 입력하거나 위 항목을 선택하세요"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <button className="primary-button" onClick={() => save()}>
            {old ? "연결된 식당도 수정" : "추가"}
          </button>
          {old && (
            <>
              <button className="secondary-button" onClick={() => save(true)}>
                삭제
              </button>
              <button onClick={reset}>취소</button>
            </>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        </>}
      </fieldset>
    </details>
  );
}

import {features} from "@/lib/data";

export function FeatureButtons({selected,onChange,counts}:{
  selected:string[];
  onChange:(tags:string[])=>void;
  counts?:Map<string,number>;
}){
  return <div className="flex flex-wrap gap-2">
    {features().filter(f=>!f.hidden).map(({name})=>{
      const active=selected.includes(name);
      return <button type="button" key={name} aria-pressed={active}
        className="min-h-10 rounded-xl border border-line bg-white px-3 text-sm font-semibold aria-pressed:bg-brand-700 aria-pressed:text-white"
        onClick={()=>onChange(active?selected.filter(t=>t!==name):[...selected,name])}>
        {name}{counts&&" ("+(counts.get(name)??0)+")"}
      </button>;
    })}
  </div>;
}

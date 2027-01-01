"use client";
import {useEffect,useState} from "react";
import type {Restaurant} from "@/types/entities";
import {Check,Copy,MapPinCheck,Map,Search} from "lucide-react";
import {mapAddress,mapSearchQuery} from "@/lib/restaurants";

export function MapActions({restaurant}:{restaurant:Restaurant}){
  const saved=mapAddress(restaurant.details.mapLink);
  const query=mapSearchQuery(restaurant);
  const address=saved||"https://map.kakao.com/link/search/"+encodeURIComponent(query);
  const [status,setStatus]=useState<"copied"|"failed"|null>(null);

  useEffect(()=>{
    if(status!=="copied")return;
    const timer=window.setTimeout(()=>setStatus(null),2000);
    return ()=>window.clearTimeout(timer);
  },[status]);

  async function copy(){
    setStatus(null);
    try{
      await navigator.clipboard.writeText(address);
      setStatus("copied");
    }catch{
      setStatus("failed");
    }
  }

  const openLabel=saved?"지도 열기":"카카오맵 검색";
  const copyLabel=saved?"링크 복사":"검색 링크 복사";
  return <div className="flex flex-wrap items-center text-sm">
    <a href={address} target="_blank" rel="noopener noreferrer" aria-label={openLabel} title={openLabel}
      className="icon-button">
      {saved?<MapPinCheck size={22} className="text-green-800 dark:text-green-200" aria-hidden/>:<span className="relative text-slate-500 dark:text-slate-300" aria-hidden>
        <Map size={22}/><Search size={14} className="absolute -bottom-1 -right-1 rounded-full bg-surface"/>
      </span>}
    </a>
    <button type="button" className="icon-button" aria-label={copyLabel} title={copyLabel} onClick={copy}>
      {status==="copied"?<Check size={20} className="text-green-700 dark:text-green-300" aria-hidden/>:<Copy size={18} aria-hidden/>}
    </button>
    <span role="status" className="sr-only">{status==="copied"?"링크를 복사했습니다.":""}</span>
    {status==="failed"&&<div className="w-full space-y-1">
      <p role="alert">아래 주소를 직접 복사해 주세요.</p>
      <input className="field" aria-label="지도 주소" readOnly value={address} onFocus={e=>e.target.select()}/>
    </div>}
  </div>;
}

"use client"
import {useEffect,useState} from "react"
import {seoul,type Schedule,type ScheduleRestaurant} from "./schedule"

export function useSchedule(month:string){
  const [data,setData]=useState<{events:Schedule[],restaurants:ScheduleRestaurant[],holidays:Record<string,string>,connected:boolean,configured:boolean,error:boolean,authorizationRequired:boolean}>()
  const [failed,setFailed]=useState(false)
  const [now,setNow]=useState(()=>seoul())
  const [revision,refresh]=useState(0)
  useEffect(()=>{
    let request=0
    let running=false
    async function load(){
      if(running)return
      running=true
      const current=++request
      try{
        const response=await fetch("/api/schedule?month="+month,{cache:"no-store"})
        if(current!==request)return
        if(response.status===401)location.replace("/login")
        if(!response.ok)throw Error()
        const result=await response.json()
        if(current===request){setData(result);setFailed(false)}
      }catch{if(current===request)setFailed(true)}
      finally{running=false}
    }
    void load()
    const sync=setInterval(load,300000)
    const clock=setInterval(()=>setNow(seoul()),15000)
    const refreshSchedule=()=>refresh(v=>v+1)
    window.addEventListener("hub-schedule-updated",refreshSchedule)
    window.addEventListener("focus",load)
    return ()=>{
      request++
      clearInterval(sync)
      clearInterval(clock)
      window.removeEventListener("hub-schedule-updated",refreshSchedule)
      window.removeEventListener("focus",load)
    }
  },[month,revision])
  return {data,now,failed,reload:()=>refresh(v=>v+1)}
}

import {authenticated} from "@/lib/auth"
import {redirect} from "next/navigation"
import {ScheduleScreen} from "./screen"
import {seoul} from "@/lib/schedule"

export const metadata={title:"일정 관리"}
export default async function SchedulePage({searchParams}:{searchParams:Promise<{error?:string}>}){
  if(!await authenticated())redirect("/login")
  return <ScheduleScreen initialDate={seoul().slice(0,10)} connectionFailed={(await searchParams).error==="google"}/>
}

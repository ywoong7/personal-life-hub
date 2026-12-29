import {authenticated} from "@/lib/auth"
import {redirect} from "next/navigation"
import {ScheduleScreen} from "./screen"
import {seoul} from "@/lib/schedule"
import {initialKoreanHolidays} from "@/lib/korean-holidays"

export const metadata={title:"일정 관리"}
export default async function SchedulePage({searchParams}:{searchParams:Promise<{error?:string}>}){
  if(!await authenticated())redirect("/login")
  const initialDate=seoul().slice(0,10)
  const holidays=initialKoreanHolidays(Number(initialDate.slice(0,4)))
  return <ScheduleScreen initialDate={initialDate} initialHolidays={holidays} connectionFailed={(await searchParams).error==="google"}/>
}

import {authenticated} from "@/lib/auth"
import {db} from "@/lib/data/database"
import {cookies} from "next/headers"
import {randomUUID} from "node:crypto"
import {NextResponse} from "next/server"

import {account,protectToken} from "../google"
const configGoogle=()=>({
  client_id:process.env.GOOGLE_CLIENT_ID!,
  client_secret:process.env.GOOGLE_CLIENT_SECRET!,
  redirect_uri:process.env.GOOGLE_REDIRECT_URI!
})

export async function GET(req:Request){
  const url=new URL(req.url)
  if(!await authenticated())return NextResponse.redirect(new URL("/login",url))
  const {client_id,client_secret,redirect_uri}=configGoogle()
  const jar=await cookies()
  const code=url.searchParams.get("code")
  const failure=NextResponse.redirect(new URL("/schedule?error=google",url))
  if(!client_id || !client_secret || !redirect_uri || url.searchParams.has("error"))return failure
  if(!code){
    const state=randomUUID()
    jar.set("calendar_state",state,{httpOnly:true,secure:redirect_uri.startsWith("https:"),sameSite:"lax",maxAge:600,path:"/api/schedule/connect"})
    const params=new URLSearchParams({client_id,redirect_uri,state,response_type:"code",access_type:"offline",prompt:"consent",login_hint:account,scope:"openid email https://www.googleapis.com/auth/calendar.events.owned"})
    return NextResponse.redirect("https://accounts.google.com/o/oauth2/v2/auth?"+params)
  }
  const state=jar.get("calendar_state")?.value
  jar.delete("calendar_state")
  if(!state || state!==url.searchParams.get("state"))return failure
  try{
    const token=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({...configGoogle(),code,grant_type:"authorization_code"})})
    if(!token.ok)return failure
    const {access_token,refresh_token,scope}=await token.json()
    if(!scope?.split(" ").includes("https://www.googleapis.com/auth/calendar.events.owned"))return failure
    const profile=await fetch("https://openidconnect.googleapis.com/v1/userinfo",{headers:{Authorization:"Bearer "+access_token}})
    const user=await profile.json()
    if(!profile.ok || !user.email_verified || user.email!==account || !refresh_token)return failure
    const encrypted=protectToken(refresh_token)
    await db()`insert into calendar_connection(singleton,refresh_token) values(true,${encrypted}) on conflict(singleton) do update set refresh_token=excluded.refresh_token`
    return NextResponse.redirect(new URL("/schedule",url))
  }catch{return failure}
}

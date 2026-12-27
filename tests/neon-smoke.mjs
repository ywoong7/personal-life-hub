// Run with node --env-file=.env.local tests/neon-smoke.mjs after npm run build.
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const origin="http://127.0.0.1:34871";
const child=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","34871"],{stdio:"ignore"});
const get=(path,opts={})=>fetch(origin+path,{redirect:"manual",...opts});
try{
  for(let i=0;i<60;i++){
    if(child.exitCode!==null)throw Error("server startup failed");
    if(await get("/login").catch(()=>null))break;
    await new Promise(r=>setTimeout(r,300));
  }
  for(const path of ["/people","/restaurants","/backup"]){
    const response=await get(path);
    assert.equal(response.headers.get("location"),"/login");
  }
  assert.equal((await get("/api/hub")).status,401);
  assert.equal((await get("/api/hub",{method:"PUT"})).status,401);
  const post=(body,cookie="")=>get("/api/session",{method:"POST",headers:{origin,cookie},body:new URLSearchParams(body)});
  assert.equal((await post({password:""})).headers.get("location"),"/login?error=password");
  const login=await post({password:process.env.APP_PASSWORD});
  assert.equal(login.status,303);
  const cookie=login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  assert.equal((await get("/people",{headers:{cookie}})).status,200);
  console.log("Auth checks passed");
  const response=await get("/api/hub",{headers:{cookie}});
  assert.equal(response.status,200);
  const data=await response.json();
  console.log("Neon GET",data.people.length,data.restaurants.length,data.personTags.tags.length,data.areas.length);
  assert.equal((await get("/api/hub",{method:"PUT",headers:{cookie,origin:"https://example.invalid"}})).status,403);
  assert.equal((await post({logout:"1"},cookie)).headers.get("location"),"/login");
  console.log("Origin and logout checks passed");
}finally{child.kill();}

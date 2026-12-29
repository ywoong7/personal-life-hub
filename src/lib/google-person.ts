import { db } from "./data/database";
import { accountConfig, accessToken, writeScope } from "./google-contacts";
import { review, sendToGoogle } from "./google-links";
import { runAutomatic } from "./google-automatic";

export async function createContact(id:string, source:string) {
  const data = await review(source);
  const result = await sendToGoogle(data,id,true);
  if (result !== "sent") return result;
  await runAutomatic(id);
  return "sent";
}

export async function deleteContact(id:string, source:string, revision:string) {
  const {row,config} = await accountConfig(source);
  if (row.auto_paused) return "blocked";
  const token = await accessToken(config,row.encrypted_token);
  if (!token.scope?.split(" ").includes(writeScope)) return "blocked";
  return db().begin(async sql => {
    const [active] = await sql`select account_email from google_contacts_connection where account_email=${row.account_email}
      and encrypted_token=${row.encrypted_token} and not auto_paused for update`;
    if (!active) return "blocked";
    const [state] = await sql`select revision::text from hub_state for update`;
    if (state.revision !== revision) return "stale";
    const links = await sql`select account_email,resource_name from google_contact_links where person_id=${id} for update`;
    if (links.length !== 1 || links[0].account_email !== row.account_email ||
      !/^people\/[a-zA-Z0-9_-]+$/.test(links[0].resource_name)) return "blocked";
    const [person] = await sql`select id from people where id=${id} and not exists(select 1 from visit_people where person_id=${id}) for update`;
    if (!person) return "blocked";
    const response = await fetch("https://people.googleapis.com/v1/"+links[0].resource_name+":deleteContact", {
      method:"DELETE",headers:{Authorization:"Bearer "+token.access_token},signal:AbortSignal.timeout(10000),
    });
    if (!response.ok) return "blocked";
    await sql`delete from people where id=${id}`;
    await sql`update hub_state set revision=revision+1`;
    return "deleted";
  });
}

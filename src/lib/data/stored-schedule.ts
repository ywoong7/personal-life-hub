import type { Schedule } from "../schedule";
// Earlier writes stored a JSON string inside JSONB. Preserve the original data and version.
export function storedSchedule(row:{data:unknown,version:number}):Schedule{
  const data=typeof row.data==="string"?JSON.parse(row.data):row.data
  if(typeof data?.start!=="string"||typeof data?.end!=="string")throw Error("Invalid schedule")
  return {...data,version:row.version}
}

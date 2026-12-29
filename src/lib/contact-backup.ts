import type { Person, PersonNote } from "@/types/entities";
import { findPhoneMatches, mergePersonInputs } from "@/lib/contacts";
import { displayBirthday, isBirthday, solarVCardBirthday } from "@/lib/birthdays";

const oldColumns = ["id","createdAt","updatedAt","name","tags","contact","phoneNumbers","emails","company","jobTitle","sourceTags","lastMet","notes"] as const;
const columns = [...oldColumns,"birthday"] as const;
const quote = (value: string) => '"' + value.replace(/"/g,'""') + '"';

/** Lifehub CSV: JSON-encoded cells preserve all values, lists, dates, line breaks and note IDs.
 * JSON string cells start with quotes rather than spreadsheet formula characters.
 */
export function exportPeopleCsv(people: Person[]) {
  return "\uFEFF" + [columns.join(","), ...people.map(p=>columns.map(key=>quote(JSON.stringify(p[key]))).join(","))].join("\r\n");
}

export function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false, closed = false;
  const cleaned = text.replace(/^\uFEFF/, "");
  for (let i=0;i<cleaned.length;i++) {
    const c=cleaned[i];
    if (quoted) {
      if(c==='"') { if(cleaned[i+1]==='"') {cell+='"'; i++;} else {quoted=false; closed=true;} }
      else cell+=c;
    } else if(c==='"' && !cell && !closed) { quoted=true; }
    else if(c===',') { row.push(cell); cell=""; closed=false; }
    else if(c==='\r'||c==='\n') {
      if(c==='\r'&&cleaned[i+1]==='\n') i++;
      row.push(cell); if(row.some(Boolean)) rows.push(row); row=[]; cell=""; closed=false;
    } else { if(closed||c==='"') throw new Error("CSV 형식 오류"); cell+=c; }
  }
  if(quoted) throw new Error("CSV 따옴표 오류");
  if(row.length||cell||closed) {row.push(cell); if(row.some(Boolean))rows.push(row);}
  return rows;
}
const strings = (v: unknown): v is string[] => Array.isArray(v)&&v.every(x=>typeof x==="string");
const date = (v: unknown): v is string => typeof v==="string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
const dateTime = (v: unknown): v is string => typeof v==="string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v));
function validNote(value: unknown): value is PersonNote {
  if(!value||typeof value!=="object")return false;
  const n=value as PersonNote;
  return typeof n.id==="string"&&!!n.id&&date(n.date)&&typeof n.text==="string"&&!!n.text.trim()
    && (n.original===undefined || typeof n.original==="string" && !!n.original.trim());
}
export function parsePeopleCsv(text: string): Person[] {
  const [header,...rows]=parseCsv(text);
  const selected = header?.join(",")===columns.join(",") ? columns : header?.join(",")===oldColumns.join(",") ? oldColumns : null;
  if(!selected)throw new Error("Lifehub에서 내보낸 CSV 파일만 불러올 수 있습니다.");
  return rows.map((row,index)=>{
    if(row.length!==selected.length)throw new Error(`${index+2}행의 열 개수가 맞지 않습니다.`);
    const p={birthday:null,...Object.fromEntries(selected.map((key,i)=>[key,JSON.parse(row[i])]))} as Person;
    if(![p.id,p.name,p.contact,p.company,p.jobTitle].every(v=>typeof v==="string")||!p.name.trim()||!p.id
      ||!dateTime(p.createdAt)||!dateTime(p.updatedAt)||(p.lastMet!==null&&!date(p.lastMet))
      ||![p.tags,p.phoneNumbers,p.emails,p.sourceTags].every(strings)
      ||(p.birthday!==null&&!isBirthday(p.birthday))
      ||!Array.isArray(p.notes)||!p.notes.every(validNote)||new Set(p.notes.map(n=>n.id)).size!==p.notes.length) {
      throw new Error(`${index+2}행에 잘못된 연락처 데이터가 있습니다.`);
    }
    return p;
  });
}

const escapeVCard = (value:string) => value.replace(/\\/g,"\\\\").replace(/\r\n|\r|\n/g,"\\n").replace(/;/g,"\\;").replace(/,/g,"\\,");
function foldVCardLine(line: string) {
  let result="", length=0;
  const encoder=new TextEncoder();
  for(const char of line) {
    const size=encoder.encode(char).length;
    if(length+size>75) {result+="\r\n ";length=1;}
    result+=char;length+=size;
  }
  return result;
}
/** vCard 3.0 contact interchange. Lifehub CSV is the full-fidelity backup format. */
export function exportPeopleVCard(people: Person[]) {
  return people.map(p=>[
    "BEGIN:VCARD","VERSION:3.0",`FN:${escapeVCard(p.name)}`,`N:${escapeVCard(p.name)};;;;`,
    ...p.phoneNumbers.map(v=>`TEL:${escapeVCard(v)}`),...p.emails.map(v=>`EMAIL:${escapeVCard(v)}`),
    ...(solarVCardBirthday(p.birthday)?[`BDAY:${solarVCardBirthday(p.birthday)}`]:[]),
    ...(p.company?[`ORG:${escapeVCard(p.company)}`]:[]),...(p.jobTitle?[`TITLE:${escapeVCard(p.jobTitle)}`]:[]),
    `NOTE:${escapeVCard([p.contact ? "기타 연락처: "+p.contact:"",p.birthday && !solarVCardBirthday(p.birthday) ? "생일: "+displayBirthday(p.birthday):"",...p.notes.map(n=>n.date+" "+n.text)].filter(Boolean).join("\n"))}`,
    "END:VCARD",
  ].map(foldVCardLine).join("\r\n")).join("\r\n")+"\r\n";
}

export function planPeopleImport(current: Person[], incoming: Person[]) {
  let items=[...current], added=0, merged=0, conflicts=0;
  for(const person of incoming) {
    const sameId=items.find(p=>p.id===person.id);
    const matching=sameId?[sameId]:findPhoneMatches(person.phoneNumbers,items);
    if(matching.length===1) {
      const existing=matching[0];
      const result=mergePersonInputs(existing,person);
      if(!result.conflicts.length) {
        // Distinct versions of a note with the same ID must remain separate.
        const ids=new Set<string>();
        const notes=result.input.notes.map(note=>{
          if(ids.has(note.id)) { const next={...note,id:crypto.randomUUID()}; ids.add(next.id); return next; }
          ids.add(note.id); return note;
        });
        const updated={...existing,...result.input,notes,updatedAt:new Date().toISOString()};
        items=items.map(p=>p.id===existing.id?updated:p); merged++; continue;
      }
      conflicts++;
    } else if(matching.length>1) conflicts++;
    // Ambiguous or conflicting matches are kept as independent records, never overwritten.
    items=[{...person,id:sameId?crypto.randomUUID():person.id},...items]; added++;
  }
  return {items,added,merged,conflicts};
}

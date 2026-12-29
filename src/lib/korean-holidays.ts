const fixed:Record<string,string> = {
  "01-01":"신정", "03-01":"삼일절", "05-05":"어린이날", "06-06":"현충일",
  "08-15":"광복절", "10-03":"개천절", "10-09":"한글날", "12-25":"성탄절",
};

const lunar = new Intl.DateTimeFormat("en-u-ca-dangi", {
  month:"numeric", day:"numeric", timeZone:"UTC"
});
const cache = new Map<number,Map<string,string>>();
const dateKey = (time:number) => new Date(time).toISOString().slice(0,10);
const day = 86400000;

function holidays(year:number) {
  const dates = new Map<string,string>();
  const substitutes = new Map<string,string>();
  const solar = {...fixed};
  if (year >= 2026) {
    solar["05-01"]="노동절";
    solar["07-17"]="제헌절";
  }
  for (const [monthDay,name] of Object.entries(solar)) {
    const date = year+"-"+monthDay;
    dates.set(date,name);
    const weekday = new Date(date).getUTCDay();
    if (monthDay!=="01-01" && monthDay!=="06-06" &&
      (weekday===0 || weekday===6) && (year>=2023 || monthDay!=="12-25")) {
      substitutes.set(date,name);
    }
  }
  for (let time=Date.UTC(year,0,1); time<Date.UTC(year+1,0,1); time+=day) {
    const parts = lunar.formatToParts(time);
    const month = parts.find(p=>p.type==="month")?.value;
    const date = Number(parts.find(p=>p.type==="day")?.value);
    if (month==="4" && date===8) {
      const key = dateKey(time);
      if (year>=2023 && (dates.has(key) || [0,6].includes(new Date(time).getUTCDay()))) {
        substitutes.set(key,"부처님오신날");
      }
      dates.set(key,dates.has(key)?dates.get(key)+" · 부처님오신날":"부처님오신날");
    }
    if (!((month==="1" && date===1) || (month==="8" && date===15))) continue;
    const name = month==="1"?"설날":"추석";
    const period = [time-day,time,time+day];
    if (period.some(t=>new Date(t).getUTCDay()===0 || dates.has(dateKey(t)))) {
      substitutes.set(dateKey(time+day),name);
    }
    for (const t of period) dates.set(dateKey(t),name);
  }
  for (const [date,name] of [...substitutes].sort(([a],[b])=>a.localeCompare(b))) {
    let time = Date.parse(date)+day;
    while (dates.has(dateKey(time)) || [0,6].includes(new Date(time).getUTCDay())) time+=day;
    dates.set(dateKey(time),"대체공휴일 · "+name);
  }
  if (year===2025) {
    dates.set("2025-01-27","임시공휴일");
    dates.set("2025-06-03","대통령 선거일");
  }
  if (year===2026) dates.set("2026-06-03","전국동시지방선거일");
  return dates;
}

function holidaysForYear(year:number) {
  if (!cache.has(year)) cache.set(year,holidays(year));
  return cache.get(year)!;
}

// Send nearby years with the page, before Google Calendar or the database responds.
export function initialKoreanHolidays(year:number) {
  const result:Record<string,string> = {};
  for (let y=year-2; y<=year+2; y++) {
    for (const [date,name] of holidaysForYear(y)) result[date]=name;
  }
  return result;
}

export function koreanHolidaysForMonth(month:string) {
  const [year, m] = month.split("-").map(Number);
  const start = Date.UTC(year,m-1,1)-6*day;
  const end = Date.UTC(year,m,1)+6*day;
  const result:Record<string,string> = {};
  for (let time=start; time<end; time+=day) {
    const date = dateKey(time);
    const y = new Date(time).getUTCFullYear();
    const name = holidaysForYear(y).get(date);
    if (name) result[date]=name;
  }
  return result;
}

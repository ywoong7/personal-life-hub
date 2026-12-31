import { loadSchedules, saveSchedule, prepare } from "./service";
import { authenticated, sameOrigin } from "@/lib/auth";
import { db } from "@/lib/data/database";
import { seoul, validSchedule, type Schedule } from "@/lib/schedule";
import { koreanHolidaysForMonth } from "@/lib/korean-holidays";
import { CalendarConflict } from "./google";

export async function GET(req: Request) {
  if (!(await authenticated())) return new Response(null, { status: 401 });
  const month = new URL(req.url).searchParams.get("month") || seoul().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return new Response(null, { status: 400 });
  const { events, error, authorizationRequired, connected } = await loadSchedules(month);
  const restaurants =
    await db()`select id,name,area,sub_location as "subLocation" from restaurants order by name`;
  const holidays = koreanHolidaysForMonth(month);
  return Response.json(
    {
      events,
      restaurants,
      holidays,
      error,
      authorizationRequired,
      connected,
      configured: !!(
        process.env.GOOGLE_CLIENT_ID &&
        process.env.GOOGLE_CLIENT_SECRET &&
        process.env.GOOGLE_REDIRECT_URI &&
        process.env.GOOGLE_CONTACTS_KEY
      ),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function PUT(req: Request) {
  if (!(await authenticated())) return new Response(null, { status: 401 });
  if (!sameOrigin(req)) return new Response(null, { status: 403 });

  await prepare();
  const input: Schedule = await req.json();
  if (!validSchedule(input)) return new Response(null, { status: 400 });
  try {
    await db().begin((sql) => saveSchedule(sql, input));
    return new Response(null, { status: 204 });
  } catch (error) {
    return new Response(null, { status: error instanceof CalendarConflict ? 409 : 503 });
  }
}

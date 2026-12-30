import { authenticated, sameOrigin } from "@/lib/auth";
import { db, readHub, writeHub } from "@/lib/data/database";
import { greetingOccasion, setGreetingTarget } from "@/lib/data/greetings";
export async function GET() {
  if (!(await authenticated())) return new Response(null, { status: 401 });
  try {
    return Response.json(await readHub(), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
export async function PUT(req: Request) {
  if (!(await authenticated())) return new Response(null, { status: 401 });
  if (!sameOrigin(req)) return new Response(null, { status: 403 });
  try {
    const { eventLinks, greeting, ...hub } = await req.json();
    const revision = await db().begin(async sql => {
      if (eventLinks) {
        const { personId, eventIds } = eventLinks;
        if (typeof personId !== "string" || !Array.isArray(eventIds) || !eventIds.length ||
          !eventIds.every(id => typeof id === "string") || !hub.people.some((p:{id:string}) => p.id === personId)) throw Error();
        const existing = await sql`select id from people where id=${personId}`;
        if (existing.length) throw Error();
      }
      const saved = await writeHub(hub, sql);
      if (!saved) return null;
      if (eventLinks) {
        const linked = await sql`update person_events set person_id=${eventLinks.personId}
          where id=any(${eventLinks.eventIds}::uuid[]) and person_id is null and subject_kind='개인'
            and event_type in ('축의금','조의금','선물')`;
        if (linked.count !== eventLinks.eventIds.length) throw Error("event-conflict");
      }
      if (greeting) {
        const {personId,year,enabled} = greeting;
        if (typeof personId !== "string" || !hub.people.some((p:{id:string}) => p.id === personId)) throw Error();
        const occasionId = await greetingOccasion(sql,year,"신정");
        await setGreetingTarget(sql,occasionId,personId,enabled);
      }
      return saved;
    });
    return revision
      ? Response.json({ revision })
      : new Response(null, { status: 409 });
  } catch (error) {
    if (error instanceof Error && error.message === "event-conflict") return new Response(null, { status: 409 });
    return new Response(null, { status: 400 });
  }
}

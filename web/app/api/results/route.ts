import { sql } from "@/lib/data";

// Results for the games a visitor picked, so the picks panel can grade them.
// Returns only what the history page already shows publicly.

export async function GET(request: Request) {
  const ids = (new URL(request.url).searchParams.get("ids") ?? "")
    .split(",").filter((s) => /^\d{1,12}$/.test(s)).slice(0, 200);
  if (ids.length === 0) return Response.json({});
  const rows = await sql<{ id: string; home_win: boolean | null; started: boolean }[]>`
    SELECT game_id::text AS id, home_win, start_utc <= now() AS started
    FROM predictions WHERE source = 'live' AND game_id::text IN ${sql(ids)}`;
  return Response.json(
    Object.fromEntries(rows.map((r) => [r.id, { home_win: r.home_win, started: r.started }])),
    { headers: { "Cache-Control": "no-store" } },
  );
}

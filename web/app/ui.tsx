import Link from "next/link";
import type { Game } from "@/lib/data";

export const REPO = "https://github.com/seacoastcreates/nhl-predictor";
export const DATASET = "https://huggingface.co/datasets/jjerlee/nhl-analytics";

export const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;
export const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
export const shortDate = (iso: string, year = false) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC", month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}),
  });
// 20172018 -> "2017-18"
export const seasonLabel = (s: number) => `${String(s).slice(0, 4)}-${String(s).slice(6, 8)}`;

/** The Open Net mark: a goal frame with the puck in its mouth. Same artwork as app/icon.svg. */
export function Mark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
      <rect width="64" height="64" rx="14" fill="#257de0" />
      <path d="M15 48V25a6 6 0 0 1 6-6h22a6 6 0 0 1 6 6v23" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="32" cy="43" rx="9" ry="4.5" fill="#191919" />
    </svg>
  );
}

export function SiteHeader() {
  const link = "rounded-md px-2.5 py-1.5 text-ink-2 hover:bg-track hover:text-ink";
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4">
        <Link href="/" className="flex items-center gap-3" aria-label="Open Net home">
          <Mark size={44} />
          <span className="font-display text-[2.6rem] font-bold uppercase leading-none tracking-wide">
            Open <span className="text-model">Net</span>
          </span>
        </Link>
        <nav className="-mx-2.5 flex items-center gap-1 text-sm font-medium">
          <Link href="/" className={link}>Today</Link>
          <Link href="/history" className={link}>History</Link>
          <Link href="/model" className={link}>The model</Link>
        </nav>
      </div>
    </header>
  );
}

// The 36 Dunes mark, same artwork as 36dunes.com's icon.
function DunesMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden className="shrink-0">
      <rect width="64" height="64" rx="14" fill="#13151C" />
      <path d="M6 24 C 16 10, 26 10, 34 19 C 38 23.5, 32 27, 28 23 C 37 13, 49 12, 58 21" stroke="#E0B25E" strokeWidth="3.4" strokeLinecap="round" fill="none" opacity="0.55" />
      <path d="M6 33 C 18 19, 30 19, 39 29 C 43 33.5, 36 36.5, 32 33 C 42 23, 54 22, 62 31" stroke="#E0B25E" strokeWidth="3.4" strokeLinecap="round" fill="none" opacity="0.78" />
      <path d="M6 43 C 20 31, 32 31, 42 40 C 50 46.5, 60 46.5, 62 41" stroke="#E0B25E" strokeWidth="3.6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-ink-2">
        <a href="https://36dunes.com" className="inline-flex items-center gap-2 font-medium text-ink hover:underline">
          <DunesMark />
          36 Dunes
        </a>
        <span className="text-xs">A forecasting project, not betting advice.</span>
      </div>
    </footer>
  );
}

export function Verdict({ g }: { g: Pick<Game, "home_win" | "p_home"> }) {
  if (g.home_win === null) return null;
  const hit = g.p_home > 0.5 === g.home_win;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium">
      <span aria-hidden className={`inline-grid size-4 place-items-center rounded-full text-[10px] text-white ${hit ? "bg-good" : "bg-critical"}`}>
        {hit ? "✓" : "✕"}
      </span>
      {hit ? "Correct" : "Missed"}
    </span>
  );
}

export function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="text-xs text-ink-2">{label}</div>
      <div className="tnum mt-1 text-2xl font-semibold tracking-tight">{value}</div>
      <div className="mt-1 text-xs text-ink-2">{note}</div>
    </div>
  );
}

export function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {sub && <p className="mt-1 max-w-2xl text-sm text-ink-2">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** One row per game: date, matchup, score, pick, market, result, source. */
export function ResultsTable({ games, year = false }: { games: Game[]; year?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="tnum w-full min-w-[600px] text-sm">
        <thead className="text-left text-xs text-ink-2">
          <tr className="border-b border-line">
            {["Date", "Game", "Score", "Model pick", "Market", "Result", "Source"].map((h) => (
              <th key={h} className="px-4 py-2.5 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {games.map((g) => {
            const homePick = g.p_home > 0.5;
            return (
              <tr key={g.game_id} className="border-b border-line last:border-0">
                <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">{shortDate(g.game_date, year)}</td>
                <td className="px-4 py-2.5">{g.away} @ {g.home}</td>
                <td className="px-4 py-2.5">
                  {g.home_score === null ? <span className="text-ink-2">n/a</span> : `${g.away_score}-${g.home_score}${g.overtime ? " OT" : ""}`}
                </td>
                <td className="px-4 py-2.5">{homePick ? g.home : g.away} {pct(homePick ? g.p_home : 1 - g.p_home)}</td>
                <td className="px-4 py-2.5 text-ink-2">
                  {g.market_p_home === null ? "n/a" : `${g.market_p_home > 0.5 ? g.home : g.away} ${pct(Math.max(g.market_p_home, 1 - g.market_p_home))}`}
                </td>
                <td className="px-4 py-2.5">
                  {g.home_win === null ? <span className="text-xs text-ink-2">Awaiting result</span> : <Verdict g={g} />}
                </td>
                <td className="px-4 py-2.5 text-ink-2">{g.source === "live" ? "Live" : "Backtest"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

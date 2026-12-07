import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { HISTORY_PAGE_SIZE, getHistory, type HistoryFilter } from "@/lib/data";
import { ResultsTable, Tile, pct, seasonLabel } from "../ui";

export const metadata: Metadata = {
  title: "Prediction history | Open Net",
  description: "Every Open Net prediction with the final score, the market price and whether the model got it right.",
};

type Params = { [key: string]: string | string[] | undefined };

function parse(p: Params): HistoryFilter {
  const one = (k: string) => (Array.isArray(p[k]) ? p[k][0] : p[k]) ?? "";
  const source = one("source");
  const season = one("season");
  const team = one("team").toUpperCase();
  const page = Number.parseInt(one("page"), 10);
  return {
    source: source === "live" || source === "backtest" ? source : null,
    season: /^\d{8}$/.test(season) ? Number(season) : null,
    team: /^[A-Z]{2,4}$/.test(team) ? team : null,
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10000) : 1,
  };
}

function href(f: HistoryFilter, page: number) {
  const q = new URLSearchParams();
  if (f.source) q.set("source", f.source);
  if (f.season) q.set("season", String(f.season));
  if (f.team) q.set("team", f.team);
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return s ? `/history?${s}` : "/history";
}

const field = "h-9 rounded-md border border-line bg-surface px-2.5 text-sm text-ink";

async function History({ searchParams }: { searchParams: Promise<Params> }) {
  const f = parse(await searchParams);
  const d = await getHistory(f);
  const r = d.record;
  const pages = Math.max(1, Math.ceil(d.total / HISTORY_PAGE_SIZE));
  const hits = Math.round((r.accuracy ?? 0) * r.n);
  const filtered = Boolean(f.source || f.season || f.team);
  const first = (f.page - 1) * HISTORY_PAGE_SIZE + 1;
  const pager = "rounded-md border border-line bg-surface px-3 py-1.5 font-medium hover:bg-track";

  return (
    <>
      <Form action="/history" className="mt-8 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs text-ink-2">
          Source
          <select name="source" defaultValue={f.source ?? ""} className={field}>
            <option value="">Live and backtest</option>
            <option value="live">Live only</option>
            <option value="backtest">Backtest only</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs text-ink-2">
          Season
          <select name="season" defaultValue={f.season ?? ""} className={field}>
            <option value="">All seasons</option>
            {d.seasons.map((s) => <option key={s} value={s}>{seasonLabel(s)}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-ink-2">
          Team
          <select name="team" defaultValue={f.team ?? ""} className={field}>
            <option value="">All teams</option>
            {d.teams.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <button type="submit" className="h-9 rounded-md bg-model px-4 text-sm font-medium text-white hover:opacity-90">Apply</button>
        {filtered && <Link href="/history" className="h-9 content-center text-sm text-ink-2 underline">Clear</Link>}
      </Form>

      {r.n > 0 && (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Record" value={`${hits.toLocaleString()}-${(r.n - hits).toLocaleString()}`} note={`${r.n.toLocaleString()} graded games`} />
          <Tile label="Winners picked" value={pct(r.accuracy ?? 0, 1)} note="Share of games where the model's favourite won" />
          <Tile label="Log loss" value={(r.log_loss ?? 0).toFixed(4)} note="Lower is better. A coin flip scores 0.6931" />
          <Tile label="Market, same games" value={r.market_ll === null ? "n/a" : r.market_ll.toFixed(4)}
            note={r.n_market ? `Model ${r.model_ll_mkt!.toFixed(4)} on the ${r.n_market.toLocaleString()} games with a price` : "No pre-game prices for these games"} />
        </div>
      )}

      <div className="mt-6">
        {d.rows.length ? (
          <ResultsTable games={d.rows} year />
        ) : (
          <p className="rounded-xl border border-dashed border-line p-4 text-sm text-ink-2">
            {d.total ? "There is no page this far back." : "No predictions match these filters yet."}{" "}
            <Link href={d.total ? href(f, 1) : "/history"} className="underline">{d.total ? "Back to the first page" : "Clear the filters"}</Link>
          </p>
        )}
      </div>

      {d.rows.length > 0 && (
        <div className="tnum mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-2">
          <span>
            {first.toLocaleString()} to {(first + d.rows.length - 1).toLocaleString()} of {d.total.toLocaleString()} predictions
          </span>
          <span className="flex items-center gap-2">
            {f.page > 1 && <Link href={href(f, f.page - 1)} className={pager}>← Newer</Link>}
            <span>Page {f.page} of {pages.toLocaleString()}</span>
            {f.page < pages && <Link href={href(f, f.page + 1)} className={pager}>Older →</Link>}
          </span>
        </div>
      )}
    </>
  );
}

export default function HistoryPage({ searchParams }: PageProps<"/history">) {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 pb-20 pt-10">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Prediction history</h1>
      <p className="mt-3 max-w-2xl text-ink-2">
        Every prediction the model has made, newest first, with the final score and what the betting market said. A game appears
        here once it starts, which is the moment its prediction locks.
      </p>
      <p className="mt-2 max-w-2xl text-sm text-ink-2">
        <span className="font-medium text-ink">Live</span> rows were published on this site before the game.{" "}
        <span className="font-medium text-ink">Backtest</span> rows come from the walk-forward test, where each season was
        predicted by a model trained only on earlier seasons. <Link href="/model" className="underline">How the model works</Link>.
      </p>

      <Suspense fallback={<p className="mt-8 text-sm text-ink-2">Loading predictions…</p>}>
        <History searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

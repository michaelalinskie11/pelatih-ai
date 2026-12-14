"use client";

import { FOCUS, type FocusId, type Fixture, homeStadium, type League, leagueMatchSetup, type Result, standings, styleOf, topScorers, userFixture } from "@/game/league";
import { stadiumById } from "@/game/setup";
import { teamById } from "@/game/teams";
import Crest from "../Crest";
import Trophy from "./Trophy";

export function NextMatch({ league }: { league: League }) {
  const setup = leagueMatchSetup(league);
  const fixture = userFixture(league);
  if (!setup || !fixture) return null;
  const opp = teamById(setup.away.teamId);
  const style = styleOf(opp.id);
  const side = (id: string) => (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-3 text-center">
      <Crest teamId={id} size={88} />
      <div className="font-display text-2xl font-bold uppercase leading-none">{teamById(id).name}</div>
    </div>
  );
  return (
    <section className="border border-line bg-panel">
      <div className="flex items-center gap-4 px-6 pb-5 pt-6">
        {side(fixture.home)}
        <div className="font-display text-4xl font-extrabold uppercase text-muted">vs</div>
        {side(fixture.away)}
      </div>
      <div className="border-t border-line px-6 py-4 text-[15px]">
        <p>
          Kamu main <b>{fixture.home === league.teamId ? "kandang" : "tandang"}</b> di {stadiumById(homeStadium(fixture.home)).name}. {opp.name} memakai gaya{" "}
          <b>{style.name}</b>: {style.desc.toLowerCase()}.
        </p>
        <p className="mt-1 text-muted">Saran asisten: {style.counter}.</p>
      </div>
    </section>
  );
}

/** Pilihan latihan pekan ini. Bisa diganti sampai laganya dimainkan. */
export function Training({ league, onPick }: { league: League; onPick: (id: FocusId) => void }) {
  const chosen = league.focus[league.round];
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="font-display text-xl font-bold uppercase">Latihan pekan ini</h3>
        <span className={`text-sm ${chosen ? "text-muted" : "text-signal"}`}>{chosen ? "Bisa diganti sebelum laga" : "Pilih satu sebelum laga"}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {FOCUS.map((f) => (
          <button
            key={f.id}
            onClick={() => onPick(f.id)}
            aria-pressed={chosen === f.id}
            className={`border px-3 py-2.5 text-left transition ${chosen === f.id ? "border-signal bg-panel-2" : "border-line bg-panel hover:border-muted"}`}
          >
            <div className="font-display text-lg font-bold uppercase leading-tight">{f.name}</div>
            <div className="mt-0.5 text-sm leading-snug text-muted">{f.effect}</div>
          </button>
        ))}
      </div>
    </section>
  );
}

export function Welcome({ league }: { league: League }) {
  return (
    <section className="border-l-4 border-signal bg-panel px-6 py-5">
      <h3 className="font-display text-2xl font-bold uppercase">Musim dimulai</h3>
      <p className="mt-2 leading-relaxed text-muted">
        Menang bernilai 3 poin, seri 1 poin. Laga tim lain dimainkan bersamaan dengan lagamu. Atur {teamById(league.teamId).squad.length} pemainmu di tab Skuad sebelum sepak mula.
      </p>
    </section>
  );
}

const FORM_COLOR = { M: "bg-emerald-500 text-ink", S: "bg-muted text-ink", K: "bg-live text-white" };

export function Table({ league }: { league: League }) {
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="text-left text-sm text-muted">
          <th className="w-10 py-2 pl-2 font-normal">#</th>
          <th className="font-normal">Tim</th>
          {["Main", "M", "S", "K", "Gol", "Poin"].map((h) => (
            <th key={h} className={`w-9 text-center font-normal md:w-14 ${["M", "S", "K"].includes(h) ? "hidden sm:table-cell" : ""}`}>
              {h}
            </th>
          ))}
          <th className="hidden w-36 pl-3 font-normal md:table-cell">5 laga terakhir</th>
        </tr>
      </thead>
      <tbody className="tabular-nums">
        {standings(league.results).map((r, i) => (
          <tr key={r.teamId} className={`border-t border-line ${r.teamId === league.teamId ? "bg-panel-2" : ""}`}>
            <td className={`font-display py-2 pl-2 text-xl font-bold ${i === 0 ? "text-signal" : ""}`}>{i + 1}</td>
            <td>
              <span className="flex items-center gap-3 font-semibold">
                <Crest teamId={r.teamId} size={30} />
                {teamById(r.teamId).name}
              </span>
            </td>
            {[r.played, r.won, r.drawn, r.lost].map((v, k) => (
              <td key={k} className={`text-center text-muted ${k ? "hidden sm:table-cell" : ""}`}>
                {v}
              </td>
            ))}
            <td className="text-center">
              {r.gf}-{r.ga}
            </td>
            <td className="font-display text-center text-2xl font-bold">{r.points}</td>
            <td className="hidden pl-3 md:table-cell">
              <span className="flex gap-1">
                {r.form.slice(-5).map((f, k) => (
                  <span key={k} className={`font-display inline-flex h-5 w-5 items-center justify-center text-xs font-bold ${FORM_COLOR[f]}`}>
                    {f}
                  </span>
                ))}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function MatchLine({ fixture, result, mine }: { fixture: Fixture; result?: Result; mine: string }) {
  const name = (id: string) => <span className={`font-display w-11 text-lg font-bold ${id === mine ? "text-signal" : ""}`}>{teamById(id).short}</span>;
  return (
    <div className="flex items-center gap-2 border-t border-line py-1.5" title={`${teamById(fixture.home).name} vs ${teamById(fixture.away).name}`}>
      <Crest teamId={fixture.home} size={26} />
      {name(fixture.home)}
      <span className={`font-display flex-1 text-center text-lg font-bold tabular-nums ${result ? "" : "text-muted"}`}>{result ? `${result.hg} - ${result.ag}` : "vs"}</span>
      {name(fixture.away)}
      <Crest teamId={fixture.away} size={26} />
    </div>
  );
}

export function Scorers({ league }: { league: League }) {
  const list = topScorers(league.results);
  return (
    <section>
      <h3 className="font-display mb-2 text-xl font-bold uppercase">Top skor</h3>
      {list.length === 0 && <p className="text-sm text-muted">Belum ada gol di liga.</p>}
      {list.map((s) => (
        <div key={s.playerId} className="flex items-center gap-3 border-t border-line py-1.5">
          <Crest teamId={s.teamId} size={26} />
          <span className={`min-w-0 flex-1 truncate ${s.teamId === league.teamId ? "text-signal" : ""}`}>{s.name}</span>
          <span className="font-display text-xl font-bold tabular-nums">{s.goals}</span>
        </div>
      ))}
    </section>
  );
}

export function SeasonEnd({ league }: { league: League }) {
  const table = standings(league.results);
  const champion = teamById(table[0].teamId);
  const won = champion.id === league.teamId;
  const index = table.findIndex((r) => r.teamId === league.teamId);
  const gap = table[0].points - table[index].points;
  const best = topScorers(league.results, 1)[0];
  return (
    <section className="grid overflow-hidden border border-line bg-panel md:grid-cols-[280px_1fr]">
      <div className="h-72" style={{ background: champion.kits[0].shirt }}>
        <Trophy />
      </div>
      <div className="flex flex-col justify-center px-7 py-6">
        <div className="flex items-center gap-4">
          <Crest teamId={champion.id} size={64} />
          <h2 className="font-display text-4xl font-extrabold uppercase leading-[0.95] md:text-5xl">{won ? "Kamu juara!" : `${champion.name} juara`}</h2>
        </div>
        <p className="mt-4 leading-relaxed">
          {won
            ? `${champion.name} mengangkat piala Liga Jajanan dengan ${table[0].points} poin.`
            : `${teamById(league.teamId).name} finis di peringkat ${index + 1} dengan ${table[index].points} poin, ${gap ? `terpaut ${gap} poin dari puncak` : "kalah selisih gol dari sang juara"}.`}
          {best && ` Top skor musim ini ${best.name} dengan ${best.goals} gol.`}
        </p>
      </div>
    </section>
  );
}

"use client";

import Crest from "@/components/Crest";
import { useState } from "react";
import { OPPONENT_STYLES } from "@/coach/tactics";
import { DURATIONS, keeperShirt, kitOf, kitsClash, lineupProblem, type MatchSetup, STADIUMS } from "@/game/setup";
import { defaultLineup, type Kit, orderForFormation, overall, type PlayerProfile, TEAMS, teamById } from "@/game/teams";
import type { Role } from "@/sim/types";

const STEPS = ["Tim", "Skuad", "Jersey", "Laga"] as const;
export const POSITION_LABEL: Record<Role, string> = { GK: "KIP", DEF: "BEK", MID: "GEL", FWD: "PEN" };

interface Props {
  initial: MatchSetup;
  onKickoff: (setup: MatchSetup) => void;
}

export default function MatchMenu({ initial, onKickoff }: Props) {
  const [step, setStep] = useState(0);
  const [setup, setSetup] = useState<MatchSetup>(initial);
  const problem = step === 1 ? lineupProblem(setup.home) : null;

  const next = () => (step < STEPS.length - 1 ? setStep(step + 1) : onKickoff(setup));

  return (
    <div className="scanlines fixed inset-0 flex flex-col overflow-hidden bg-ink">
      {/* Bilah atas: logo + langkah */}
      <header className="flex items-stretch border-b border-line">
        <div className="flex items-center gap-3 bg-signal px-6 py-3 text-ink cut-right pr-10">
          <span className="font-display text-2xl font-extrabold uppercase leading-none">Pelatih AI</span>
          <span className="font-display text-sm font-semibold uppercase tracking-[0.2em]">Liga Jajanan</span>
        </div>
        <nav className="ml-6 flex items-stretch">
          {STEPS.map((label, i) => (
            <button
              key={label}
              onClick={() => i < step && setStep(i)}
              disabled={i > step}
              className={`font-display flex items-center gap-2 border-b-4 px-5 text-lg font-semibold uppercase tracking-wide transition ${
                i === step ? "border-signal text-paper" : i < step ? "border-transparent text-muted hover:text-paper" : "border-transparent text-line"
              }`}
            >
              <span className="text-sm tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main key={step} className="animate-slide-in min-h-0 flex-1 overflow-y-auto px-8 py-6">
        {step === 0 && <TeamStep setup={setup} setSetup={setSetup} />}
        {step === 1 && <SquadStep setup={setup} setSetup={setSetup} />}
        {step === 2 && <KitStep setup={setup} setSetup={setSetup} />}
        {step === 3 && <MatchStep setup={setup} setSetup={setSetup} />}
      </main>

      <footer className="flex items-center justify-between border-t border-line px-8 py-4">
        <button
          onClick={() => setStep(Math.max(0, step - 1))}
          className={`font-display text-lg font-semibold uppercase tracking-wide text-muted hover:text-paper ${step === 0 ? "invisible" : ""}`}
        >
          Kembali
        </button>
        <div className="flex items-center gap-5">
          {problem && <span className="text-sm text-live">{problem}</span>}
          <button
            onClick={next}
            disabled={!!problem}
            className="font-display cut-both bg-signal px-10 py-3 text-xl font-bold uppercase tracking-wide text-ink transition hover:brightness-110 disabled:opacity-30"
          >
            {step === STEPS.length - 1 ? "Kickoff" : "Lanjut"}
          </button>
        </div>
      </footer>
    </div>
  );
}

// ---------------------------------------------------------------------------

type StepProps = { setup: MatchSetup; setSetup: (s: MatchSetup) => void };

function SectionTitle({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div className="mb-4">
      <div className="font-display text-sm font-semibold uppercase tracking-[0.25em] text-signal">{kicker}</div>
      <h2 className="font-display text-4xl font-bold uppercase leading-tight">{title}</h2>
    </div>
  );
}

const teamRating = (squad: PlayerProfile[]) => Math.round(squad.reduce((s, p) => s + overall(p), 0) / squad.length);

function TeamCard({ teamId, selected, tag, onClick }: { teamId: string; selected: boolean; tag?: string; onClick: () => void }) {
  const team = teamById(teamId);
  return (
    <button
      onClick={onClick}
      className={`group relative flex items-stretch overflow-hidden border text-left transition ${
        selected ? "border-signal bg-panel-2" : "border-line bg-panel hover:border-muted"
      }`}
    >
      <div className="w-2 shrink-0" style={{ background: team.kits[0].shirt }} />
      <div className="flex items-center pl-3">
        <Crest teamId={team.id} size={52} />
      </div>
      <div className="flex-1 px-3 py-3">
        <div className="flex items-center gap-2">
          <span className="font-display text-2xl font-bold uppercase leading-none">{team.name}</span>
          {selected && tag && <span className="font-display bg-signal px-1.5 py-0.5 text-xs font-bold uppercase leading-none text-ink">{tag}</span>}
        </div>
        <div className="mt-1 text-sm text-muted">{team.motto}</div>
      </div>
      <div className="flex flex-col items-end justify-center px-4">
        <div className="font-display text-3xl font-bold tabular-nums leading-none">{teamRating(team.squad)}</div>
        <div className="text-[11px] uppercase tracking-wider text-muted">Rating</div>
      </div>
    </button>
  );
}

function TeamStep({ setup, setSetup }: StepProps) {
  const pickHome = (id: string) => {
    const team = teamById(id);
    // Jika tim yang sama dengan lawan dipilih, lawan diganti otomatis.
    const awayId = setup.away.teamId === id ? TEAMS.find((t) => t.id !== id)!.id : setup.away.teamId;
    const away = teamById(awayId);
    setSetup({
      ...setup,
      home: { teamId: id, kit: 0, ...defaultLineup(team) },
      away: { ...setup.away, teamId: awayId, ...(awayId !== setup.away.teamId ? { kit: 0, ...defaultLineup(away) } : {}) },
    });
  };
  const pickAway = (id: string) => setSetup({ ...setup, away: { ...setup.away, teamId: id, kit: 0, ...defaultLineup(teamById(id)) } });

  return (
    <div className="grid gap-10 xl:grid-cols-2">
      <section>
        <SectionTitle kicker="Kamu melatih" title="Pilih timmu" />
        <div className="grid gap-2">
          {TEAMS.map((t) => (
            <TeamCard key={t.id} teamId={t.id} selected={setup.home.teamId === t.id} tag="Timmu" onClick={() => pickHome(t.id)} />
          ))}
        </div>
      </section>
      <section>
        <SectionTitle kicker="Dikendalikan AI" title="Pilih lawan" />
        <div className="grid gap-2">
          {TEAMS.filter((t) => t.id !== setup.home.teamId).map((t) => (
            <TeamCard key={t.id} teamId={t.id} selected={setup.away.teamId === t.id} tag="Lawan" onClick={() => pickAway(t.id)} />
          ))}
        </div>
        <div className="mt-6 font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted">Gaya main lawan</div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {OPPONENT_STYLES.map((s) => (
            <button
              key={s.id}
              onClick={() => setSetup({ ...setup, away: { ...setup.away, styleId: s.id } })}
              className={`border px-4 py-3 text-left transition ${
                setup.away.styleId === s.id ? "border-signal bg-panel-2" : "border-line bg-panel hover:border-muted"
              }`}
            >
              <div className="font-display text-xl font-bold uppercase">{s.name}</div>
              <div className="text-sm text-muted">{s.desc}</div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------

function AttrCell({ value }: { value: number }) {
  const color = value >= 80 ? "text-emerald-400" : value >= 65 ? "text-paper" : "text-muted";
  return <td className={`px-2 text-center font-display text-lg tabular-nums ${color}`}>{value}</td>;
}

function SquadStep({ setup, setSetup }: StepProps) {
  const team = teamById(setup.home.teamId);
  const starters = new Set(setup.home.starters);

  const toggle = (p: PlayerProfile) => {
    const next = starters.has(p.id) ? setup.home.starters.filter((id) => id !== p.id) : [...setup.home.starters, p.id];
    if (next.length > 5) return;
    setSetup({ ...setup, home: { ...setup.home, starters: next, bench: team.squad.filter((x) => !next.includes(x.id)).map((x) => x.id) } });
  };

  const lineup = orderForFormation(team.squad.filter((p) => starters.has(p.id)));
  // Posisi slot formasi 1-2-1-1 di diagram (persen dari kiri & atas).
  const SLOT_POS = [
    [8, 50],
    [32, 22],
    [32, 78],
    [58, 50],
    [82, 50],
  ];

  return (
    <div className="grid gap-10 xl:grid-cols-[1fr_380px]">
      <section>
        <SectionTitle kicker={team.name} title="Pilih 5 pemain inti" />
        <p className="-mt-2 mb-4 text-sm text-muted">Klik pemain untuk memasukkan atau mengeluarkannya. Sisanya duduk di bangku cadangan dan bisa masuk di tengah laga.</p>
        <table className="w-full border-collapse">
          <thead>
            <tr className="font-display text-xs uppercase tracking-wider text-muted">
              <th className="w-12 py-2 text-left">No</th>
              <th className="text-left">Nama</th>
              <th className="w-14">Pos</th>
              <th className="w-14">Kaki</th>
              <th className="w-14">Cepat</th>
              <th className="w-14">Tembak</th>
              <th className="w-14">Umpan</th>
              <th className="w-14">Stamina</th>
              <th className="w-14">Kiper</th>
              <th className="w-16">Nilai</th>
            </tr>
          </thead>
          <tbody>
            {team.squad.map((p) => {
              const on = starters.has(p.id);
              return (
                <tr
                  key={p.id}
                  onClick={() => toggle(p)}
                  className={`cursor-pointer border-t border-line transition ${on ? "bg-panel-2" : "hover:bg-panel"}`}
                >
                  <td className="py-2.5">
                    <span className={`font-display inline-block w-9 text-center text-lg font-bold ${on ? "bg-signal text-ink" : "text-muted"}`}>
                      {p.number}
                    </span>
                  </td>
                  <td className="font-semibold">
                    {p.name}
                    {!on && <span className="ml-2 text-xs uppercase tracking-wider text-muted">Cadangan</span>}
                  </td>
                  <td className="text-center font-display text-sm font-semibold text-muted">{POSITION_LABEL[p.position]}</td>
                  <td className="text-center text-sm text-muted">{p.foot === "kanan" ? "Kanan" : "Kiri"}</td>
                  <AttrCell value={p.pace} />
                  <AttrCell value={p.shooting} />
                  <AttrCell value={p.passing} />
                  <AttrCell value={p.stamina} />
                  <AttrCell value={p.keeping} />
                  <td className="text-center font-display text-2xl font-bold tabular-nums">{overall(p)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section>
        <SectionTitle kicker="Formasi 1-2-1-1" title="Susunan" />
        <div className="relative aspect-[5/3] w-full overflow-hidden border border-line bg-[#1c5a32]">
          <div className="absolute inset-y-0 left-1/2 w-px bg-white/40" />
          <div className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/40" />
          <div className="absolute inset-y-[25%] left-0 w-[15%] border border-l-0 border-white/40" />
          {lineup.map((p, i) => (
            <div
              key={p.id}
              className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
              style={{ left: `${SLOT_POS[i][0]}%`, top: `${SLOT_POS[i][1]}%` }}
            >
              <div className="font-display flex h-9 w-9 items-center justify-center bg-signal text-lg font-bold text-ink">{p.number}</div>
              <div className="mt-1 max-w-24 truncate text-xs font-semibold text-white drop-shadow">{p.name.split(" ")[0]}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 text-sm text-muted">
          Inti <b className="text-paper">{setup.home.starters.length}/5</b> · Cadangan <b className="text-paper">{setup.home.bench.length}</b>
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------

function KitPreview({ kit, label, selected, onClick }: { kit: Kit; label: string; selected: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center border px-6 py-4 transition ${selected ? "border-signal bg-panel-2" : "border-line bg-panel hover:border-muted"}`}>
      {/* Jersey sederhana: kaus, celana, kaus kaki */}
      <svg viewBox="0 0 60 90" className="h-32 w-24" aria-hidden>
        <path d="M14 6 L24 2 L36 2 L46 6 L58 18 L50 26 L46 22 L46 44 L14 44 L14 22 L10 26 L2 18 Z" fill={kit.shirt} stroke="#0a0f1a" strokeWidth="1.5" />
        <path d="M14 46 L46 46 L46 62 L32 62 L30 56 L28 62 L14 62 Z" fill={kit.shorts} stroke="#0a0f1a" strokeWidth="1.5" />
        <rect x="16" y="66" width="10" height="20" fill={kit.socks} stroke="#0a0f1a" strokeWidth="1.5" />
        <rect x="34" y="66" width="10" height="20" fill={kit.socks} stroke="#0a0f1a" strokeWidth="1.5" />
      </svg>
      <div className="font-display mt-2 text-lg font-semibold uppercase">{label}</div>
    </button>
  );
}

function KitStep({ setup, setSetup }: StepProps) {
  const home = teamById(setup.home.teamId);
  const away = teamById(setup.away.teamId);
  const clash = kitsClash(kitOf(setup.home), kitOf(setup.away));

  const row = (side: "home" | "away") => {
    const team = side === "home" ? home : away;
    const current = setup[side].kit;
    return (
      <section>
        <SectionTitle kicker={side === "home" ? "Timmu" : "Lawan"} title={team.name} />
        <div className="flex gap-3">
          {team.kits.map((kit, i) => (
            <KitPreview
              key={i}
              kit={kit}
              label={i === 0 ? "Kandang" : "Tandang"}
              selected={current === i}
              onClick={() => setSetup({ ...setup, [side]: { ...setup[side], kit: i as 0 | 1 } })}
            />
          ))}
        </div>
      </section>
    );
  };

  const fixClash = () => {
    // Coba jersey tandang lawan dulu, lalu jersey tandang sendiri.
    const awayAlt = { ...setup, away: { ...setup.away, kit: (setup.away.kit === 0 ? 1 : 0) as 0 | 1 } };
    if (!kitsClash(kitOf(awayAlt.home), kitOf(awayAlt.away))) return setSetup(awayAlt);
    setSetup({ ...setup, home: { ...setup.home, kit: (setup.home.kit === 0 ? 1 : 0) as 0 | 1 } });
  };

  return (
    <div>
      <div className="grid gap-10 xl:grid-cols-2">
        {row("home")}
        {row("away")}
      </div>
      {clash ? (
        <div className="mt-8 flex items-center gap-4 border-l-4 border-live bg-panel px-5 py-3">
          <span>Warna jersey kedua tim terlalu mirip dan akan sulit dibedakan di lapangan.</span>
          <button onClick={fixClash} className="font-display bg-paper px-4 py-1.5 font-bold uppercase text-ink">
            Pilihkan otomatis
          </button>
        </div>
      ) : (
        <div className="mt-8 flex items-center gap-3 text-sm text-muted">
          Kiper memakai jersey
          <span className="inline-block h-4 w-4 border border-muted" style={{ background: keeperShirt(kitOf(setup.home), kitOf(setup.away)) }} />
          dan
          <span className="inline-block h-4 w-4 border border-muted" style={{ background: keeperShirt(kitOf(setup.away), kitOf(setup.home)) }} />
          agar berbeda dari pemain lapangan.
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function MatchStep({ setup, setSetup }: StepProps) {
  const home = teamById(setup.home.teamId);
  const away = teamById(setup.away.teamId);
  const style = OPPONENT_STYLES.find((s) => s.id === setup.away.styleId) ?? OPPONENT_STYLES[0];
  return (
    <div className="grid gap-10 xl:grid-cols-[1fr_420px]">
      <section>
        <SectionTitle kicker="Venue" title="Pilih stadion" />
        <div className="grid gap-3 md:grid-cols-3">
          {STADIUMS.map((s) => (
            <button
              key={s.id}
              onClick={() => setSetup({ ...setup, stadiumId: s.id })}
              className={`overflow-hidden border text-left transition ${setup.stadiumId === s.id ? "border-signal" : "border-line hover:border-muted"}`}
            >
              <div className="relative h-28" style={{ background: `linear-gradient(180deg, ${s.sky} 0%, ${s.sky} 55%, ${s.grass[1]} 55%, ${s.grass[0]} 100%)` }}>
                {s.floodlights && <div className="absolute left-3 top-3 h-2 w-8 bg-[#fff3c4]" />}
                {s.indoor && <div className="absolute inset-x-0 top-0 h-3 bg-[#22252c]" />}
              </div>
              <div className="bg-panel px-4 py-3">
                <div className="font-display text-xl font-bold uppercase">{s.name}</div>
                <div className="text-sm text-muted">{s.tagline}</div>
              </div>
            </button>
          ))}
        </div>

        <div className="mt-8">
          <SectionTitle kicker="Durasi" title="Lama pertandingan" />
          <div className="flex">
            {DURATIONS.map((m) => (
              <button
                key={m}
                onClick={() => setSetup({ ...setup, minutes: m })}
                className={`font-display border border-line px-8 py-3 text-2xl font-bold uppercase -ml-px first:ml-0 ${
                  setup.minutes === m ? "border-signal bg-signal text-ink" : "bg-panel hover:bg-panel-2"
                }`}
              >
                {m} menit
              </button>
            ))}
          </div>
        </div>
      </section>

      <section>
        <SectionTitle kicker="Ringkasan" title="Siap kickoff" />
        <div className="border border-line bg-panel">
          {[
            { team: home, kit: kitOf(setup.home), label: "Timmu" },
            { team: away, kit: kitOf(setup.away), label: `Lawan · ${style.name}` },
          ].map(({ team, kit, label }) => (
            <div key={team.id} className="flex items-center gap-4 border-b border-line px-5 py-4 last:border-b-0">
              <div className="h-12 w-2" style={{ background: kit.shirt }} />
              <div className="flex-1">
                <div className="text-xs uppercase tracking-wider text-muted">{label}</div>
                <div className="font-display text-2xl font-bold uppercase">{team.name}</div>
              </div>
              <div className="font-display text-3xl font-bold tabular-nums">{teamRating(team.squad)}</div>
            </div>
          ))}
          <div className="grid grid-cols-2 border-t border-line text-sm">
            <div className="px-5 py-3">
              <div className="text-xs uppercase tracking-wider text-muted">Stadion</div>
              <div className="font-semibold">{STADIUMS.find((s) => s.id === setup.stadiumId)?.name}</div>
            </div>
            <div className="border-l border-line px-5 py-3">
              <div className="text-xs uppercase tracking-wider text-muted">Durasi</div>
              <div className="font-semibold">{setup.minutes} menit</div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

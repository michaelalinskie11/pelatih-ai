"use client";

import Crest from "@/components/Crest";
import { describeStandout } from "@/game/bestPlayer";
import type { MatchInfo } from "@/game/matchInfo";
import { playerFromSimId } from "@/game/matchInfo";
import type { MatchEvent, TeamId } from "@/sim/types";
import type { CameraMode, Controls, HudData } from "./MatchScene";
import ShareButton from "./ShareButton";

// HUD bergaya grafis siaran TV: huruf tegak ramping, potongan miring, warna tim, tanpa emoji.

const clock = (t: number) => {
  const s = Math.max(0, Math.floor(t));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

function eventText(info: MatchInfo, e: MatchEvent): { label: string; text: string } | null {
  const who = playerFromSimId(info, e.player);
  const name = who ? `${who.name}` : info[e.team].name;
  switch (e.type) {
    case "goal":
      return { label: "GOL", text: e.other === "own-goal" ? `Gol bunuh diri, untuk ${info[e.team].name}` : name };
    case "shot":
      return { label: "TEMBAKAN", text: name };
    case "save":
      return { label: "DITEPIS", text: `Kiper ${info[e.team].short}` };
    case "steal":
      return { label: "REBUT", text: name };
    case "sub": {
      const out = e.other ? playerFromSimId(info, e.other) : undefined;
      return { label: "GANTI", text: out ? `${name} ⇄ ${out.name}` : `${name} masuk` };
    }
    default:
      return null;
  }
}

function Scorebug({ info, hud, duration }: { info: MatchInfo; hud: HudData; duration: number }) {
  const side = (team: TeamId) => (
    <div className="flex items-stretch">
      <div className="w-1.5" style={{ background: info[team].shirt }} />
      <div className="flex items-center bg-panel pl-2">
        <Crest teamId={info[team].team.id} size={30} />
      </div>
      <div className="font-display flex w-14 items-center justify-center bg-panel text-xl font-bold uppercase">{info[team].short}</div>
    </div>
  );
  const live = hud.replay !== "on" && (hud.phase === "play" || hud.phase === "goal");
  return (
    <div className="pointer-events-none absolute left-2 top-2 flex origin-top-left scale-[0.85] items-stretch md:left-5 md:top-5 md:scale-100 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
      {side("home")}
      <div className="font-display flex items-center gap-2 bg-paper px-3 text-2xl font-extrabold tabular-nums text-ink">
        <span>{hud.score.home}</span>
        <span className="text-muted">-</span>
        <span>{hud.score.away}</span>
      </div>
      <div className="flex items-stretch">
        <div className="font-display flex w-14 items-center justify-center bg-panel text-xl font-bold uppercase">{info.away.short}</div>
        <div className="flex items-center bg-panel pr-2">
          <Crest teamId={info.away.team.id} size={30} />
        </div>
        <div className="w-1.5" style={{ background: info.away.shirt }} />
      </div>
      <div className="font-display flex items-center bg-ink px-3 text-xl font-semibold tabular-nums">
        {hud.phase === "fulltime" ? "FT" : clock(Math.min(hud.t, duration))}
      </div>
      {live && (
        <div className="font-display hidden items-center gap-1.5 bg-live sm:flex px-2.5 text-xs font-bold uppercase tracking-widest">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
          Langsung
        </div>
      )}
    </div>
  );
}

const GOAL_WORD = "GOOOOLLL!!!";

/** Animasi gol layar penuh: pita warna tim, huruf GOOOOLLL berjatuhan, lambang & pencetak gol. */
function GoalCelebration({ info, goal, score, minute }: { info: MatchInfo; goal: MatchEvent; score: Record<TeamId, number>; minute: string }) {
  const scorer = playerFromSimId(info, goal.player);
  const team = info[goal.team];
  const own = goal.other === "own-goal";
  return (
    <div className="animate-goal-exit pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 animate-goal-flash bg-white" />
      <div
        className="animate-goal-band absolute -inset-x-[10%] top-[20%] h-[40%] shadow-[0_20px_60px_rgba(0,0,0,0.55)]"
        style={{
          background: `repeating-linear-gradient(115deg, rgba(0,0,0,0.0) 0 38px, rgba(0,0,0,0.12) 38px 76px), ${team.shirt}`,
        }}
      />
      <div className="animate-goal-band absolute -inset-x-[10%] top-[calc(60%-10px)] h-3 bg-signal [animation-delay:60ms]" />
      {/* Teks dipusatkan di area kiri panel asisten pelatih (lebar panel 360px + jarak). */}
      <div className="absolute left-0 right-0 top-[20%] flex h-[40%] items-center justify-center md:right-[400px]">
        <div className="font-display flex select-none text-[clamp(42px,10vw,200px)] font-extrabold italic uppercase leading-none tracking-tight">
          {GOAL_WORD.split("").map((ch, i) => (
            <span
              key={i}
              className="goal-letter inline-block text-white"
              style={{ animationDelay: `${120 + i * 55}ms, ${700 + i * 55}ms` }}
            >
              {ch}
            </span>
          ))}
        </div>
      </div>
      <div className="absolute left-0 right-0 top-[calc(60%+18px)] flex justify-center md:right-[400px]">
        <div className="animate-goal-info flex items-stretch shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
          <div className="flex items-center bg-paper px-3 py-2">
            <Crest teamId={team.team.id} size={64} className="animate-crest-pop" />
          </div>
          <div className="flex flex-col justify-center bg-ink px-5 py-2">
            <div className="font-display text-sm font-semibold uppercase tracking-[0.25em] text-signal">
              {own ? "Gol bunuh diri" : `Gol ${minute}`} · {team.name}
            </div>
            <div className="font-display text-2xl font-bold uppercase leading-tight md:text-4xl">{own ? `untuk ${team.name}` : (scorer?.name ?? team.name)}</div>
          </div>
          <div className="font-display flex items-center bg-signal px-3 text-2xl font-extrabold tabular-nums text-ink md:px-5 md:text-4xl">
            {score.home}-{score.away}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Sapuan warna tim dengan lambang: menutupi layar saat gambar berpindah ke tayangan ulang. */
function ReplayWipe({ info, team }: { info: MatchInfo; team: TeamId }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="animate-replay-wipe absolute -inset-x-[15%] inset-y-0 flex items-center justify-center border-x-[14px] border-signal" style={{ background: info[team].shirt }}>
        <Crest teamId={info[team].team.id} size={220} />
      </div>
    </div>
  );
}

function ReplayBar({ onSkip }: { onSkip: () => void }) {
  return (
    <div className="font-display animate-slide-in absolute left-5 top-[4.6rem] flex items-stretch shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
      <div className="flex items-center bg-signal px-4 text-xl font-bold uppercase text-ink">Tayangan ulang</div>
      <button onClick={onSkip} className="bg-ink px-4 py-2 text-base font-semibold uppercase hover:bg-panel-2">
        Lewati
      </button>
    </div>
  );
}

function StatsPanel({ info, hud }: { info: MatchInfo; hud: HudData }) {
  const { stats } = hud;
  const total = stats.home.possession + stats.away.possession || 1;
  const poss = Math.round((stats.home.possession / total) * 100);
  const rows: [string, string | number, string | number][] = [
    ["Penguasaan", `${poss}%`, `${100 - poss}%`],
    ["Tembakan", stats.home.shots, stats.away.shots],
    ["Umpan", stats.home.passes, stats.away.passes],
    ["Rebutan", stats.home.steals, stats.away.steals],
    ["Penyelamatan", stats.home.saves, stats.away.saves],
    ["Stamina", `${Math.round(hud.stamina.home * 100)}%`, `${Math.round(hud.stamina.away * 100)}%`],
  ];
  return (
    <div className="absolute glass bottom-24 left-5 w-72">
      <div className="font-display flex items-center justify-between border-b border-line px-4 py-2 text-sm font-semibold uppercase tracking-wider">
        <span style={{ color: info.home.shirt }}>{info.home.short}</span>
        <span className="text-muted">Statistik</span>
        <span style={{ color: info.away.shirt }}>{info.away.short}</span>
      </div>
      <div className="flex h-1">
        <div style={{ width: `${poss}%`, background: info.home.shirt }} />
        <div style={{ width: `${100 - poss}%`, background: info.away.shirt }} />
      </div>
      {rows.map(([label, a, b]) => (
        <div key={label} className="flex items-center justify-between border-b border-line/60 px-4 py-1.5 last:border-b-0">
          <span className="font-display w-12 text-lg font-bold tabular-nums">{a}</span>
          <span className="text-xs uppercase tracking-wider text-muted">{label}</span>
          <span className="font-display w-12 text-right text-lg font-bold tabular-nums">{b}</span>
        </div>
      ))}
    </div>
  );
}

interface Props {
  info: MatchInfo;
  hud: HudData | null;
  duration: number;
  controls: Controls;
  setControls: (c: Controls) => void;
  showStats: boolean;
  setShowStats: (v: boolean) => void;
  showSubs: boolean;
  setShowSubs: (v: boolean) => void;
  commentary: { text: string; team: TeamId } | null;
  analysis: { text: string; source: "ai" | "kode" } | null;
  /** Kosong untuk laga liga (tidak bisa diulang). */
  onRematch?: () => void;
  /** Tim yang dilatih pemain di layar ini. */
  me: TeamId;
  /** Derby online: laga tidak bisa dijeda atau dipercepat (kedua layar harus sama). */
  online?: boolean;
  onExit: () => void;
  /** Tombol buka-tutup asisten, hanya tampil di layar kecil. */
  showCoach: boolean;
  setShowCoach: (v: boolean) => void;
  sound: boolean;
  setSound: (v: boolean) => void;
  voiceOn: boolean;
  setVoiceOn: (v: boolean) => void;
  onSkipReplay: () => void;
  onTimeout: () => void;
  onPress?: () => void;
  /** Laga seri: adu penalti. */
  onShootout?: () => void;
  /** Jumlah kartu momen yang sudah terkumpul. */
  moments: number;
  onMoments: () => void;
  inTimeout: boolean;
}

export default function Hud(props: Props) {
  const { info, hud, duration, controls, setControls, commentary, analysis } = props;
  // Adu penalti punya papan skor dan kontrolnya sendiri (PenaltyPanel).
  if (!hud || hud.penalty) return null;
  const lastGoal = [...hud.goals].reverse()[0];
  const star = hud.best ? playerFromSimId(info, hud.best.player) : undefined;
  const feed = hud.feed
    .map((e) => ({ e, view: eventText(info, e) }))
    .filter((x): x is { e: MatchEvent; view: { label: string; text: string } } => x.view !== null)
    .slice(-4);

  const btn = "font-display px-3 py-2 text-base font-semibold uppercase tracking-wide transition";
  const on = "bg-signal text-ink";
  const off = "text-paper hover:bg-panel-2";
  const cams: [CameraMode, string][] = [
    ["tv", "TV"],
    ["pelatih", "Pelatih"],
    ["atas", "Atas"],
    ["bebas", "Bebas"],
  ];

  return (
    <>
      <Scorebug info={info} hud={hud} duration={duration} />

      {/* Kejadian terbaru */}
      <div className={`pointer-events-none absolute left-5 top-[4.6rem] hidden w-96 space-y-1 ${hud.replay === "on" ? "" : "md:block"}`}>
        {feed.map(({ e, view }) => (
          <div key={`${e.t}-${e.type}-${e.player}`} className="animate-slide-in flex items-stretch bg-ink/85 text-sm">
            <div className="w-1" style={{ background: info[e.team].shirt }} />
            <div className="font-display w-20 shrink-0 px-2 py-1 text-xs font-bold uppercase tracking-wider text-signal">{view.label}</div>
            <div className="truncate py-1 pr-3">{view.text}</div>
          </div>
        ))}
      </div>

      {hud.phase === "goal" && lastGoal && (
        <GoalCelebration key={hud.goals.length} info={info} goal={lastGoal} score={hud.score} minute={clock(lastGoal.t)} />
      )}

      {hud.replay !== "off" && lastGoal && <ReplayWipe key={`wipe-${hud.goals.length}`} info={info} team={lastGoal.team} />}
      {hud.replay === "on" && <ReplayBar onSkip={props.onSkipReplay} />}

      {/* Komentator: lower third */}
      {commentary && hud.phase !== "fulltime" && (
        // Selama tayangan ulang pindah ke kiri atas, agar tidak menutupi gawang.
        <div className={`pointer-events-none absolute flex ${hud.replay === "on" ? "left-2 right-2 top-32 max-w-md md:left-5 md:right-auto" : "inset-x-0 bottom-24 justify-center px-4"}`}>
          <div key={commentary.text} className="animate-wipe flex max-w-2xl items-stretch shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            <div className="font-display flex items-center bg-signal px-3 text-xs font-bold uppercase tracking-[0.2em] text-ink">Komentator</div>
            <div className="border-l-4 bg-ink/95 px-4 py-2.5 text-[15px] leading-snug" style={{ borderLeftColor: info[commentary.team].shirt }}>
              {commentary.text}
            </div>
          </div>
        </div>
      )}

      {props.showStats && hud.phase !== "fulltime" && <StatsPanel info={info} hud={hud} />}

      {/* Bilah kontrol */}
      {hud.phase !== "fulltime" && !props.inTimeout && (
        <div className="absolute inset-x-0 bottom-3 flex overflow-x-auto px-2 md:bottom-5">
          <div className="mx-auto flex shrink-0 items-stretch whitespace-nowrap glass divide-x divide-white/10">
            {!props.online && (
              <button onClick={() => setControls({ ...controls, paused: !controls.paused })} className={`${btn} w-24 ${controls.paused ? on : off}`}>
                {controls.paused ? "Main" : "Jeda"}
              </button>
            )}
            <button onClick={() => props.setShowCoach(!props.showCoach)} className={`${btn} md:hidden ${props.showCoach ? on : off}`}>
              Asisten
            </button>
            <div className={props.online ? "hidden" : "flex"}>
              {[1, 2, 4].map((sp) => (
                <button key={sp} onClick={() => setControls({ ...controls, speed: sp })} className={`${btn} w-12 ${controls.speed === sp ? on : off}`}>
                  {sp}x
                </button>
              ))}
            </div>
            <div className="flex">
              {cams.map(([mode, label]) => (
                <button key={mode} onClick={() => setControls({ ...controls, camera: mode })} className={`${btn} ${controls.camera === mode ? on : off}`}>
                  {label}
                </button>
              ))}
            </div>
            <button
              onClick={props.onTimeout}
              disabled={hud.timeoutsLeft[props.me] < 1 || hud.phase !== "play" || hud.replay !== "off"}
              title={hud.timeoutsLeft[props.me] < 1 ? "Jatah time-out sudah dipakai" : "Hentikan laga 60 detik dan buka papan taktik (tombol T)"}
              className={`${btn} text-[#3fe8ff] hover:bg-[#3fe8ff]/15 disabled:cursor-not-allowed disabled:opacity-35`}
            >
              Time-out
            </button>
            <button onClick={() => props.setShowSubs(!props.showSubs)} className={`${btn} ${props.showSubs ? on : off}`}>
              Ganti pemain
            </button>
            <button onClick={() => props.setShowStats(!props.showStats)} className={`${btn} ${props.showStats ? on : off}`}>
              Statistik
            </button>
            <button onClick={() => props.setSound(!props.sound)} className={`${btn} w-24 ${props.sound ? off : "text-muted hover:bg-panel-2"}`}>
              {props.sound ? "Suara" : "Senyap"}
            </button>
            <button
              onClick={() => props.setVoiceOn(!props.voiceOn)}
              disabled={!props.sound}
              title="Komentator bersuara (suara dibuat AI)"
              className={`${btn} disabled:cursor-not-allowed disabled:opacity-40 ${props.voiceOn ? off : "text-muted line-through hover:bg-panel-2"}`}
            >
              Komentator
            </button>
            <button onClick={props.onExit} className={`${btn} text-muted hover:text-paper`}>
              Menu
            </button>
          </div>
        </div>
      )}

      {/* Layar akhir pertandingan */}
      {hud.phase === "fulltime" && !hud.penalty && (
        <div className="scanlines absolute inset-0 flex overflow-y-auto bg-ink/80 py-4">
          <div className="animate-slide-in m-auto glass w-[min(760px,92vw)]">
            <div className="font-display bg-signal px-6 py-2 text-sm font-bold uppercase tracking-[0.3em] text-ink">Pertandingan selesai</div>
            <div className="flex items-center justify-between px-6 py-5">
              {(["home", "away"] as TeamId[]).map((team, i) => (
                <div key={team} className={`flex items-center gap-3 ${i ? "flex-row-reverse text-right" : ""}`}>
                  <div className="h-14 w-2" style={{ background: info[team].shirt }} />
                  <Crest teamId={info[team].team.id} size={56} />
                  <div className="font-display text-lg font-bold uppercase leading-none sm:text-3xl">{info[team].name}</div>
                </div>
              ))}
            </div>
            <div className="font-display -mt-2 text-center text-6xl font-extrabold tabular-nums">
              {hud.score.home} - {hud.score.away}
            </div>
            {star && hud.best && (
              <div className="mx-6 mt-5 flex items-center gap-4">
                <div className="font-display flex h-12 w-12 shrink-0 items-center justify-center bg-signal text-2xl font-extrabold text-ink">{star.number}</div>
                <div className="min-w-0">
                  <div className="text-sm text-muted">Pemain terbaik</div>
                  <div className="font-semibold leading-snug">
                    {star.name} <span className="font-normal text-muted">({describeStandout(hud.best)})</span>
                  </div>
                </div>
              </div>
            )}
            <div className="mx-6 mt-5 border-l-4 border-signal bg-ink px-5 py-4">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-display text-sm font-bold uppercase tracking-[0.2em] text-signal">Analisis asisten pelatih</span>
                {analysis && (
                  <span className="text-xs text-muted" title="Angka, skor, dan hasil laga sudah dicocokkan dengan statistik. Tafsiran AI tetap bisa keliru.">
                    Angka & skor dicek{analysis.source === "kode" ? " · disusun otomatis" : ""}
                  </span>
                )}
              </div>
              <p className="whitespace-pre-line text-[15px] leading-relaxed">{analysis ? analysis.text : "Menganalisis pertandingan..."}</p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 px-6 py-5">
              {props.onShootout && hud.score.home === hud.score.away && (
                <button onClick={props.onShootout} className="font-display cut-both bg-[#ff4d6a] px-5 py-2.5 text-lg font-bold uppercase text-white hover:brightness-110">
                  Adu penalti
                </button>
              )}
              {props.moments > 0 && (
                <button onClick={props.onMoments} className="font-display px-2 py-2.5 text-lg font-semibold uppercase text-[#3fe8ff] hover:brightness-110">
                  Kartu momen ({props.moments})
                </button>
              )}
              {props.onPress && (
                <button onClick={props.onPress} className="font-display px-2 py-2.5 text-lg font-semibold uppercase text-signal hover:brightness-110">
                  Konferensi pers
                </button>
              )}
              <ShareButton text={`${info.home.name} ${hud.score.home}-${hud.score.away} ${info.away.name}${star ? `. Pemain terbaik: ${star.name}` : ""}. Coba latih timmu sendiri di Pelatih AI:`} />
              {props.onRematch ? (
                <>
                  <button onClick={props.onExit} className="font-display px-5 py-2.5 text-lg font-semibold uppercase text-muted hover:text-paper">
                    Kembali ke menu
                  </button>
                  <button onClick={props.onRematch} className="font-display cut-both bg-signal px-8 py-2.5 text-lg font-bold uppercase text-ink">
                    Main lagi
                  </button>
                </>
              ) : (
                <button onClick={props.onExit} className="font-display cut-both bg-signal px-8 py-2.5 text-lg font-bold uppercase text-ink">
                  Lihat klasemen
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

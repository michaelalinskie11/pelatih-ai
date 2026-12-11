"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { levelOf, OPPONENT_STYLES, TACTIC_INFO } from "@/coach/tactics";
import { DISPLAY_MINUTES, MATCH_DURATION } from "@/sim/constants";
import type { TeamId } from "@/sim/types";
import CoachPanel, { type CoachMessage } from "./coach/CoachPanel";
import Hud from "./match/Hud";
import MatchScene, { type Controls, type HudData } from "./match/MatchScene";
import { SimView } from "./match/simView";
import { TEAMS } from "./match/teams";

const minuteOf = (t: number) => Math.min(DISPLAY_MINUTES, Math.floor((t / MATCH_DURATION) * DISPLAY_MINUTES));

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Permintaan gagal.");
  return data as T;
}

interface InstructionLog {
  minute: number;
  text: string;
  changes: string;
}

export default function MatchApp() {
  const [seed, setSeed] = useState(1);
  const [opponentId, setOpponentId] = useState(OPPONENT_STYLES[0].id);
  const [controls, setControls] = useState<Controls>({ paused: false, speed: 1, camera: "tv" });
  const [hud, setHud] = useState<HudData | null>(null);
  const [showStats, setShowStats] = useState(true);

  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [commentary, setCommentary] = useState<{ text: string; team: TeamId } | null>(null);
  const [analysis, setAnalysis] = useState<{ text: string; source: "ai" | "kode" } | null>(null);

  // Satu simulasi per laga. Rajawali memakai gaya lawan yang dipilih.
  const view = useMemo(() => {
    const style = OPPONENT_STYLES.find((s) => s.id === opponentId) ?? OPPONENT_STYLES[0];
    return new SimView(seed * 7919, { away: style.tactics });
  }, [seed, opponentId]);

  const controlsRef = useRef(controls);
  useEffect(() => {
    controlsRef.current = controls;
  }, [controls]);

  // Catatan per laga (tidak perlu memicu render ulang).
  const matchLog = useRef({ instructions: [] as InstructionLog[], goalsCommented: 0, analysisRequested: false, msgId: 0 });

  // Spasi = jeda/main (kecuali saat sedang mengetik).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) return;
      if (e.code === "Space") {
        e.preventDefault();
        setControls((c) => ({ ...c, paused: !c.paused }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onHud = useCallback((d: HudData) => setHud(d), []);

  function resetMatch() {
    setHud(null);
    setMessages([]);
    setCoachError(null);
    setCommentary(null);
    setAnalysis(null);
    matchLog.current = { instructions: [], goalsCommented: 0, analysisRequested: false, msgId: 0 };
    setControls((c) => ({ ...c, paused: false }));
  }

  const newMatch = () => {
    resetMatch();
    setSeed((s) => s + 1);
  };

  const changeOpponent = (id: string) => {
    resetMatch();
    setOpponentId(id);
  };

  // ---------------- Asisten Pelatih ----------------
  async function sendInstruction(text: string): Promise<boolean> {
    const log = matchLog.current;
    const s = view.state;
    const minute = minuteOf(s.t);
    setCoachError(null);
    setCoachLoading(true);
    setMessages((m) => [...m, { id: ++log.msgId, from: "pelatih", text }]);
    try {
      const result = await postJson<{
        tactics: typeof s.tactics.home;
        changes: NonNullable<CoachMessage["changes"]>;
        reply: string;
      }>("/api/coach", {
        instruction: text,
        current: s.tactics.home,
        opponentId,
        minute,
        score: { us: s.stats.home.goals, them: s.stats.away.goals },
      });
      // Taktik langsung berlaku di tengah pertandingan.
      view.setTactics("home", result.tactics);
      setMessages((m) => [...m, { id: ++log.msgId, from: "asisten", text: result.reply, changes: result.changes }]);
      log.instructions.push({
        minute,
        text,
        changes: result.changes.map((c) => `${TACTIC_INFO[c.key].label} ${levelOf(c.from)} → ${levelOf(c.to)}`).join(", "),
      });
      return true;
    } catch (err) {
      setMessages((m) => m.slice(0, -1));
      setCoachError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setCoachLoading(false);
    }
  }

  // ---------------- Komentator gol ----------------
  useEffect(() => {
    if (!hud) return;
    const log = matchLog.current;
    if (hud.goals.length <= log.goalsCommented) return;
    const goal = hud.goals[hud.goals.length - 1];
    log.goalsCommented = hud.goals.length;

    const scorer = TEAMS[goal.team];
    const conceding = TEAMS[goal.team === "home" ? "away" : "home"];
    const number = Number(goal.player.split("-")[1]) || 0;
    const scoreText = `${TEAMS.home.name} ${hud.score.home} - ${hud.score.away} ${TEAMS.away.name}`;
    postJson<{ text: string }>("/api/commentary", {
      kind: "goal",
      scorerTeam: scorer.name,
      concedingTeam: conceding.name,
      scorerNumber: number,
      ownGoal: goal.other === "own-goal",
      minute: minuteOf(goal.t),
      score: scoreText,
    })
      .then((r) => setCommentary({ text: r.text, team: goal.team }))
      .catch(() => setCommentary({ text: `GOOOL! ${scorer.name} mencetak gol! ${scoreText}`, team: goal.team }));
  }, [hud]);

  // Komentar hilang sendiri setelah beberapa detik.
  useEffect(() => {
    if (!commentary) return;
    const timer = setTimeout(() => setCommentary(null), 9000);
    return () => clearTimeout(timer);
  }, [commentary]);

  // ---------------- Analisis akhir laga ----------------
  useEffect(() => {
    if (!hud || hud.phase !== "fulltime" || matchLog.current.analysisRequested) return;
    matchLog.current.analysisRequested = true;
    const total = hud.stats.home.possession + hud.stats.away.possession || 1;
    const summary = (team: TeamId) => ({
      name: TEAMS[team].name,
      ...hud.stats[team],
      possessionPct: Math.round((hud.stats[team].possession / total) * 100),
      staminaPct: Math.round(hud.stamina[team] * 100),
    });
    postJson<{ text: string; source: "ai" | "kode" }>("/api/commentary", {
      kind: "fulltime",
      opponentId,
      us: summary("home"),
      them: summary("away"),
      instructions: matchLog.current.instructions,
    })
      .then((r) => setAnalysis({ text: r.text, source: r.source }))
      .catch(() => setAnalysis({ text: "Analisis tidak tersedia (asisten AI sedang tidak bisa dihubungi).", source: "kode" }));
  }, [hud, opponentId]);

  return (
    <main className="fixed inset-0 overflow-hidden bg-slate-950 font-sans">
      <div className="absolute inset-0">
        <MatchScene key={`${seed}-${opponentId}`} view={view} controlsRef={controlsRef} onHud={onHud} />
      </div>
      <Hud
        hud={hud}
        controls={controls}
        setControls={setControls}
        onNewMatch={newMatch}
        showStats={showStats}
        setShowStats={setShowStats}
        opponentId={opponentId}
        onOpponentChange={changeOpponent}
        commentary={commentary}
        analysis={analysis}
      />
      {hud && hud.phase !== "fulltime" && (
        <aside className="absolute bottom-24 right-4 top-4 w-[min(360px,calc(100vw-2rem))]">
          <CoachPanel
            tactics={hud.tactics.home}
            messages={messages}
            loading={coachLoading}
            error={coachError}
            disabled={hud.phase !== "play" && hud.phase !== "goal"}
            onSend={sendInstruction}
          />
        </aside>
      )}
    </main>
  );
}

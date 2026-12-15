"use client";

// Konferensi pers setelah laga: dinding sponsor, kilatan kamera, wartawan bertanya, pelatih menjawab.

import { useEffect, useMemo, useState } from "react";
import { crestUrl } from "@/game/crests";
import {
  type PressFacts,
  pressHeadline,
  pressQuestions,
  type Tone,
} from "@/coach/press";
import ShareButton from "./ShareButton";

const POSE: Record<Tone, string> = {
  "rendah hati": "tenang",
  "percaya diri": "kepal",
  bercanda: "tunjuk",
  bebas: "marah",
};
const TONE_LABEL: Record<Exclude<Tone, "bebas">, string> = {
  "rendah hati": "Rendah hati",
  "percaya diri": "Percaya diri",
  bercanda: "Bercanda",
};

export interface PressResult {
  headline: string;
  quote: string;
  tone: Tone;
}

export default function PressConference({
  facts,
  teams,
  accent,
  onFlash,
  onDone,
}: {
  facts: PressFacts;
  teams: [string, string];
  accent: string;
  onFlash: () => void;
  onDone: (r: PressResult | null) => void;
}) {
  const questions = useMemo(() => pressQuestions(facts), [facts]);
  const [step, setStep] = useState(0);
  const [said, setSaid] = useState<{ text: string; tone: Tone }[]>([]);
  const [own, setOwn] = useState("");
  // Kilatan baru setiap pertanyaan dan setiap jawaban.
  const flash = step * 7 + said.length + 1;
  const q = questions[step];
  const done = step >= questions.length;
  const last = said.at(-1);

  // Kilatan kamera setiap pertanyaan baru dan setiap jawaban.
  useEffect(() => {
    onFlash();
  }, [step, said.length, onFlash]);

  const answer = (text: string, tone: Tone) => {
    if (!text.trim()) return;
    setSaid((s) => [...s, { text: text.trim(), tone }]);
    setOwn("");
    setTimeout(() => setStep((s) => s + 1), 1400);
  };
  const best = said.find((s) => s.tone === "bebas") ?? said[0];
  const headline = done
    ? pressHeadline(
        facts,
        said.map((s) => s.tone),
      )
    : "";

  return (
    <div className="absolute inset-0 z-20 overflow-hidden bg-[#0a0d16]">
      {/* Dinding sponsor: lambang kedua klub dan nama liga bergantian (gambar latar, bukan <img>). */}
      <div className="absolute inset-0 grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] content-start gap-x-8 gap-y-5 p-6 opacity-[0.22] [mask-image:radial-gradient(ellipse_at_50%_40%,#000_35%,transparent_80%)]" aria-hidden>
        {Array.from({ length: 54 }, (_, i) =>
          i % 3 === 2 ? (
            <div key={i} className="font-display grid h-20 place-items-center text-center text-lg font-extrabold uppercase leading-none">
              Liga Jajanan
            </div>
          ) : (
            <div key={i} className="h-20 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url("${crestUrl(teams[(i + Math.floor(i / 7)) % 2])}")` }} />
          ),
        )}
      </div>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_100%,transparent_20%,#0a0d16_75%)]" />
      <div
        key={flash}
        className="press-flash pointer-events-none absolute inset-0 bg-white"
        style={{
          left: `${(flash * 37) % 70}%`,
          top: `${(flash * 23) % 40}%`,
          right: "auto",
          bottom: "auto",
          width: "40%",
          height: "50%",
        }}
      />

      {/* Pelatih di podium */}
      <div className="absolute bottom-0 left-1/2 flex h-[62%] -translate-x-1/2 flex-col items-center">
        {/* Gambar latar, bukan <img>: komit React tidak menunggu gambar termuat. */}
        <div
          key={last?.tone ?? "awal"}
          className="animate-bubble h-full w-[min(70vw,520px)] bg-contain bg-bottom bg-no-repeat"
          style={{
            backgroundImage: `url(/komik/${POSE[last?.tone ?? "rendah hati"]}.webp)`,
          }}
        />
        <div
          className="absolute bottom-0 h-[30%] w-[min(520px,90vw)] border-t-4 bg-[#121826] shadow-[0_-10px_30px_rgba(0,0,0,0.6)]"
          style={{ borderColor: accent }}
        >
          <div className="font-display mt-3 text-center text-sm font-bold uppercase tracking-[0.3em] text-muted">
            Pelatih {facts.us.name}
          </div>
          <div className="absolute -top-16 left-[46%] h-16 w-1.5 rotate-[-8deg] bg-[#2a3142]" />
          <div className="absolute -top-20 left-[45%] h-6 w-4 rounded-full bg-[#1b2030]" />
        </div>
      </div>

      <div className="relative flex h-full flex-col p-3 md:p-6">
        <div className="flex items-center justify-between">
          <div className="font-display bg-signal px-3 py-1 text-sm font-bold uppercase tracking-[0.25em] text-ink">
            Konferensi pers
          </div>
          <button
            onClick={() =>
              onDone(
                done && best
                  ? { headline, quote: best.text, tone: best.tone }
                  : null,
              )
            }
            className="font-display px-3 py-1 text-sm font-semibold uppercase text-muted hover:text-paper"
          >
            {done ? "Tutup" : "Lewati"}
          </button>
        </div>

        {!done && q && (
          <div key={step} className="mt-4 max-w-xl">
            <div
              className="bubble bubble-left animate-bubble"
              style={{ transformOrigin: "left bottom" }}
            >
              <div className="font-display text-xs font-bold uppercase tracking-wider text-[#6d6757]">
                {q.reporter} · {q.outlet} · Pertanyaan {step + 1}/
                {questions.length}
              </div>
              <div className="mt-1 text-lg font-semibold leading-snug">
                {q.text}
              </div>
            </div>
          </div>
        )}

        {last && !done && (
          <div key={said.length} className="mt-4 ml-auto max-w-md">
            <div
              className="bubble bubble-right animate-bubble"
              style={{ background: "#ffe45c", transformOrigin: "right bottom" }}
            >
              <span className="font-comic text-xl leading-tight">
                {last.text}
              </span>
            </div>
          </div>
        )}

        {!done && q && said.length === step && (
          <div className="mt-auto grid gap-2 pb-[max(1rem,2vh)] md:max-w-xl">
            {q.answers.map((a) => (
              <button
                key={a.tone}
                onClick={() => answer(a.text, a.tone)}
                className="glass group px-4 py-2.5 text-left transition hover:bg-white/15"
              >
                <span className="font-display text-sm font-bold uppercase tracking-wide text-signal">
                  {TONE_LABEL[a.tone]}
                </span>
                <span className="mt-0.5 block text-sm leading-snug text-paper/85">
                  {a.text}
                </span>
              </button>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                answer(own, "bebas");
              }}
              className="flex gap-2"
            >
              <input
                value={own}
                onChange={(e) => setOwn(e.target.value)}
                maxLength={140}
                placeholder="Atau jawab dengan kata-katamu sendiri..."
                className="min-w-0 flex-1 border border-line bg-ink/90 px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-signal"
              />
              <button
                disabled={!own.trim()}
                className="font-display bg-signal px-4 text-sm font-bold uppercase text-ink disabled:opacity-40"
              >
                Jawab
              </button>
            </form>
          </div>
        )}

        {done && best && (
          <div
            className="animate-bubble m-auto w-[min(560px,94vw)] bg-[#efe9da] px-6 py-5 text-[#1c1a16] shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
            style={{ transformOrigin: "center" }}
          >
            <div className="flex items-baseline justify-between border-b-2 border-[#1c1a16] pb-1.5">
              <span className="font-display text-xl font-extrabold uppercase">
                Harian Jajanan
              </span>
              <span className="text-sm">Edisi besok pagi</span>
            </div>
            <h3 className="font-display mt-3 text-4xl font-extrabold uppercase leading-[1.02]">
              {headline}
            </h3>
            <blockquote
              className="mt-3 border-l-4 pl-3 text-lg italic leading-snug"
              style={{ borderColor: accent }}
            >
              &ldquo;{best.text}&rdquo;
            </blockquote>
            <p className="mt-2 text-sm text-[#6d6757]">
              Usai laga {facts.us.name} {facts.score.us}-{facts.score.them}{" "}
              {facts.them.name}.
            </p>
            <div className="mt-3 flex items-center justify-between">
              <ShareButton
                text={`${headline}. "${best.text}" (${facts.us.name} ${facts.score.us}-${facts.score.them} ${facts.them.name}). Coba jadi pelatih di Pelatih AI:`}
              />
              <button
                onClick={() =>
                  onDone({ headline, quote: best.text, tone: best.tone })
                }
                className="font-display cut-both bg-[#1c1a16] px-6 py-2 font-bold uppercase text-[#efe9da]"
              >
                Selesai
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

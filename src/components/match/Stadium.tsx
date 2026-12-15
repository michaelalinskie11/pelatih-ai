"use client";

// Arena: papan LED di tepi lapangan (bola memantul di sini), tribun dua tingkat, atap cincin
// berlampu, layar raksasa, dan sorot cahaya. Bentuk dasarnya ada di arena.ts.

import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, BackSide, CanvasTexture, Color, DoubleSide, type Group, type InstancedMesh, MeshBasicMaterial, Object3D, RepeatWrapping, SRGBColorSpace } from "three";
import { crestUrl } from "@/game/crests";
import type { StadiumPreset } from "@/game/setup";
import { teamById } from "@/game/teams";
import type { Quality } from "@/lib/device";
import { GOAL_HALF, HALF_LENGTH, HALF_WIDTH } from "@/sim/constants";
import type { MatchState } from "@/sim/types";
import { along, awayFromCamera, bandGeometry, everywhere, ringGeometry, type Tier, tierGeometry, tierSeats, type Where } from "./arena";
import { Celebration, type Cheer, type FanColors, Flags, type Seat } from "./Crowd";
import Fans from "./Fans";
import type { SimView } from "./simView";

const FONT = "'Barlow Condensed', 'Arial Narrow', sans-serif";
const BOARD_H = 0.9;
const BOARD_GAP = 0.15;
/** Panjang satu putaran iklan (meter); tekstur 2048 x 64 untuk tinggi 0,9 m. */
const AD_LENGTH = 28.8;

function canvasTexture(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return { c, g: c.getContext("2d")!, t };
}

function adTexture() {
  const { g, t } = canvasTexture(2048, 64);
  const ads: [string, string, string][] = [
    ["PELATIH AI", "#ffd21f", "#0b0f19"],
    ["LIGA JAJANAN", "#ffffff", "#c22a2f"],
    ["KUAH+  HANGAT SAMPAI BABAK DUA", "#0b0f19", "#ff8a2a"],
    ["GULA CAIR", "#ffffff", "#1c8a4d"],
    ["LEVEL 10  BERANI?", "#ffef5a", "#8a1020"],
    ["KALENG.ID", "#0b0f19", "#e9c03b"],
  ];
  const draw = () => {
    g.font = `800 46px ${FONT}`;
    const widths = ads.map(([text]) => g.measureText(text).width + 90);
    const k = 2048 / widths.reduce((a, b) => a + b, 0);
    let x = 0;
    ads.forEach(([text, fg, bg], i) => {
      const w = widths[i] * k;
      g.fillStyle = bg;
      g.fillRect(x, 0, w + 1, 64);
      g.fillStyle = fg;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, x + w / 2, 35);
      x += w;
    });
    t.needsUpdate = true;
  };
  draw();
  document.fonts?.ready.then(draw);
  t.wrapS = RepeatWrapping;
  return t;
}

/** Papan saat gol: warna tim pencetak gol. */
function goalTexture(name: string, bg: string) {
  const { g, t } = canvasTexture(2048, 64);
  g.fillStyle = bg;
  g.fillRect(0, 0, 2048, 64);
  const [r, gr, b] = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
  g.fillStyle = r * 0.299 + gr * 0.587 + b * 0.114 > 150 ? "#0b0f19" : "#ffffff";
  g.font = `800 50px ${FONT}`;
  g.textBaseline = "middle";
  for (let x = 20; x < 2048; x += 1024) g.fillText(`GOOOOL!!!   ${name.toUpperCase()}`, x, 35, 960);
  t.wrapS = RepeatWrapping;
  return t;
}

const LED = 1.5;
/** Setengah lebar celah terowongan pemain di papan seberang. */
const TUNNEL_HALF = 1.25;

/** Terowongan pemain di bawah tribun seberang, dengan bingkai LED. */
function Tunnel({ neon }: { neon: [string, string] }) {
  const z = -(HALF_WIDTH + 2.15);
  const frame = (x: number, y: number, w: number, h: number, c: string) => (
    <mesh position={[x, y, z + 1.02]}>
      <boxGeometry args={[w, h, 0.08]} />
      <meshBasicMaterial color={new Color(c).multiplyScalar(3)} toneMapped={false} />
    </mesh>
  );
  return (
    <group>
      <mesh position={[0, 1.5, z]}>
        <boxGeometry args={[3.2, 3, 2]} />
        <meshStandardMaterial color="#0d121c" metalness={0.5} roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.25, z + 1.005]}>
        <planeGeometry args={[2.4, 2.5]} />
        <meshBasicMaterial color="#020306" />
      </mesh>
      {frame(-1.25, 1.27, 0.1, 2.55, neon[0])}
      {frame(1.25, 1.27, 0.1, 2.55, neon[1])}
      {frame(0, 2.55, 2.6, 0.1, "#ffffff")}
    </group>
  );
}


/** Semua papan LED berbagi dua material: searah dan berlawanan arah. */
function Boards({ cheerRef, colors, teams, arena }: { cheerRef: RefObject<Cheer>; colors: FanColors; teams: [string?, string?]; arena: boolean }) {
  const [homeId, awayId] = teams;
  const [homeColor, awayColor] = [colors.home[0], colors.away[0]];
  const tex = useMemo(
    () => ({ ad: adTexture(), home: goalTexture(homeId ? teamById(homeId).name : "", homeColor), away: goalTexture(awayId ? teamById(awayId).name : "", awayColor) }),
    [homeId, awayId, homeColor, awayColor],
  );
  useEffect(() => () => Object.values(tex).forEach((t) => t.dispose()), [tex]);
  const ring = useMemo(() => bandGeometry(7.1, 5.35, 6.3, awayFromCamera, AD_LENGTH * 1.05), []);
  useEffect(() => () => ring.dispose(), [ring]);
  const mats = useRef<MeshBasicMaterial[]>([]);
  useFrame((_, dt) => {
    const c = cheerRef.current;
    const want = c.home > 0.3 && c.home >= c.away ? tex.home : c.away > 0.3 ? tex.away : tex.ad;
    for (const m of mats.current) if (m && m.map !== want) m.map = want;
    for (const t of Object.values(tex)) t.offset.x = (t.offset.x + dt * (t === tex.ad ? 0.018 : 0.09)) % 1;
  });
  const led = (i: number) => (
    <meshBasicMaterial
      ref={(m) => {
        if (m) mats.current[i] = m;
      }}
      map={tex.ad}
      color={[LED, LED, LED]}
      toneMapped={false}
      side={DoubleSide}
    />
  );
  const sideZ = HALF_WIDTH + BOARD_GAP;
  const endX = HALF_LENGTH + BOARD_GAP;
  const endLen = HALF_WIDTH - GOAL_HALF;
  const boards: [number, number, number, number][] = [
    // Papan seberang dibelah untuk terowongan pemain.
    ...([-1, 1] as const).map((k): [number, number, number, number] => [k * (TUNNEL_HALF + (HALF_LENGTH + 0.3 - TUNNEL_HALF) / 2), -sideZ, HALF_LENGTH + 0.3 - TUNNEL_HALF, 0]),
    [0, sideZ, HALF_LENGTH * 2 + 0.6, Math.PI],
    ...([1, -1] as const).flatMap((s) => ([1, -1] as const).map((h): [number, number, number, number] => [s * endX, h * (GOAL_HALF + endLen / 2), endLen, s === 1 ? -Math.PI / 2 : Math.PI / 2])),
  ];
  return (
    <group>
      {boards.map(([x, z, length, rotY], i) => (
        <group key={i} position={[x, BOARD_H / 2, z]} rotation={[0, rotY, 0]}>
          <mesh castShadow position={[0, 0, -0.05]}>
            <boxGeometry args={[length, BOARD_H, 0.1]} />
            <meshStandardMaterial color="#0c0f16" roughness={0.5} metalness={0.4} />
          </mesh>
          <mesh position={[0, 0.02, 0.01]}>
            <planeGeometry args={[length, BOARD_H - 0.08]} onUpdate={(g) => {
              // Panjang papan berbeda-beda: ulangan tekstur mengikuti panjang sebenarnya.
              if (g.userData.scaled) return;
              g.userData.scaled = true;
              const uv = g.getAttribute("uv");
              for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) * length) / AD_LENGTH);
            }} />
            {led(i)}
          </mesh>
        </group>
      ))}
      {arena && <mesh geometry={ring}>{led(boards.length)}</mesh>}
    </group>
  );
}

// ---------------------------------------------------------------------------

interface ScreenData {
  state: MatchState;
  time: number;
  party: boolean;
  side: 0 | 1;
  crests: HTMLImageElement[];
  teams: [string?, string?];
  colors: FanColors;
  neon: [string, string];
}

function drawScreen(screen: ReturnType<typeof canvasTexture>, d: ScreenData) {
  const { g, t } = screen;
  const { state: s, time, party, side, crests, teams, colors, neon } = d;
  const [w, h] = [1152, 448];
  const tint = side === 0 ? colors.home[0] : colors.away[0];
  g.globalAlpha = 1;
  g.fillStyle = party ? tint : "#060a14";
  g.fillRect(0, 0, w, h);
  // Latar bergerak: pita miring dengan warna kedua tim.
  for (let i = -2; i < 12; i++) {
    const x = i * 130 + ((time * (party ? 420 : 40)) % 130);
    g.globalAlpha = party ? 0.28 : 0.2;
    g.fillStyle = party ? (i % 2 ? "#ffffff" : "#000000") : x < w / 2 ? neon[0] : neon[1];
    g.beginPath();
    g.moveTo(x, h);
    g.lineTo(x + (party ? 60 : 6), h);
    g.lineTo(x + (party ? 60 : 6) + 160, 0);
    g.lineTo(x + 160, 0);
    g.fill();
  }
  g.globalAlpha = 1;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#ffffff";
  if (party) {
    const k = 1 + Math.sin(time * 10) * 0.06;
    g.save();
    g.translate(w / 2, h * 0.42);
    g.scale(k, k);
    g.font = `800 250px ${FONT}`;
    g.fillText("GOOOL!", 0, 0);
    g.restore();
    g.font = `700 70px ${FONT}`;
    g.fillText((teams[side] ? teamById(teams[side]!).name : "").toUpperCase(), w / 2, h * 0.83, w - 80);
  } else {
    crests.forEach((img, i) => img.complete && img.naturalWidth && g.drawImage(img, i ? w - 270 : 60, 60, 210, 236));
    g.font = `800 260px ${FONT}`;
    g.fillText(`${s.stats.home.goals}-${s.stats.away.goals}`, w / 2, 185);
    g.font = `700 64px ${FONT}`;
    g.fillStyle = neon[0];
    const sec = Math.floor(s.t);
    g.fillText(`${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`, w / 2, 372);
    g.fillStyle = "#c9d3e8";
    g.font = `700 50px ${FONT}`;
    teams.forEach((id, i) => id && g.fillText(teamById(id).short, i ? w - 165 : 165, 350));
  }
  // Garis piksel LED
  g.fillStyle = "rgba(0,0,0,0.16)";
  for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  t.needsUpdate = true;
}

/** Layar raksasa di tribun seberang: skor, waktu, dan pesta gol. */
function BigScreen({ viewRef, cheerRef, teams, colors, neon }: { viewRef: RefObject<SimView>; cheerRef: RefObject<Cheer>; teams: [string?, string?]; colors: FanColors; neon: [string, string] }) {
  const [homeId, awayId] = teams;
  const screen = useMemo(() => canvasTexture(1152, 448), []);
  const crests = useMemo(() => {
    if (typeof window === "undefined") return [];
    return [homeId, awayId].map((id) => {
      const img = new Image();
      if (id) img.src = crestUrl(id);
      return img;
    });
  }, [homeId, awayId]);
  useEffect(() => () => screen.t.dispose(), [screen]);
  const clock = useRef(1);
  useFrame(({ clock: time }, dt) => {
    clock.current += dt;
    const c = cheerRef.current;
    const party = Math.max(c.home, c.away) > 0.3;
    if (clock.current < (party ? 0.08 : 0.5)) return;
    clock.current = 0;
    drawScreen(screen, { state: viewRef.current.state, time: time.elapsedTime, party, side: c.home >= c.away ? 0 : 1, crests, teams: [homeId, awayId], colors, neon });
  });
  return (
    <group position={[0, 9.6, -(HALF_WIDTH + 12.2)]} rotation={[0.1, 0, 0]}>
      <mesh position={[0, 0, -0.2]}>
        <boxGeometry args={[16.4, 6.6, 0.3]} />
        <meshStandardMaterial color="#0a0d14" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh>
        <planeGeometry args={[16, 6.2]} />
        <meshBasicMaterial map={screen.t} color={[1.35, 1.35, 1.35]} toneMapped={false} />
      </mesh>
      {[-3.22, 3.22].map((y, i) => (
        <mesh key={y} position={[0, y, 0.02]}>
          <planeGeometry args={[16.4, 0.1]} />
          <meshBasicMaterial color={new Color(neon[i]).multiplyScalar(3)} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Sorot cahaya dari tepi atap: kerucut tipis yang meredup ke bawah. */
function Beams({ neon, cheerRef }: { neon: [string, string]; cheerRef: RefObject<Cheer> }) {
  const mesh = useRef<InstancedMesh>(null);
  const spots = useMemo(() => along(4.2, 7.5, awayFromCamera), []);
  const material = useMemo(() => {
    const m = new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, toneMapped: false, fog: false });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vFall;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvFall = position.y + 1.0;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vFall;").replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a *= vFall * vFall * 0.075;");
    };
    return m;
  }, []);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const c = cheerRef.current;
    const party = Math.max(c.home, c.away);
    const d = new Object3D();
    const col = new Color();
    spots.forEach((p, i) => {
      const t = clock.elapsedTime * (0.25 + party * 1.6) + i * 1.7;
      // Arah sorot menyapu pelan di atas lapangan, lebih liar saat pesta gol.
      const [tx, tz] = [p.x * 0.35 + Math.sin(t) * (4 + party * 9), p.z * 0.25 + Math.cos(t * 0.8) * (3 + party * 6)];
      d.position.set(p.x, 15.4, p.z);
      d.lookAt(tx, 0, tz);
      d.rotateX(-Math.PI / 2);
      d.scale.set(2.1, Math.hypot(tx - p.x, 15.4, tz - p.z), 2.1);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
      m.setColorAt(i, col.set(i % 3 === 0 ? neon[0] : i % 3 === 1 ? "#dfe9ff" : neon[1]).multiplyScalar(0.8 + party * 1.5));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, material, spots.length]} frustumCulled={false}>
      {/* Puncak di titik asal, melebar ke -y sejauh 1 satuan. */}
      <cylinderGeometry args={[0.06, 1, 1, 20, 1, true]} onUpdate={(g) => {
        if (g.userData.moved) return;
        g.userData.moved = true;
        g.translate(0, -0.5, 0);
      }} />
    </instancedMesh>
  );
}

function Roof({ neon, where = awayFromCamera }: { neon: [string, string]; where?: Where }) {
  const parts = useMemo(
    () => ({
      shell: ringGeometry(3.2, 15.6, 20, 19.5, where),
      lip: bandGeometry(3.2, 15.2, 16.1, where),
      lampA: ringGeometry(3.6, 15.5, 4.1, 15.62, where),
      lampB: ringGeometry(8.2, 16.6, 8.45, 16.66, where),
      lampC: ringGeometry(13, 17.7, 13.2, 17.75, where),
      edge: bandGeometry(3.18, 15.18, 15.3, where),
      back: bandGeometry(19.5, 0, 19.5, where),
    }),
    [where],
  );
  useEffect(() => () => Object.values(parts).forEach((g) => g.dispose()), [parts]);
  const ribs = useMemo(() => along(11, 5.2, where), [where]);
  const glow = (c: string, k: number) => <meshBasicMaterial color={new Color(c).multiplyScalar(k)} side={DoubleSide} toneMapped={false} fog={false} />;
  return (
    <group>
      <mesh geometry={parts.shell}>
        <meshStandardMaterial color="#090d16" roughness={1} envMapIntensity={0.15} side={DoubleSide} />
      </mesh>
      <mesh geometry={parts.lip}>
        <meshStandardMaterial color="#1b2230" metalness={0.7} roughness={0.35} side={DoubleSide} />
      </mesh>
      <mesh geometry={parts.back}>
        <meshStandardMaterial color="#0a0e17" roughness={0.9} side={DoubleSide} />
      </mesh>
      <mesh geometry={parts.lampA}>{glow("#f4f8ff", 5)}</mesh>
      <mesh geometry={parts.lampB}>{glow(neon[0], 2.4)}</mesh>
      <mesh geometry={parts.lampC}>{glow(neon[1], 2)}</mesh>
      <mesh geometry={parts.edge}>{glow(neon[0], 3)}</mesh>
      {ribs.map((r, i) => (
        <mesh key={i} position={[r.x, 16.9, r.z]} rotation={[0, Math.atan2(r.nx, r.nz), 0]}>
          <boxGeometry args={[0.18, 0.35, 16]} />
          <meshStandardMaterial color="#232c3d" metalness={0.7} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

const cameraSide: Where = (k) => k.z > 6;
const CAMERA_TIERS: Tier[] = [
  { d: 4.25, y: 3.15, rows: 4, depth: 0.85, rise: 0.5, where: cameraSide, far: true },
  { d: 8, y: 6.6, rows: 10, depth: 0.85, rise: 0.62, where: cameraSide, far: true },
];

/** Tribun tempat kamera TV berada: hanya digambar saat kamera melihat dari sisi seberang. */
function CameraStand({ preset, colors, cheerRef, quality }: { preset: StadiumPreset; colors: FanColors; cheerRef: RefObject<Cheer>; quality: Quality }) {
  const group = useRef<Group>(null);
  const stands = useMemo(() => CAMERA_TIERS.map(tierGeometry), []);
  useEffect(() => () => stands.forEach((g) => g.dispose()), [stands]);
  const seats = useMemo(() => CAMERA_TIERS.flatMap((t, i) => tierSeats(t, preset.crowd * [0.42, 0.8, 1][quality], 200 + i * 31)), [preset.crowd, quality]);
  useFrame(({ camera }) => {
    if (group.current) group.current.visible = camera.position.z < 13 && camera.position.y < 14;
  });
  return (
    <group ref={group} visible={false}>
      {stands.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color="#1a2233" roughness={0.9} side={DoubleSide} />
        </mesh>
      ))}
      <Roof neon={preset.neon} where={cameraSide} />
      <Fans seats={seats} colors={colors} cheerRef={cheerRef} brightness={preset.crowdLight} light />
    </group>
  );
}

const ARENA_TIERS: Tier[] = [
  { d: 0, y: 0.75, rows: 5, depth: 0.85, rise: 0.48, where: everywhere },
  { d: 4.25, y: 3.15, rows: 4, depth: 0.85, rise: 0.5, where: awayFromCamera },
  { d: 8, y: 6.6, rows: 10, depth: 0.85, rise: 0.62, where: awayFromCamera, far: true },
];
const VILLAGE_TIERS: Tier[] = [{ d: 0, y: 0.3, rows: 3, depth: 1, rise: 0.42, where: everywhere }];

/** Langit bergradasi; di lapangan kampung ada matahari terbenam. */
function Sky({ preset }: { preset: StadiumPreset }) {
  const tex = useMemo(() => {
    const { g, t } = canvasTexture(1024, 512);
    const grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, preset.sky);
    grad.addColorStop(0.5, preset.horizon);
    grad.addColorStop(1, preset.shape === "kampung" ? "#a8653f" : preset.sky);
    g.fillStyle = grad;
    g.fillRect(0, 0, 1024, 512);
    if (preset.shape === "kampung") {
      const sun = g.createRadialGradient(256, 240, 4, 256, 240, 150);
      sun.addColorStop(0, "#fff3c9");
      sun.addColorStop(0.12, "rgba(255,214,130,0.9)");
      sun.addColorStop(1, "rgba(255,150,70,0)");
      g.fillStyle = sun;
      g.fillRect(0, 0, 1024, 512);
    } else {
      for (let i = 0; i < 420; i++) {
        g.fillStyle = `rgba(255,255,255,${0.15 + ((i * 37) % 60) / 100})`;
        g.fillRect((i * 733) % 1024, (i * 197) % 220, 1, 1);
      }
    }
    return t;
  }, [preset]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh>
      <sphereGeometry args={[150, 32, 20]} />
      <meshBasicMaterial map={tex} side={BackSide} fog={false} depthWrite={false} />
    </mesh>
  );
}

function villageTexture() {
  const { g, t } = canvasTexture(4096, 512);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [tone, scale, base] of [["#5d3b46", 0.75, 0], ["#2a1d2a", 1, 30]] as const) {
    g.fillStyle = tone;
    g.strokeStyle = tone;
    g.fillRect(0, 470 - base * 0.3, 4096, 60);
    for (let x = 0; x < 4096; x += 60 + rnd() * 110) {
      const kind = rnd();
      if (kind < 0.36) {
        // Rumah beratap genting, jendela menyala
        const [w, h] = [130 * scale + rnd() * 90, 90 * scale + rnd() * 40];
        g.fillStyle = tone;
        g.fillRect(x, 500 - h, w, h);
        g.beginPath();
        g.moveTo(x - 18, 500 - h);
        g.lineTo(x + w * 0.28, 500 - h - 52 * scale);
        g.lineTo(x + w * 0.72, 500 - h - 52 * scale);
        g.lineTo(x + w + 18, 500 - h);
        g.fill();
        if (scale === 1)
          for (let k = 0.18; k < 0.85; k += 0.3) {
            g.fillStyle = rnd() < 0.7 ? "#ffcf7a" : "#4a3038";
            g.fillRect(x + w * k, 500 - h * 0.72, 18, 24);
          }
      } else if (kind < 0.7) {
        // Pohon rindang: gumpalan daun
        g.fillStyle = tone;
        const r = (46 + rnd() * 42) * scale;
        g.fillRect(x - 5, 500 - r * 2, 10, r * 2);
        for (let k = 0; k < 26; k++) {
          g.beginPath();
          g.arc(x + (rnd() - 0.5) * r * 2, 500 - r * 2 + (rnd() - 0.5) * r * 1.4, r * (0.18 + rnd() * 0.26), 0, Math.PI * 2);
          g.fill();
        }
      } else {
        // Pohon kelapa
        const h = (220 + rnd() * 120) * scale;
        const lean = (rnd() - 0.5) * 90;
        g.lineWidth = 9 * scale;
        g.beginPath();
        g.moveTo(x, 505);
        g.quadraticCurveTo(x + lean * 0.2, 500 - h * 0.6, x + lean, 500 - h);
        g.stroke();
        for (let k = 0; k < 11; k++) {
          const a = -Math.PI * 1.12 + (k / 10) * Math.PI * 1.24;
          const len = (74 + rnd() * 26) * scale;
          g.lineWidth = 7 * scale;
          g.beginPath();
          g.moveTo(x + lean, 500 - h);
          g.quadraticCurveTo(x + lean + Math.cos(a) * len * 0.6, 500 - h + Math.sin(a) * len * 0.75 - 12, x + lean + Math.cos(a) * len, 500 - h + Math.sin(a) * len * 0.5 + 24);
          g.stroke();
        }
      }
    }
  }
  t.wrapS = RepeatWrapping;
  return t;
}

/** Siluet kampung di balik tribun: rumah berlampu, pohon rindang, dan kelapa, membelakangi senja. */
function Village() {
  const tex = useMemo(() => villageTexture(), []);
  const geo = useMemo(() => bandGeometry(19, -0.3, 11.5, (k) => k.z < 12, 92), []);
  useEffect(
    () => () => {
      tex.dispose();
      geo.dispose();
    },
    [tex, geo],
  );
  return (
    <mesh geometry={geo}>
      <meshBasicMaterial map={tex} transparent alphaTest={0.3} side={DoubleSide} fog={false} />
    </mesh>
  );
}

/** Lampu bohlam yang digantung melintang di atas lapangan kampung. */
function StringLights({ color }: { color: string }) {
  const mesh = useRef<InstancedMesh>(null);
  const bulbs = useMemo(() => {
    const out: [number, number, number][] = [];
    for (let i = 0; i <= 64; i++) out.push([-23 + (i / 64) * 46, 6.2 - Math.sin(((i % 16) / 16) * Math.PI) * 0.9, -18.4]);
    for (const x of [-25.5, 25.5]) for (let i = 1; i <= 40; i++) out.push([x, 6.2 - Math.sin(((i % 20) / 20) * Math.PI) * 0.9, -18.4 + (i / 40) * 30]);
    return out;
  }, []);
  useEffect(() => {
    const d = new Object3D();
    bulbs.forEach((b, i) => {
      d.position.set(...b);
      d.updateMatrix();
      mesh.current?.setMatrixAt(i, d.matrix);
    });
    if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
  }, [bulbs]);
  return (
    <group>
      <instancedMesh ref={mesh} args={[undefined, undefined, bulbs.length]} frustumCulled={false}>
        <sphereGeometry args={[0.07, 8, 6]} />
        <meshBasicMaterial color={new Color(color).multiplyScalar(4)} toneMapped={false} />
      </instancedMesh>
      {[[-23, -18.4], [-11.5, -18.4], [0, -18.4], [11.5, -18.4], [23, -18.4], [-25.5, -3.4], [25.5, -3.4]].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, 3.1, z]}>
          <cylinderGeometry args={[0.05, 0.08, 6.2, 8]} />
          <meshStandardMaterial color="#4a3524" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

interface StadiumProps {
  cheerRef: RefObject<Cheer>;
  viewRef: RefObject<SimView>;
  preset: StadiumPreset;
  /** Warna & tim tuan rumah dan tamu (untuk atribut penonton dan papan). */
  colors: FanColors;
  crests: [string | undefined, string | undefined];
  /** Makin rendah, makin sedikit orang dan efek. */
  quality: Quality;
}

export default function Stadium({ cheerRef, viewRef, preset, colors, crests, quality }: StadiumProps) {
  const arena = preset.shape === "arena";
  const tiers = arena ? ARENA_TIERS : VILLAGE_TIERS;
  const stands = useMemo(() => tiers.map(tierGeometry), [tiers]);
  useEffect(() => () => stands.forEach((g) => g.dispose()), [stands]);
  const seats = useMemo<Seat[]>(() => tiers.flatMap((t, i) => tierSeats(t, preset.crowd * [0.42, 0.8, 1][quality], i * 31)), [tiers, preset.crowd, quality]);
  const near = useMemo(() => seats.filter((s) => !s.far), [seats]);
  const trims = useMemo(() => (arena ? { wall: bandGeometry(7, 5.15, 6.6, awayFromCamera), line: bandGeometry(-0.02, 0.62, 0.7, everywhere) } : null), [arena]);
  useEffect(() => () => void (trims && Object.values(trims).forEach((g) => g.dispose())), [trims]);
  return (
    <group>
      <Sky preset={preset} />
      <Boards cheerRef={cheerRef} colors={colors} teams={crests} arena={arena} />
      {stands.map((g, i) => (
        <mesh key={i} geometry={g} receiveShadow={!tiers[i].far}>
          <meshStandardMaterial color={arena ? "#1a2233" : "#7a5636"} roughness={0.9} side={DoubleSide} />
        </mesh>
      ))}
      {trims && (
        <>
          <mesh geometry={trims.wall}>
            <meshStandardMaterial color="#0c111c" metalness={0.5} roughness={0.5} side={DoubleSide} />
          </mesh>
          <mesh geometry={trims.line}>
            <meshBasicMaterial color={new Color(preset.neon[0]).multiplyScalar(2)} side={DoubleSide} toneMapped={false} />
          </mesh>
          <Roof neon={preset.neon} />
          <Tunnel neon={preset.neon} />
          <CameraStand preset={preset} colors={colors} cheerRef={cheerRef} quality={quality} />
          {quality > 0 && <Beams neon={preset.neon} cheerRef={cheerRef} />}
          <BigScreen viewRef={viewRef} cheerRef={cheerRef} teams={crests} colors={colors} neon={preset.neon} />
        </>
      )}
      {!arena && <StringLights color={preset.neon[0]} />}
      {!arena && <Village />}
      {!arena && <Tunnel neon={preset.neon} />}
      <Fans seats={seats} colors={colors} cheerRef={cheerRef} brightness={preset.crowdLight} light={quality < 2} />
      <Flags seats={near} colors={colors} teams={crests} cheerRef={cheerRef} />
      <Celebration seats={near} colors={colors} cheerRef={cheerRef} fireworks={preset.floor !== "kaca"} />
      {/* Lantai di luar lapangan */}
      <mesh position={[0, -0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[260, 260]} />
        <meshStandardMaterial color={arena ? "#0b0f18" : "#6b5230"} roughness={0.85} />
      </mesh>
    </group>
  );
}

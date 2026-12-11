"use client";

import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { CanvasTexture, Color, type InstancedMesh, Object3D, SRGBColorSpace } from "three";
import { GOAL_HALF, HALF_LENGTH, HALF_WIDTH } from "@/sim/constants";
import type { StadiumPreset } from "@/game/setup";
import { Block, Cyl } from "./parts";

// Stadion: pagar papan iklan (bola memantul di sini), tribun, penonton, lampu.

const BOARD_H = 0.9;
const BOARD_GAP = 0.15;

/** Tekstur papan iklan bergaya LED, digambar sekali di kanvas. */
function useBoardTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 64;
    const g = c.getContext("2d")!;
    const ads = [
      ["PELATIH AI", "#ffd23f", "#1d1d3a"],
      ["LIGA JAJANAN", "#1d1d3a", "#ffffff"],
      ["AYO OLAHRAGA", "#1d1d3a", "#7cf29a"],
      ["FUTSAL 5 LAWAN 5", "#ffffff", "#c9302c"],
    ];
    const w = c.width / ads.length;
    ads.forEach(([text, fg, bg], i) => {
      g.fillStyle = bg;
      g.fillRect(i * w, 0, w, c.height);
      g.fillStyle = fg;
      g.font = "bold 38px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, i * w + w / 2, c.height / 2 + 2);
    });
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    return tex;
  }, []);
}

function Board({ x, z, length, rotY }: { x: number; z: number; length: number; rotY: number }) {
  const tex = useBoardTexture();
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <group position={[x, BOARD_H / 2, z]} rotation={[0, rotY, 0]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[length, BOARD_H, 0.12]} />
        <meshStandardMaterial color="#1d1d3a" />
      </mesh>
      {/* Layar menghadap ke dalam lapangan */}
      <mesh position={[0, 0.05, 0.065]}>
        <planeGeometry args={[length - 0.1, BOARD_H - 0.2]} />
        <meshStandardMaterial map={tex} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={0.55} />
      </mesh>
    </group>
  );
}

function Boards() {
  const sideZ = HALF_WIDTH + BOARD_GAP;
  const endX = HALF_LENGTH + BOARD_GAP;
  const endLen = HALF_WIDTH - GOAL_HALF;
  return (
    <group>
      <Board x={0} z={-sideZ} length={HALF_LENGTH * 2 + 0.6} rotY={0} />
      <Board x={0} z={sideZ} length={HALF_LENGTH * 2 + 0.6} rotY={Math.PI} />
      {([1, -1] as const).map((side) =>
        ([1, -1] as const).map((half) => (
          <Board
            key={`${side}${half}`}
            x={side * endX}
            z={half * (GOAL_HALF + endLen / 2)}
            length={endLen}
            rotY={side === 1 ? -Math.PI / 2 : Math.PI / 2}
          />
        )),
      )}
    </group>
  );
}

// ---------------------------------------------------------------------------

interface Seat {
  x: number;
  y: number;
  z: number;
  /** Arah hadap penonton (menghadap lapangan). */
  rotY: number;
  phase: number;
}

const TIERS = 6;
const TIER_STEP_H = 0.7;
const TIER_STEP_D = 1.1;

/** Tribun bertingkat di satu sisi + daftar posisi kursi penontonnya. */
function standSeats(cx: number, cz: number, length: number, rotY: number): Seat[] {
  const seats: Seat[] = [];
  // Arah "ke belakang" tribun (menjauhi lapangan).
  const backX = Math.round(Math.sin(rotY + Math.PI));
  const backZ = Math.round(Math.cos(rotY + Math.PI));
  const alongX = Math.abs(backZ);
  const alongZ = Math.abs(backX);
  for (let tier = 0; tier < TIERS; tier++) {
    const count = Math.floor(length / 0.85);
    for (let i = 0; i < count; i++) {
      const along = -length / 2 + (i + 0.5) * (length / count);
      seats.push({
        x: cx + backX * tier * TIER_STEP_D + alongX * along,
        y: 0.9 + tier * TIER_STEP_H,
        z: cz + backZ * tier * TIER_STEP_D + alongZ * along,
        rotY,
        phase: (i * 1.7 + tier * 2.3) % (Math.PI * 2),
      });
    }
  }
  return seats;
}

function StandBlocks({
  cx,
  cz,
  length,
  rotY,
  roof,
  colors,
}: {
  cx: number;
  cz: number;
  length: number;
  rotY: number;
  roof: boolean;
  colors: [string, string];
}) {
  return (
    <group position={[cx, 0, cz]} rotation={[0, rotY + Math.PI, 0]}>
      {Array.from({ length: TIERS }, (_, tier) => (
        <Block
          key={tier}
          size={[length + 1, 0.55 + tier * TIER_STEP_H, TIER_STEP_D]}
          position={[0, (0.55 + tier * TIER_STEP_H) / 2, tier * TIER_STEP_D]}
          color={tier % 2 ? colors[0] : colors[1]}
        />
      ))}
      {/* Atap tribun (hanya di tribun seberang kamera agar tidak menghalangi pandangan) */}
      {roof && (
        <Block size={[length + 1.5, 0.25, TIERS * TIER_STEP_D + 1]} position={[0, 7.2, (TIERS * TIER_STEP_D) / 2]} color="#2f3344" />
      )}
    </group>
  );
}

const STANDS = [
  { cx: 0, cz: HALF_WIDTH + 2.2, length: HALF_LENGTH * 2 + 4, rotY: Math.PI, roof: false }, // tribun utama, tempat kamera TV
  { cx: 0, cz: -(HALF_WIDTH + 2.2), length: HALF_LENGTH * 2 + 4, rotY: 0, roof: true }, // tribun seberang
  { cx: HALF_LENGTH + 2.2, cz: 0, length: HALF_WIDTH * 2 + 2, rotY: -Math.PI / 2, roof: false },
  { cx: -(HALF_LENGTH + 2.2), cz: 0, length: HALF_WIDTH * 2 + 2, rotY: Math.PI / 2, roof: false },
];

/** Ribuan penonton dalam satu InstancedMesh: digambar sekaligus, tetap ringan. */
function Crowd({ hypeRef, density, teamColors }: { hypeRef: RefObject<number>; density: number; teamColors: [string, string] }) {
  const mesh = useRef<InstancedMesh>(null);
  // Kepadatan penonton: ambil sebagian kursi secara merata (pola tetap, tidak acak).
  const seats = useMemo(
    () => STANDS.flatMap((s) => standSeats(s.cx, s.cz, s.length, s.rotY)).filter((_, i) => ((i * 37) % 100) / 100 < density),
    [density],
  );
  const dummy = useMemo(() => new Object3D(), []);

  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const palette = [teamColors[0], teamColors[1], "#f2f2f2", "#ffd23f", "#2b2b2b"];
    const color = new Color();
    seats.forEach((seat, i) => {
      // Penonton di sisi kiri lebih banyak mendukung tim tuan rumah, sisi kanan tim tamu.
      const fan = seat.x < -2 ? 0 : seat.x > 2 ? 1 : Math.floor(seat.phase) % 2;
      const pick = (i * 7) % 10 < 6 ? fan : 2 + ((i * 3) % 3);
      color.set(palette[pick]);
      m.setColorAt(i, color);
    });
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [seats, teamColors]);

  useFrame(({ clock }, dt) => {
    const m = mesh.current;
    if (!m) return;
    // Kegembiraan penonton meluruh perlahan setelah gol.
    hypeRef.current = Math.max(0, hypeRef.current - dt * 0.25);
    const hype = hypeRef.current;
    const t = clock.elapsedTime;
    seats.forEach((seat, i) => {
      const jump = Math.max(0, Math.sin(t * (6 + hype * 6) + seat.phase)) * (0.04 + hype * 0.45);
      dummy.position.set(seat.x, seat.y + jump, seat.z);
      dummy.rotation.set(0, seat.rotY, 0);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, seats.length]} castShadow>
      <boxGeometry args={[0.45, 0.7, 0.35]} />
      <meshStandardMaterial roughness={0.9} />
    </instancedMesh>
  );
}

function FloodlightTower({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <Cyl top={0.18} bottom={0.3} height={14} position={[0, 7, 0]} color="#7d8295" />
      <group position={[0, 14.4, 0]} rotation={[0, Math.atan2(-x, -z), 0]}>
        <Block size={[2.6, 1.6, 0.3]} color="#2f3344" />
        <Block size={[2.3, 1.3, 0.05]} position={[0, 0, 0.18]} color="#fffbe6" emissive="#fff3c4" emissiveIntensity={2.2} />
      </group>
    </group>
  );
}

/** Atap & dinding arena tertutup, dengan deretan lampu di plafon. */
function IndoorShell() {
  const w = HALF_LENGTH * 2 + 20;
  const d = HALF_WIDTH * 2 + 20;
  return (
    <group>
      <Block size={[w, 0.4, d]} position={[0, 15, 0]} color="#22252c" castShadow={false} />
      {/* Dinding hanya di sisi seberang; sisi kamera TV (+z) dibiarkan terbuka agar tidak menghalangi. */}
      <Block size={[w, 15, 0.4]} position={[0, 7.5, -d / 2]} color="#2a2e36" castShadow={false} />
      {[-1, 1].map((s) => (
        <Block key={`x${s}`} size={[0.4, 15, d]} position={[(s * w) / 2, 7.5, 0]} color="#2a2e36" castShadow={false} />
      ))}
      {[-12, -4, 4, 12].map((x) =>
        [-6, 6].map((z) => (
          <Block key={`${x}${z}`} size={[5, 0.15, 0.8]} position={[x, 14.7, z]} color="#ffffff" emissive="#ffffff" emissiveIntensity={2} castShadow={false} />
        )),
      )}
    </group>
  );
}

interface StadiumProps {
  hypeRef: RefObject<number>;
  preset: StadiumPreset;
  /** Warna jersey tuan rumah & tamu (untuk atribut penonton). */
  teamColors?: [string, string];
}

export default function Stadium({ hypeRef, preset, teamColors = ["#e63946", "#2f6fdf"] }: StadiumProps) {
  const cornerX = HALF_LENGTH + 8;
  const cornerZ = HALF_WIDTH + 8;
  return (
    <group>
      <Boards />
      {STANDS.map((s, i) => (
        <StandBlocks key={i} {...s} roof={s.roof && !preset.indoor} colors={preset.standColor} />
      ))}
      {/* key: jumlah kursi berbeda per stadion, InstancedMesh perlu dibuat ulang */}
      <Crowd key={preset.id} hypeRef={hypeRef} density={preset.crowd} teamColors={teamColors} />
      {preset.floodlights &&
        [
          [cornerX, cornerZ],
          [-cornerX, cornerZ],
          [cornerX, -cornerZ],
          [-cornerX, -cornerZ],
        ].map(([x, z]) => <FloodlightTower key={`${x}${z}`} x={x} z={z} />)}
      {preset.indoor && <IndoorShell />}
      {/* Tanah di luar stadion */}
      <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#1f2a24" />
      </mesh>
    </group>
  );
}

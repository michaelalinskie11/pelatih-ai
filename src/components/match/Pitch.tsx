"use client";

import { BOX_DEPTH, BOX_HALF_WIDTH, FIELD_LENGTH, FIELD_WIDTH, GOAL_HALF, HALF_LENGTH, HALF_WIDTH } from "@/sim/constants";
import { Block, Cyl } from "./parts";

// Koordinat: simulasi (x, y) = dunia 3D (x, z). Lapangan di bidang y = 0.

const LINE = "#f4f7f2";
const LINE_W = 0.12;
const STRIPES = 10;

function Line({ x, z, w, d }: { x: number; z: number; w: number; d: number }) {
  return <Block size={[w, 0.02, d]} position={[x, 0.021, z]} color={LINE} castShadow={false} />;
}

function Goal({ side }: { side: 1 | -1 }) {
  const x = side * HALF_LENGTH;
  const depth = 1.2;
  const h = 2;
  const net = "#e8eef0";
  return (
    <group position={[x, 0, 0]}>
      {/* Tiang & mistar */}
      {[-GOAL_HALF, GOAL_HALF].map((z) => (
        <Cyl key={z} top={0.07} bottom={0.07} height={h} position={[0, h / 2, z]} color="#ffffff" />
      ))}
      <Cyl top={0.07} bottom={0.07} height={GOAL_HALF * 2 + 0.14} position={[0, h, 0]} rotation={[Math.PI / 2, 0, 0]} color="#ffffff" />
      {/* Jaring (transparan) */}
      <mesh position={[side * (depth / 2), h / 2, 0]}>
        <boxGeometry args={[depth, h, GOAL_HALF * 2]} />
        <meshStandardMaterial color={net} wireframe transparent opacity={0.35} />
      </mesh>
      <Block size={[depth, 0.05, GOAL_HALF * 2]} position={[side * (depth / 2), 0.03, 0]} color="#cfd8d3" castShadow={false} />
    </group>
  );
}

export default function Pitch({ grass = ["#3f9b4a", "#47a853"] }: { grass?: [string, string] }) {
  const stripeW = FIELD_LENGTH / STRIPES;
  return (
    <group>
      {/* Rumput bergaris */}
      {Array.from({ length: STRIPES }, (_, i) => (
        <mesh key={i} position={[-HALF_LENGTH + stripeW * (i + 0.5), 0, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[stripeW, FIELD_WIDTH]} />
          <meshStandardMaterial color={i % 2 ? grass[0] : grass[1]} roughness={0.95} />
        </mesh>
      ))}
      {/* Area di luar garis (sampai pagar) */}
      <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[FIELD_LENGTH + 6, FIELD_WIDTH + 6]} />
        <meshStandardMaterial color="#357f3e" roughness={1} />
      </mesh>

      {/* Garis lapangan */}
      <Line x={0} z={-HALF_WIDTH} w={FIELD_LENGTH} d={LINE_W} />
      <Line x={0} z={HALF_WIDTH} w={FIELD_LENGTH} d={LINE_W} />
      <Line x={-HALF_LENGTH} z={0} w={LINE_W} d={FIELD_WIDTH} />
      <Line x={HALF_LENGTH} z={0} w={LINE_W} d={FIELD_WIDTH} />
      <Line x={0} z={0} w={LINE_W} d={FIELD_WIDTH} />
      <mesh position={[0, 0.022, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3, 3 + LINE_W, 48]} />
        <meshStandardMaterial color={LINE} />
      </mesh>
      <mesh position={[0, 0.022, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.18, 16]} />
        <meshStandardMaterial color={LINE} />
      </mesh>
      {/* Kotak penalti */}
      {([1, -1] as const).map((side) => (
        <group key={side}>
          <Line x={side * (HALF_LENGTH - BOX_DEPTH)} z={0} w={LINE_W} d={BOX_HALF_WIDTH * 2} />
          <Line x={side * (HALF_LENGTH - BOX_DEPTH / 2)} z={-BOX_HALF_WIDTH} w={BOX_DEPTH} d={LINE_W} />
          <Line x={side * (HALF_LENGTH - BOX_DEPTH / 2)} z={BOX_HALF_WIDTH} w={BOX_DEPTH} d={LINE_W} />
          <mesh position={[side * (HALF_LENGTH - 6), 0.022, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.15, 12]} />
            <meshStandardMaterial color={LINE} />
          </mesh>
          <Goal side={side} />
        </group>
      ))}
    </group>
  );
}

"use client";

import { Environment, Lightformer } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { CatmullRomCurve3, DoubleSide, type Group, Vector2, Vector3 } from "three";

// Piala Liga Jajanan: mangkuk bakso emas bergagang, lengkap dengan tiga bakso.

const PROFILE: [number, number][] = [
  [0.001, 0], [0.62, 0], [0.62, 0.1], [0.5, 0.14], [0.2, 0.26], [0.13, 0.45], [0.13, 0.75], [0.24, 0.86], [0.6, 1.0],
  [0.86, 1.26], [0.98, 1.62], [1.02, 1.95], [1.08, 2.0], [1.02, 2.04], [0.94, 1.96], [0.88, 1.64], [0.74, 1.34], [0.001, 1.16],
];
const HANDLE: [number, number][] = [[0.98, 1.86], [1.42, 1.84], [1.5, 1.45], [1.2, 1.16], [0.72, 1.1]];

function Gold() {
  return <meshStandardMaterial color="#f2b632" metalness={1} roughness={0.22} side={DoubleSide} />;
}

function Cup() {
  const group = useRef<Group>(null);
  useFrame((_, dt) => {
    if (group.current) group.current.rotation.y += dt * 0.6;
  });
  const bowl = useMemo(() => PROFILE.map(([x, y]) => new Vector2(x, y)), []);
  const handle = useMemo(() => new CatmullRomCurve3(HANDLE.map(([x, y]) => new Vector3(x, y, 0))), []);
  return (
    <group ref={group} position={[0, -1.15, 0]}>
      <mesh>
        <latheGeometry args={[bowl, 64]} />
        <Gold />
      </mesh>
      {[0, Math.PI].map((r) => (
        <mesh key={r} rotation={[0, r, 0]}>
          <tubeGeometry args={[handle, 40, 0.075, 12]} />
          <Gold />
        </mesh>
      ))}
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[Math.cos(i * 2.1) * 0.42, 2.02, Math.sin(i * 2.1) * 0.42]}>
          <sphereGeometry args={[0.42, 32, 20]} />
          <meshStandardMaterial color="#9b6745" roughness={0.55} />
        </mesh>
      ))}
      <mesh position={[0, -0.22, 0]}>
        <cylinderGeometry args={[0.78, 0.86, 0.44, 48]} />
        <meshStandardMaterial color="#1b1a1f" roughness={0.35} metalness={0.3} />
      </mesh>
    </group>
  );
}

export default function Trophy() {
  return (
    <Canvas camera={{ position: [0, 1.1, 5.6], fov: 38 }} dpr={[1, 2]}>
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 5, 4]} intensity={2} />
      <Cup />
      {/* Pantulan studio dibuat di tempat, tanpa mengunduh gambar lingkungan. */}
      <Environment resolution={128} frames={1}>
        <color attach="background" args={["#6b6252"]} />
        <Lightformer position={[0, 4, 2]} scale={[8, 3, 1]} intensity={3} />
        <Lightformer position={[0, -1, 5]} scale={[7, 4, 1]} intensity={1.1} color="#fff1cf" />
        <Lightformer position={[-5, 1, 1]} rotation-y={Math.PI / 2} scale={[4, 5, 1]} intensity={1.6} color="#ffe7b0" />
        <Lightformer position={[5, 1, 1]} rotation-y={-Math.PI / 2} scale={[4, 5, 1]} intensity={1.6} />
      </Environment>
    </Canvas>
  );
}

"use client";

import type { ThreeElements } from "@react-three/fiber";

// Bentuk dasar low-poly. flatShading = permukaan bersegi khas gaya low-poly.

type MeshProps = Omit<ThreeElements["mesh"], "args"> & { color: string; emissive?: string; emissiveIntensity?: number };

function Mat({ color, emissive, emissiveIntensity = 0.8 }: { color: string; emissive?: string; emissiveIntensity?: number }) {
  return (
    <meshStandardMaterial
      color={color}
      flatShading
      roughness={0.8}
      {...(emissive ? { emissive, emissiveIntensity } : {})}
    />
  );
}

export function Block({ size = [1, 1, 1], color, emissive, emissiveIntensity, ...props }: MeshProps & { size?: [number, number, number] }) {
  return (
    <mesh castShadow receiveShadow {...props}>
      <boxGeometry args={size} />
      <Mat color={color} emissive={emissive} emissiveIntensity={emissiveIntensity} />
    </mesh>
  );
}

export function Ball({ radius = 0.5, detail = 1, color, emissive, emissiveIntensity, ...props }: MeshProps & { radius?: number; detail?: number }) {
  return (
    <mesh castShadow receiveShadow {...props}>
      <icosahedronGeometry args={[radius, detail]} />
      <Mat color={color} emissive={emissive} emissiveIntensity={emissiveIntensity} />
    </mesh>
  );
}

export function Cyl({
  top = 0.5,
  bottom = 0.5,
  height = 1,
  segments = 8,
  color,
  emissive,
  emissiveIntensity,
  ...props
}: MeshProps & { top?: number; bottom?: number; height?: number; segments?: number }) {
  return (
    <mesh castShadow receiveShadow {...props}>
      <cylinderGeometry args={[top, bottom, height, segments]} />
      <Mat color={color} emissive={emissive} emissiveIntensity={emissiveIntensity} />
    </mesh>
  );
}

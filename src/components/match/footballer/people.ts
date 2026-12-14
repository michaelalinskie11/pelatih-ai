// Bahan bersama untuk semua manusia di lapangan: tekstur, kerangka, dan rekaman gerak.

import { useGLTF, useTexture } from "@react-three/drei";
import { type AnimationAction, type AnimationClip, AnimationMixer, type Bone, type Object3D, Quaternion, SRGBColorSpace, type Texture, Vector3 } from "three";

const DIR = "/models/manusia/";
export const PLAYER_URL = `${DIR}pemain.glb`;
export const COACH_URL = `${DIR}pelatih.glb`;
export const MOTION_URL = `${DIR}gerak.glb`;

/** Tekstur manusia: urutan sesuai nama berkas (tanpa .webp). Yang berakhiran "-normal" bukan warna. */
export function usePeopleTextures(names: string[]): Texture[] {
  return useTexture(
    names.map((n) => `${DIR}${n}.webp`),
    (loaded) => {
      (Array.isArray(loaded) ? loaded : [loaded]).forEach((t, i) => {
        t.flipY = false;
        t.anisotropy = 4;
        if (!names[i].endsWith("-normal")) t.colorSpace = SRGBColorSpace;
        t.needsUpdate = true;
      });
    },
  );
}

/** Pasang semua rekaman gerak; hanya `first` yang langsung terlihat. */
export function playAll(root: Object3D, clips: AnimationClip[], names: string[], first: string, phase = 0) {
  const mixer = new AnimationMixer(root);
  // (mixer.existingAction("nama") mencari klip di root.animations, yang kosong untuk model hasil clone.)
  const actions: Record<string, AnimationAction> = {};
  for (const clip of clips) {
    if (!names.includes(clip.name)) continue;
    const action = mixer.clipAction(clip);
    action.play();
    action.time = phase * clip.duration;
    action.setEffectiveWeight(clip.name === first ? 1 : 0);
    actions[clip.name] = action;
  }
  return { mixer, actions };
}

const tmpQ = new Quaternion();
const parentQ = new Quaternion();
const invQ = new Quaternion();

/** Putar tulang di sekitar sumbu DUNIA (tidak bergantung orientasi lokal tulang). */
export function rotateBoneWorld(bone: Bone | undefined, worldAxis: Vector3, angle: number) {
  if (!bone?.parent || !angle) return;
  bone.parent.updateWorldMatrix(true, false);
  bone.parent.getWorldQuaternion(parentQ);
  tmpQ.setFromAxisAngle(worldAxis, angle);
  // q_lokal_baru = inv(parent) * delta * parent * q_lokal
  bone.quaternion.premultiply(invQ.copy(parentQ).invert().multiply(tmpQ).multiply(parentQ));
}

const from = new Vector3();
const tip = new Vector3();
const want = new Vector3();
const swing = new Quaternion();
const part = new Quaternion();

/** Arahkan tulang supaya ujungnya (`child`) menunjuk ke titik dunia `target`; `k` 0..1 = seberapa penuh. */
export function aimBone(bone: Bone | undefined, child: Bone | undefined, target: Vector3, k: number) {
  if (!bone?.parent || !child || k <= 0.01) return;
  bone.updateWorldMatrix(true, true);
  from.setFromMatrixPosition(bone.matrixWorld);
  tip.setFromMatrixPosition(child.matrixWorld).sub(from).normalize();
  want.copy(target).sub(from).normalize();
  swing.setFromUnitVectors(tip, want);
  part.identity().slerp(swing, k);
  bone.parent.getWorldQuaternion(parentQ);
  bone.quaternion.premultiply(invQ.copy(parentQ).invert().multiply(part).multiply(parentQ));
}

useGLTF.preload(PLAYER_URL);
useGLTF.preload(MOTION_URL);

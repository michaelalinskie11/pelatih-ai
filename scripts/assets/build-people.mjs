// Ubah avatar & animasi Microsoft Rocketbox (MIT) menjadi berkas ringkas untuk permainan.
//   node scripts/assets/build-people.mjs <folder Rocketbox/Assets>
// Hasil di public/models/manusia: pemain.glb (badan + kepala yang bisa ditukar), pelatih.glb,
// penonton.glb (versi ringan), gerak.glb (rekaman gerak manusia). Teksturnya: build-textures.py.
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, resample, weld } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";

globalThis.window = globalThis;
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };
const { FBXLoader } = await import("three/addons/loaders/FBXLoader.js");
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;

const SRC = process.argv[2];
const OUT = "public/models/manusia/";
mkdirSync(OUT, { recursive: true });

export const HEADS = ["Sports_Male_02", "Sports_Male_03", "Sports_Male_01", "Sports_Male_04", "Male_Adult_01", "Male_Adult_06", "Male_Adult_07", "Male_Adult_08", "Male_Adult_09", "Male_Adult_10", "Male_Adult_12", "Male_Adult_16", "Business_Male_04", "Business_Male_05"];
const COACHES = ["Business_Male_02", "Business_Male_04", "Male_Adult_03"];
const FANS = ["Male_Adult_01", "Male_Adult_06", "Male_Adult_10", "Male_Adult_12", "Male_Adult_16", "Male_Adult_20", "Male_Adult_17", "Female_Adult_01", "Female_Adult_03", "Female_Adult_06", "Female_Adult_08", "Female_Adult_12", "Female_Adult_17"];
/** nama di permainan: [berkas, mulai (detik), lama (detik; 0 = semua), jari ikut?] */
const CLIPS = {
  diam: ["m_idle_breathe_02", 0, 0],
  tengok: ["m_idle_look_around_01", 0, 0],
  jalan: ["m_walk_neutral", 0, 0],
  jogging: ["m_run_neutral", 0, 0],
  sprint: ["m_run_fast_01", 0, 0],
  sorak1: ["m_cheer_03", 0, 0],
  sorak2: ["m_cheer_04", 0, 0],
  sorak3: ["m_cheer_05", 0, 0],
  tepuk: ["m_claphands_01", 0, 0],
  gusar: ["m_idle_angry_02", 0, 0],
  instruksi: ["m_gestic_talk_excited_01", 1, 14],
  marah: ["m_gestic_listen_angry_01", 2, 10],
};

function loadFbx(path) {
  const b = readFileSync(path);
  const warn = console.warn;
  console.warn = () => {};
  const g = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), "");
  console.warn = warn;
  g.updateMatrixWorld(true);
  return g;
}
const find = (dir, name) => {
  for (const d of readdirSync(SRC + dir)) for (const f of readdirSync(`${SRC}${dir}/${d}`)) if (f === name || f.startsWith(`${name}.`)) return `${SRC}${dir}/${d}/${f}`;
  throw new Error(`tidak ada: ${name}`);
};

// Tulang yang dipertahankan. Tulang wajah digabung ke kepala.
const BODY = ["Bip01", "Bip01_Pelvis", "Bip01_Spine", "Bip01_Spine1", "Bip01_Spine2", "Bip01_Neck", "Bip01_Head"];
const SIDES = ["L", "R"].flatMap((s) => ["Clavicle", "UpperArm", "Forearm", "Hand", "Thigh", "Calf", "Foot", "Toe0"].map((b) => `Bip01_${s}_${b}`));
const FINGERS = ["L", "R"].flatMap((s) => [0, 1, 2, 3, 4].flatMap((f) => ["", "1", "2"].map((k) => `Bip01_${s}_Finger${f}${k}`)));
const KEEP = new Set([...BODY, ...SIDES, ...FINGERS]);
const KEEP_LIGHT = new Set([...BODY, ...SIDES]);

/** Baca satu avatar: kerangka dan titik-titiknya dalam meter, sumbu y ke atas. */
function readAvatar(name, keep) {
  const g = loadFbx(find(`Avatars`, name) + `/Export/${name}.fbx`);
  let mesh;
  g.traverse((o) => {
    if (o.isSkinnedMesh) mesh = o;
  });
  const toMeters = new THREE.Matrix4().makeScale(0.01, 0.01, 0.01).multiply(mesh.matrixWorld);
  const rest = new Map();
  mesh.skeleton.bones.forEach((b, i) => {
    // boneInverses sudah berada di ruang dunia (setelah bindMatrix), jadi cukup diperkecil ke meter.
    const m = new THREE.Matrix4().makeScale(0.01, 0.01, 0.01).multiply(mesh.skeleton.boneInverses[i].clone().invert());
    const [p, q, s] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    m.decompose(p, q, s);
    rest.set(b.name, new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1)));
  });
  // Tulang di antaranya (tanpa titik) diambil dari pose berkas.
  const all = [];
  g.traverse((o) => {
    if (!KEEP.has(o.name) || all.some((b) => b.name === o.name)) return;
    if (!rest.has(o.name)) {
      const m = new THREE.Matrix4().makeScale(0.01, 0.01, 0.01).multiply(o.matrixWorld);
      const [p, q, s] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
      m.decompose(p, q, s);
      rest.set(o.name, new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1)));
    }
    if (!keep.has(o.name)) return;
    let parent = o.parent;
    while (parent && !keep.has(parent.name)) parent = parent.parent;
    all.push({ name: o.name, parent: parent?.name ?? null, world: rest.get(o.name) });
  });
  const index = new Map(all.map((b, i) => [b.name, i]));
  const home = mesh.skeleton.bones.map((b) => {
    let o = b;
    while (o && !index.has(o.name)) o = o.parent;
    return index.get(o?.name) ?? 0;
  });
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(toMeters);
  const a = mesh.geometry.attributes;
  const mats = [].concat(mesh.material).map((m) => m.name);
  const part = (test) => {
    const pos = [], nor = [], uv = [], ji = [], jw = [];
    const v = new THREE.Vector3();
    for (const gr of mesh.geometry.groups) {
      if (!test(mats[gr.materialIndex])) continue;
      for (let i = gr.start; i < gr.start + gr.count; i++) {
        v.fromBufferAttribute(a.position, i).applyMatrix4(toMeters);
        pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(a.normal, i).applyMatrix3(normalMatrix).normalize();
        nor.push(v.x, v.y, v.z);
        uv.push(a.uv.getX(i), 1 - a.uv.getY(i));
        const w = new Map();
        for (let k = 0; k < 4; k++) {
          const b = home[a.skinIndex.getComponent(i, k)];
          w.set(b, (w.get(b) ?? 0) + a.skinWeight.getComponent(i, k));
        }
        const top = [...w].sort((x, y) => y[1] - x[1]).slice(0, 4);
        const sum = top.reduce((s, x) => s + x[1], 0) || 1;
        for (let k = 0; k < 4; k++) {
          ji.push(top[k]?.[0] ?? 0);
          jw.push((top[k]?.[1] ?? 0) / sum);
        }
      }
    }
    return { pos, nor, uv, ji, jw };
  };
  return { name, bones: all, part, mats };
}

// --- Menulis glTF ---------------------------------------------------------------

function newDoc() {
  const doc = new Document();
  doc.createBuffer();
  doc.getRoot().getAsset().generator = "pelatih-ai build-people (avatar: Microsoft Rocketbox, MIT)";
  return { doc, scene: doc.createScene() };
}

function addSkeleton(doc, parent, bones) {
  const nodes = new Map();
  for (const b of bones) {
    const p = b.parent ? bones.find((x) => x.name === b.parent) : null;
    const local = p ? p.world.clone().invert().multiply(b.world) : b.world.clone();
    const [t, q, s] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    local.decompose(t, q, s);
    const n = doc.createNode(b.name).setTranslation(t.toArray()).setRotation(q.toArray());
    nodes.set(b.name, n);
    (b.parent ? nodes.get(b.parent) : parent).addChild(n);
  }
  return nodes;
}

const accessor = (doc, type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(doc.getRoot().listBuffers()[0]);

function addSkinnedMesh(doc, parent, nodes, name, data, bones, material) {
  const inv = new Float32Array(bones.length * 16);
  bones.forEach((b, i) => b.world.clone().invert().toArray(inv, i * 16));
  const skin = doc.createSkin(name).setInverseBindMatrices(accessor(doc, "MAT4", inv));
  for (const b of bones) skin.addJoint(nodes.get(b.name));
  const prim = doc.createPrimitive().setMaterial(doc.createMaterial(material)).setAttribute("POSITION", accessor(doc, "VEC3", new Float32Array(data.pos))).setAttribute("NORMAL", accessor(doc, "VEC3", new Float32Array(data.nor))).setAttribute("TEXCOORD_0", accessor(doc, "VEC2", new Float32Array(data.uv))).setAttribute("JOINTS_0", accessor(doc, "VEC4", new Uint8Array(data.ji))).setAttribute("WEIGHTS_0", accessor(doc, "VEC4", new Float32Array(data.jw)));
  if (data.index) prim.setIndices(accessor(doc, "SCALAR", new Uint32Array(data.index)));
  const mesh = doc.createMesh(name).addPrimitive(prim);
  parent.addChild(doc.createNode(name).setMesh(mesh).setSkin(skin));
}

async function save(doc, file, passes) {
  await doc.transform(...passes, meshopt({ encoder: MeshoptEncoder, level: "high", quantizationVolume: doc.getRoot().listMeshes().length ? "scene" : "mesh" }));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  await io.write(OUT + file, doc);
  console.log(file, Math.round(readFileSync(OUT + file).length / 1024), "KB");
}

/** Gabungkan titik yang sama, lalu kurangi segitiganya sampai target. */
function simplify(d, target) {
  const key = new Map();
  const out = { pos: [], nor: [], uv: [], ji: [], jw: [], index: [] };
  for (let i = 0; i < d.pos.length / 3; i++) {
    const k = [...d.pos.slice(i * 3, i * 3 + 3).map((x) => x.toFixed(4)), ...d.uv.slice(i * 2, i * 2 + 2).map((x) => x.toFixed(3))].join();
    let j = key.get(k);
    if (j === undefined) {
      j = out.pos.length / 3;
      key.set(k, j);
      out.pos.push(...d.pos.slice(i * 3, i * 3 + 3));
      out.nor.push(...d.nor.slice(i * 3, i * 3 + 3));
      out.uv.push(...d.uv.slice(i * 2, i * 2 + 2));
      out.ji.push(...d.ji.slice(i * 4, i * 4 + 4));
      out.jw.push(...d.jw.slice(i * 4, i * 4 + 4));
    }
    out.index.push(j);
  }
  const attr = new Float32Array((out.pos.length / 3) * 2);
  out.uv.forEach((x, i) => (attr[i] = x));
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(out.index), new Float32Array(out.pos), 3, attr, 2, [0.4, 0.4], null, target * 3, 0.2, []);
  // Buang titik yang tidak lagi dipakai.
  const used = new Map();
  const small = { pos: [], nor: [], uv: [], ji: [], jw: [], index: [] };
  for (const i of idx) {
    if (!used.has(i)) {
      used.set(i, small.pos.length / 3);
      for (const [k, n] of [["pos", 3], ["nor", 3], ["uv", 2], ["ji", 4], ["jw", 4]]) small[k].push(...out[k].slice(i * n, i * n + n));
    }
    small.index.push(used.get(i));
  }
  return small;
}

// --- Pemain: satu badan, banyak kepala --------------------------------------------
{
  const { doc, scene } = newDoc();
  const body = readAvatar(HEADS[0], KEEP);
  const root = doc.createNode("pemain");
  scene.addChild(root);
  const nodes = addSkeleton(doc, root, body.bones);
  addSkinnedMesh(doc, root, nodes, "badan", body.part((m) => /body/.test(m)), body.bones, "badan");
  HEADS.forEach((h, i) => {
    const a = i ? readAvatar(h, KEEP) : body;
    // Kepala memakai matriks ikatannya sendiri, jadi pas walau tinggi badan pemilik aslinya berbeda.
    const bones = a.bones.filter((b) => nodes.has(b.name));
    if (bones.length !== a.bones.length) throw new Error("tulang berbeda");
    addSkinnedMesh(doc, root, nodes, `kepala${i}`, a.part((m) => /head/.test(m)), a.bones, `kepala${i}`);
    const cards = a.part((m) => /opacity/.test(m));
    if (cards.pos.length) addSkinnedMesh(doc, root, nodes, `rambut${i}`, cards, a.bones, `rambut${i}`);
    console.log(h, a.mats.join());
  });
  await save(doc, "pemain.glb", [weld(), dedup(), prune({ keepAttributes: true })]);
}

// --- Pelatih ------------------------------------------------------------------------
{
  const { doc, scene } = newDoc();
  COACHES.forEach((c, i) => {
    const a = readAvatar(c, KEEP);
    const root = doc.createNode(`pelatih${i}`);
    scene.addChild(root);
    const nodes = addSkeleton(doc, root, a.bones);
    addSkinnedMesh(doc, root, nodes, `badan${i}`, a.part((m) => /body/.test(m)), a.bones, `badan${i}`);
    addSkinnedMesh(doc, root, nodes, `kepala${i}`, a.part((m) => /head/.test(m)), a.bones, `kepala${i}`);
  });
  await save(doc, "pelatih.glb", [weld(), dedup(), prune({ keepLeaves: true, keepAttributes: true })]);
}

// --- Penonton: ringan, badan + kepala dalam satu petak atlas ----------------------------
{
  const { doc, scene } = newDoc();
  FANS.forEach((f, i) => {
    const a = readAvatar(f, KEEP_LIGHT);
    // Petak atlas 4 x 4, tiap petak 2:1 (kiri badan, kanan kepala).
    const [cx, cy] = [(i % 4) / 4, Math.floor(i / 4) / 4];
    const place = (d, off) => {
      for (let k = 0; k < d.uv.length; k += 2) {
        d.uv[k] = cx + (Math.min(0.998, Math.max(0.002, d.uv[k])) * 0.5 + off) / 4;
        d.uv[k + 1] = cy + Math.min(0.998, Math.max(0.002, d.uv[k + 1])) / 4;
      }
      return d;
    };
    const body = place(a.part((m) => /body/.test(m)), 0);
    const head = place(a.part((m) => /head/.test(m)), 0.5);
    const root = doc.createNode(`fan${i}`);
    scene.addChild(root);
    const nodes = addSkeleton(doc, root, a.bones);
    // Dua tingkat kerincian: tribun dekat dan tribun jauh.
    for (const [name, nb, nh] of [["dekat", 480, 300], ["jauh", 190, 110]]) {
      const b = simplify(body, nb);
      const h = simplify(head, nh);
      const base = b.pos.length / 3;
      const all = Object.fromEntries(["pos", "nor", "uv", "ji", "jw"].map((k) => [k, [...b[k], ...h[k]]]));
      all.index = [...b.index, ...h.index.map((x) => x + base)];
      addSkinnedMesh(doc, root, nodes, `${name}${i}`, all, a.bones, "penonton");
      console.log(f, name, all.index.length / 3, "segitiga");
    }
  });
  await save(doc, "penonton.glb", [prune({ keepLeaves: true, keepAttributes: true })]);
}

// --- Gerak --------------------------------------------------------------------------
{
  const { doc, scene } = newDoc();
  const body = readAvatar(HEADS[0], KEEP);
  const root = doc.createNode("kerangka");
  scene.addChild(root);
  const nodes = addSkeleton(doc, root, body.bones);
  for (const [name, [file, from, length]] of Object.entries(CLIPS)) {
    const g = loadFbx(find("Animations", file));
    const clip = g.animations[0];
    const mixer = new THREE.AnimationMixer(g);
    mixer.clipAction(clip).play();
    const byName = new Map();
    g.traverse((o) => {
      const n = o.name.replaceAll(" ", "_");
      if (KEEP.has(n) && !byName.has(n)) byName.set(n, o);
    });
    const dur = length || clip.duration;
    const loop = /jalan|jogging|sprint/.test(name);
    const fps = loop ? 30 : 15;
    const n = Math.round(dur * fps) + 1;
    const times = Float32Array.from({ length: n }, (_, i) => (i / (n - 1)) * dur);
    const rot = new Map(body.bones.map((b) => [b.name, new Float32Array(n * 4)]));
    const hip = new Float32Array(n * 3);
    const speed = new THREE.Vector3();
    const [qa, qb] = [new THREE.Quaternion(), new THREE.Quaternion()];
    const p = new THREE.Vector3();
    const pelvis = byName.get("Bip01_Pelvis");
    mixer.setTime(Math.max(0.0001, clip.duration * 0.9999));
    g.updateMatrixWorld(true);
    pelvis.getWorldPosition(speed);
    mixer.setTime(0.0001);
    g.updateMatrixWorld(true);
    speed.sub(pelvis.getWorldPosition(p)).multiplyScalar(0.01 / clip.duration);
    for (let i = 0; i < n; i++) {
      mixer.setTime(Math.min(clip.duration * 0.9999, from + times[i]));
      g.updateMatrixWorld(true);
      for (const b of body.bones) {
        const o = byName.get(b.name);
        if (!o) continue;
        o.getWorldQuaternion(qa);
        if (b.parent) qa.premultiply(byName.get(b.parent).getWorldQuaternion(qb).invert());
        qa.normalize().toArray(rot.get(b.name), i * 4);
      }
      // Tanpa perpindahan maju: posisi di lapangan ditentukan simulasi.
      byName.get("Bip01").getWorldPosition(p).multiplyScalar(0.01);
      if (loop) p.addScaledVector(speed, -times[i]).setX(p.x);
      hip.set([p.x, p.y, p.z], i * 3);
    }
    if (loop) {
      // Pusatkan ke titik asal.
      const mean = hip.reduce((s, x, i) => (i % 3 === 2 ? s + x / n : s), 0);
      for (let i = 0; i < n; i++) hip[i * 3 + 2] -= mean;
    }
    const anim = doc.createAnimation(name);
    const input = accessor(doc, "SCALAR", times);
    const add = (node, path, type, out) => {
      const s = doc.createAnimationSampler().setInput(input).setOutput(accessor(doc, type, out)).setInterpolation("LINEAR");
      anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s));
    };
    add(nodes.get("Bip01"), "translation", "VEC3", hip);
    for (const b of body.bones) if (byName.has(b.name)) add(nodes.get(b.name), "rotation", "VEC4", rot.get(b.name));
    console.log(name, dur.toFixed(2), "detik,", speed.length().toFixed(2), "m/detik,", byName.size, "tulang");
  }
  await save(doc, "gerak.glb", [resample({ tolerance: 0.0015 }), prune({ keepLeaves: true, keepAttributes: true })]);
}

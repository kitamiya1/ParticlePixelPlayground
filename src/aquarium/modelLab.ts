// 生き物の模型の比較ページ（model-lab.html）。旧（本編の今の形）・配布（キットのコードと材質のまま）・修正（同じキットの形と動きを
// 本編の描画へつないだもの）・不採用（以前の簡略化した作り）・資料を、同じ動き・同じ向き・同じ大きさで並べ、
// 三角形・テクスチャ・描画回数・描画時間を測る。通常セーブは開かない。
// 本編での見え方は aquarium.html?nosave（エビは標準でレッドビー。?redbee=prev・off で従来・旧模型）。
import * as THREE from 'three';
import { buildFishMesh, buildShrimpMesh } from './AquariumBuild';
import { triGeometry } from './AquariumRenderer';
import { CREATURE_SCALE } from './AquaCreatureSize';
import { KIT_FISH_FRAG_HEAD, kitFishModel, loadKitFishKit, type KitFishModel } from './KitFish';
import { KIT_SHRIMP_FRAG, KIT_SHRIMP_FRAG_HEAD, KIT_SHRIMP_VERT, loadKitShrimpHerd, type HerdShrimp, type KitShrimpHerd } from './KitShrimp';
import { buildRedBeeMesh, loadRedBeePhotos, redBeeGlsl, type RedBeePhotos } from './RedBeeModel';
import type { FishActor } from '../vendor/creature-kit/fish-kit';
import type { TriMesh } from '../render/pixelmesh/MeshBuild';
import { drawSwim, newSwimSim, oldSwimSim, SWIM_LAB, swimMetrics, TANK, tankScene, type SwimSim } from './swimLab';
import type { Threat } from './AquaLife';
import { dropFood, kitSim, lifeSim, SHRIMP_LAB, SHRIMP_TANK, shrimpMetrics, shrimpTankScene, type ShrimpSim } from './shrimpLab';
import { REDBEE_BL } from './AquaRedBee';
import { ScaleView } from './AquaScale';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CREATURE_ROSTER, rosterById, type RosterEntry } from './AquaCreatureRoster';
import { buildNewt } from './newtModel';
import { buildCrayfishMesh } from './crayfishModel';
import { CrayView } from './AquaCrayView';
import type { KitShrimpId } from './KitShrimp';
import type { SquidActor } from '../vendor/creature-kit/squid-kit';

const BASE = './creature-kit/';
/** なちゃっと水族館（CC0・CORS 可）。グラスキャットだけ外から読む */
const KIT_SITE = 'https://cda-social.github.io/aquarium/';

type Kind = 'oldFish' | 'oldShrimp' | 'oldStatic' | 'kitFix' | 'kitOrig' | 'redbee' | 'shrimpOrig' | 'shrimpFix' | 'specimen' | 'squidOrig' | 'rigged';
interface Panel {
  label: string;
  note: string;
  kind: Kind;
  make: () => Promise<Built>;
}
/** 個体を自分で動かして描く（キットの FishActor・Shrimp） */
interface Actors {
  /** n 個体にそろえる */
  ensure(n: number): Promise<void>;
  /** 動き（体長あたりの速さ・曲がる速さ・状態）を渡して進める */
  step(dt: number, t: number, m: Motion, place: (i: number) => THREE.Vector3): void;
  tris(): number;
}
interface Built {
  geo?: THREE.BufferGeometry | THREE.BufferGeometry[];
  uniforms?: Record<string, THREE.IUniform>;
  glsl?: string;
  stats: { tris: number; verts: number; tex: string; gpu: number; file: string };
  /** 体の向き：+z が頭（本編と同じ）。長さ（尾の先〜頭の先、模型の単位） */
  length: number;
  glass?: boolean;
  textures?: THREE.Texture[];
  /** 修正（キットの魚）：1 匹ごとの動きを作る */
  kit?: KitFishModel;
  /** 配布・修正（キットの個体をそのまま置く） */
  actors?: Actors;
  /** 場面に足す物（個体の入れ物・光） */
  extra?: THREE.Object3D[];
  /** 泳ぎの比較：水槽の中で群れを動かす（旧・新の動き）。描画は修正（kit）と同じ */
  swim?: { sim: SwimSim; tank: ReturnType<typeof tankScene> };
  /** レッドビーの暮らしの比較：水槽の中でエビを動かす（配布・従来・改善）。描画はどれも修正と同じ */
  life?: { sim: ShrimpSim; tank: ReturnType<typeof shrimpTankScene>; herd: KitShrimpHerd };
  /** まとめて比較の実寸比：基準個体の実寸（mm。length に当たる長さ） */
  realMm?: number;
  /** 画角を体の長さの何倍にするか（長い腕・触角が張り出す種。無し = 1） */
  frame?: number;
  /** カメラが追う点（自分で泳ぎ回る配布のイカ） */
  focus?: () => THREE.Vector3;
}
interface Subject {
  id: string;
  name: string;
  /** 泳ぎの比較（水槽・水流の操作を出す） */
  swim?: boolean;
  /** レッドビーの暮らしの比較（水槽・水流・餌・驚かす） */
  life?: boolean;
  real: { src: string; caption: string; link?: [string, string] };
  game?: string;
  panels: Panel[];
  /** まとめて比較（多くの種を格子に並べる。大きさをそろえる／実寸比） */
  batch?: boolean;
  /** 開いた時の向き・寄り（URL の yaw・pitch が無い時）。動かない標本は自動で回す（turn） */
  view?: { yaw: number; pitch: number; zoom?: number; turn?: boolean };
}
/** 比べる動き：体長あたりの速さ（/s）・曲がる速さ（rad/s）・旧の形の位相の速さと強さ・エビの状態 */
interface Motion { id: string; bl: number; turn: number; rate: number; act: number; walk: number; shrimp: HerdShrimp['state']; air: number }

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const fmtKB = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);
const params = new URLSearchParams(location.search);

// ---------------- 形を作る ----------------
function triStats(m: TriMesh) {
  return { tris: m.triCount, verts: m.vertexCount, tex: 'なし（頂点色）', gpu: 0, file: '起動時に生成' };
}
let texMax = Number(params.get('tex') ?? 512);
let thick = Number(params.get('thick') ?? 2.2);
let photos: Promise<RedBeePhotos> | null = null;
const FISH_LEN = CREATURE_SCALE.fish.model, SHRIMP_LEN = CREATURE_SCALE.shrimp.model;

/** 修正：キットが準備した形・頂点シェーダー・FishActor の値を、本編と同じインスタンス描画で */
async function kitFix(id: string, base: string): Promise<Built> {
  const f = await loadKitFishKit(id, base);
  const kit = kitFishModel(f, { length: FISH_LEN, capacity: 256, maxTex: texMax });
  const s = kit.stats;
  return {
    geo: kit.geo, uniforms: kit.uniforms, glsl: kit.glsl, kit, length: FISH_LEN, glass: !!f.raw.swim.glass, textures: [kit.map],
    stats: { tris: s.tris, verts: s.verts, tex: `${s.texW}×${s.texH}（元 ${s.srcW}×${s.srcH}）`, gpu: s.gpuBytes, file: `${s.fileBytes ? fmtKB(s.fileBytes) : 'glb'}（遠景 ${s.loTris} 三角形）。動きは配布の FishActor、形の準備と頂点シェーダーは配布の fish-kit.js のまま` },
  };
}

/** 配布：キットの createFish（材質・柔らかいひれ・口とえら・頭の写真まで配布のまま）を個体ごとに */
async function kitOrig(id: string, base: string): Promise<Built> {
  const f = await loadKitFishKit(id, base);
  const holder = new THREE.Group();
  const list: FishActor[] = [];
  const st = f.kit.fishStats(id);
  const g = f.raw.hi, tris = Math.round((g.index ? g.index.count : g.getAttribute('position').count) / 3);
  const actors: Actors = {
    async ensure(n) {
      n = Math.min(n, 64);
      while (list.length < n) {
        const A = f.kit.FishActor;
        A.softFins = true;
        const a = f.kit.createFish(id, f.lengthCm);
        a.drive = { speed: 0, turnRate: 0 };
        const g = new THREE.Group();
        g.scale.setScalar(FISH_LEN / a.length);
        g.add(a.object);
        holder.add(g);
        list.push(a);
      }
      list.forEach((a, i) => (a.object.parent!.visible = i < n));
    },
    step(dt, _t, m, place) {
      list.forEach((a, i) => {
        if (!a.object.parent!.visible) return;
        a.drive!.speed = m.bl * a.length;
        a.drive!.turnRate = m.turn;
        a.update(dt);
        a.object.parent!.position.copy(place(i));
      });
    },
    tris: () => tris * Math.min(instances, 64),
  };
  return {
    actors, extra: [holder, ...lights()], length: FISH_LEN,
    stats: { tris, verts: g.getAttribute('position').count, tex: `${st?.texture ?? '?'}（配布の材質）`, gpu: 0, file: `配布の fish-kit.js そのまま（MeshStandardMaterial・柔らかいひれの別の描画・64 匹まで。glb は ${st?.hiTris ?? '?'} 三角形で、読み込み時にひれを細分）` },
  };
}

/** 比較ページの光（配布の材質用。修正・旧の簡単な光と同じ向き） */
function lights(k = 1): THREE.Object3D[] {
  const d = new THREE.DirectionalLight(0xffffff, 2.2 * k);
  d.position.copy(shared.uLightDir.value).multiplyScalar(5);
  if (k === 1) return [new THREE.HemisphereLight(0xdfe8ff, 0x46413a, 1.6), d];
  // 標本：反対側からの弱い光を足して、鋏の裏・脚の影も読めるように
  const back = new THREE.DirectionalLight(0xcfe0ff, 0.9 * k);
  back.position.set(-3, 2, -4);
  return [new THREE.HemisphereLight(0xdfe8ff, 0x6a6258, 1.8 * k), d, back];
}

/**
 * エビの道すじ（配布・修正とも同じ）。体の位置と向きを、配布の歩き回り（shrimp-kit.js の plan）と同じ範囲の速さで進める：
 * 歩く 0.22 体長/秒（キットの歩き 3.5〜8 mm/s・テナガエビは 2.7 倍。どちらも体長の 0.13〜0.31 倍）、曲がる 0.45 rad/s（歩きの rCmd ±0.45）、
 * その場で回る 0.7 rad/s（食べる間の向き変え 0.5〜1.0）。
 * 2026-12-13 までは半径 0.45 体長の円を 1.4 rad/s で回っていた（歩きは 0.63 体長/秒）。キットの歩様（1 歩 STRIDE・接地 0.7 秒まで）の
 * 3〜5 倍の速さで、脚の踏み替えが追いつかなかった。歩く位置は止めずに進め、カメラが追う（focus）。逃げるは 3 秒ごとに後ろへ跳ねる。
 */
interface ShrimpWalk { x: number; z: number; h: number; t: number }
const SHRIMP_PACE = { walk: 0.22, turn: 0.45, pivot: 0.7 };
function shrimpPath(list: HerdShrimp[], n: number, dt: number, t: number, m: Motion, place: (i: number) => THREE.Vector3, w: ShrimpWalk) {
  list.length = n;
  // 速さ（体長/秒）・曲がる速さ（rad/s）。左右の切り替えは 9 秒ごと（曲がる）・4.5 秒ごと（その場で回る）
  const lr = (period: number) => Math.max(-1, Math.min(1, 2.2 * Math.cos(t * Math.PI / period)));
  const [v, turn] = m.id === 'swim' ? [SHRIMP_PACE.walk, 0]
    : m.id === 'turn' ? [SHRIMP_PACE.walk, SHRIMP_PACE.turn * lr(9)]
    : m.id === 'pivot' ? [0, SHRIMP_PACE.pivot * lr(4.5)]
    : [0, 0];
  if (m.id !== 'dart') {
    // 本編の向き heading：前 = (sin h, cos h)。キットの向きは kh = h − π/2 で、増える向き（上から見て左回り）も同じ
    w.h += turn * dt;
    w.x += Math.sin(w.h) * v * SHRIMP_LEN * dt;
    w.z += Math.cos(w.h) * v * SHRIMP_LEN * dt;
  }
  w.t = t;
  for (let i = 0; i < n; i++) {
    const p = place(i), s = (list[i] ??= { x: 0, y: 0, z: 0, heading: 0, state: 'idle', airborne: false, scale: 1 });
    s.x = w.x + p.x; s.z = w.z + p.z; s.y = 0;
    s.heading = w.h + i * 0.7;
    s.state = v || turn ? 'walk' : 'idle'; s.airborne = false; s.scale = 1;
    if (m.id === 'dart') {
      s.heading = w.h;
      const k = (t + i * 0.4) % 3, back = SHRIMP_LEN * 1.2;
      if (k < 0.9) {
        // 頭を前へ向けたまま後ろへ（本編の AquaLife と同じ向き）
        const e = Math.sin(k / 0.9 * Math.PI / 2);
        s.x -= Math.sin(s.heading) * back * e;
        s.z -= Math.cos(s.heading) * back * e;
        s.y = Math.sin(k / 0.9 * Math.PI) * SHRIMP_LEN * 0.35;
        s.state = 'dart';
        s.airborne = true;
      } else { s.x -= Math.sin(s.heading) * back; s.z -= Math.cos(s.heading) * back; s.state = 'idle'; }
    }
  }
}

/** エビの足もとの格子（体長の 1/4 の目。脚の接地・滑りを見る）。格子の目の単位で歩く位置へついて行く */
function shrimpGrid(len: number) {
  const cell = len / 4, g = new THREE.GridHelper(cell * 48, 48, 0x5f8c96, 0x2f5560);
  (g.material as THREE.Material).transparent = true;
  (g.material as THREE.Material).opacity = 0.55;
  return { g, follow: (x: number, z: number) => g.position.set(Math.round(x / cell) * cell, 0, Math.round(z / cell) * cell) };
}

/** 配布（材質もキットのまま）・修正（本編と同じ色の決め方）のレッドビー：どちらもキットの骨つき glb・逆運動学・触角 */
async function kitShrimp(gameLook: boolean, species: KitShrimpId = 'redbee'): Promise<Built> {
  const herd: KitShrimpHerd = await loadKitShrimpHerd(BASE, SHRIMP_LEN, 1, false, species);
  herd.floor = () => 0;
  if (gameLook) {
    herd.setMaterials((o) => new THREE.ShaderMaterial({
      uniforms: { ...shared, ...o.uniforms },
      defines: { KIT_SHRIMP: '', ...o.defines },
      vertexShader: KIT_SHRIMP_VERT,
      fragmentShader: SHRIMP_FRAG,
      vertexColors: !!o.vertexColors,
      side: o.side ?? THREE.FrontSide,
    }));
  }
  const list: HerdShrimp[] = [];
  let want = 1;
  const walk: ShrimpWalk = { x: 0, z: 0, h: 0, t: 0 }, grid = shrimpGrid(SHRIMP_LEN), at = new THREE.Vector3();
  const actors: Actors = {
    async ensure(n) { want = n; await herd.ready(Math.min(n, 64)); },
    step(dt, t, m, place) {
      shrimpPath(list, Math.min(want, herd.count), dt, t, m, place, walk);
      herd.update(dt, list);
      grid.follow(walk.x, walk.z);
    },
    tris: () => herd.triangles,
  };
  const glb = performance.getEntriesByType('resource').find((e) => e.name.includes(`${species}.glb`)) as PerformanceResourceTiming | undefined;
  const tex = species === 'tenaga' ? { t: '写真 斜め・上（殻へ投影。配布の材質）＋頂点色', gpu: 0 } : { t: '写真 1942×809・1983×793（殻へ投影）＋頂点色', gpu: Math.round((1942 * 809 + 1983 * 793) * 4 * 4 / 3) };
  return {
    actors, extra: gameLook ? [herd.group, grid.g] : [herd.group, grid.g, ...lights()], length: SHRIMP_LEN,
    focus: () => at.set(walk.x, SHRIMP_LEN * 0.12, walk.z),
    stats: { tris: 0, verts: 0, tex: tex.t, gpu: tex.gpu, file: `${species}.glb ${glb ? fmtKB(glb.encodedBodySize || glb.transferSize) : ''}（骨つき・近景と遠景）。脚・触角・腹肢は配布の shrimp-kit.js（逆運動学）${gameLook ? '、色は本編の決め方' : '、材質も配布のまま'}` },
  };
}

/** レッドビーの暮らし：配布（キットの自動行動）・従来（本編の今のエビ）・改善（習性＋体の上乗せ＋間引き）を同じ水槽で */
async function lifePanel(mode: 'kit' | 'prev' | 'new'): Promise<Built> {
  const herd: KitShrimpHerd = await loadKitShrimpHerd(BASE, REDBEE_BL, 1, mode === 'new');
  herd.setMaterials((o) => new THREE.ShaderMaterial({
    uniforms: { ...shared, ...o.uniforms },
    defines: { KIT_SHRIMP: '', ...o.defines },
    vertexShader: KIT_SHRIMP_VERT,
    fragmentShader: SHRIMP_FRAG,
    vertexColors: !!o.vertexColors,
    side: o.side ?? THREE.FrontSide,
  }));
  const sim = mode === 'kit' ? kitSim(herd) : lifeSim(mode, herd);
  const n = Math.min(64, instances);
  await herd.ready(n);
  sim.reset(n);
  const tank = shrimpTankScene(sim);
  const note = {
    kit: 'キット自身の歩き回り（Shrimp.plan と自動の行動の切り替え）。脅威・餌・水流には反応しない。位置もキットが決める',
    prev: '本編の AquaLife の今のエビ（休む・歩く・跳ねる）の位置・向き・状態をキットへ渡すだけ（本編の ?redbee=prev）',
    new: '本編の AquaLife ＋ レッドビーの習性（AquaRedBee：採食・歩く・休む・泳ぐ・続けて跳ねる・固まる・走流性・匂い）＋ 体の上乗せ（RedBeeBody：触角・口器・はさみの交互・泳ぎ）＋ 姿勢の間引き。2026-12-13 に主水槽の標準として正式採用',
  }[mode];
  return {
    life: { sim, tank, herd }, extra: [herd.group, tank.group], length: REDBEE_BL,
    stats: { tris: 0, verts: 0, tex: '写真 1942×809・1983×793（殻へ投影）＋頂点色', gpu: Math.round((1942 * 809 + 1983 * 793) * 4 * 4 / 3), file: note },
  };
}

async function redBee(): Promise<Built> {
  photos ??= loadRedBeePhotos(`${BASE}shrimp/`);
  const t0 = performance.now();
  const m = buildRedBeeMesh(await photos, { thick, length: SHRIMP_LEN });
  const ms = performance.now() - t0;
  const g = triGeometry(m);
  return { geo: g, glsl: redBeeGlsl(SHRIMP_LEN), length: SHRIMP_LEN, stats: { ...triStats(m), file: `写真 170 KB から ${ms.toFixed(0)} ms で生成（不採用：脚がベジェ曲線の管で節も関節も無く、接地しない）` } };
}
/** 泳ぎの比較：修正と同じ描画で、旧／新の動きの群れを水槽で泳がせる */
async function swimPanel(old: boolean): Promise<Built> {
  const b = await kitFix('medaka', `${BASE}fish/`);
  const sim = old ? oldSwimSim() : newSwimSim();
  sim.reset(instances);
  const tank = tankScene(sim.currents);
  return {
    ...b, swim: { sim, tank }, extra: [tank.group],
    stats: { ...b.stats, file: old ? '旧：輪を回る目標点＋群れの中の決まった位置へ速度で寄る（2026-12-13 より前の AquaLife の写し）。水流は位置へ 0.55 倍で足すだけ。キットへは地面に対する速さと向きの差を渡す'
      : '新：本編の AquaLife（AquaSwim の泳ぐ体＋メダカの行動）をそのまま。キットへは水に対する速さ・曲がる速さ・推進の強さを渡す' },
  };
}

/** ffish の標本（Objaverse 版を軽量化し色を焼き直した glb。+Z が前・底が y=0・単位 cm）。動かない。配布の材質と同じ光で */
const gltf = new Map<string, Promise<THREE.Group>>();
async function specimen(file: string, len: number): Promise<Built> {
  const url = `${BASE}specimen/${file}`;
  let p = gltf.get(url);
  if (!p) gltf.set(url, (p = new GLTFLoader().loadAsync(url).then((g) => g.scene)));
  const src = await p;
  const size = new THREE.Box3().setFromObject(src).getSize(new THREE.Vector3());
  const k = len / Math.max(size.x, size.z);
  let tris = 0, verts = 0, texW = 0, texH = 0;
  src.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    verts += g.getAttribute('position').count;
    const mat = m.material as THREE.MeshStandardMaterial;
    const img = mat.map?.image as { width: number; height: number } | undefined;
    if (img) { texW = img.width; texH = img.height; }
    // 標本の色は写真測量の色（撮影の光を含む）を焼いたもの。比較ページの光だけでは暗い茶色が背景に沈むので、
    // 色の 35% を自分で光らせる（本編の描画は変えない。比較ページで形と模様を読むため）
    if (mat.map && !mat.emissiveMap) { mat.emissiveMap = mat.map; mat.emissive.setScalar(0.35); mat.roughness = 0.75; mat.needsUpdate = true; }
  });
  const holder = new THREE.Group();
  const list: THREE.Object3D[] = [];
  const glb = performance.getEntriesByType('resource').find((e) => e.name.includes(file)) as PerformanceResourceTiming | undefined;
  const actors: Actors = {
    async ensure(n) {
      n = Math.min(n, 64);
      while (list.length < n) {
        const c = src.clone();
        c.scale.setScalar(k);
        holder.add(c);
        list.push(c);
      }
      list.forEach((c, i) => (c.visible = i < n));
    },
    step(_dt, _t, _m, place) { list.forEach((c, i) => { if (c.visible) c.position.copy(place(i)); }); },
    tris: () => tris * Math.min(instances, 64),
  };
  return {
    actors, extra: [holder, ...lights(1.3)], length: len,
    stats: { tris, verts, tex: `${texW}×${texH}（高精細標本から焼き直し）`, gpu: Math.round(texW * texH * 4 * 4 / 3), file: `${file} ${glb ? fmtKB(glb.encodedBodySize || glb.transferSize) : ''}（標本の実寸 ${(Math.max(size.x, size.z) * 10).toFixed(0)} mm。骨・動きなし）` },
  };
}

/**
 * ffish の可動モデル（Sketchfab から取得した glb をそのまま。骨・動き・材質・テクスチャを変えない）。
 * アカハライモリ：骨 97（四肢の逆運動学の目標つき）・動き「Animation」12.5 秒（メダカと組。メダカも骨 39 で同じ glb に入る）。
 * glb は −X が頭・Y が上・単位は無し（NoScaled）。比較ページでは +Z を頭に回し、イモリの長さ（吻端〜尾端）を len にそろえる。
 * prey = false でメダカを隠す（動きは同じ）。止まる：動きを止める。個体ごとに動きの時刻をずらす。
 */
// body = イモリの皮のノード名。それ以外の皮（メダカ「Result.001」。読み込みで名前の . が消える）は prey として扱う
const RIGGED = { newt: { file: 'ffish/newt.glb', body: 'Result', bones: 97, preyBones: 39 } } as const;
async function rigged(which: keyof typeof RIGGED, len: number, prey: boolean): Promise<Built> {
  const spec = RIGGED[which];
  const url = `${BASE}${spec.file}`;
  let p = gltfFull.get(url);
  if (!p) gltfFull.set(url, (p = new GLTFLoader().loadAsync(url)));
  const g = await p;
  const body = g.scene.getObjectByName(spec.body) as THREE.SkinnedMesh;
  const isBody = (o: THREE.Object3D) => o.name === spec.body;
  // 骨の初期値の姿勢で変形した後の体の箱（皮の形そのものの箱は骨の変形を含まず、見た目の大きさと合わない）。頭は −X
  g.scene.updateMatrixWorld(true);
  body.skeleton.update();
  body.computeBoundingBox();
  const bb = body.boundingBox!.clone().applyMatrix4(body.matrixWorld);
  const L = bb.max.x - bb.min.x, k = len / L;
  let tris = 0, texW = 0, texH = 0;
  g.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (!prey && !isBody(o))) return;
    tris += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
    const img = (m.material as THREE.MeshStandardMaterial).map?.image as { width: number; height: number } | undefined;
    if (img) { texW = img.width; texH = img.height; }
  });
  const clip = g.animations[0];
  const holder = new THREE.Group();
  const list: { o: THREE.Group; mixer: THREE.AnimationMixer }[] = [];
  const glb = performance.getEntriesByType('resource').find((e) => e.name.includes(spec.file)) as PerformanceResourceTiming | undefined;
  const actors: Actors = {
    async ensure(n) {
      n = Math.min(n, 16);
      while (list.length < n) {
        const c = skeletonClone(g.scene);
        c.traverse((o) => { o.frustumCulled = false; if (!prey && (o as THREE.Mesh).isMesh && !isBody(o)) o.visible = false; });
        // −X の頭を +Z へ。体の中心を原点・腹（静止姿勢の最も低い所）を y = 0 へ
        c.position.set(-(bb.max.x + bb.min.x) / 2, -bb.min.y, -(bb.max.z + bb.min.z) / 2);
        const o = new THREE.Group();
        const turn = new THREE.Group();
        turn.rotation.y = Math.PI / 2;
        turn.scale.setScalar(k);
        turn.add(c);
        o.add(turn);
        const mixer = new THREE.AnimationMixer(c);
        mixer.clipAction(clip).play();
        mixer.setTime((list.length * 2.3) % clip.duration);
        holder.add(o);
        list.push({ o, mixer });
      }
      list.forEach((a, i) => (a.o.visible = i < n));
    },
    step(dt, _t, m, place) {
      list.forEach((a, i) => {
        if (!a.o.visible) return;
        a.o.position.copy(place(i));
        if (m.id !== 'still') a.mixer.update(dt);
      });
    },
    tris: () => tris * Math.min(instances, 16),
  };
  return {
    actors, extra: [holder, ...lights(1.3)], length: len,
    stats: { tris, verts: 0, tex: `${texW}×${texH} × ${prey ? 2 : 1}（配布の材質のまま）`, gpu: Math.round(texW * texH * 4 * 4 / 3) * (prey ? 2 : 1), file: `${spec.file} ${glb ? fmtKB(glb.encodedBodySize || glb.transferSize) : ''}（骨 ${spec.bones}${prey ? `＋メダカ ${spec.preyBones}` : ''}・動き ${clip.duration.toFixed(1)} 秒を配布のまま再生。16 匹まで）` },
  };
}
const gltfFull = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>>();

/** 配布のアオリイカ：squid-kit.js の createSquid そのまま（輪郭・3 方向の写真・ひれの波・ジェット・墨・体色。自分で泳ぎ、カメラが追う） */
let squidLoad: Promise<typeof import('../vendor/creature-kit/squid-kit')> | null = null;
const SQUID_MOTION: Record<string, string> = { swim: 'forward', turn: 'turn', pivot: 'turn', dart: 'escape', still: 'hover' };
async function squid(): Promise<Built> {
  // 疑似餌（egi/）は同梱しない：読めなければキットが無しで動く（data: で 404 を出さない）
  squidLoad ??= import('../vendor/creature-kit/squid-kit').then(async (kit) => { await kit.loadSquids((f) => (f.startsWith('squid/') ? `${BASE}${f}` : 'data:,'), ['aori']); return kit; });
  const kit = await squidLoad;
  const holder = new THREE.Group();
  let a: SquidActor | null = null;
  let mo = '';
  const c = new THREE.Vector3();
  const make = () => {
    a?.dispose();
    a = kit.createSquid('aori', { home: new THREE.Vector3(0, 0.25, 0), floorY: -0.6 });
    holder.add(a.object);
    mo = '';
  };
  make();
  const len = a!.mantleLength;
  const files = performance.getEntriesByType('resource').filter((e) => e.name.includes('/squid/aori')) as PerformanceResourceTiming[];
  return {
    actors: {
      async ensure() { /* 1 匹（キットが場面の座標で泳ぐ） */ },
      step(dt) {
        const want = SQUID_MOTION[motion] ?? 'hover';
        if (want !== mo) { a!.setMotion(want); mo = want; }
        a!.update(dt);
        // 逃げて遠くへ行ったら戻る（キットは home へ戻るが、比較の画角から外れないように）
        if (a!.getCenter(c).length() > 3) make();
      },
      tris: () => a!.triangles,
    },
    extra: [holder, ...lights()], length: len, frame: 1.9, focus: () => a!.getCenter(c),
    stats: { tris: a!.triangles, verts: 0, tex: '写真 背・腹・横（輪郭 JSON へ投影）', gpu: 0, file: `aori.json と写真 ${fmtKB(files.reduce((n, e) => n + (e.encodedBodySize || e.transferSize), 0))}。形・動き・発色は配布の squid-kit.js のまま（1 匹。疑似餌は同梱しない）` },
  };
}

/** 本編の既存の形（頂点色）を動かさずに：イモリ（newtModel）・ザリガニ（crayfishModel。外敵の今の形） */
async function oldStatic(which: 'newt' | 'crayfish', len: number): Promise<Built> {
  const m = which === 'newt' ? buildNewt() : buildCrayfishMesh(CrayView.shape(1));
  const g = triGeometry(m);
  g.computeBoundingBox();
  const b = g.boundingBox!, L = Math.max(b.max.z - b.min.z, b.max.x - b.min.x);
  g.translate(-(b.max.x + b.min.x) / 2, -b.min.y, -(b.max.z + b.min.z) / 2);
  g.scale(len / L, len / L, len / L);
  return { geo: g, length: len, stats: { ...triStats(m), file: `${which === 'newt' ? '旧版' : '本編'}の ${which === 'newt' ? 'newtModel.buildNewt（泳ぎ・歩き・捕食は AquaNewt）' : 'crayfishModel.buildCrayfishMesh（20 骨。把持・欠損・再生は AquaCrayfish）'}を静止で` } };
}

const oldFish = async (): Promise<Built> => { const m = buildFishMesh(); return { geo: triGeometry(m), length: FISH_LEN, stats: triStats(m) }; };
const oldShrimp = async (): Promise<Built> => { const m = buildShrimpMesh(); return { geo: triGeometry(m), length: SHRIMP_LEN, stats: triStats(m) }; };

const STATUS_JA = { trial: '試作', specimen: '標本', reuse: '既存を再利用', approved: '造形承認', introduced: '本編へ導入', adopted: '正式採用' } as const;
const statusJa = (r: RosterEntry): string => STATUS_JA[r.status] + (r.provisional ? '（暫定）' : '');
/** まとめて比較の枠：種ごとに、いちばん品質の高い形（キットは本編の描画へつないだ修正、標本、既存） */
function rosterPanel(r: RosterEntry): Panel {
  // 標本で比べる種は標本の実測（specimenMm）、それ以外は本編の基準個体の大きさ
  const mm = r.source.kind === 'specimen' ? r.specimenMm ?? r.mm : r.mm;
  const note = `${mm} mm（${r.measure.replace(/（.*$/, '')}）・${statusJa(r)}`;
  const L = (k: Built) => ({ ...k, realMm: mm });
  const fish = (id: string): Panel => ({ label: r.ja, note, kind: 'kitFix', make: async () => L(await kitFix(id, `${BASE}fish/`)) });
  switch (r.id) {
    // 長い第2胸脚と触角が体長の倍ほど張り出すので、画角は体長の 1.7 倍で
    case 'tenaga': return { label: r.ja, note, kind: 'shrimpOrig', make: async () => L({ ...(await kitShrimp(false, 'tenaga')), frame: 1.7 }) };
    case 'crayfish': return { label: r.ja, note, kind: 'specimen', make: async () => L(await specimen('crayfish.glb', FISH_LEN * 1.4)) };
    case 'kawanina': return { label: r.ja, note, kind: 'specimen', make: async () => L(await specimen('kawanina.glb', FISH_LEN)) };
    case 'star': return { label: r.ja, note, kind: 'specimen', make: async () => L(await specimen('star.glb', FISH_LEN * 1.2)) };
    case 'newt': return { label: r.ja, note, kind: 'rigged', make: async () => L(await rigged('newt', FISH_LEN * 1.4, false)) };
    case 'aori': return { label: r.ja, note, kind: 'squidOrig', make: async () => L(await squid()) };
    default: return fish(r.id);
  }
}
const credits = (ids: string[]) => ids.map((id) => rosterById(id)?.source.credit).filter(Boolean).join('　');
/** キットの魚 1 種の比較（旧・配布・修正）。メダカと同じ並び */
function kitFishSubject(id: string, kitName: string): Subject {
  const r = rosterById(id)!;
  return {
    // 配布キットの目録に無い魚（KitFish.EXTRA_FISH：キットの手順で作った試作）は頭の写真が無く、出典も配布キットではない
    id, name: r.source.kind === 'kit' ? `${r.ja}（なちゃっと Fish Kit「${kitName}」・${statusJa(r)}）` : `${r.ja}（${r.source.label}・${statusJa(r)}）`, game: r.game,
    real: r.source.kind === 'kit'
      ? { src: `${BASE}fish/${kitName}_head.webp`, caption: `配布キットの頭の写真（目・口・えらぶた）。基準個体 ${r.mm} mm（${r.measure}）。生態：${r.body}`, link: ['配布元のギャラリー', `${KIT_SITE}models-gallery.html`] }
      : { src: '', caption: `基準個体 ${r.mm} mm（${r.measure}）。生態：${r.body}。未：${r.todo}` },
    panels: [
      { label: '旧', note: '従来の小魚（同じ大きさで比較）', kind: 'oldFish', make: oldFish },
      { label: '配布', note: 'fish-kit.js の createFish そのまま', kind: 'kitOrig', make: () => kitOrig(id, `${BASE}fish/`) },
      { label: '修正', note: '配布の形・シェーダー・動きを本編の描画へ', kind: 'kitFix', make: () => kitFix(id, `${BASE}fish/`) },
    ],
  };
}

const SUBJECTS: Subject[] = [
  {
    id: 'batch', name: 'カニ以外の生き物 12 種（まとめて比較・2026-12-13）', batch: true,
    real: { src: '', caption: `各種のいちばん品質の高い形を同じ動き・同じ向きで並べる（キットの魚は本編の描画、テナガエビ・アオリイカは配布のまま、標本は焼き直した軽量版、イモリは ffish の可動版を配布の動きのまま）。「大きさ」を実寸比にすると基準個体の大きさの差が見える。標本のクレジット：${credits(['crayfish', 'kawanina', 'star'])}`, link: ['制作の記録', 'https://github.com/kitamiya1/ParticlePixelPlayground/blob/main/docs/aquarium/creature-batch/report.md'] },
    panels: CREATURE_ROSTER.filter(r => !r.wave).map(rosterPanel),
  },
  {
    id: 'fish1215', name: '出会える魚 13 種（配布キット・試作・2026-12-15）', batch: true,
    real: { src: '', caption: '渓流・池・河口・磯の魚。形・頂点シェーダー・泳ぎ（FishActor）は配布キットのまま、泳ぎ方と習性は本編（AquaSwim・AquaLife）。「大きさ」を実寸比にすると基準個体の差が見える。本編の習性（砂に潜る・石にとまる・膨らむ・巣穴）は生き物検証場で', link: ['制作の記録', 'https://github.com/kitamiya1/ParticlePixelPlayground/blob/main/docs/aquarium/creature-roster/report.md'] },
    panels: CREATURE_ROSTER.filter(r => r.wave === '2026-12-15').map(rosterPanel),
  },
  {
    id: 'fish1216', name: '2026-12-16 の魚 9 種（ブラックバス・アロワナ・コイと錦鯉・イシガキカエルウオ。試作）', batch: true,
    real: { src: '', caption: '池・熱帯の大きな淡水槽の魚。形・頂点シェーダー・泳ぎ（FishActor）は配布キットのまま、泳ぎ方と習性（待ち伏せの突進・水面の跳躍・底をあさる）は本編（AquaSwim・AquaLife.bigFish）。基準個体は若魚（全長 150〜180 mm）。イシガキカエルウオは同種の素材が無いため配布キットの手順で作った（全長 50 mm）' },
    panels: CREATURE_ROSTER.filter(r => r.wave === '2026-12-16').map(rosterPanel),
  },
  ...CREATURE_ROSTER.filter(r => r.wave === '2026-12-15' || r.wave === '2026-12-16').map(r => kitFishSubject(r.id, r.id)),
  kitFishSubject('dojou', 'dojou'),
  kitFishSubject('guppy', 'guppy'),
  kitFishSubject('cardinal', 'cardinal'),
  kitFishSubject('kakurekumanomi', 'kakurekumanomi'),
  kitFishSubject('mahaze', 'mahaze'),
  {
    id: 'tenaga', name: 'テナガエビ（なちゃっと Squid & Shrimp Kit・造形承認）',
    real: { src: `${BASE}tenaga/body_top.webp`, caption: '配布キットの写真（上）。殻の色はこの写真と斜めの写真の投影。長い第2胸脚・触角・脚の逆運動学は配布のまま', link: ['国立環境研究所 琵琶湖の標本（テナガエビ）', 'https://www.nies.go.jp/biwako_specimens/contents/species.php?spid=57'] },
    panels: [
      // 3 枠とも同じ体長・同じ画角（テナガエビの腕と触角が入るよう体長の 1.7 倍）
      { label: '旧', note: '本編のエビ（SDF・頂点色。同じ体長）', kind: 'oldShrimp', make: async () => ({ ...(await oldShrimp()), frame: 1.7 }) },
      { label: 'レッドビー', note: '主水槽の標準（配布の材質で比べる）', kind: 'shrimpOrig', make: async () => ({ ...(await kitShrimp(false)), frame: 1.7 }) },
      { label: '配布', note: 'shrimp-kit.js の骨つき glb と材質のまま', kind: 'shrimpOrig', make: async () => ({ ...(await kitShrimp(false, 'tenaga')), frame: 1.7 }) },
    ],
  },
  {
    id: 'crayfish', name: 'アメリカザリガニ（本編の外敵と ffish 標本・造形承認（暫定））',
    real: { src: '', caption: `標本：${rosterById('crayfish')!.source.credit}。体色は赤〜茶の画素だけ色相を赤（0°）の側へ 0.4 倍に縮め、彩度 1.35 倍・明るさ 1.15 倍（掛け算なので模様と濃淡は残る。docs/aquarium/creature-batch/recolor.py）。3 枠とも鋏の先〜尾扇の長さをそろえ、斜め上から寄って自動で回す（鋏・歩脚・腹節を見る）` },
    // 2026-12-13 の再評価用：以前は斜め 0.25 rad の低い角度で画面の 3 分の 1 ほど、暗い茶色が暗い背景に沈んで形が読めなかった
    view: { yaw: 0.9, pitch: 0.62, zoom: 1.35, turn: true },
    panels: [
      { label: '本編', note: '今の外敵の形（20 骨・把持・欠損・再生つき）', kind: 'oldStatic', make: () => oldStatic('crayfish', FISH_LEN * 1.4) },
      { label: '標本', note: '138 万面 → 3 万三角形・2048²。体色を赤へ寄せた（模様・濃淡は保つ。2026-12-13）', kind: 'specimen', make: () => specimen('crayfish.glb', FISH_LEN * 1.4) },
      { label: '標本（前の色）', note: '色を変える前の焼き直し（比べる用）', kind: 'specimen', make: () => specimen('crayfish_prev.glb', FISH_LEN * 1.4) },
    ],
  },
  {
    id: 'kawanina', name: 'カワニナ（ffish 標本・造形承認）',
    real: { src: '', caption: `標本：${rosterById('kawanina')!.source.credit}。本編では数画素なので既存の形を維持し、標本は図鑑・比較用` },
    panels: [{ label: '標本', note: '60 万面 → 4,000 三角形・512²', kind: 'specimen', make: () => specimen('kawanina.glb', FISH_LEN) }],
  },
  {
    id: 'star', name: 'イトマキヒトデ（ffish 標本・造形承認）',
    real: { src: '', caption: `標本：${rosterById('star')!.source.credit}` },
    panels: [{ label: '標本', note: '72 万面 → 16,000 三角形・1024²（背面の青と朱の斑）', kind: 'specimen', make: () => specimen('star.glb', FISH_LEN * 1.2) }],
  },
  {
    id: 'aori', name: 'アオリイカ（なちゃっと Squid & Shrimp Kit・造形承認）',
    real: { src: '', caption: '配布キットの輪郭 JSON と背・腹・横の写真から作る形（glb は無い）。動き：泳ぐ＝前へ・曲がる＝その場で回る・逃げる＝墨とジェット・止まる＝ホバリング', link: ['配布元のギャラリー', `${KIT_SITE}models-gallery.html#other`] },
    panels: [{ label: '配布', note: 'squid-kit.js の createSquid そのまま', kind: 'squidOrig', make: squid }],
  },
  {
    id: 'newt', name: 'アカハライモリ（本編の形と ffish の可動版・造形承認（暫定））',
    real: { src: '', caption: `可動版：${rosterById('newt')!.source.credit}。glb の骨・動き・材質・テクスチャはそのまま（動きはメダカと組になった 12.5 秒の 1 本）。3 枠とも吻端〜尾端の長さをそろえる。動き「止まる」で動きを止めて形を見る`, link: ['配布元（Sketchfab・CC0）', 'https://sketchfab.com/3d-models/cc0-japanese-fire-bellied-newt-162a62976ebd4b7180db6723564b72ab'] },
    view: { yaw: 0.9, pitch: 0.45, zoom: 1.2 },
    panels: [
      { label: '旧版', note: '従来のイモリの形（頂点色。泳ぎ・歩き・捕食は AquaNewt。ここでは静止）', kind: 'oldStatic', make: () => oldStatic('newt', FISH_LEN * 1.4) },
      { label: '可動版', note: 'ffish の glb をそのまま（骨 97・動き・テクスチャ 2048²）。メダカは隠す', kind: 'rigged', make: () => rigged('newt', FISH_LEN * 1.4, false) },
      { label: '可動版（配布の場面）', note: '同じ glb のメダカも出す（配布の動きの全体）', kind: 'rigged', make: () => rigged('newt', FISH_LEN * 1.4, true) },
    ],
  },
  {
    id: 'redbee-life', name: 'レッドビーの暮らし（配布・従来・改善＝本編の標準）', life: true, game: 'aquarium.html?nosave',
    real: { src: `${BASE}shrimp/body_side.webp`, caption: '配布キットの写真（横）。動きの参考：Wikimedia Commons の Crystal red shrimp の動画（The Nature Box・CC BY 4.0）', link: ['参考動画', 'https://commons.wikimedia.org/wiki/File:Crystal_red_shrimp_(Caridina_cantonensis).webm'] },
    panels: [
      { label: '配布', note: 'キット自身の歩き回り', kind: 'shrimpFix', make: () => lifePanel('kit') },
      { label: '従来', note: '本編の今のエビの動きを渡すだけ', kind: 'shrimpFix', make: () => lifePanel('prev') },
      { label: '改善', note: '本編の標準：習性＋体の上乗せ＋間引き', kind: 'shrimpFix', make: () => lifePanel('new') },
    ],
  },
  {
    id: 'medaka-swim', name: 'メダカの泳ぎ（水流・群れ。旧と新の動き）', swim: true, game: 'aquarium.html?nosave',
    real: { src: 'atlas:', caption: '配布 glb のテクスチャ（形は修正と同じ。違いは動きだけ）', link: ['配布元の水槽（なちゃっと水族館・日本の淡水魚）', `${KIT_SITE}japan-fresh-tank.html`] },
    panels: [
      { label: '旧の動き', note: '輪を回る目標へ速度で寄る', kind: 'kitFix', make: () => swimPanel(true) },
      { label: '新しい動き', note: '泳ぐ体＋メダカの行動＋水流', kind: 'kitFix', make: () => swimPanel(false) },
    ],
  },
  {
    id: 'medaka', name: 'メダカ（本編の標準モデル）', game: 'aquarium.html?nosave',
    real: { src: 'atlas:', caption: '配布 glb のテクスチャ（キットがひれの付け根を塗り足した後。2048×1280 を縮小表示）', link: ['国交省 大戸川の調査（メダカの全長）', 'https://www.kkr.mlit.go.jp/daido/gaiyo/about/env-commit/mf3iqs000000046b-att/an_5-1-6-2_kekka_doubutsu-2.pdf#page=43'] },
    panels: [
      { label: '旧', note: '従来の小魚（SDF・頂点色）', kind: 'oldFish', make: oldFish },
      { label: '配布', note: 'fish-kit.js の createFish そのまま', kind: 'kitOrig', make: () => kitOrig('medaka', `${BASE}fish/`) },
      { label: '修正', note: '配布の形・シェーダー・動きを本編の描画へ', kind: 'kitFix', make: () => kitFix('medaka', `${BASE}fish/`) },
    ],
  },
  {
    id: 'takahaya', name: 'タカハヤ（制作キットで新規制作・造形承認）', game: 'aquarium.html?nosave&kitfish=takahaya',
    real: { src: `${BASE}ref/takahaya_ref.jpg`, caption: 'Codex の生成画像（制作の基準。実物の写真ではない）', link: ['Honda 釣魚図鑑（タカハヤ：通常 10 cm）', 'https://www.honda.co.jp/fishing/picture-book/takahaya/'] },
    panels: [
      { label: '旧', note: '従来の小魚（同じ大きさで比較）', kind: 'oldFish', make: oldFish },
      { label: '配布', note: 'fish-kit.js で動かす（キットの一覧へ足して）', kind: 'kitOrig', make: () => kitOrig('takahaya', `${BASE}fish/`) },
      { label: '修正', note: '同じ形・動きを本編の描画へ', kind: 'kitFix', make: () => kitFix('takahaya', `${BASE}fish/`) },
    ],
  },
  {
    id: 'redbee', name: 'レッドビーシュリンプ（配布モデル）', game: 'aquarium.html?nosave',
    real: { src: `${BASE}shrimp/body_side.webp`, caption: '配布キットの写真（横）。殻の色はこの写真と上からの写真の投影', link: ['配布キットのギャラリー', `${KIT_SITE}models-gallery.html#other`] },
    panels: [
      { label: '旧', note: '本編のエビ（SDF・頂点色）', kind: 'oldShrimp', make: oldShrimp },
      { label: '不採用', note: '輪郭のロフト＋ベジェ曲線の管の脚', kind: 'redbee', make: redBee },
      { label: '配布', note: 'shrimp-kit.js の骨つき glb と材質のまま', kind: 'shrimpOrig', make: () => kitShrimp(false) },
      { label: '修正', note: '同じ骨と動きを本編の色の決め方で', kind: 'shrimpFix', make: () => kitShrimp(true) },
    ],
  },
  {
    id: 'glasscat', name: 'グラスキャット（透明感の試験）',
    real: { src: 'atlas:', caption: '配布 glb のテクスチャ（体の透明度を持つ。ディザで描く）', link: ['キットのギャラリー', `${KIT_SITE}models-gallery.html`] },
    panels: [
      { label: '旧', note: '従来の小魚', kind: 'oldFish', make: oldFish },
      { label: '配布', note: 'fish-kit.js そのまま（外部から読む）', kind: 'kitOrig', make: () => kitOrig('glasscat', `${KIT_SITE}fish/v2/`) },
      { label: '修正', note: '本編の描画へ（体の透明度はディザ）', kind: 'kitFix', make: () => kitFix('glasscat', `${KIT_SITE}fish/v2/`) },
    ],
  },
];

// ---------------- 材質 ----------------
const COMMON_V = /* glsl */ `
attribute vec3 aColor;
attribute vec2 aMisc;
attribute vec2 iAnim;
uniform float uTime, uAct, uWalk, uRate;
varying vec3 vColor, vN, vW;
varying float vPart;
`;
function vertexShader(kind: Kind, glsl = ''): string {
  const body: Partial<Record<Kind, string>> = {
    kitFix: 'kitSwim(iAnim.x, p, n);',
    oldFish: `float tail = aMisc.y; float sw = sin(ph + p.z * 16.0) * (0.012 + tail * 0.05) * (0.7 + uAct * 0.8); p.x += sw; n.x += cos(ph + p.z * 16.0) * tail * 0.6;`,
    oldShrimp: `float tail = aMisc.y; float bob = sin(ph) * 0.006 * (1.0 - uAct); p.y += bob * (0.5 + tail) - tail * tail * uAct * 0.07 * (0.6 + 0.4 * sin(ph * 2.0)); p.z += tail * uAct * 0.035;`,
    redbee: 'redBee(p, n, ph, uAct, uWalk); vPart = aBone;',
  };
  return `${COMMON_V}
${glsl}
void main() {
  vec3 p = position, n = normal;
  float ph = uTime * uRate + iAnim.x;
  vColor = aColor;
  vPart = 0.0;
  ${body[kind] ?? ''}
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
}
const LIGHT = /* glsl */ `
uniform float uPixel;
uniform vec3 uLightDir;
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
vec3 labLit(vec3 base, vec3 n) {
  float sun = max(dot(n, normalize(uLightDir)), 0.0);
  float hemi = 0.5 + 0.5 * n.y;
  vec3 c = base * (0.42 + 0.35 * hemi + 0.55 * sun);
  // 水の色へ少し寄せる（本編の水中の霞の代わり）
  c = mix(c, vec3(0.16, 0.36, 0.42), 0.12);
  if (uPixel > 0.5) c = floor(c * 7.0 + bayer4(gl_FragCoord.xy) - 0.5 + 0.5) / 7.0;
  return c;
}
`;
const FRAG = /* glsl */ `
uniform float uGlass;
varying vec3 vColor, vN, vW;
varying float vPart;
${LIGHT}
#ifdef KIT
${KIT_FISH_FRAG_HEAD}
#endif
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 base = vColor;
#ifdef KIT
  vec4 t = texture2D(uKitMap, vKitUv);
  float d = bayer4(gl_FragCoord.xy) * 0.96 + 0.02;
  // ガラスの体は透明度をディザで。縁（視線とかすめる所）は濃く：薄い膜が重なって見える分
  if (uGlass > 0.5 && kvPart < 0.5) {
    float rim = 1.0 - abs(dot(n, normalize(cameraPosition - vW)));
    if (min(t.a * 1.3 + rim * rim * 0.7, 1.0) < d) discard;
  }
  else if (kitFishAlpha(t.a, d) < 0.5) discard;
  base = t.rgb;
#endif
#ifdef REDBEE
  // 付属肢（10 以上）の白く透ける所はディザで抜く（赤い帯は残す）。殻は不透明
  if (vPart > 9.5) {
    float pale = 1.0 - clamp((base.r - base.g) * 2.2, 0.0, 1.0);
    if (pale * 0.55 > bayer4(gl_FragCoord.xy)) discard;
  }
#endif
  gl_FragColor = vec4(labLit(base, n), 1.0);
}`;
/** 修正のレッドビー：本編の meshFragment と同じ色の決め方（KIT_SHRIMP_FRAG）に、比較ページの光 */
const SHRIMP_FRAG = /* glsl */ `
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vMisc;
${LIGHT}
${KIT_SHRIMP_FRAG_HEAD}
void main() {
  vec3 n = normalize(vNormal);
  vec3 base = vColor;
${KIT_SHRIMP_FRAG}
  gl_FragColor = vec4(labLit(base, n), 1.0);
}`;

function material(kind: Kind, b: Built) {
  const defines: Record<string, string> = {};
  if (kind === 'kitFix') defines.KIT = '';
  if (kind === 'redbee') defines.REDBEE = '';
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, ...(b.uniforms ?? {}), uGlass: { value: b.glass ? 1 : 0 } },
    defines,
    vertexShader: vertexShader(kind, b.glsl),
    fragmentShader: FRAG,
    side: kind === 'kitFix' ? THREE.DoubleSide : THREE.FrontSide,
  });
}

// ---------------- 場面 ----------------
const canvas = $<HTMLCanvasElement>('#lab');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setClearColor(0x0f2a33);
const gl = renderer.getContext() as WebGL2RenderingContext;
const timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
const shared = {
  uTime: { value: 0 }, uAct: { value: 0.3 }, uWalk: { value: 0 }, uRate: { value: 6 },
  uPixel: { value: 0 }, uLightDir: { value: new THREE.Vector3(0.4, 1, 0.6) },
};

interface Live {
  panel: Panel;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  meshes: THREE.InstancedMesh[];
  built: Built | null;
  error?: string;
  gpuMs: number;
  cpuMs: number;
  calls: number;
  queries: WebGLQuery[];
  /** レッドビーの暮らし：動き（行動＋キットの姿勢）にかかる時間（ms・なめらか）・寄るときの注視点 */
  simMs?: number;
  at?: THREE.Vector3;
}
const _foc = new THREE.Vector3();
const scaleView = new ScaleView();
/** レッドビーの暮らし：1 匹目に寄って追う（URL の follow でも） */
let follow = params.has('follow');
let lives: Live[] = [];
let subject = SUBJECTS.find(s => s.id === 'medaka')!;
let instances = [1, 8, 16, 64, 256].includes(Number(params.get('count'))) ? Number(params.get('count')) : 1;
let yaw = Number(params.get('yaw') ?? 0.55), pitch = Number(params.get('pitch') ?? 0.25), zoom = 1;
/** 自動で回す（動かない標本を一周見る。0.35 rad/s） */
let spin = params.has('spin');
let motion = params.get('motion') ?? 'swim';
let pixel = params.has('pixel') ? Number(params.get('pixel')) || 4 : 0;
/** まとめて比較の大きさ：same = 枠ごとにそろえる・real = 実寸比 */
let sizeMode = params.get('size') === 'real' ? 'real' : 'same';
let maxMm = 1;

/** i 番の個体の置き場所（格子） */
function placeOf(l: Live) {
  const n = instances, side = Math.ceil(Math.sqrt(n));
  const gap = (l.built?.length ?? 0.4) * 1.25;
  const v = new THREE.Vector3();
  return (i: number) => v.set(((i % side) - (side - 1) / 2) * gap * 0.9, 0, (Math.floor(i / side) - (side - 1) / 2) * gap * 0.55);
}

function placeInstances(l: Live) {
  if (l.built?.swim) {
    l.built.swim.sim.reset(instances);
    return;
  }
  if (l.built?.life) {
    const lf = l.built.life, n = Math.min(64, instances);
    lf.herd.ready(n).then(() => lf.sim.reset(n));
    return;
  }
  const m4 = new THREE.Matrix4(), at = placeOf(l);
  for (const im of l.meshes) {
    im.count = instances;
    const ph = im.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute;
    for (let i = 0; i < instances; i++) {
      const p = at(i);
      im.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z));
      // 修正の魚は iAnim.x = 1 匹ごとの値の行（個体の番号）
      ph.setXY(i, l.built?.kit ? i : i * 1.7, 0);
    }
    im.instanceMatrix.needsUpdate = true;
    ph.needsUpdate = true;
  }
  l.built?.actors?.ensure(instances);
}

async function buildPanel(p: Panel): Promise<Live> {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  const live: Live = { panel: p, scene, cam, meshes: [], built: null, gpuMs: 0, cpuMs: 0, calls: 0, queries: [] };
  try {
    const b = await p.make();
    live.built = b;
    for (const o of b.extra ?? []) scene.add(o);
    const geos = b.geo ? (Array.isArray(b.geo) ? b.geo : [b.geo]) : [];
    for (const g of geos) {
      g.setAttribute('iAnim', new THREE.InstancedBufferAttribute(new Float32Array(400 * 2), 2));
      const im = new THREE.InstancedMesh(g, material(p.kind, b), 400);
      im.frustumCulled = false;
      scene.add(im);
      live.meshes.push(im);
    }
    placeInstances(live);
    if (b.actors) await b.actors.ensure(instances);
  } catch (e) {
    live.error = String((e as Error).message ?? e);
    console.error(e);
  }
  return live;
}

async function loadSubject(s: Subject) {
  const entering = s.swim && !subject.swim;
  const enteringLife = s.life && !subject.life;
  subject = s;
  $('#swimbar').hidden = !s.swim && !s.life;
  $('#motion').parentElement!.hidden = !!s.swim || !!s.life;
  $('#thick').parentElement!.hidden = !!s.swim || !!s.life;
  $('#night').parentElement!.hidden = !!s.life;
  $('#food').hidden = !s.life;
  $('#follow').hidden = !s.life;
  $('#size').parentElement!.hidden = !s.batch;
  if (s.life) {
    if (enteringLife && instances === 1 && !params.has('count')) { instances = 8; $<HTMLSelectElement>('#count').value = '8'; }
    if (!params.has('yaw')) { yaw = 0.25; pitch = 0.5; }
  }
  if (s.swim) {
    if (entering && instances === 1 && !params.has('count')) { instances = 16; $<HTMLSelectElement>('#count').value = '16'; }
    if (!params.has('yaw')) { yaw = 0.3; pitch = 0.32; }
  }
  if (s.view && !params.has('yaw')) { yaw = s.view.yaw; pitch = s.view.pitch; zoom = s.view.zoom ?? 1; spin = !!s.view.turn; }
  else if (!s.view) { zoom = 1; spin = params.has('spin'); }
  $('#spin').textContent = spin ? '回転を止める' : '自動で回す';
  for (const l of lives) for (const m of l.meshes) (m.material as THREE.Material).dispose();
  lives = [];
  $('#title').textContent = s.name;
  const shown = params.has('panel') && s.panels[Number(params.get('panel'))] ? [s.panels[Number(params.get('panel'))]] : s.panels;
  $('#panels').innerHTML = shown.map((p, i) => `<div class="tag" data-i="${i}"><b>${p.label}</b> ${p.note}<span class="err"></span><span class="live"></span></div>`).join('');
  $('#stats').innerHTML = '<tr><td colspan="7">読み込み中…</td></tr>';
  const ref = $<HTMLImageElement>('#refimg');
  ref.removeAttribute('src');
  if (s.real.src && !s.real.src.startsWith('atlas:')) ref.src = s.real.src;
  // 資料の写真が無い種（標本だけ）は、壊れた画像の印を出さない
  ref.hidden = !s.real.src;
  $('#refcap').innerHTML = `${s.real.caption}${s.real.link ? `　<a href="${s.real.link[1]}" target="_blank" rel="noopener">${s.real.link[0]} ↗</a>` : ''}`;
  const g = $<HTMLAnchorElement>('#gamelink');
  g.hidden = !s.game;
  if (s.game) g.href = `./${s.game}`;
  // ?panel=番号：その枠だけを大きく（動きを近くで見る）
  const only = params.has('panel') ? s.panels[Number(params.get('panel'))] : undefined;
  lives = await Promise.all((only ? [only] : s.panels).map(buildPanel));
  maxMm = Math.max(1, ...lives.map((l) => l.built?.realMm ?? 0));
  // 資料が「atlas:」なら、修正の形のテクスチャ（キットが準備した皮とひれ）をそのまま見せる
  const tex = s.real.src.startsWith('atlas:') ? lives.map((l) => l.built?.textures?.[0]).find(Boolean) : null;
  if (tex) {
    const img = tex.image as CanvasImageSource & { width: number; height: number };
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const x = c.getContext('2d')!;
    x.fillStyle = '#556'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0);
    ref.src = c.toDataURL('image/jpeg', 0.85);
  }
  lives.forEach((l, i) => {
    const tag = document.querySelector(`.tag[data-i="${i}"] .err`) as HTMLElement;
    tag.textContent = l.error ? `（読めません：${l.error}）` : '';
  });
  liveMetrics();
  writeStats();
  layout();
}

/** 泳ぎの比較：各枠の札に、今の速さ・止まっている数・群れの広がり・行動の内訳 */
function liveMetrics() {
  lives.forEach((l, i) => {
    const el = document.querySelector(`.tag[data-i="${i}"] .live`) as HTMLElement | null;
    if (el) el.textContent = l.built?.swim ? swimMetrics(l.built.swim.sim) : l.built?.life ? shrimpMetrics(l.built.life.sim) + `・描く ${l.built.life.herd.drawCalls} 回` : '';
  });
}

function writeStats() {
  const rows = lives.map((l) => {
    const s = l.built?.stats;
    if (!s) return `<tr><th>${l.panel.label}</th><td colspan="6">—</td></tr>`;
    const tris = l.built?.actors ? Math.round(l.built.actors.tris() / Math.max(1, Math.min(instances, 64))) : l.built?.life ? Math.round(l.built.life.herd.triangles / Math.max(1, l.built.life.sim.speeds.length)) : s.tris;
    return `<tr><th>${l.panel.label}</th><td>${tris.toLocaleString()}</td><td>${s.verts ? s.verts.toLocaleString() : '—'}</td><td>${s.tex}</td><td>${s.gpu ? fmtKB(s.gpu) : '0'}</td><td>${l.calls}</td><td>${l.gpuMs ? l.gpuMs.toFixed(2) : timerExt ? '計測中' : '—'}${l.simMs !== undefined ? `（動き ${l.simMs.toFixed(2)} ms）` : ''}</td></tr>`;
  });
  $('#stats').innerHTML = rows.join('') + `<tr><td colspan="7" class="small">${lives.map((l) => l.built ? `${l.panel.label}：${l.built.stats.file}` : '').filter(Boolean).join('　／　')}</td></tr>`;
}

// ---------------- 配置と描画 ----------------
let rects: { x: number; y: number; w: number; h: number }[] = [];
function layout() {
  const wrap = $('#stage');
  const W = wrap.clientWidth;
  const n = Math.max(1, lives.length);
  // 多くの種（まとめて比較）は格子に並べる
  const cols = n > 4 ? (W < 640 ? 2 : W < 1000 ? 3 : 4) : W < 640 ? 1 : n;
  const rows = Math.ceil(n / cols);
  const cw = W / cols, ch = n === 1 && lives[0]?.built?.life ? Math.min(560, cw * 0.62) : n > 4 ? Math.min(280, cw * 0.78)
    // 1〜2 枠（1 種を寄って見る・本編と標本の 2 枠）は高く：脚や鋏の形を見る
    : n <= 2 ? Math.min(n === 1 ? 480 : 440, cw * (n === 1 ? 0.6 : 0.8)) : Math.min(cols === 1 ? 230 : 340, cw * 0.8);
  // （幅は CSS の 100% のまま：縦のスクロールバーが後から出ても横へはみ出さない）
  canvas.style.height = `${ch * rows}px`;
  const pr = pixel ? 1 / pixel : Math.min(2, devicePixelRatio);
  renderer.setPixelRatio(pr);
  renderer.setSize(W, ch * rows, false);
  canvas.classList.toggle('pixel', !!pixel);
  rects = lives.map((_, i) => ({ x: (i % cols) * cw, y: Math.floor(i / cols) * ch, w: cw, h: ch }));
  document.querySelectorAll<HTMLElement>('.tag').forEach((t, i) => {
    const r = rects[i];
    if (!r) return;
    t.style.left = `${r.x + 6}px`;
    t.style.top = `${r.y + 6}px`;
    t.style.maxWidth = `${r.w - 12}px`;
  });
}
// 枠の幅が変わったら（回転・スクロールバーの出入りも）並べ直す
let lastW = 0;
new ResizeObserver(() => { const w = $('#stage').clientWidth; if (w !== lastW) { lastW = w; layout(); } }).observe($('#stage'));

/** 動きの選択 → 速さ・曲がる速さ・状態（配布・修正・旧で同じ） */
function motionOf(t: number): Motion {
  switch (motion) {
    case 'turn': return { id: motion, bl: 1.5, turn: 0.9 * Math.cos(t * 0.45), rate: 6, act: 0.35, walk: 1, shrimp: 'walk', air: 0 };
    // その場で向きを変える（魚はゆっくり進みながら小さく回る）。左右は 4.5 秒ごと
    case 'pivot': return { id: motion, bl: 0.2, turn: 1.4 * Math.sign(Math.cos(t * Math.PI / 4.5)), rate: 4, act: 0.25, walk: 1, shrimp: 'walk', air: 0 };
    case 'dart': return { id: motion, bl: 6, turn: 0, rate: 13, act: 1, walk: 0, shrimp: 'dart', air: 1 };
    case 'still': return { id: motion, bl: 0, turn: 0, rate: 1.2, act: 0, walk: 0, shrimp: 'idle', air: 0 };
    default: return { id: 'swim', bl: 1.5, turn: 0, rate: 6, act: 0.35, walk: 1, shrimp: 'walk', air: 0 };
  }
}

/** 通過が速すぎると気づく前に通り過ぎる。中央で少し減速して群れを横切る。 */
let scareT = -1;
const threat: Threat = { x: 0, y: 99, z: 0, speed: 0 };
function moveThreat(dt: number) {
  if (scareT < 0) { threat.x = threat.z = 0; threat.y = 99; threat.speed = 0; return; }
  scareT += dt;
  const k = scareT / 5;
  threat.x = (k - 0.5 + 0.05 * Math.sin(k * Math.PI * 2)) * TANK.w * 1.1;
  threat.y = TANK.h * 0.62; threat.z = 0; threat.speed = 3;
  if (k >= 1) scareT = -1;
}

/** レッドビーの暮らしの脅威：底すれすれを 4 秒で横切る（速い＝忍び寄りではない） */
const shrimpThreat: Threat = { x: 0, y: 99, z: 0, speed: 0 };
function moveShrimpThreat() {
  if (scareT < 0) { shrimpThreat.y = 99; shrimpThreat.speed = 0; return; }
  const k = scareT / 5;
  shrimpThreat.x = (k - 0.5) * SHRIMP_TANK.w * 1.1;
  shrimpThreat.z = -0.3 * REDBEE_BL;
  shrimpThreat.y = 0.6 * REDBEE_BL;
  shrimpThreat.speed = 3;
}

let last = performance.now(), frames = 0, acc = 0;
/** （検証用）止める：画面が隠れていて描画の間隔が粗いときに、advance で一定の刻みで進めて見る */
let paused = params.has('paused');
let skipDraw = false;
function frame(now: number) {
  const dt = paused ? 0 : Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  tick(dt);
  requestAnimationFrame(frame);
}

function tick(dt: number) {
  shared.uTime.value += dt;
  if (spin && !drag) yaw += 0.35 * dt;
  moveThreat(dt);
  moveShrimpThreat();
  const m = motionOf(shared.uTime.value);
  shared.uAct.value = m.act;
  shared.uWalk.value = m.walk;
  shared.uRate.value = m.rate;
  const H = renderer.domElement.height / renderer.getPixelRatio();
  renderer.setScissorTest(true);
  for (let i = 0; i < lives.length; i++) {
    const l = lives[i], r = rects[i];
    if (!r) continue;
    const b = l.built;
    // 修正の魚：個体ごとの FishActor に同じ動きを渡し、値をテクスチャへ
    if (b?.swim && b.kit) {
      b.swim.sim.step(dt, threat);
      b.swim.tank.tick(dt, shared.uTime.value);
      if (l.meshes[0]) drawSwim(b.swim.sim, b.kit, l.meshes[0], dt);
    } else if (b?.kit) {
      for (let k = 0; k < instances; k++) b.kit.school.drive(k, m.bl, m.turn);
      b.kit.school.step(dt, instances);
    }
    b?.actors?.step(dt, shared.uTime.value, m, placeOf(l));
    if (b?.life) {
      const t0 = performance.now();
      b.life.sim.step(dt, shrimpThreat);
      l.simMs = l.simMs ? l.simMs * 0.95 + (performance.now() - t0) * 0.05 : performance.now() - t0;
      b.life.tank.tick(dt, shared.uTime.value);
    }
    const y = H - r.y - r.h;
    renderer.setViewport(r.x, y, r.w, r.h);
    renderer.setScissor(r.x, y, r.w, r.h);
    l.cam.aspect = r.w / r.h;
    const len = b?.length ?? 0.4;
    if (b?.life) {
      const T = SHRIMP_TANK;
      // 寄る：1 匹目を体長の 3 倍ほどの距離から追う（なめらかに）
      const f = follow ? b.life.sim.focus(_foc) : _foc.set(0, T.h * 0.08, 0);
      const at = (l.at ??= f.clone()).lerp(f, follow ? Math.min(1, dt * 4) : 1);
      const dist = (follow ? REDBEE_BL * 3.2 : T.w * 1.25 / Math.min(1, l.cam.aspect * 0.64)) / zoom;
      l.cam.position.set(at.x + Math.sin(yaw) * Math.cos(pitch) * dist, at.y + Math.sin(pitch) * dist + (follow ? 0 : T.h * 0.1), at.z + Math.cos(yaw) * Math.cos(pitch) * dist);
      l.cam.lookAt(at.x, at.y + (follow ? REDBEE_BL * 0.15 : 0), at.z);
    } else if (b?.swim) {
      // 水槽全体が入る距離（縦長の枠では幅に合わせて引く）
      const dist = TANK.w * 1.32 / zoom / Math.min(1, l.cam.aspect * 0.64);
      l.cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist + TANK.h * 0.45, Math.cos(yaw) * Math.cos(pitch) * dist);
      l.cam.lookAt(0, TANK.h * 0.42, 0);
    } else {
      // まとめて比較の実寸比：いちばん大きな種に合わせて引く（小さな種ほど小さく見える）
      const real = subject.batch && sizeMode === 'real' && b?.realMm ? maxMm / b.realMm : 1;
      const span = len * (b?.frame ?? 1) * real * (instances > 1 ? Math.ceil(Math.sqrt(instances)) * 1.1 : 1);
      const dist = span * 2.9 / zoom;
      const f = b?.focus ? (l.at ??= new THREE.Vector3()).lerp(b.focus(), Math.min(1, dt * 3)) : _foc.set(0, len * 0.12, 0);
      l.cam.position.set(f.x + Math.sin(yaw) * Math.cos(pitch) * dist, f.y - len * 0.02 + Math.sin(pitch) * dist, f.z + Math.cos(yaw) * Math.cos(pitch) * dist);
      l.cam.lookAt(f);
    }
    l.cam.updateProjectionMatrix();
    // 本編と同じ共通の仕組み（AquaScale）：視野外を描かず、画面の大きさで形と姿勢の間隔を選ぶ
    if (b?.life) {
      scaleView.set(l.cam, r.h * renderer.getPixelRatio());
      b.life.herd.applyScale(scaleView, true);
    }
    const q = timerExt && !l.queries.length ? gl.createQuery() : null;
    if (q) gl.beginQuery(timerExt!.TIME_ELAPSED_EXT, q);
    const t0 = performance.now();
    renderer.info.reset();
    renderer.autoClear = true;
    if (!skipDraw) renderer.render(l.scene, l.cam);
    l.calls = renderer.info.render.calls;
    l.cpuMs = performance.now() - t0;
    if (q) { gl.endQuery(timerExt!.TIME_ELAPSED_EXT); l.queries.push(q); }
    const pq = l.queries[0];
    if (pq && gl.getQueryParameter(pq, gl.QUERY_RESULT_AVAILABLE)) {
      const ns = gl.getQueryParameter(pq, gl.QUERY_RESULT) as number;
      l.gpuMs = l.gpuMs ? l.gpuMs * 0.9 + ns / 1e6 * 0.1 : ns / 1e6;
      gl.deleteQuery(pq);
      l.queries.shift();
    }
  }
  renderer.setScissorTest(false);
  frames++;
  acc += dt;
  if (acc > 1) {
    $('#fps').textContent = `${Math.round(frames / acc)} fps（全体）`;
    frames = 0; acc = 0;
    writeStats();
    liveMetrics();
  }
}

// ---------------- 操作 ----------------
const sel = $<HTMLSelectElement>('#subject');
sel.innerHTML = SUBJECTS.map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
sel.onchange = () => loadSubject(SUBJECTS.find((s) => s.id === sel.value)!);
const bind = (id: string, f: (v: string) => void) => { const e = $<HTMLSelectElement>(id); e.onchange = () => f(e.value); return e; };
bind('#motion', (v) => (motion = v)).value = motion;
bind('#pixel', (v) => { pixel = Number(v); layout(); }).value = String(pixel);
bind('#count', (v) => { instances = Number(v); lives.forEach(placeInstances); }).value = String(instances);
bind('#tex', (v) => { texMax = Number(v); loadSubject(subject); }).value = String(texMax);
bind('#thick', (v) => { thick = Number(v); loadSubject(subject); }).value = String(thick);
bind('#size', (v) => (sizeMode = v)).value = sizeMode;
for (const [id, y, p] of [['#side', Math.PI / 2, 0.02], ['#angle', 0.55, 0.25], ['#top', 0.01, 1.35]] as const) $(id).onclick = () => { yaw = y; pitch = p; };
// 泳ぎの比較の水流（体長/秒）・向き（度）・乱れ・明かり。URL の flow / dir / turb / night でも
const flowSel = bind('#flow', (v) => (SWIM_LAB.flow = SHRIMP_LAB.flow = Number(v)));
const dirSel = bind('#flowdir', (v) => (SWIM_LAB.dir = SHRIMP_LAB.dir = Number(v)));
const turbSel = bind('#turb', (v) => (SWIM_LAB.turb = SHRIMP_LAB.turb = Number(v)));
const nightSel = bind('#night', (v) => (SWIM_LAB.night = v === '1'));
SWIM_LAB.flow = Number(params.get('flow') ?? 0); flowSel.value = String(SWIM_LAB.flow);
SWIM_LAB.dir = Number(params.get('dir') ?? dirSel.value); dirSel.value = String(SWIM_LAB.dir);
SWIM_LAB.turb = Number(params.get('turb') ?? 0); turbSel.value = String(SWIM_LAB.turb);
SWIM_LAB.night = params.get('night') === '1'; nightSel.value = SWIM_LAB.night ? '1' : '0';
SHRIMP_LAB.flow = SWIM_LAB.flow; SHRIMP_LAB.dir = SWIM_LAB.dir; SHRIMP_LAB.turb = SWIM_LAB.turb;
$('#scare').onclick = () => (scareT = 0);
let foodN = 0;
const feed = () => dropFood(lives.map((l) => l.built?.life?.sim).filter((x): x is ShrimpSim => !!x), foodN++);
$('#food').onclick = feed;
$('#follow').onclick = () => { follow = !follow; $('#follow').textContent = follow ? '水槽全体' : '1 匹に寄る'; };
$('#spin').onclick = () => { spin = !spin; $('#spin').textContent = spin ? '回転を止める' : '自動で回す'; };
$('#zoomin').onclick = () => (zoom = Math.min(4, zoom * 1.3));
$('#zoomout').onclick = () => (zoom = Math.max(0.4, zoom / 1.3));
let drag: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  yaw -= (e.clientX - drag.x) * 0.01;
  pitch = Math.max(-1.2, Math.min(1.4, pitch + (e.clientY - drag.y) * 0.01));
  drag = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerup', () => (drag = null));

const first = SUBJECTS.find((s) => s.id === params.get('id')) ?? subject;
sel.value = first.id;
loadSubject(first).then(() => requestAnimationFrame(frame));
// （検証用）
(window as unknown as { __lab: unknown }).__lab = {
  lives: () => lives, renderer, SWIM_LAB, SHRIMP_LAB, scare: () => (scareT = 0), feed,
  pause: (p = true) => { paused = p; },
  /** sec 秒を刻み h で進める（最後の刻みの絵が残る） */
  advance: (sec: number, h = 1 / 60) => {
    for (let t = 0; t < sec - 1e-9; t += h) { skipDraw = t + h < sec - 1e-9; tick(h); }
    skipDraw = false;
  },
};

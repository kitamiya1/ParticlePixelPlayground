import { Matrix4 } from 'three';
import { AquaComputer, handheldSensors } from './AquaComputer';
import { remnantBones, remnantLowPoly, type CrabRemnant } from './AquaCrabRemnant';
import { mountMoltComparison } from './AquaMoltDevelopmentUi';
import { moltNutrition, MOLT_DEVELOPMENT, planMolt, type MoltChange } from './AquaMoltDevelopment';
import { housePoint, MAIN_TANK_FIELD_ID } from './aquaConst';
import { HabitatCrabs } from './HabitatCrabs';
import { garden, advance } from './HabitatLife';
import { createWorldLife } from './AquaSave';
import { HabitatFerry } from './HabitatFerry';
import { visitWorld, residents as habitatSpecies } from './HabitatPlan';
import { TankSpace, tankCrabHit } from './AquaTankSpace';
import { tankBox, tankPlacements } from './AquaTankPlacement';
import { addFieldBodies, bodyMotion, bodyPose, fieldRider, poseChanged } from './AquaFieldBodies';
import { CrabAbility, actions } from './CrabAbility';
import { addPackingFoam } from './AquaFoam';
import { FractureSystem } from './AquaFracture';
import { FractureView } from './AquaFractureView';
import { COMPARE, registerCompare } from './AquaRenderCompare';
import { AquaCompareBoard } from './AquaCompareBoard';
// 水槽探検ゲーム（aquarium.html）の入口。描画方式の比較（index.html）とは別ページで、比較機能には手を入れない。
// 入力は既存の Input / TouchControls、描画は方式 F v2 の部品（PixelPipeline・SurfelRenderer・LIGHTING_CHUNK・
// MeshBuild の Surface Nets）を使う。

import '../style.css';
import './aquarium.css';
import './aqua-status.css';
import { blankJournal, FieldJournal, framePrize } from './AquaJournal';
import { journalWalk, propKey } from './JournalWalk';
import { ROOM_NAMES } from './ApartmentPlan';
import { hostMode, workshopHome, type Body } from './coop/Link';
import { isTravel } from './coop/Link';
import { comeHome, reserve } from './coop/Visit';
import type { Resident } from './AquaSave';
import { installRoom } from './coop/Host';
import { besideRod, Partner } from './coop/Partner';
import { AquaFriends, FRIEND_TUNE } from './AquaFriends';
import { FriendPanel } from './FriendPanel';
import { clamp, hex, smoothstep } from '../core/math';
import { Input } from '../game/Input';
import { AquaFront, BRAND } from './AquaFront';
import { AquaHints } from './AquaHints';
import { DEFAULT_SETTINGS, type RenderSettings } from '../settings';
import { aquariumPost, aquariumPixelScale } from './AquaPixel';
import { isTouchDevice, TouchControls, touchIcon } from '../ui/TouchControls';
import { AquaCamera, type CamView } from './AquaCamera';
import { AquaCreative, CreativeBoard, type CreativeMode, type Destination } from './AquaCreative';
import { nextView, VIEW_ICON, VIEW_LABEL, ViewPicker, ViewToast } from './AquaCamPicker';
import { AquaLife, SHRIMP_GRIP_Y } from './AquaLife';
import { GROUP_CAP, isKitFish, loadCreatureModels, loadKitFishModel } from './AquaModelTrial';
import { KitPlantView, registerKitPlants } from './KitPlants';
import { BOTTOM_KINDS, BottomFishLife } from './AquaBottomFish';
import { buildFrog } from './frogModel';
import { STROKE_TUNE } from './FrogStroke';
import { FROG_TUNE, FrogGrip, FrogLife } from './AquaFrog';
import { buildNewt } from './newtModel';
import { NEWT_TUNE, NewtGrip, NewtLife } from './AquaNewt';
import { TENAGA_TUNE, TenagaGrip, TenagaLife } from './AquaTenaga';
import { HERMIT_TUNE, HermitLife } from './AquaHermit';
import { buildBottomFish } from './bottomFishModel';
import { withCellScale, type TriMesh } from '../render/pixelmesh/MeshBuild';
import { keepCoarse, lodLevels, SCALE, SCALE_STATS, SIM, SIM_STATS } from './AquaScale';
import { buildAquariumMeshes, buildAquariumSurfels, buildFieldBodyLod, buildMeshLod, buildBuddyMesh, buildBurrowMesh, buildCaddisCaseMesh, buildCaddisLarvaMesh, buildCrabMesh, buildFindsMesh, buildFishMesh, buildGlowMesh, buildMayflyMesh, buildPlanariaMesh, buildPropMeshes, buildShrimpMesh, buildSnailMesh } from './AquariumBuild';
import { FRESH_CAP, FRESH_TUNE, FreshGrab, FreshLife, freshRadius, registerFreshTunables, type Critter } from './AquaFresh';
import { createTankPopulation, FISH_KINDS, HABITATS, HOME_TANK, SPECIES } from './AquaPopulation';
import { BUDDY_DESC, BUDDY_ID, BUDDY_NAME, BuddySystem, type BuddyPrompt } from './AquaBuddy';
import { CLAW_TUNE, GrabSystem, PROP_KIND, PropSystem, qrot, type GrabCreature, type GrabSystem as GS, type Prop, type PropKind, type Tow } from './AquaGrab';
import { EatSystem, FOOD_KIND, foodNutrition, type EatClaw, type EatTarget, type Food } from './AquaEat';
import type { Fish, Shrimp } from './AquaLife';
import { AquaAudio, AudioMenu } from './AquaAudio';
import { CrabSoundscape } from './audio/CrabSoundscape';
import { WaterMotion } from './audio/WaterMotion';
import { distanceGain } from '../audio/SoundBank';
import { AquaGamepad } from './AquaGamepad';
import { LEGACY_SHAPE, scaleCrabShape, scaledLegacyShape } from './crabModel';
import { buildSawaganiMesh, sawaganiSettings, sawaganiShape } from './SawaganiModel';
import { DecorProps, type DecorItemDef } from './AquaDecor';
import type { PebbleInfo } from './AquariumBuild';
import type { Find } from './AquariumSpots';
import { AquariumRenderer } from './AquariumRenderer';
import { buildSpots, DiscoveryTracker, type Spot } from './AquariumSpots';
import { AquariumWorld, SPIRE_TOP } from './AquariumWorld';
import { CABINET, POWER_STRIP, RACK, REGION_LABEL, SUMP } from './AquariumStand';
import { CRAB_STATE_LABEL, CrabController, FILL_BLOCK_LABEL, STUCK_DIAG } from './CrabController';
import { DIG, DIG_MATERIAL_LABEL, diggable, SAND } from './AquariumDig';
import { CrabRig } from './CrabRig';
import { ROOM } from './AquariumStand';
import { TANK } from './aquaConst';
import { SAVE_FORMAT, SAVE_VERSION, SaveStore, type LoadResult, type SaveContext, type SaveData } from './AquaSave';
import { AutoSaver, SaveMenu } from './AquaSaveUi';
import { HELP_KEY, HelpPanel } from './AquaHelp';
import { statusIndividual, statusMultipliers } from './AquaCrabStatus';
import { ENCOUNTERS, encounter as familyVisitor, meet, markTrail, retrace, workLabel, STOCK, type Trail } from './AquaHeritage';
import { AWAKEN, pairOptions, emerging, expressTrait, breedStatsText, compareBreeding, GENE_TUNE, heredityRows, TRAIT_KEYS, TRAITS } from './AquaGenetics';
import { PanelPad } from './PanelPad';
import { STATUS_KEY, StatusPanel } from './AquaStatusUi';
import { ViewportGuard } from './AquaViewport';
import { AquaHud } from './AquaHud';
import { mountUiPrefs, UiPrefStore } from './AquaUiPrefs';
import { CRAB_SKINS, SawaganiSkins, type CrabSkin } from './AquaSawagani';
import { PlantField, type Pusher } from './AquaPlants';
import { FootDiag } from './AquaFootDiag';
import { AlgaeBeds, LifeGrab, PlantGrab, WeedPieces, type Detach, type TwistResult } from './AquaCatch';
import { NewtRig } from './NewtRig';
import { buildKawaninaNear, KAWANINA_SIMPLE_DETAIL } from './KawaninaSpecimen';
import { diag, diagLog, IS_APP, selftestMode } from './AquaPlatform';
// 最近のエラー（開発用設定ボードの不具合報告に入れる。画面には出さない）
const recentErrors: string[] = [];
window.addEventListener('error', (e) => recentErrors.push(`${new Date().toISOString()} ${e.message} @${e.filename}:${e.lineno}`) > 30 && recentErrors.shift());
window.addEventListener('unhandledrejection', (e) => recentErrors.push(`${new Date().toISOString()} ${String((e as PromiseRejectionEvent).reason)}`) > 30 && recentErrors.shift());
import { GpuGuard } from './AquaGpuGuard';
import { WORM_DESC, WORM_NAME, WormSystem, type Worm } from './AquaWorm';
import { ClawFocus, ClawMarks, emptyCtl, FocusTouch, FOCUS_SCHEME_LABEL, FTOUCH_TUNE, type ClawCtl } from './AquaClawFocus';
import { addBlocks, blocksToSave, floorRect, resetBlocks, restoreBlocks } from './AquaBlocks';
import { DevParams, devModeFromUrl, setDevMode } from '../dev/DevParams';
import { DevBoard, secretGesture } from '../dev/DevBoard';
import { hub, openHub } from './hub/access';
import { PerfMonitor } from '../dev/PerfMonitor';
import { LOOK, LOOK_CATS, migrateLightingParams, registerLookTunables } from './AquaLook';
import { DebugOverlay, DebugTools, registerDebugViews, type DebugCtx } from './AquaDebug';
import { CreatureLab, labFishKind } from './AquaCreatureLab';
import { CRAB_MODEL_CATEGORIES, QUALITY_PROFILE, registerAquaTunables, registerCrabModelTunables, RUNTIME } from './AquaTune';
import { AquaLighting, LIGHT_TUNE } from './AquaLighting';
import { AquaLightingView } from './AquaLightingView';
import { HudLayout } from './AquaHudLayout';
import { FOCUS_TUNE } from './AquaClawFocus';
import { KNOCK_TUNE, WallKnock } from './AquaKnock';
import { FP_TUNE, LOOK_TUNE } from './AquaCamera';
import { PAD_TUNE, registerPadTunables } from './AquaPadMap';
import { padConfigTab } from './AquaPadConfig';
import { openTextFile, saveTextFile } from './AquaPlatform';
import { ARCHIVE, FIELD, FIELD_TRIAL, LANDSCAPE_LAB, MEDIA_LAB, STUDIO } from './AquaField';
import { DAY_SECONDS, homeHint, houseClock, refillBag, visitDue } from './AquaHomeTime';
import { APARTMENT, planPoint } from './ApartmentPlan';
import { addTotal, clawWork, eachPeriod, LifeEnvironment, LifeTransport, lightBand, recordCombat, recordFood, recordMolt, recordVisit, type TravelMode } from './AquaLifeRecord';
import { lifePeriodText } from './AquaLifeRecordUi';
import { attrOf, FIELD_STANDARD } from './AquaField';
import { applyFieldLive, FieldEditor } from './AquaFieldEditor';
import { FallErosion } from './AquaFall';
import * as AquaSandMod from './AquaSand';
import { loadStop, runLoadCompare } from './AquaLoadCompare';
import { SandFlow, sandFlowRef } from './AquaSand';
import * as AquaStirMod from './AquaStir';
import { stir, stirMotion } from './AquaStir';
import { BAG, Equip, EQUIP_TUNE } from './AquaEquip';
import { TankFixtures } from './AquaTankFixtures';
import { AIR_STATS, AIR_TUNE, AirSystem } from './AquaAir';
import { FlexBoard } from './AquaFlexBoard';
import { FlexGrip } from './AquaFlex';
import { fabrics } from './AquaFlexField';
import { initialLinks, benchMode } from './MachineBench';
import { FlexSystem } from './AquaFlexSystem';
import { AirView } from './AquaAirView';
import { EquipView } from './AquaEquipView';
import { LEG_BUILD, readCrabDevelopment, type CrabDevelopment, type CrabDimensions } from './AquaCrabBody';
import { bodyClawShape, crabBodyMesh } from './CrabBodyGeometry';
import { mountCrabDevelopment } from './AquaCrabDevelopmentUi';
import { ABILITY, ABILITY_LABEL, growthSize, Growth, GROWTH_MUL, GROWTH_TUNE, JUV_TUNE, MOLT_AT, type AbilityKey, type GrowthSave } from './AquaGrowth';
import { CRAY_TUNE, registerCrayTunables } from './AquaCrayfish';
import { baseCreatureSize, CREATURE_SCALE, CREATURE_SIZE, registerCreatureSizes, WORLD_PER_MM } from './AquaCreatureSize';
import { EnemySystem } from './AquaEnemy';
import { LIMB_IDS, LIMB_LABEL, LIMB_MUL, LIMB_TUNE } from './AquaLimbs';
import { BREED_TUNE, bodySize, DEATH_LABEL, KIND_LABEL, KIND_TUNE, kindOf, Lineage, NPC_MODE_LABEL, NPC_TUNE, PAL_TUNE, PALETTES, type CrabAppearance, type CrabBody, type CrabRec, type DeathWhy } from './AquaLineage';
import { Corpses, DEATH_TUNE, SandReturn } from './AquaDeath';
import { LineagePanel, mixColor, type PanelRow } from './AquaLineageUi';

/** 積み木・物理パズルの検証エリアの中心（x, z）：砂の広場の西、ガラス際の手前のほぼ平らな砂（傾き 15 cm / 2 m。石の床を置く） */
const BLOCKS_XZ: [number, number] = [-11.75, 2.75];
/**
 * スナモグリの巣穴（砂の広場の手前の砂。スタート地点から西へ約 6、手前のガラスから 1.6。水中の砂。
 * 排水管の縦の管（x −6.5, z 5.6）・エビの住みかから離す）
 */
const BURROW_XZ: [number, number] = [-9.4, 8.4];
/** 繁殖相手（淡水の水槽のサワガニ）の住みか（x, z）：スタート地点の東の砂。挟める物・巣穴・検証エリア・ザリガニの住処から離す */
const MATE_XZ: [number, number] = [-1.4, 7.4];
/** 調べたかの印（progress.flags） */
const FLAG_EXAMINED = 'burrow.examined';
/** 探索目標：滝の頂上に着いた（progress.flags） */
const FLAG_SUMMIT = 'goal.summit';
/**
 * 挟める物（x, z, 種類, 大きさ, 向き）：スタート地点（−4, 5）のまわりの砂の上と、砂の広場。
 * 排水管の縦の管（−6.5, 5.6）・巣穴・発見物から離す。保存はしない（読み込み直すと置いた所に戻る）
 */
const PROPS: [number, number, PropKind, number, number][] = [
  [-3.1, 5.5, 'shell', 1.0, 0.4],
  [-4.9, 6.3, 'shell', 0.85, 2.1],
  [-3.3, 4.2, 'pebble', 0.9, 0.0],
  [-4.4, 3.9, 'pebble', 1.15, 1.2],
  [-2.5, 6.5, 'pebble', 1.0, 2.6],
  [-5.4, 4.6, 'stone', 1.0, 0.7],
  [-7.6, 7.3, 'shell', 1.1, 1.0],
  [-8.4, 6.0, 'pebble', 1.05, 0.3],
];

/**
 * 景色の小石 1 個 → 挟める物の影（楕円体の半径・向き・重さ・名前）。頂点は y 軸まわりに −rot 回してあるので向きは −rot。
 * 重さは体積で決める（小石の種類の体積に対する比）。大きいほど重く、持ち上がらない・動かない
 */
function pebbleDecor(p: PebbleInfo): DecorItemDef {
  const S = PROP_KIND.pebble.semi;
  const mass = PROP_KIND.pebble.mass * (p.rx * p.ry * p.rz) / (S[0] * S[1] * S[2]);
  const label=p.detail===undefined?undefined:['砂利','小石','落ち葉','小枝'][p.detail];
  return { kind: 'pebble', authored:!!label, name: label ?? (mass < 0.5 ? '小石' : mass < 1.5 ? '石' : '大きな石'), c: [p.x, p.y, p.z], semi: [p.rx, p.ry, p.rz], yaw: -p.rot, mass: mass*(p.detail===2?.08:p.detail===3?.38:1), v0: p.v0, vn: p.vn };
}

/** 発見物の貝殻・巻貝 → 挟める物の影（伏せた殻は下半分が無いので、楕円体の中心を少し上げて薄くする） */
function findDecor(f: Find, r: { v0: number; vn: number }): DecorItemDef {
  const s = f.scale;
  const shell = f.kind === 'shell';
  return {
    kind: 'shell',
    name: shell ? '貝殻' : '巻貝',
    c: [f.pos[0], f.pos[1] + (shell ? 0.025 : 0.08) * s, f.pos[2]],
    semi: shell ? [0.13 * s, 0.03 * s, 0.12 * s] : [0.1 * s, 0.1 * s, 0.11 * s],
    yaw: f.rot,
    mass: (shell ? 0.14 : 0.18) * s * s * s,
    v0: r.v0,
    vn: r.vn,
  };
}

/** 方式 F v2 の既定値を土台に、水槽用のパレット・光の段階を選ぶ */
function gameSettings(): RenderSettings {
  return {
    ...DEFAULT_SETTINGS,
    renderMethod: 'hybrid',
    ...aquariumPost,
    pixelScale: aquariumPixelScale(),
    lightSteps: 4,
    ambient: 0.72,
    shadowStrength: 0.7,
    wind: 0.9,
    surfelScale: 1.05,
  };
}

async function boot() {
  const t0 = performance.now();
  // 起動の記録（AquaPlatform.diag）：段階ごとの時刻。iOS の CI はアプリの標準エラーで受け取る
  diag(`boot start app=${IS_APP} dpr=${window.devicePixelRatio} view=${window.innerWidth}x${window.innerHeight} ua=${navigator.userAgent}`);
  // 自動検証の指定（アプリ版は環境変数 AQUA_SELFTEST）。noprepare = 描画の準備を飛ばす（変更前と同じく最初のフレームでまとめて
  // シェーダーを作る：iOS の CI で原因を比べる対照）
  const selftestP = selftestMode();
  // 保存先は重い生成と並行して開く（IndexedDB を開くのは非同期）
  // ?nosave：保存せず、保存データも読まない（自動検証が同じブラウザの中で前のページの穴を持ち込まないように）
  const params = new URLSearchParams(location.search);
  const archiveLog = ARCHIVE ? new (await import('./ArchiveJournal')).ArchiveJournal() : null;
  const visitor = archiveLog?.port?.visitor;
  const meshUi = !ARCHIVE && (document.body.hasAttribute('data-mesh-ui') || params.has('meshui'));
  // 生き物検証場（?trial=lab。AquaCreatureLab）：専用の平地を使い、保存・生活記録・配置の下書き・調整値を通常のプレイと分ける
  const labTrial = FIELD_TRIAL === 'lab' && !meshUi && !IS_APP;
  // 検証場だけ。設定登録より先に基準を決め、リセット時も同じ照明を復元する。
  if (labTrial) {
    LIGHT_TUNE.ambient = .62;
    LIGHT_TUNE.tankDiffuse = .62;
    LIGHT_TUNE.tankBounce = 1.32;
    LOOK.atten = .032;
    LOOK.landBright = 1.48;
  }
  const speciesModels=new HabitatCrabs();
  let play = !ARCHIVE && labTrial && params.has('play') ? await (await import('./crabLab/Playable')).playable(params) : null;
  const trial = FIELD_TRIAL && FIELD_TRIAL !== 'lab' && !meshUi && !IS_APP ? (await import('./AquaFieldTrial')).prepareTrial() : null;
  const crabTrial = !IS_APP && !meshUi && !FIELD_TRIAL && params.has('crabtrial');
  const abilityTrial=!!play || labTrial && params.get('play')==='sawagani';
  let ability=play?.skill ?? new CrabAbility('sawagani');
  let showStone:((width:number,active:boolean,buried:boolean,note:string)=>void)|undefined;
  const soundTrial = !IS_APP && params.has('soundtrial');
  const practice = !IS_APP && !meshUi && !crabTrial && !hostMode && !FIELD.test && !FIELD.local &&
    ((!FIELD_TRIAL && ['rod','sand'].includes(params.get('friends') ?? '')) ||
     (FIELD_TRIAL==='machines' && benchMode==='lift' && params.get('friends')==='lift') ||
     (FIELD_TRIAL==='workshop' && params.get('start')==='pedal' && params.get('friends')==='pedal')) ? params.get('friends')! : '';
  const encounter = !IS_APP && !ARCHIVE && !meshUi && !practice && !crabTrial && !FIELD.local && !FIELD.test &&
    (!FIELD_TRIAL || labTrial) && params.has('encounter');
  const lineageTrial = !IS_APP && !ARCHIVE && !FIELD_TRIAL && !hostMode && !meshUi && !practice && !encounter &&
    !crabTrial && !FIELD.test && !FIELD.local && params.has('lineagetrial');
  const journeyTrial=visitWorld && params.has('nosave') && !hostMode && !IS_APP;
  const tool = !IS_APP && !FIELD_TRIAL && !visitWorld && !hostMode && !meshUi && !crabTrial && !STUDIO ? params.get('tools') : null;
  const noSave = !!tool || STUDIO || params.has('editor') || lineageTrial || ARCHIVE || encounter || !!practice || soundTrial || FIELD.test || FIELD.local || !!crabTrial || meshUi || (!!FIELD_TRIAL && !workshopHome) || params.has('nosave');
  // URL 指定の既存入口（開発、協力、比較、検証、配置など）はそのまま直行。
  const explicitTitle = location.search === '?title';
  const titleRoute = !noSave && !hostMode && (!location.search || explicitTitle) && !await selftestP;
  const storeP = titleRoute ? null : SaveStore.open({ memory: noSave });
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const loading = document.getElementById('loading')!;
  if (titleRoute) {
    const emblem = document.createElement('div');
    emblem.className = 'sea-arrival';
    emblem.innerHTML = BRAND.mark;
    emblem.append(BRAND.name);
    loading.before(emblem);
    document.title = BRAND.name;
  }
  const settings = gameSettings();
  const diagMode = params.has('diag');
  const uiPrefs = new UiPrefStore(diagMode ? { guides: true } : {}, !noSave);
  const skins = new SawaganiSkins();
  if(visitor)uiPrefs.prefs.crabSkin=visitor.skin;
  const selectable = !play && !meshUi && (!FIELD_TRIAL || labTrial);
  if (crabTrial) uiPrefs.prefs.crabSkin = 'legacy';
  let selected: CrabSkin = selectable ? uiPrefs.prefs.crabSkin : 'legacy';
  const skinFailed = selected !== 'legacy' && !await skins.load();
  if (skinFailed) {
    selected = 'legacy';
    uiPrefs.set({ crabSkin: selected });
  }

  const devOn = !ARCHIVE && !hostMode && !meshUi && !crabTrial && !explicitTitle && (STUDIO || !!trial || labTrial || !!tool || devModeFromUrl());
  // 配布キットの水草（未配置の原型と、配置データの株）。読み込みは置いた種だけ（KitPlantView）
  registerKitPlants();
  const mediaEnabled=devOn||FIELD.layout.clones.some(c=>c.src==='prop:media')||
    [...FIELD.layout.clones,...Object.values(FIELD.layout.objects)].some(e=>e.a&&Object.keys(e.a).some(k=>k.startsWith('picture')));
  if(mediaEnabled)(await import('./media/props')).registerMedia();
  if ((devOn && !labTrial) || FIELD.layout.clones.some(c=>c.src.startsWith('prop:kit-')) || Object.keys(FIELD.layout.objects).some(id=>id.startsWith('prop:kit-')))
    (await import('./MachineParts')).registerMachineParts();
  if ((devOn && !labTrial) || FIELD.layout.clones.some(c=>c.src.startsWith('prop:trial-')) ||
      Object.keys(FIELD.layout.objects).some(id=>id.startsWith('prop:trial-'))) {
    await (await import('./ScanMesh')).loadNatureScans();
    (await import('./HouseholdTrial')).registerHousehold();
  }
  // 開発操作の影響は終了後も世界に残るため、このページを開き直すまで通常の記録を止める。
  let lifeRecordingStop: string | null = encounter ? '岩陰の稽古' : practice ? '仲間の試し場' : FIELD.local || FIELD.test ? '個人用の配置' : trial ? '配置と体型の比較' : labTrial ? '生き物検証場' : null;
  const dev = new DevParams(labTrial ? 'aquarium-lab' : trial ? 'aquarium-trial' : 'aquarium', { enabled: devOn, storage: labTrial || tool ? null : undefined, migrate: migrateLightingParams });
  play?.register(dev);
  const model = { kind: 0, legacyScale: baseCreatureSize('sawagani') };
  const sawagani = sawaganiSettings();
  let modelDirty = false;
  registerCrabModelTunables(dev, model, sawagani, () => { modelDirty = true; });
  // 脱皮・成長（AquaGrowth）：体の大きさは 従来モデルの形の「全体の大きさ」× 成長の倍率（脱皮の演出の間は旧 → 新へ段階的に）
  if (lineageTrial || journeyTrial) {
    Object.assign(GROWTH_TUNE,{softTime:2,moltTime:1.8});
    Object.assign(BREED_TUNE,{interval:2,hatch:3});
  }
  const growth = new Growth();
  growth.applyMul();
  let growthScale = 1;
  const setGrowthScale = (v: number) => {
    if (Math.abs(v - growthScale) < 1e-4) return;
    growthScale = v;
    modelDirty = true;
  };
  const baseScale = () => play?.scale ?? model.legacyScale * (trial?.scale ?? 1);
  const effScale = () => baseScale() * growthScale;
  let visualDevelopment: CrabDevelopment | undefined;
  const dimensions = () => {
    const d = (visualDevelopment ?? growth.development).dimensions;
    return trial && model.kind !== 1 ? trial.dimensions(d) : d;
  };
  const lowPolyScale = () => dimensions().size ?? 1;
  // 開発用のローポリ比較と配置試作には通常プレイの選択を重ねない。
  const playerSkin = (): CrabSkin => play || model.kind === 1 ? 'legacy' : selected;
  const readShape = () => play ? play.shape(effScale(), dimensions()) : playerSkin() !== 'legacy' ? skins.real!.shape(effScale(), dimensions(), ABILITY.swimLegs) : bodyClawShape(
    model.kind === 1 ? scaleCrabShape(sawaganiShape(sawagani), lowPolyScale()) : scaledLegacyShape(effScale()),
    dimensions(),
  );
  const sawaganiKey = () => JSON.stringify(sawagani);
  const meshKey = () => JSON.stringify([play?.id,model.kind === 1 ? sawaganiKey() : effScale(), dimensions(), playerSkin(), ABILITY.swimLegs]);
  let shape = readShape();
  let legacyMesh: ReturnType<typeof buildCrabMesh> | null = null;
  let sawaganiMesh: { key: string; mesh: ReturnType<typeof buildSawaganiMesh> } | null = null;
  const readLegacyMesh = () => legacyMesh ??= buildCrabMesh();
  const readSawaganiMesh = () => {
    const key = sawaganiKey();
    if (sawaganiMesh?.key !== key) sawaganiMesh = { key, mesh: buildSawaganiMesh(sawagani, sawaganiShape(sawagani)) };
    return sawaganiMesh.mesh;
  };
  /** モデルごとの三角ポリゴン数（開発用設定ボード：モデルの調整の欄・描画と電力） */
  const remnantMesh = (pose: CrabRemnant) => {
    if(pose.species) {
      const m=speciesModels.make(pose.species);
      m.shape(pose.scale,pose.dimensions);
      return m.mesh();
    }
    return pose.skin && skins.real
    ? skins.real.mesh(pose.skin === 'blue') : crabBodyMesh(pose.lowPoly
    ? buildSawaganiMesh(pose.lowPoly, sawaganiShape(pose.lowPoly)) : readLegacyMesh(), pose.scale, pose.dimensions, pose.paddle);
  };
  const saveRemnant = (bones: Matrix4[], d: CrabDimensions, scale: number, active: boolean): CrabRemnant => ({
    ...(active && ABILITY.swimLegs ? {paddle:true} : {}),
    bones: bones.map(b => b.toArray()), dimensions: { ...d }, scale, off: [0, 0, 0],
    lowPoly: active && model.kind === 1 ? remnantLowPoly(sawagani) : undefined,
    species:active ? play?.id : undefined,
    skin: active && !play && model.kind !== 1 && selected !== 'legacy' ? selected : undefined,
  });
  const modelTris = () => {
    const n = (v: number) => v.toLocaleString('ja-JP');
    if (play) return `操作比較・${play.name}　${n(play.mesh().triCount)} 三角形`;
    if (playerSkin() !== 'legacy') return `${CRAB_SKINS[selected]} ${n(skins.real!.mesh(false).triCount)} 三角形`;
    return `従来モデル（標準） ${n(readLegacyMesh().triCount)} ／ ローポリ サワガニ（比較用） ${n(readSawaganiMesh().triCount)}${model.kind === 1 ? '・表示中：ローポリ' : '・表示中：従来'}`;
  };
  const meshForModel = () => {
    if (play) return play.mesh();
    const skin = playerSkin();
    if (skin !== 'legacy') return skins.real!.mesh(skin === 'blue');
    return model.kind === 1
      ? crabBodyMesh(readSawaganiMesh(), lowPolyScale(), dimensions())
      : crabBodyMesh(trial?.mesh ?? readLegacyMesh(), effScale(), dimensions(), ABILITY.swimLegs);
  };

  const world = new AquariumWorld();
  const crab = new CrabController(world, shape);
  world.contactRadius = crab.radius;
  const tanks = new TankSpace(world, () => saver.markDirty(), () => ({ point: [crab.x, crab.y + crab.radius, crab.z], radius: crab.radius }), trial?.fish);
  world.tanks = tanks;
  const rig = new CrabRig(shape);
  // 接地 IK（第 4 段階）：8 本の脚が地形の上に足場を探す
  rig.attachFeet(world);
  const camera = new AquaCamera(world);
  const creative = devOn ? new AquaCreative(world, crab) : null;
  let toggleCreativeCamera = () => {};
  let toggleCreative = () => {};
  let toggleCreativeCollision = () => {};
  camera.placeBehind(crab);
  const input = new Input(canvas);
  // マウスの右ボタン：押したままずらして掘る（照準）
  input.mouseDig = true;

  const props = new PropSystem(world, (min, max, moving) => {
    const flow = sandFlowRef.cur;
    flow?.activateBox(min, max, 0.08);
    if (moving) flow?.pushBed(moving);
  });
  addFieldBodies(world, props);
  const built = buildAquariumMeshes(world);
  const fixtures = new TankFixtures(world.stand);
  const lighting = new AquaLighting(world,fixtures);
  const plants = buildAquariumSurfels(world, built.light);
  diag(`build meshes+plants done ${(performance.now() - t0).toFixed(0)}ms`);
  const crabMesh = meshForModel();
  modelDirty = false;
  let activeModel = model.kind, modelKey = meshKey();
  // 探索：名前の付いた場所と発見物、小さな生き物
  const { spots, finds } = labTrial ? {spots:[], finds:[]} : buildSpots(world);
  // 発見物（貝殻・光る石・泡の湧く所）のまわりは掘らない（掘ると宙に浮くので）
  for (const f of finds) world.dig.protectPoint(f.pos[0], f.pos[1], f.pos[2], 0.45 + 0.25 * f.scale);
  const tracker = new DiscoveryTracker(spots);
  const population = labTrial ? createTankPopulation('lab','fresh',true) : createTankPopulation(HOME_TANK, HABITATS[Math.round(attrOf(MAIN_TANK_FIELD_ID, 'habitat', 0 as number))]);
  const life = new AquaLife(world, population);
  const frogs = new FrogLife(world, event => view.swimmerSurface(event), f => {
    audio.frogCall(FROG_TUNE.voice * distanceGain(camera.pose.pos, f.x, f.y, f.z), f.marking);
  }, population);
  const newts = new NewtLife(world, lighting.sample, population);
  const bottomLife = new BottomFishLife(world, lighting.sample, population);
  // ドジョウが空気を吸う波紋（カエルと同じ水面の描画へ）
  bottomLife.surface = event => view.swimmerSurface(event);
  // 小魚が水面をつついた波紋（同じ水面の描画へ）と、底が掘られて舞った所に寄る魚（AquaStir の攪拌を受け取る）
  life.surface = event => view.swimmerSurface(event);
  AquaStirMod.stirWatchers.push((kind, x, y, z, power) => life.stirred(kind, x, y, z, power));
  // 魚が砂を巻き上げる（カマツカなどが潜る・跳び出す、チンアナゴが巣穴を掘る）
  life.stirOut = (kind, x, y, z, power) => stir(kind, x, y, z, power);
  // 大きな魚がカニに触れた（ブラックバスが吸い込んで吐き出す・アロワナが跳んで当たる・コイが口先で押しのける。AquaLife.bigFish）：
  // カニの体を押して少し跳ねさせる（操作はそのまま。挟んでいる物は離さない）
  const fishHitsCrab = (kind: import('./AquaLife').CrabHitKind, dx: number, dz: number, power: number) => {
    if (crab.climbing && kind === 'nudge') return;
    crab.stagger(dx, dz, power);
    diag(`fish ${kind} crab ${power.toFixed(2)}`);
  };
  life.crabHit = fishHitsCrab;
  tankCrabHit.fn = fishHitsCrab;
  // テナガエビ（標準の水槽にはいない。フィールドエディターで出現地点を置いた水槽・検証場の生成で出る）。鋏で突いたカニを引き寄せる
  const tenagas = new TenagaLife(world, lighting.sample, population);
  tenagas.crabHit = fishHitsCrab;
  // 配布の骨つきの形は、居る時に 1 回だけ読む（起動を遅くしない）
  let tenagaLoading = false;
  // ヤドカリ（標準の水槽にはいない。汽水・海水の水槽に出現地点を置く）。殻は挟める物（巻き貝の殻）：プレイヤーが運んで渡せる
  const hermits = new HermitLife(world, props, population);
  // 最初の仲間：砂の広場の端の巣穴に隠れているスナモグリ（巣穴のまわりは掘らない：掘ると穴ごと崩れるので）
  const buddy = new BuddySystem(world, BURROW_XZ);
  if (!labTrial) world.dig.protectPoint(buddy.burrow[0], buddy.burrow[1], buddy.burrow[2], 0.75);
  // ゴカイ：岩・流木が砂に接する根元の石の隙間に 3 匹（スタート地点の近くに 1 匹。スナモグリの巣穴・発見物・挟める物からは離す）。
  // まわりの砂は掘れるが、隙間の巣は壊れない。手応えの設定は表示の設定（uiPrefs）が決まってから入れる
  const worms = new WormSystem(world, {
    count: population.count('gokai'),
    near: world.spawn,
    feel: 'std',
    avoid: [
      { x: BURROW_XZ[0], z: BURROW_XZ[1], r: 2.6 },
      ...finds.map((f) => ({ x: f.pos[0], z: f.pos[2], r: 1.2 })),
      ...PROPS.map(([x, z]) => ({ x, z, r: 0.7 })),
      { x: BLOCKS_XZ[0], z: BLOCKS_XZ[1], r: 1.6 },
    ],
  });
  // 挟める小石・貝殻・重い石。
  if (labTrial) {
    if(!ARCHIVE){
      props.add('lab-light','pebble',-8,5,6,1,0);
      props.add('lab-heavy','stone',-9,5,6,1.2,0);
    }
  } else PROPS.forEach(([x, z, kind, s, yaw], i) => props.add(`${kind}${i}`, kind, x, z, 6, s, yaw));
  const setSamples=abilityTrial ? (await import('./crabLab/AbilityTrial')).trialSamples(ability.id,props,world) : undefined;
  // エアレーションのエアストーン（AquaAir。2026-12-04）：挟んで運べる円柱の物。描画の種類ごとのメッシュに入れるため、描画を作る前に足す
  const airStone = props.add('airstone', 'airstone', -1.6, -9.0, 6, 1, 0.35);
  // 積み木・物理パズルの検証エリア（箱の物。保存する：版 4）
  if (labTrial) props.remove(airStone);
  const blocksArea = labTrial ? null : addBlocks(props, world, BLOCKS_XZ[0], BLOCKS_XZ[1]);
  const blocks = blocksArea?.list ?? [];
  for(const t of tanks.instances.values()) if(t.placement.souvenir) {
    const [x,y,z]=t.toWorld(0,t.placement.substrate+.3,.9);
    const shell=props.add('shore-'+t.placement.id,'shell',x,z,y,1.4,0);
    shell.save=true;
    blocks.push(shell);
  }
  const fieldBodies = [...props.fieldBodies.values()];
  lighting.watchTankOccluders(fieldBodies);
  const fractures = new FractureSystem(world, props);
  const packing = labTrial ? [] : addPackingFoam(fractures);
  props.checkFieldSupports();
  // 淡水の小さな生き物（AquaFresh）：トビケラの巣（岩・流木）・隠れ石の下のカゲロウ・カワニナ・プラナリア。
  // スナモグリの巣穴・発見物・挟める物・検証エリアからは離す（隠れ石は挟める物として足す）
  const fresh = new FreshLife(world, props, population, {
    near: world.spawn,
    avoid: [
      { x: BURROW_XZ[0], z: BURROW_XZ[1], r: 2.2 },
      ...finds.map((f) => ({ x: f.pos[0], z: f.pos[2], r: 1.0 })),
      ...PROPS.map(([x, z]) => ({ x, z, r: 0.6 })),
      { x: BLOCKS_XZ[0], z: BLOCKS_XZ[1], r: 2.2 },
      ...worms.worms.map((w) => ({ x: w.home[0], z: w.home[2], r: 0.8 })),
    ],
  });
  const grab = new GrabSystem(world, props);
  // 巣穴から見えているスナモグリの触角・鋏の付け根も、同じ鋏で挟める（引っこ抜き。抜けた後は挟めない）
  grab.creatures.push(buddy.tug);
  const findRanges: ({ v0: number; vn: number } | null)[] = [];
  const findsMesh = buildFindsMesh(finds, built.light, findRanges);
  // 遠くで使う粗い形（同じ形の作り方を SDF の格子 2 倍・4 倍で。AquaScale：描く直前に遠い個体を移す）。
  // 1件でもフレームの予算を超えるので、操作開始前の描画準備に含める。
  const lodJobs: (() => void)[] = [];
  const lodInst = new Map<TriMesh, TriMesh[]>();
  const withLod = <T extends TriMesh>(build: () => T): T => {
    const base = build();
    lodJobs.push(() => lodInst.set(base, lodLevels(base, build)));
    return base;
  };
  const propMeshes = buildPropMeshes();
  lodJobs.push(() => {
    const p2 = withCellScale(2, buildPropMeshes), p4 = withCellScale(4, buildPropMeshes);
    for (const k of Object.keys(propMeshes) as (keyof typeof propMeshes)[]) lodInst.set(propMeshes[k], keepCoarse(propMeshes[k], [p2[k], p4[k]]));
  });
  const freshMeshes = { case: withLod(buildCaddisCaseMesh), caddis: withLod(buildCaddisLarvaMesh), mayfly: withLod(buildMayflyMesh), snail: withLod(buildSnailMesh), planaria: withLod(buildPlanariaMesh) };
  // カワニナ：近くは造形承認済みの標本の殻（KawaninaSpecimen）、遠くは簡易版とその粗い段（共通の詳細度 InstLod が画面上の細かさで選ぶ）。
  // ?kawanina=old で簡易版だけ。読めなければ簡易版のまま
  if (params.get('kawanina') !== 'old' && (population.count('snail') > 0 || (labTrial && params.get('species') === 'snail'))) {
    const simple = freshMeshes.snail;
    const near = await buildKawaninaNear(`${import.meta.env.BASE_URL}creature-kit/specimen/kawanina.glb`, buildSnailMesh(true))
      .catch((e) => { diag(`カワニナの標本を読めない：${e}`); return undefined; });
    if (near) {
      freshMeshes.snail = near;
      // 簡易版の見た目の細かさは三角形（0.005）ではなく殻の段・縞（KAWANINA_SIMPLE_DETAIL）。標本の殻はその粒度より細かい
      lodJobs.push(() => lodInst.set(near, [simple, ...(lodInst.get(simple) ?? lodLevels(simple, buildSnailMesh))]
        .map((t) => Object.assign(t, { lodDetail: KAWANINA_SIMPLE_DETAIL }))));
    }
  }
  const frogMesh = buildFrog();
  lodJobs.push(() => lodInst.set(frogMesh, [buildFrog(true)]));
  const newtMesh = buildNewt();
  lodJobs.push(() => lodInst.set(newtMesh, [buildNewt(true)]));
  const bottomMeshes = { loach: buildBottomFish('loach'), catfish: buildBottomFish('catfish') };
  for (const kind of BOTTOM_KINDS) lodJobs.push(() => lodInst.set(bottomMeshes[kind], [buildBottomFish(kind, true)]));
  // 別の水槽の小魚（比較用水槽の「小魚の種」）も同じ配布キットの模型で描く（遊泳比較 shoal の標本の群れは AquaTankView のまま）
  const tankFish = [...tanks.instances.values()].filter(t => !t.previewFish);
  const tankLives = tankFish.map(t => t.life);
  // 主水槽は承認済みのメダカ。旧形は比較用水槽とキットを読み込めない場合に使う。
  // 同じ水槽に同居する別種の群れ（主水槽のタカハヤ）の模型も読む
  const { fishModel, fishModels, loachModel, shrimpModel, redBee, fishSpecies } = await loadCreatureModels(params, diag, labTrial && labFishKind(params.get('species')) ? [labFishKind(params.get('species'))!] : [...population.fishGroups, ...tankLives.flatMap(l => l.population.fishGroups)].flatMap(g => g.mix ?? [g.species]), population.count('loach') > 0 || (labTrial && params.get('species') === 'loach'));
  // アカハライモリの承認済み可動モデル（NewtRig。?newt=old で従来の形）。この水槽にイモリが居るときだけ読む
  const newtRig = params.get('newt') === 'old' || (population.count('newt') <= 0 && !(labTrial && params.get('species') === 'newt')) ? undefined
    : await NewtRig.load(`${import.meta.env.BASE_URL}creature-kit/ffish/newt.glb`).catch((e) => { diag(`イモリの可動版を読めない：${e}`); return undefined; });
  let newtRigLoading = !!newtRig;
  // 起動後に読み込みを頼んだ配布キットの種（1 種 1 回）
  const kitAsked = new Set<string>();
  const kitRetried = new Set<string>();
  // 主水槽のエビは標準でレッドビーの習性（AquaRedBee。保存は変えない。?redbee=prev・off では前の動き）
  life.redBee = !!redBee;
  life.fishSpecies = fishSpecies;
  const fishMesh = fishModel ? buildFishMesh() : withLod(buildFishMesh);
  const shrimpMesh = withLod(buildShrimpMesh);
  for (const index of plants.owners.keys()) plants.anchors.fill(NaN, index * 3, index * 3 + 3);
  const view = new AquariumRenderer(canvas, world, built.meshes, crabMesh, plants.set, rig, {
    finds,
    findsMesh,
    glowMesh: buildGlowMesh(finds),
    fishMesh,
    shrimpMesh,
    fishModel, fishModels, loachModel,
    shrimpModel,
    life, tankFish, bottomLife, bottomMeshes, newts, newtMesh, newtRig, frogs, frogMesh,
    buddy: { sys: buddy, mesh: buildBuddyMesh(), burrowMesh: buildBurrowMesh(world, built.light, BURROW_XZ[0], BURROW_XZ[1]) },
    props: { sys: props, meshes: propMeshes },
    worms,
    fresh: { sys: fresh, meshes: freshMeshes, cap: FRESH_CAP },
  }, { light: built.light, plantAnchors: plants.anchors, plantOwners: plants.owners }, lighting);
  view.attachTanks(tanks, fishMesh, shrimpMesh);
  view.attachHermits(hermits);
  const fractureView = new FractureView(view, built.light);
  for (const piece of packing) fractureView.add(piece, true);
  view.crabMeshScale = effScale();
  {
    const gl = view.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const glName = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    diag(`renderer created ${(performance.now() - t0).toFixed(0)}ms gl=${glName} parallelCompile=${!!gl.getExtension('KHR_parallel_shader_compile')} tris=${view.stats.tris}`);
  }
  // 描画の喪失と復旧（AquaGpuGuard）。シェーダーは最初のフレームより前に準備する（view.prepare）
  let skipPrepare = false;
  const gpu = new GpuGuard(canvas, view.renderer.getContext(), () =>
    skipPrepare ? ((skipPrepare = false), Promise.resolve({ programs: 0, ms: 0, slowest: [], lost: false })) : view.prepare(settings, (d, n) => (loading.textContent = `描画を準備しています… ${d} / ${n}`)),
  );
  // 水草をかき分ける（第 3 段階）：植物ごとのしなり（近くの植物だけばねで動かす。設定で GPU だけの方式と比べられる）
  const plantField = new PlantField(plants.plants,12*(1+tanks.instances.size));
  const fieldPlantRoots = new Map<Prop, Set<number>>();
  for (const [ix, id] of plants.owners) {
    const k = plants.plants.plantId[ix], body = props.fieldBodies.get(id);
    if (k < 0 || !body) continue;
    let roots = fieldPlantRoots.get(body);
    if (!roots) fieldPlantRoots.set(body, (roots = new Set()));
    roots.add(k);
  }
  const fieldPoses = new Map(fieldBodies.map(b => [b, bodyPose(b)]));
  const syncFieldBodies = () => {
    let moved = false;
    for (const [body, old] of fieldPoses) {
      if (!poseChanged(body, old)) continue;
      moved = true;
      kitPlantView.follow(body,bodyMotion(body,old).point);
      const roots = fieldPlantRoots.get(body);
      if (roots) {
        const motion = bodyMotion(body, old), p = plants.plants.root;
        const up = qrot(body.q, 0, 1, 0);
        for (const k of roots) plantField.moveRoot(k, motion.point([p[k * 3], p[k * 3 + 1], p[k * 3 + 2]]), up);
      }
      fieldPoses.set(body, bodyPose(body));
    }
    if (moved) {
      fresh.updateAttachments();
      view.updateFieldBodies(false);
    }
    return moved;
  };
  view.surfel.enablePlantBend(plants.plants.plantId, plantField.uniforms);
  // 検証エリアの石の床の下の植物・景色の小石は隠す（床を突き抜けて見えない・挟めない）
  if (blocksArea) {
    const fr = floorRect(blocksArea.floor), T = plantField.table;
    for (let i = 0; i < plantField.removed.length; i++) {
      const x = T.root[i * 3], y = T.root[i * 3 + 1], z = T.root[i * 3 + 2];
      if (x > fr.x0 - 0.05 && x < fr.x1 + 0.05 && z > fr.z0 - 0.05 && z < fr.z1 + 0.05 && y < fr.top + 0.05) plantField.removed[i] = 1;
    }
    view.digFx.hideInRect(fr.x0 - 0.05, fr.x1 + 0.05, fr.z0 - 0.05, fr.z1 + 0.05, fr.top);
  }
  /** 水草を押す球：カニの体（脚の広がり）と、挟んでいる物・動いている物 */
  const pushers: Pusher[] = [];
  const updatePlants = (dt: number) => {
    pushers.length = 0;
    const R = crab.radius;
    // 体：中心は体の中心より少し下（脚の付け根）、半径は脚の広がり。速さはカニの速さ
    pushers.push({ x: crab.x, y: crab.y + R * 0.7, z: crab.z, r: R * 1.75, vx: crab.vx, vy: crab.vy, vz: crab.vz });
    for (const pr of props.props) {
      if (!pr.held && !pr.awake) continue;
      const sp = Math.hypot(pr.v[0], pr.v[1], pr.v[2]);
      if (!pr.held && sp < 0.05) continue;
      pushers.push({ x: pr.p[0], y: pr.p[1], z: pr.p[2], r: pr.rb * 1.15, vx: pr.v[0], vy: pr.v[1], vz: pr.v[2] });
      if (pushers.length >= 6) break;
    }
    // 見通しの線：冒険カメラ → カニの体の中心（密集した水草の中でもカニを見失わないよう、線にかかる草もそっとよける）
    const P = camera.pose.pos;
    const sight = camera.mode === 'adventure' ? { a: [P[0], P[1], P[2]] as [number, number, number], b: [crab.x, crab.y + R, crab.z] as [number, number, number], r: 0.32 } : null;
    flex.plantContacts(pushers);
    plantField.update(dt, pushers, sight);
  };
  // 景色の小石（約 520 個）と水槽の中の発見物の貝殻・巻貝も、どれでも挟める（挟んだ瞬間だけ物理の物にする：AquaDecor）
  const decor = new DecorProps(props, [
    { geo: view.decorGeo.pebbles, items: built.meshes.pebbleList.map(pebbleDecor) },
    {
      geo: view.decorGeo.finds,
      items: finds.flatMap((f, i) => {
        const r = findRanges[i];
        return r && world.regionAt(f.pos[0], f.pos[1] + 0.05, f.pos[2]) === 'tank' ? [findDecor(f, r)] : [];
      }),
    },
  ]);
  grab.ghosts = (x,z,r) => decor.ghosts(x,z,r);
  grab.promote = (pr) => decor.promote(pr);
  // 左の小さな鋏（ゲームパッドの左トリガー）：右と同じ仕組みの 2 本目。物の時間は 2 本で 1 回だけ進める（PropSystem.updateMany）
  const grabL = new GrabSystem(world, props);
  grab.setClawShape(shape, 'R');
  grabL.setClawShape(shape, 'L');
  grabL.creatures.push(buddy.tug);
  grabL.ghosts = grab.ghosts;
  grabL.promote = grab.promote;
  grab.other = grabL;
  grabL.other = grab;
  // 水槽の設備と生活用品（AquaEquip。2026-12-03）：照明・電源タップのスイッチ（口ごとのシーソー）・台の中のエサの袋。
  // どれも同じ鋏の仕組み（GrabCreature）で、左右の鋏・集中モード・4 本指・パッドのどれでも挟んで動かせる
  const equip = new Equip(world.stand, props, fixtures);
  if (!labTrial) for (const g of equip.grabbables) grab.creatures.push(g), grabL.creatures.push(g);
  const equipView = labTrial ? null : new EquipView(view.equipHost(), equip);
  const roomLightsView = new AquaLightingView(view.equipHost(), lighting);
  for (const control of [...lighting.rockers.values(), ...lighting.remotes.values()]) {
    grab.creatures.push(control);
    grabL.creatures.push(control);
  }
  // エアレーション（AquaAir・AquaAirView。2026-12-04）：裏の棚のエアポンプ（電源タップの 1 口目・ダイヤルは鋏で回す）・チューブ・吸盤・
  // エアストーン。泡の上昇流は共通の水流（AquaCurrent）：カニ・生き物・物・砂・砂煙りが同じ流れを読む
  const air = new AirSystem(world.stand, props, airStone, {
    power: () => equip.airOn,
    waterLevel: (x, y, z) => world.waterLevelAt(x, y, z),
    sandWake: (min, max) => sandFlowRef.cur?.activateBox(min, max),
  });
  if (!labTrial) for (const g of air.grabbables) grab.creatures.push(g), grabL.creatures.push(g);
  const airView = labTrial ? null : new AirView(view.airHost(), air);
  const flex = new FlexSystem(world, props, air, fixtures, view, grab, grabL, equip.plugs);
  const machines=fieldBodies.some(p=>p.id.startsWith('prop:kit-')) ? new (await import('./MachineSystem')).MachineSystem(props,flex,equip) : null;
  if(machines && FIELD_TRIAL==='machines' && !FIELD.local && !FIELD.test){
    const pulley=fieldBodies.find(p=>p.id.startsWith('prop:kit-pulley'));
    const platform=fieldBodies.filter(p=>p.id.startsWith('prop:kit-deck'))[1];
    machines.restore({links:initialLinks,controls:[],lines:benchMode==='lift'&&pulley&&platform?[[pulley.id,platform.id,1.55]]:[]});
  }
  const visitPlants = () => {
    const root = plantField.table.root, x = root[0], z = root[2] - crab.radius - .32;
    if (!plantField.n) return;
    crab.teleport(x, z, world.groundAt(x, z) + .02);
    crab.heading = 0;
    camera.placeBehind(crab);
  };
  const flexBoard = new FlexBoard(flex, crab, plantField, visitPlants);
  /** 負荷の表示（開発用設定ボードの「設備」）：流れる砂・砂煙り・エアレーションの 1 フレームあたりの時間（ms、平均） */
  const fxLoad = { sand: 0, silt: 0, prevSand: 0 };
  let airDialSaved = air.pump.dial;
  // ハサミ集中モード（AquaClawFocus）：カニはその場に留まり、左右の腕を独立して動かす・開閉する
  const focus = new ClawFocus(world, props, rig, crab, camera, grab, grabL);
  // 第 5 段階：水草を挟む・引く・抜く・ちぎる（かけらはそのまま挟んで運べる）と、エビ・小魚を捕まえる（左右の鋏とも）
  const weeds = new WeedPieces(plantField, view.surfel, props);
  // 配布キットの水草（KitPlants）：フィールドエディターで置いた株と、検証場の見本（?kitplants=）。しなり・抜く・移植は上と同じ仕組み
  const kitPlantView = new KitPlantView(view.meshScene, (o) => view.kitMaterial(o), plantField, plants.kitPlants, world, props);
  weeds.meshPiece = (i, cutY, at) => kitPlantView.piece(i, cutY, at);
  view.plantVisibility=(v,editing)=>kitPlantView.draw(v,editing);
  kitPlantView.replanted = (prop) => weeds.discard(prop);
  const onDetach = (G: GS) => (d: Detach) => {
    const T = plantField.table;
    // 抜けた：根元の砂が舞う。ちぎれた：小さな泡。どちらも短い音
    if (d.cutY === null) view.tugFx('crumble', T.root[d.i * 3], T.root[d.i * 3 + 1], T.root[d.i * 3 + 2], 8, null);
    else view.tugFx('bubble', d.at[0], d.at[1], d.at[2], 3);
    audio.pop(d.cutY === null ? 0.35 : 0.2);
    weeds.spawn(d, G);
  };
  const plantGrabR = new PlantGrab(plantField, onDetach(grab)), plantGrabL = new PlantGrab(plantField, onDetach(grabL));
  // 両方のハサミで同じ株を挟む（引き裂く）：互いの窓口を組にする
  plantGrabR.partner = plantGrabL;
  plantGrabL.partner = plantGrabR;
  // 挟めるかは獲物の部位の太さと指の開きで決まる（AquaCatch.LifeGrab）。カニの甲幅は、口元へ運べる獲物の重さの基準
  const crabMm = () => (play?.mm ?? CREATURE_SCALE.sawagani.mm) * growthScale;
  const lifeGrabR = new LifeGrab(life, world, crabMm), lifeGrabL = new LifeGrab(life, world, crabMm);
  // 同じ魚を両方の鋏で挟める（2 本目の力は 1 本目へ渡す）
  lifeGrabR.partner = lifeGrabL;
  lifeGrabL.partner = lifeGrabR;
  grab.creatures.push(lifeGrabR, plantGrabR);
  grabL.creatures.push(lifeGrabL, plantGrabL);
  // 淡水の小さな生き物：巣のトビケラは引き抜く・付いているカワニナは剥がす・ほかは捕まえる（左右の鋏とも）
  const freshGrabR = new FreshGrab(fresh), freshGrabL = new FreshGrab(fresh);
  // 食べ終えたカワニナの空の殻（挟める物。後から出る物の描画）
  view.extraProps = fresh.shells;
  // 脱皮の抜け殻（挟める物。古い順。数の上限 GROWTH_TUNE.shedMax：越えたら挟んでいないいちばん古い殻を消す）
  const sheds: Prop[] = [];
  let shedN = 0;
  const settlingSheds = new Set<Prop>();
  const shedAppearance = new WeakMap<Prop, { pose: CrabRemnant; open: number }>();
  // AquariumRenderer に、抜ける前の個体の寸法と姿勢を渡す。
  const addShed = (x: number, y: number, z: number, scale: number, yaw: number, q?: readonly number[], miss = 0, pose?: CrabRemnant, open = GROWTH_TUNE.moltOpen): Prop => {
    const pr = props.add(`molt${shedN++}`, 'molt', x, z, y + 0.3, scale, yaw);
    pr.miss = miss;
    if (q) props.place(pr, [x, y, z], q);
    sheds.push(pr);
    if (pose) {
      shedAppearance.set(pr, { pose, open });
      view.setShedPose(pr, { bones: remnantBones(pose), gScale: scale, off: pose.off[1], tri: remnantMesh(pose) }, open, pose.pal);
    }
    const max = Math.max(1, Math.round(GROWTH_TUNE.shedMax));
    for (let i = 0; i < sheds.length && sheds.length > max; ) {
      const old = sheds[i];
      if (old.held || old === pr || old.fixed) {
        i++;
        continue;
      }
      settlingSheds.delete(old);
      props.remove(old);
      sheds.splice(i, 1);
    }
    return pr;
  };
  for (const f of frogs.animals) {
    const grip = new FrogGrip(frogs, f);
    grab.creatures.push(grip); grabL.creatures.push(grip);
  }
  for (const f of newts.animals) {
    const grip = new NewtGrip(newts, f);
    grab.creatures.push(grip); grabL.creatures.push(grip);
  }
  for (const f of tenagas.animals) {
    const grip = new TenagaGrip(tenagas, f);
    grab.creatures.push(grip); grabL.creatures.push(grip);
  }
  grab.creatures.push(freshGrabR);
  grabL.creatures.push(freshGrabL);
  // ゴカイ：外に出ている体のどこでも、左右どちらの鋏でも挟める（1 匹を 2 本で同時には挟まない）。
  // 保存から戻して個体を作り直したら入れ替える
  // （2 か所目の窓口 grip2：もう 1 本の鋏で同じゴカイの別の所を挟んで伸ばす）
  for (const w of worms.worms) grab.creatures.push(w, w.grip2), grabL.creatures.push(w, w.grip2);
  const swapWorms = (sw: { from: Worm; to: Worm }[]) => {
    for (const G of [grab, grabL]) for (const { from, to } of sw) {
      const k = G.creatures.indexOf(from);
      if (k >= 0) G.creatures[k] = to;
      const k2 = G.creatures.indexOf(from.grip2);
      if (k2 >= 0) G.creatures[k2] = to.grip2;
    }
  };
  // ---------------- 外敵（アメリカザリガニ）と部位欠損（AquaEnemy・AquaCrayfish・AquaLimbs） ----------------
  // 淡水の水槽の柱の岩の根元に住処。スタート地点・巣穴・発見物・積み木の検証エリアからは離す
  const enemy = new EnemySystem({
    world, view, crab, rig, props, grabR: grab, grabL,
    light:lighting.sample, pellets:equip.pellets, eatPellet:p=>eatPellet(p),
    shape: () => shape,
    soft: () => growth.soft,
    size: () => model.kind === 1 ? shape.radius / LEGACY_SHAPE.radius : growth.size * baseScale(),
    toast: (m) => toast(m),
    sound: (k, pan) => {
      if (k === 'grab') audio.clawShut(pan, true);
      else if (k === 'slip') audio.slip();
      else if (k === 'tear' || k === 'cut') {
        if (!audio.hit(k === 'cut' ? 'autotomy' : 'cut', .5, pan)) audio.tear();
      } else if (k === 'threat') {
        if (!audio.hit('threat', .4, pan)) audio.clawTouch('shell', pan, 0.35);
      }
      else audio.bubble(undefined, 0.2);
    },
    vibrate: (ms) => vibrate(ms),
    onPrey: () => onPrey(),
    onCombat: (event, part) => {
      if (event === 'injured') audio.cue('damage');
      if (event === 'escaped') audio.cue('escape');
      if (enemy.testOn === null) recordCombat(activeLife(), event, part);
    },
    onCrayChange: (important) => important ? saver.markImportant() : saver.markMoved(),
    pal: () => lineage.palOf(lineage.active),
  }, [
    { x: world.spawn.x, z: world.spawn.z, r: 4 },
    { x: BURROW_XZ[0], z: BURROW_XZ[1], r: 2.5 },
    { x: BLOCKS_XZ[0], z: BLOCKS_XZ[1], r: 2.5 },
    ...finds.map((f) => ({ x: f.pos[0], z: f.pos[2], r: 0.9 })),
  ], population);
  const limbs = enemy.limbs;
  if (play) {
    enemy.defense=ability;
    limbs.supportRows = play.support;
    limbs.applyMul();
    enemy.applyLimbs();
  }
  // ---------------- 繁殖・複数の個体（AquaLineage） ----------------
  // 操作していないサワガニは従来モデルを縮める。別種は種ごとの可動原本を使う。
  const npcTris = new Map<string, ReturnType<typeof buildCrabMesh>>();
  const npcLods = new Map<string, TriMesh[]>();
  // 成長・世代交代で通過した全サイズを常駐させない。現役の個体と抜け殻は
  // 自分の形を保持しているので、再利用用の参照だけを古い順に外せる。
  function scaledTemplate<T>(cache: Map<string,T>, size: number, make: (scale:number) => T): T {
    const key = (model.legacyScale * size).toFixed(3);
    const value = cache.get(key) ?? make(Number(key));
    cache.delete(key);
    cache.set(key,value);
    if (cache.size > 8) cache.delete(cache.keys().next().value!);
    return value;
  }
  let legacyLods: TriMesh[] | null = null;
  const selectSpecies=(r:{species?:import('./crabLab/Playable').PlayId})=>{
    if(labTrial)return;
    // 同種・同サイズでも固有動作の状態と関節の参照は個体ごとに切り替える。
    if(play || r.species) modelKey='';
    play=r.species ? speciesModels.make(r.species) : null;
    ability=play?.skill??new CrabAbility('sawagani');
    enemy.defense=play?.skill;
    limbs.supportRows=play?.support??4;
    rig.stanceOffset=0;
    crab.strideFactor=1;
    modelDirty=true;
  };
  const lineage = new Lineage({
    portraitTrial:lineageTrial,
    species:speciesModels.make,
    world, view, light: (x,y,z)=>{
      const tank=tanks.at(x,y,z);
      return tank?tank.lightSample(...tank.toLocal(x,y,z)):lighting.sample(x,y,z);
    },
    shapeFor: (size, d) => bodyClawShape(scaledLegacyShape(model.legacyScale * size), d),
    triFor: (size, d, paddle) => {
      const t = scaledTemplate(npcTris, size, sc => {
        const m = readLegacyMesh();
        return { ...m, pos: m.pos.map(v => v * sc) };
      });
      return crabBodyMesh(t, 1, d, paddle);
    },
    lodFor: npcLodFor,
    foe: () => (enemy.cf.present ? { x: enemy.cf.x, z: enemy.cf.z } : null),
    activePose: () => ({ root: rig.root, size: growth.size, x: crab.x, y: crab.y, z: crab.z, heading: crab.heading }),
    onMove: (id, mode, distance, ascent, against) => recordTravel(id, mode, distance, ascent, against),
    time: () => playTime,
  }, MATE_XZ);
  const recordingLife = () => !lifeRecordingStop && !creative?.mode && !lineage.active.test;
  const stopLifeRecording = (reason: string) => {
    if (lifeRecordingStop) return;
    world.dig.measureStep(Infinity);
    tanks.finishMeasures();
    lifeRecordingStop = reason;
  };
  const activeLife = () => recordingLife() && death.t < 0 ? lineage.active.life : undefined;
  function recordTravel(id: string, mode: TravelMode, distance: number, ascent: number, against: number) {
    if (!recordingLife() || (id === lineage.activeId && death.t >= 0)) return;
    const record = id === lineage.activeId ? lineage.active : lineage.rec(id);
    if (!record || record.test) return;
    const feet = (id === lineage.activeId ? rig : lineage.npcs.get(id)?.rig)?.feet;
    eachPeriod(record.life, p => {
      if (feet) for (let i=0;i<8;i++) {
        if (feet.missing[i]) continue;
        const foot=feet.feet[i];
        const effort=mode==='swim' ? (i%4===3 ? 1 : .15) : foot?.valid && !foot.swing ? 1 : 0;
        if (effort) addTotal(p.support??={},LEG_BUILD[i],distance*effort);
      }
      addTotal(p.distance, mode, distance);
      if (mode === 'climb') p.ascent = (p.ascent ?? 0) + ascent;
      if (mode === 'swim') p.againstCurrent = (p.againstCurrent ?? 0) + against;
    });
    const controller = id === lineage.activeId ? crab : lineage.npcs.get(id)?.ctrl;
    if (controller) lifeEnv.work(record.life, controller, distance);
  }
  crab.onLifeMove = (mode, distance, ascent, against) => recordTravel(lineage.activeId, mode, distance, ascent, against);
  crab.onSandWork = (kind, volume, side, load = 1) => {
    const record = activeLife();
    if (!record) return;
    eachPeriod(record, p => { p[kind] += volume; if (side) addTotal(clawWork(p, side), 'sand', volume * load); });
    lifeEnv.work(record, crab, volume * load * 4);
    const tank=tanks.at(crab.x,crab.y+crab.radius,crab.z);
    if (tank || inHomeTank()) markTrail(lineage.heritage,lineage.activeId,tank?'tank:'+tank.placement.id:tracker.current?.id ?? '',kind,crab,volume);
  };
  const lifeEnv = new LifeEnvironment((x, y, z) => {
    const auxiliary = tanks.at(x, y, z);
    const region = world.regionAt(x, y, z);
    const tank = auxiliary?.placement.id ?? (
      (region === 'tank' && y <= TANK.topY) || region === 'sump' || region === 'drain' || region === 'return' ? HOME_TANK : undefined
    );
    const spot = tracker.locate(x, y, z);
    return {
      light: lightBand(auxiliary?auxiliary.lightSample(...auxiliary.toLocal(x,y,z)):lighting.sample(x, y, z)),
      water: tank && y < world.waterLevelAt(x, y, z) ? auxiliary?.placement.habitat ?? population.habitat : 'land',
      room: world.stand.apartment.roomAt(x, y, z), tank, spot: spot?.id, parentSpot: spot?.parent,
      narrow: region === 'drain' || region === 'return'
        || (region === 'tank' && y < world.groundAt(x, z) && world.contactSolid(x, y + 0.45, z) < 0.06),
    };
  });
  const lifeTransport = new LifeTransport(prop=>{
    if(!['block','slab','rod','pillar'].includes(prop.kind) || !blocks.includes(prop))return;
    const [x,y,z]=prop.p;
    const t=tanks.at(x,y,z);
    markTrail(lineage.heritage,lineage.activeId,t?'tank:'+t.placement.id:tracker.current?.id??'','built',{x,y,z},1);
    saver.markDirty();
  });
  let resistanceTime = 0;
  // 遠くの個体は粗い形（格子 2 倍・3.5 倍。脚が切れない範囲）で描く。
  function npcLodFor(size: number, d?: CrabDimensions, paddle=false): TriMesh[] {
    const levels = legacyLods;
    if (!levels) return [];
    const t = scaledTemplate(npcLods, size, sc => levels.map(m => ({ ...m, pos: m.pos.map(v => v * sc) })));
    return t.map(m => crabBodyMesh(m, 1, d, paddle));
  }
  lodJobs.push(
    () => (legacyLods = keepCoarse(readLegacyMesh(), [withCellScale(2, buildCrabMesh), withCellScale(3.5, buildCrabMesh)])),
    () => view.attachFieldLod('rocks', buildMeshLod(world, built.light, 'rocks')),
    () => view.attachFieldLod('woods', buildMeshLod(world, built.light, 'woods')),
    ...fieldBodies.map(body => () => view.attachFieldBodyLod(body.id, buildFieldBodyLod(world, built.light, body.id))),
  );
  // ---------------- 死亡・遺体・砂の返却（AquaDeath） ----------------
  // 捕食された（ザリガニ）・テストで死んだカニは、そのときの姿勢・大きさ・欠損・体色の遺体を残す（ザリガニが食べに来る・数と寿命の上限）。
  // 持っていた砂は遺体のそばへ盛って地形へ返す
  const corpses = new Corpses(props, view);
  /** 捕食された（AquaEnemy から。main の死亡の処理は後で作る） */
  let onPrey: () => void = () => {};
  // ---------------- 食事（AquaEat）：挟んだ物を口元へ運んで食べる・栄養 ----------------
  // 岩・流木の水中の苔（藻）は、岩をつかんだまま「食べる」でむしり取れる（むしった跡はしばらくして生え戻る）
  const algae = new AlgaeBeds(view.surfel, plants.set.pos, plants.tag, weeds, Math.random, plants.owners, (id, p) => {
    const body = props.fieldBodies.get(id)!;
    const l = props.toLocal(body, p);
    return [l[0] + body.home[0], l[1] + body.home[1], l[2] + body.home[2]];
  });
  const eat = new EatSystem();
  /** 物・生き物ごとの食べ物の窓口（同じ物には同じ窓口） */
  const foodOf = new WeakMap<object, Food>();
  const cachedFood = (key: object, make: () => Food): Food => {
    let f = foodOf.get(key);
    if (!f) foodOf.set(key, (f = make()));
    return f;
  };
  /** いま物・生き物を挟んでいる鋏（食べ終えたときに空にする） */
  const clawHolding = (o: unknown): GS | null => [grab, grabL, ...grab.partners].find((G) => G.holding === o || G.holdingCreature === o) ?? null;
  /** 水草のかけら・むしった藻（物） */
  const propFood = (pr: Prop): Food =>
    cachedFood(pr, () => ({
      id: pr.id,
      kind: pr.food!.kind,
      name: pr.food!.kind === 'algae' ? '藻' : pr.name,
      size: pr.food!.size,
      chewSize: pr.food!.kind === 'crayfish' ? pr.food!.size / baseCreatureSize('crayfish') ** 2 : undefined,
      get left() {
        return pr.left;
      },
      begin() {},
      setLeft(v: number) {
        pr.left = v;
      },
      finish() {
        clawHolding(pr)?.consume();
        if (pr.food?.kind === 'pellet') equip.removePellet(pr);
        else if (pr.food?.kind === 'crayfish') enemy.remains.remove(pr);
        else weeds.remove(pr);
      },
      at: () => pr.p,
    }));
  const eatPellet = (p: Prop) => { propFood(p).finish(); saver.markDirty(); };
  // 魚の本物の餌（SWIM_STYLE.hunts の種：タカハヤ）：沈んだ餌粒と、口に入る大きさの淡水の生き物（カゲロウの幼虫・プラナリア）。
  // イモリ・カエルと同じ一覧から、生きていて隠れていない物だけを選ぶ（2 匹が同じ餌を食べない：食べる時にもう一度確かめる）
  const fishMeals: NonNullable<typeof life.meals> = (x, y, z, reach, gape) => {
    let best = reach, meal: import('./AquaLife').FishMeal | null = null;
    for (const p of equip.pellets) {
      const d = Math.hypot(p.p[0] - x, p.p[1] - y, p.p[2] - z);
      if (p.held || p.p[1] > TANK.waterY || d >= best) continue;
      best = d;
      meal = { at: () => (p.held || !equip.pellets.includes(p) ? null : p.p), eat: () => { if (!p.held && equip.pellets.includes(p)) eatPellet(p); } };
    }
    for (const list of [fresh.mayflies, fresh.planaria]) for (const c of list) {
      const ok = () => fresh.active(c) && !c.eat && !fresh.caught.has(c) && c.state !== 'hidden';
      const d = Math.hypot(c.x - x, c.y - y, c.z - z);
      if (d >= best || !ok() || freshRadius(c) > gape || c.y > TANK.waterY) continue;
      best = d;
      meal = { at: () => (ok() ? [c.x, c.y, c.z] : null), eat: () => { if (ok()) { fresh.eaten(c); saver.markDirty(); } } };
    }
    return meal;
  };
  /** 捕まえたエビ・小魚（1 口目から動かなくなり、残りに合わせて小さくなる。食べ終えると消える） */
  const preyHands = () => [lifeGrabR, lifeGrabL, ...grab.partners.map(g => g.holdingCreature).filter(g => g instanceof LifeGrab)];
  const holdingLife = (b: Fish | Shrimp) => preyHands().find((g) => g.held?.c === b);
  const critterFood = (kind: 'fish' | 'shrimp', b: Fish | Shrimp): Food =>
    cachedFood(b, () => ({
      id: b.slot === undefined ? `${kind}-test${(life[kind] as (Fish | Shrimp)[]).indexOf(b)}` : `${kind}${b.slot}`,
      kind, journalKey:kind==='fish'?life.fishKind(b as Fish):'shrimp',
      // 小魚は種の名前と、種の倍率 × 個体差の大きさ（大きい魚ほど口数が多い：AquaEat の size）
      name: kind === 'fish' ? FISH_KINDS[life.fishKind(b as Fish)].name : FOOD_KIND[kind].name,
      get size() { return (kind === 'fish' ? life.fishSize(b as Fish) : CREATURE_SIZE[kind]) ** 2; },
      get chewSize() { return this.size / baseCreatureSize(kind) ** 2; },
      get left() {
        return b.eat?.left ?? 1;
      },
      begin() {
        b.eat ??= { left: 1, gone: false, vy: 0 };
        // 動かなくなった：しっかり持てる
        const arm = holdingLife(b);
        if (arm) arm.grip = Math.max(arm.grip, 12);
      },
      setLeft(v: number) {
        b.eat ??= { left: 1, gone: false, vy: 0 };
        b.eat.left = v;
      },
      finish() {
        b.eat ??= { left: 0, gone: true, vy: 0 };
        b.eat.left = 0;
        b.eat.gone = true;
        for (const arm of preyHands()) if (arm.held?.c === b) clawHolding(arm)?.consume();
      },
      at: () => [b.x, b.y + (kind === 'shrimp' ? SHRIMP_GRIP_Y * CREATURE_SIZE.shrimp : 0), b.z],
    }));
  /** 引き抜いたゴカイ（1 口目から動かなくなり、残りに合わせて体が短くなる。食べ終えると消える） */
  const wormFood = (w: Worm): Food =>
    cachedFood(w, () => ({
      id: w.id,
      kind: 'worm',
      name: WORM_NAME,
      get size() { return (w.traits.len / 0.87) * w.traits.thick * w.size ** 2; },
      get chewSize() { return this.size / baseCreatureSize('gokai') ** 2; },
      get left() {
        return w.left;
      },
      begin() {
        w.kill();
      },
      setLeft(v: number) {
        w.left = v;
      },
      finish() {
        clawHolding(w)?.consume();
        w.vanish();
      },
      at: () => w.gripPoint(),
    }));
  /** 捕まえた淡水の小さな生き物（1 口目から動かなくなり、残りに合わせて小さくなる。食べ終えると消える） */
  const holdingFresh = (c: Critter) => [freshGrabR, freshGrabL, ...grab.partners.map(g => g.holdingCreature).filter(g => g instanceof FreshGrab)].find((g) => g.held === c);
  const freshFood = (c: Critter): Food =>
    cachedFood(c, () => {
      const kind = c.kind === 'snail' ? 'snail' : c.kind === 'planaria' ? 'planaria' : 'bug';
      return {
        id: `fresh-${c.kind}`, journalKey:c.kind,
        kind,
        name: SPECIES[c.kind].name,
        // （プラナリアは切ると小さくなる：いまの大きさ）
        get size() {
          return c.size * CREATURE_SIZE[c.kind] ** 2;
        },
        get chewSize() { return this.size / baseCreatureSize(c.kind) ** 2; },
        get left() {
          return c.eat?.left ?? 1;
        },
        begin() {
          c.eat ??= { left: 1, gone: false, vy: 0 };
          const arm = holdingFresh(c);
          if (arm) arm.grip = Math.max(arm.grip, 12);
        },
        setLeft(v: number) {
          c.eat ??= { left: 1, gone: false, vy: 0 };
          c.eat.left = v;
        },
        finish() {
          c.eat ??= { left: 0, gone: true, vy: 0 };
          c.eat.left = 0;
          c.eat.gone = true;
          const arm = holdingFresh(c);
          if (arm) clawHolding(arm)?.consume();
          fresh.eaten(c);
          // カワニナ：中身だけ食べて、空の殻を体の外側へ捨てる（殻は挟める物として残る）
          if (c.kind === 'snail') {
            let ax = c.x - crab.x, az = c.z - crab.z;
            const al = Math.hypot(ax, az);
            if (al < 0.02) {
              ax = Math.cos(crab.heading);
              az = -Math.sin(crab.heading);
            } else {
              ax /= al;
              az /= al;
            }
            fresh.dropShell([c.x + ax * 0.06, c.y + 0.03, c.z + az * 0.06], [ax, 0, az], c.f);
            audio.clawTouch('shell', 0, 0.5);
          }
        },
        at: () => [c.x, c.y + 0.02, c.z],
      };
    });
  /**
   * 仲間は食べない（いまはスナモグリ。将来の仲間は GrabCreature の companion で宣言する）。仲間になる前の巣穴の個体も
   * 巣穴に踏ん張っているので食べない
   */
  const isCompanion = (cr: GrabCreature): boolean => (cr === buddy.tug && buddy.found) || (cr as { companion?: boolean }).companion === true;
  /** 鋏 G が挟んでいる物から、食べる対象を決める（null = 食べる操作の対象外：何も挟んでいない・根の付いた水草） */
  const eatTarget = (G: GS, LG: LifeGrab, PG: PlantGrab | null): EatTarget | null => {
    if (G.state !== 'holding') return null;
    const pr = G.holding;
    if (pr?.food && pr.left <= 0) return null;
    if (pr) return pr.food ? { kind: 'food', food: propFood(pr) } : { kind: 'refuse', why: 'inedible', bring: pr.mass < 0.5, name: pr.name };
    const cr = G.holdingCreature;
    if (!cr || cr === PG) return null;
    if (isCompanion(cr)) return { kind: 'refuse', why: 'companion', bring: false, name: cr === buddy.tug ? BUDDY_NAME : cr.name };
    if (cr === buddy.tug) return { kind: 'refuse', why: 'anchored', bring: false, name: '巣穴の生き物' };
    if (cr === G.fixed) {
      return {
        kind: 'scrape',
        scrape: () => {
          const p = algae.scrape(G.fixed.p, G);
          return p ? propFood(p) : null;
        },
      };
    }
    // 大きく暴れている獲物は口元へ運べない（挟み続けて弱らせる。挟む・保持する・捕食するを分ける）
    if (cr === LG && LG.held) return LG.tooLively ? { kind: 'refuse', why: 'lively', bring: false, name: cr.name } : { kind: 'food', food: critterFood(LG.held.kind, LG.held.c) };
    const FG = cr instanceof FreshGrab ? cr : null;
    if (FG?.held) return FG.anchored ? { kind: 'refuse', why: 'anchored', bring: false, name: SPECIES[FG.held.kind].name } : { kind: 'food', food: freshFood(FG.held) };
    const w = worms.worms.find((x) => x === cr);
    if (w) return w.anchored ? { kind: 'refuse', why: 'anchored', bring: false, name: w.name } : { kind: 'food', food: wormFood(w) };
    return null;
  };
  const eatClaws = (): EatClaw[] => [
    { side: 'R', target: eatTarget(grab, lifeGrabR, plantGrabR) },
    { side: 'L', target: eatTarget(grabL, lifeGrabL, plantGrabL) },
  ];
  /** 食べている鋏・手伝う鋏（右 / 左の GrabSystem） */
  const eatG = () => (eat.side === 'R' ? grab : eat.side === 'L' ? grabL : null);
  // 効果音（最初に画面に触れた・キーを押したときに鳴らせるようになる）
  const audio = new AquaAudio();
  audio.shape = () => shape;
  const soundscape = new CrabSoundscape(audio, new WaterMotion(life, bottomLife, tanks), air);
  // 登れない壁へ押し続けたら、空いている鋏で壁をノックする（AquaKnock）
  const knock = new WallKnock(world, (kind, pan) => audio.clawTouch(kind, pan, 0.45));
  view.digFx.pebbleLost = (k) => decor.pebbleLost(k);
  if(view.tanks)view.tanks.bedChanged=(t,ids)=>view.digFx.checkTankDetails(t,ids);
  const buildMs = performance.now() - t0;

  // ---------------- 画面の表示 ----------------
  const touch = isTouchDevice();
  // 左上の表示：ふだんは小さく（場所・砂・必要なときの状態）。FPS などは「詳細」の欄（?diag では開いた状態で始める）
  const hud = new AquaHud({ forceDetail: diagMode });
  const footDiag = new FootDiag();
  /** 操作・対象物についての知らせ（案内を出す設定のときだけ。保存の失敗などの警告は toast で常に出す） */
  const guideToast = (msg: string) => {
    if (uiPrefs.prefs.guides) toast(msg);
  };
  // 操作の説明（右上の「？」で開く。初回だけ自動で出し、「×」で閉じたら次からは出さない）。欄は右上のメニューを作った後に作る
  const helpBrief = touch
    ? `<p>左のスティックで歩く。右のボタンは絵のとおり：跳ぶ・ダッシュ・掘る（切り替えで盛る。両手で持つと持ち上げる）・食べる（長押し）・ハサミ（たたくと閉じる / もう一度で開く。スティックの上の小さい方は左のハサミ）・視点（長押しで一覧）。右上の「集中」で左右の腕を自由に動かすハサミ集中モード。画面をドラッグで見回す。</p><p class="hint">詳しい操作は、右上の「？」でいつでも見られます。</p>`
    : `<p><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 歩く・<kbd>Shift</kbd> 走る（Shift・パッドの走行を素早く2回で入力方向へ加速、方向なしは正面）・<kbd>Space</kbd> 跳ぶ・<kbd>F</kbd> 掘る・<kbd>E</kbd> / <kbd>Q</kbd> 押している間 右 / 左のハサミで挟む（両手で持ち <kbd>F</kbd> 持ち上げ・<kbd>J</kbd> 長押しで食べる）・<kbd>Tab</kbd> ハサミ集中モード・<kbd>V</kbd> 視点（長押しで一覧）。ドラッグで見回し、ホイールでズーム。</p><p class="hint">詳しい操作は、右上の「？」でいつでも見られます。</p>`;
  const skinHelp = '<li>音と設定 → 操作するサワガニでクラシック・リアルの赤褐色型と青灰色型を選べます。リアルの威嚇は'
    + (touch ? '左右の鋏を同時に上へスワイプして保持' : '<kbd>Y</kbd> 長押し')
    + '。集中時は両腕を外へ上げて鋏を開きます。</li>';
  const statusHelp = skinHelp + '<li>水槽めぐりは「水槽」で行き先を選ぶ。仲間と交代して固有動作（集中していない時の <kbd>Z</kbd>）や潜砂（<kbd>X</kbd>）を試そう。苗や荷物も水槽から選べます。</li>' + '<li>水辺の図鑑は休憩メニューか <kbd>0</kbd>。仲間は <kbd>1</kbd>、すぐに指示は <kbd>2</kbd>。視点一覧では数字で視点を選びます。</li><li>個体記録：右上の「個体記録」（PC は工作の候補がない時に <kbd>U</kbd>、パッドは LB+Menu）で開きます。個体や期間を選んで姿・能力・生活履歴を確認できます。パッドでは十字キーの左右で個体、A で期間、上下でスクロール、B で閉じます。</li>';
  const breedHelp = `<li>繁殖：脱皮 ${BREED_TUNE.minMolts} 回目以降、殻が硬くなり栄養がたまったら、ほかのカニか青い野生のサワガニのそばで「繁殖」（PC は <kbd>P</kbd>、パッドは LB+A）。岩の洞窟、水草の森、岩の柱、浅瀬の高台でも新しい相手に出会えます。異種継承はゲーム独自です。選んだ特徴は生まれつき、または暮らしに応じて脱皮で現れます。親が卵を抱え、やがて小さな子ガニが生まれます。子は親が入れないすき間を通れ、立ち止まると底の餌をついばみます。</li>`;
  const helpFull = touch
    ? `<ul><li>ボタンの絵：地面から上への矢印 ジャンプ、流れる線と » ダッシュ、くぼみへ↓と砂粒 掘る（砂山へ↓ は盛る。食事ボタンは水草を挟んでいる間 切れ目 = ちぎる・根と↑ = 抜く）、カニのハサミ 挟む（閉じた絵 = 挟んでいる）、いまの視点の絵 視点の切り替え、小さな横長 掘る ↔ 盛る。「🔊」の欄の「ボタンの名前を表示」で名前も出せる</li><li>左スティック：移動。ダッシュ：長押しで走行、素早く2回で入力方向へ加速（方向なしは正面）</li><li>ジャンプ：水中で跳ぶ（長押し＝遊泳。陸では低く跳び、地上ジャンプ能力があれば高く遠くへ跳べる。壁では離れる）</li><li>脱皮：栄養がたまると右上に「脱皮する」が出る。押すと脱皮して大きくなる（古い殻は抜け殻として残る。殻が柔らかい間は狭い所・細い管を通れる）</li><li>主水槽の淡水の底で「仲間」からザリガニを呼べます。鋏を引いたら横へかわすか、空の鋏を先に閉じて受ける。仲間には「救助に同行」を頼めます。遭遇時に近づくと威嚇し、ハサミで脚・ハサミ・甲羅を挟みます。逆へ引く（走ると強い）・岩や流木をもう一方のハサミでつかむ・ザリガニのハサミを挟み返すと振りほどける。自分より小さな穴・すき間・岩陰へ逃げ込めば追ってこられない。挟まれた脚・ハサミは <kbd>T</kbd>（スマホは右上の「自切」・パッドは LB+Y）で切り離して逃げられる。甲羅を挟まれたまま口元へ引き寄せられると食べられてしまう（生きている別のカニを選んで続ける。全部いなくなっても、新しいカニで同じ水槽から続く）。失った部位は次の脱皮で戻る（大きくなれない段階でも、少し食べれば再生の脱皮ができる。両方のハサミが無い間は、掘るボタンを押していると口で底の餌をついばむ）</li>${breedHelp}<li>カニの切り替え：右上の「カニ」（PC：<kbd>L</kbd>・パッド：LB+X）で一覧を開き、選ぶとその個体を操作する（元のカニはその場で暮らす。脱皮中・挟まれている間・管の中などでは切り替えられない）</li>${statusHelp}<li>壁登り：岩・流木・土の壁へスティックを倒し続けると張り付く（壁へ＝上、手前＝下、左右＝横。離すとその場で止まる）。張り出しで脚を広げて踏ん張ったら壁側へ引き返す。許可された面は逆さでも歩ける。ジャンプで壁から離れる</li><li>掘る：押している間 前の砂を掘る。押したまま指をずらすと、その向き（上・下・左右・斜め）を掘る。掘りながらスティックで好きな向きへ動ける</li><li>盛る：「掘る」ボタンの上の切り替えで「盛る」にすると、同じボタンで手持ちの砂を置ける（押している間 少しずつ積もる。黄緑の輪 = 置ける所、赤 = 置けない）。砂は掘ると集まる（左上の「砂」。上限あり）</li><li>画面ドラッグ：視点の回転。2 本指：カメラのズーム</li><li>視点：短く押すと 三人称 → 肩越し → 自由追従 → ガラス越し（水槽の外から地下の穴を観察）→ 箱庭 → 三人称 の順に切り替わり、切り替えた視点の名前が少しだけ出る。長押しで視点の一覧（いまの視点に印。押したまま指を滑らせて離すか、たたいて選ぶ。「従来」も一覧から）</li><li>挟む：1 回たたくと右のハサミを閉じ（ボタンが明るく「離す」になる）、もう一度たたくと開く。閉じたままジャンプ・ダッシュ・移動・視点の操作ができる。景色の小石・貝殻はどれでも挟める。水草の茎・葉も挟める（引っ張るほど大きくしなって抵抗し、カニが引き戻される。離すとビヨーンと戻る。引くだけでは抜けない：引っ張りすぎると抵抗で体が引き戻される。挟んだまま食事ボタン（ちぎる / 抜くの絵になる）を押すと、高い所を挟んだテープ状の葉・有茎草はちぎれ、それ以外は引っ張っている間だけ根元から抜ける。抜いた・ちぎった草は運べる）。エビ・小魚も、ゆっくり近づいて素早く挟めば捕まえられる（暴れると体が引かれる）。挟んだまま歩く・泳ぐと引っ張られてついてくる。重い石は持ち上がらず引きずる（大きな石・岩・流木は動かず、カニの方が引き戻される）。閉じたまま近くの物へ寄ると、ハサミがそちらを向いて挟む。ふだんは輪や名前を出さない（触れて・挟んでみると、動き・重さ・音で分かる。「🔊」の欄の「案内を出す」で、挟める所の輪・物の名前を出せる）</li><li>左のハサミ：スティックの上の小さい「挟む」（たたくと閉じる / もう一度で開く）。左右で別々の物も、1 つの物の 2 か所も挟める</li><li>ハサミ集中モード：右上の「集中」で入る（「通常へ」で戻る）。カニはその場に留まり、左のスティック = 左の腕・右のスティック = 右の腕。それぞれのスティックの上の外側のボタンを押している間 そのハサミを閉じる（人差し指で押せる。「🔊」の欄でたたいて切り替える方式にもできる）。スティックの内側の細いつまみを上下にずらすと高さ。「動かし方」で腕の動かし方を切り替え。「視点」で 見下ろす ↔ 一人称（カニの目線）。画面のドラッグ 視点・2 本指 ズーム。「4本指」では左右それぞれ2本を一緒に動かして腕を操作。つまむと挟み、広げるか両方離すと放す。1本だけ残すと左は歩行、右は視点。挟んでいる物は通常へ戻っても保持し、左右のボタンで放せる。たたいて切り替える方式では、スティックを素早くたたくとその側のハサミを開閉できる（2 本の親指だけで遊べる）。腕を伸ばしきった向きへ押し続けると体が寄り、右を手前・左を奥へ押すと体が時計回りに回る（逆で反時計回り）。挟んでいる間はボタンとスティックの輪が太くなる</li><li>引っこ抜く：巣穴から見えている触角を「挟む」で挟み（閉じたまま穴へ近づくと、ハサミが触角を向く）、スティックで後ろへ下がって引っ張る（押しているだけでは抜けない）。暴れているときは体が引かれるので、震えたら少しゆるめる。力が抜けた隙に引くと出てくる。離すと穴へ戻っていく</li><li>食べる：ハサミで挟んだまま「食べる」ボタンを押している間、口元へ運んで少しずつ食べる（長押しで次の餌も食べる。離すと今の一口で止まる。「挟む」を開くと食べかけを落とす）。藻（岩・流木をつかんだまま押すと、そこの苔をむしる）・ちぎった水草・捕まえたエビ / 小魚・引き抜いたゴカイを食べられる。捕まえた生き物は、食べずに「挟む」を開けば逃がせる。小石・貝殻は口元で確かめて押し戻す。仲間は食べない。食べると左上の「栄養」が増える（減らない）</li><li>仲間：右上のボタンで「呼ぶ（同行）/ 自由に暮らす」を切り替え</li><li>「セーブ」：進捗は自動で保存（書き出し・読み込み・初期状態に戻す）</li><li>右上の「？」：この説明</li><li>ゲームパッド（標準の割り当て。開発用設定ボードの「パッド」で変えられる）：左スティック 移動、右スティック 視点、LT / RT 左右のハサミ（押している間。押し込むほど強く握る）、LB を押したまま右スティック ハサミの手動照準（A 方式。B 方式ではトリガーを押している間ハサミが視点の向きへ）、RB ダッシュ、A ジャンプ、B ハサミ集中モード ↔ 通常、X 掘る・盛る・両手で持ち上げ（X＋右スティックで掘る向き）、RB+X 食べる・ちぎる、Y 掘る ↔ 盛る、L3 短押し 肩越し ↔ 三人称、R3 視点リセット、十字キー 上下 ズーム・左右 カメラの方式。集中モード：左右のスティック 左右の腕、LB / RB を押したまま 高さと手首（画面に沿う方式では奥行きと手首）、L3 を押している間 左スティック 体の移動・右スティック 視点（挟んだまま）、A 前へ短く走る、Y 腕の動かし方、L3 短押し 一人称 ↔ 見下ろし、十字キー左右 左右の把持ロック。View 仲間、Menu 説明</li><li>右上の「🔊」：音と設定（消音・音量、操作ボタンの大きさ・濃さ、カメラの方式、歩き方（接地 IK / 従来）と接地の診断、水草のかき分け、案内の表示、画質と電力（スマホが熱いときは省電力）、操作ボタンの配置の編集。最初に画面に触れると音が出せるようになる）</li><li>左上の「詳細」：区画・発見の数・FPS・画面の倍率の記録など（× で閉じる）</li></ul><p class="hint">光る石・湧く泡をたよりに、隠れた場所を探そう。水面の丸い穴は、水槽の下へ続いている（体が小さいうちだけ通れる）。濾過槽のポンプ室の吸い込み口からは、管を通って滝の上へ戻れる。岸辺の斜面の砂は深く、トンネルを掘れる</p>`
    : `<ul><li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移動　<kbd>Shift</kbd> 走る</li><li><kbd>Space</kbd> 水中でジャンプ（長押し＝遊泳。陸では低く跳び、地上ジャンプ能力があれば高く遠くへ跳べる。壁では離れる）</li><li><kbd>N</kbd> または右上の「脱皮する」：栄養がたまると脱皮して大きくなる（古い殻は抜け殻として残る。殻が柔らかい間は狭い所・細い管を通れる）</li><li>主水槽の淡水の底で「仲間」からザリガニを呼べます。鋏を引いたら横へかわすか、空の鋏を先に閉じて受ける。仲間には「救助に同行」を頼めます。遭遇時に近づくと威嚇し、ハサミで脚・ハサミ・甲羅を挟みます。逆へ引く（走ると強い）・岩や流木をもう一方のハサミでつかむ・ザリガニのハサミを挟み返すと振りほどける。自分より小さな穴・すき間・岩陰へ逃げ込めば追ってこられない。挟まれた脚・ハサミは <kbd>T</kbd>（スマホは右上の「自切」・パッドは LB+Y）で切り離して逃げられる。甲羅を挟まれたまま口元へ引き寄せられると食べられてしまう（生きている別のカニを選んで続ける。全部いなくなっても、新しいカニで同じ水槽から続く）。失った部位は次の脱皮で戻る（大きくなれない段階でも、少し食べれば再生の脱皮ができる。両方のハサミが無い間は、掘るボタンを押していると口で底の餌をついばむ）</li>${breedHelp}<li>カニの切り替え：右上の「カニ」（PC：<kbd>L</kbd>・パッド：LB+X）で一覧を開き、選ぶとその個体を操作する（元のカニはその場で暮らす。脱皮中・挟まれている間・管の中などでは切り替えられない）</li>${statusHelp}<li>壁登り：岩・流木・土の壁へ押し続けると張り付く（壁へ＝上、手前＝下、左右＝横。離すとその場で止まる）。張り出しで脚を広げて踏ん張ったら壁側へ引き返す。許可された面は逆さでも歩ける。ジャンプで壁から離れる</li><li><kbd>F</kbd> 長押し：掘る（押したままマウスを動かすと上下左右・斜めを狙う。掘りながら <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> で好きな向きへ動ける）</li><li>右ボタンを押したままドラッグ：その向きを掘る</li><li><kbd>G</kbd> 掘る ↔ 盛る の切り替え。盛るのときは <kbd>F</kbd> 長押しで手持ちの砂を置く（少しずつ積もる。黄緑の輪 = 置ける所、赤 = 置けない）。砂は掘ると集まる（左上の「砂」。上限あり）</li><li>ドラッグ：視点回転　ホイール：ズーム</li><li><kbd>V</kbd> 次の視点（三人称 → 肩越し → 自由追従 → ガラス越し → 箱庭。ガラス越しはガラス際まで掘った穴を外から観察）。<kbd>V</kbd> 長押しで視点の一覧（<kbd>1</kbd>〜<kbd>6</kbd> かクリックで選ぶ・<kbd>Esc</kbd> で閉じる）　<kbd>C</kbd> 肩越し ↔ 三人称　<kbd>R</kbd> スタート地点へ</li><li><kbd>E</kbd> 押している間：右のハサミを閉じて、届く所の小石・貝殻を挟む（離すと放す）。景色の小石・貝殻はどれでも挟める。水草の茎・葉も挟める（引っ張るほどしなって抵抗し、離すとビヨーンと戻る。引くだけでは抜けない。挟んだまま <kbd>J</kbd> で、高い所を挟んだ葉はちぎれ、それ以外は引っ張りながらなら根元から抜ける。抜いた草は運べる）。エビ・小魚も、ゆっくり近づいて素早く挟めば捕まえられる。押したままマウスを動かすと腕（ハサミ）の向きを右・左・上・下へ変えられる。挟んだまま歩く・泳ぐと引っ張られてついてくる。重い石は持ち上がらず引きずる（大きな石・岩・流木は動かず、カニの方が引き戻される）。ふだんは輪や名前を出さない（触れて・挟んでみると、動き・重さ・音で分かる。「🔊」の欄の「案内を出す」で、挟める所の輪・物の名前を出せる）</li><li>引っこ抜く：巣穴から見えている触角を <kbd>E</kbd> で挟み、押したまま <kbd>S</kbd> などで後ろへ下がって引っ張る（押しているだけでは抜けない）。暴れているときは体が引かれるので、震えたら少しゆるめる。力が抜けた隙に引くと出てくる。離すと穴へ戻っていく　<kbd>B</kbd> 仲間を呼ぶ / 自由に暮らす（右上のボタンでも）</li><li><kbd>Q</kbd> 押している間：左のハサミで挟む（<kbd>E</kbd> の右と同じ。押したままマウスを動かすと左の腕だけ向きを変える）。左右で別々の物も、1 つの物の 2 か所も挟める</li><li><kbd>Tab</kbd> ハサミ集中モード（右上の「集中」でも。<kbd>Tab</kbd> / <kbd>Esc</kbd> で戻る）：カニはその場に留まり、左右の腕を別々に動かす。<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 左の腕・<kbd>Q</kbd> / <kbd>E</kbd> 左の高さ（画面に沿う方式では奥行き）・<kbd>Z</kbd> / <kbd>X</kbd> 左の手首・左 <kbd>Shift</kbd> 押している間 左を閉じる。マウス 右の腕（方向キーでも。Enter で挟み、PageUp / PageDown で高さ。画面に沿う方式では奥行き）・左ボタン 押している間 右を閉じる・右ボタンを押したまま上下 右の高さ（左右で手首）。中ボタンのドラッグ 視点・ホイール ズーム・<kbd>M</kbd> 腕の動かし方（面に沿う / 床に沿う＋高さ / 画面に沿う）・<kbd>V</kbd> 視点（見下ろす ↔ 一人称）。挟んでいる物は切り替えても落とさない（押し直すまで持っている）。腕を伸ばしきった向きへ押し続けると体が寄り、右を手前・左を奥へ押すと体が時計回りに回る</li><li>食べる：左右のハサミで挟んだまま <kbd>J</kbd>を押している間、口元へ運んで少しずつ食べる（長押しで次の餌も食べる。離すと今の一口で止まる。<kbd>E</kbd> を離すと食べかけを落とす）。藻（岩・流木をつかんだまま押すと、そこの苔をむしる）・ちぎった水草・捕まえたエビ / 小魚・引き抜いたゴカイを食べられる。捕まえた生き物は、食べずに <kbd>E</kbd> を離せば逃がせる。小石・貝殻は口元で確かめて押し戻す。仲間は食べない。食べると左上の「栄養」が増える（減らない）</li><li>「セーブ」：進捗は自動で保存（書き出し・読み込み・初期状態に戻す）</li><li><kbd>H</kbd> または右上の「？」：この説明の表示 / 非表示</li><li>ゲームパッド（標準の割り当て。開発用設定ボードの「パッド」で変えられる）：左スティック 移動、右スティック 視点、LT / RT 左右のハサミ（押している間。押し込むほど強く握る）、LB を押したまま右スティック ハサミの手動照準（A 方式。B 方式ではトリガーを押している間ハサミが視点の向きへ）、RB ダッシュ、A ジャンプ、B ハサミ集中モード ↔ 通常、X 掘る・盛る・両手で持ち上げ（X＋右スティックで掘る向き）、RB+X 食べる・ちぎる、Y 掘る ↔ 盛る、L3 短押し 肩越し ↔ 三人称、R3 視点リセット、十字キー 上下 ズーム・左右 カメラの方式。集中モード：左右のスティック 左右の腕、LB / RB を押したまま 高さと手首（画面に沿う方式では奥行きと手首）、L3 を押している間 左スティック 体の移動・右スティック 視点（挟んだまま）、A 前へ短く走る、Y 腕の動かし方、L3 短押し 一人称 ↔ 見下ろし、十字キー左右 左右の把持ロック。View 仲間、Menu 説明</li><li>右上の「🔊」：音と設定（消音・音量、操作ボタンの大きさ・濃さ、カメラの方式、歩き方（接地 IK / 従来）と接地の診断、水草のかき分け、案内の表示、画質と電力（スマホが熱いときは省電力）、操作ボタンの配置の編集。最初に画面に触れると音が出せるようになる）</li><li><kbd>I</kbd> または左上の「詳細」：区画・発見の数・FPS・画面の倍率の記録などの表示 / 非表示</li></ul><p class="hint">光る石・湧く泡をたよりに、隠れた場所を探そう。見晴らしの良い所で立ち止まると景色を眺めます。水面の丸い穴は、水槽の下へ続いている（体が小さいうちだけ通れる）。濾過槽のポンプ室の吸い込み口からは、管を通って滝の上へ戻れる。岸辺の斜面の砂は深く、トンネルを掘れる</p>`;
  let help: HelpPanel | null = null;
  const marker = document.createElement('div');
  marker.id = 'crab-marker';
  marker.textContent = 'カニ';
  document.body.appendChild(marker);

  // 場所の名前の表示（場所が変わったとき）と、初めて訪れた場所の発見の表示
  const banner = document.createElement('div');
  banner.id = 'place-banner';
  banner.innerHTML = `<div class="kicker"></div><div class="name"></div><div class="desc"></div>`;
  document.body.appendChild(banner);
  const vistaTag = document.createElement('div');
  vistaTag.id = 'vista-tag';
  vistaTag.textContent = '見晴らし — 景色を眺めています（動くと戻ります）';
  document.body.appendChild(vistaTag);
  let bannerT = 0;
  const showBanner = (spot: Spot, first: boolean, parentFirst?: Spot) => {
    const hidden = spot.kind === 'hidden';
    banner.className = `show${first ? ' first' : ''}${hidden ? ' hidden' : ''}`;
    // 親の場所（濾過槽）を初めて訪れたときは、親の名前も添える
    const kick = first ? (hidden ? 'ひみつの場所を発見！' : '新しい場所') : '';
    banner.querySelector('.kicker')!.textContent = parentFirst ? `${kick}（${parentFirst.name}）` : kick;
    banner.querySelector('.name')!.textContent = spot.name;
    banner.querySelector('.desc')!.textContent = first ? spot.desc : '';
    bannerT = first ? 4.2 : 2.0;
  };
  // 箱庭カメラ：訪れた場所の名前を水槽の上に並べる（全体を見返す）
  const labelRoot = document.createElement('div');
  labelRoot.id = 'spot-labels';
  document.body.appendChild(labelRoot);
  const labels = new Map<string, HTMLElement>();
  for (const sp of spots) {
    const el = document.createElement('div');
    el.className = `spot-label${sp.kind === 'hidden' ? ' hidden' : ''}`;
    el.textContent = sp.name;
    labelRoot.appendChild(el);
    labels.set(sp.id, el);
  }

  // ---------------- 視点（第 6 段階：冒険カメラの方式とカメラの種類を 1 列の視点にまとめる。AquaCamPicker.ts） ----------------
  const viewToast = new ViewToast(touch ? '長押しで視点の一覧' : 'V 長押しで視点の一覧');
  /**
   * 切り替えた直後の移動の基準（null = カメラの向き）：スティック・キーを倒したまま視点を変えても、離すまでは前の向きのまま
   * 進む（切り替えた瞬間にカニが急に向きを変えない）。離す・大きく倒し直すと新しい視点の向きになる
   */
  let moveLatch: { yaw: number; ang: number } | null = null;
  const setView = (v: CamView) => {
    const before = camera.view, yaw0 = camera.yaw;
    // 冒険カメラの方式は設定に覚える（ガラス越し・箱庭から戻るときの方式）
    if (v !== 'observe' && v !== 'diorama') uiPrefs.set({ camStyle: v });
    camera.setView(v, crab);
    picker.render();
    const now = camera.view;
    if (now === before) return;
    viewToast.show(now);
    touchUi?.setButton('cam', VIEW_ICON[now]);
    const mv = input.moveAxis();
    if (Math.hypot(mv.x, mv.y) > 0.2 && Math.abs(Math.atan2(Math.sin(camera.yaw - yaw0), Math.cos(camera.yaw - yaw0))) > 0.05) moveLatch = { yaw: yaw0, ang: Math.atan2(mv.x, mv.y) };
  };
  const picker = new ViewPicker(() => camera.view, (v) => setView(v), touch);
  /** 短く押した：次の視点（一覧が開いていれば閉じるだけ） */
  const cycleView = (dir = 1) => {
    if (creative?.mode) return toggleCreativeCamera();
    if (picker.isOpen) return picker.close();
    setView(nextView(camera.view, dir));
  };
  // V：離したときに次の視点、0.4 秒押し続けたら一覧（tick で見る）。一覧が開いている間は 1〜6 で選ぶ・Esc で閉じる
  let vDown = -1;
  input.onPress('KeyV', () => {
    // （集中モードでは V = 視点：見下ろす ↔ 一人称）
    if (focus.on) toggleFocusCam();
    else vDown = 0;
  });
  // 肩越し ↔ 三人称（C キー・ゲームパッドの L3 短押し。ガラス越し・箱庭からは肩越しへ）
  const toggleClose = () => creative?.mode ? toggleCreativeCamera() : setView(camera.view === 'close' ? camera.style : 'close');
  input.onPress('KeyC', toggleClose);
  input.onPress('KeyH', () => {
    if (!front || help?.state !== 'closed') help?.toggle();
    else front.pause(true);
  });
  // 自切（外敵に挟まれた脚・ハサミを切り離す）
  input.onPress('KeyT', () => enemy.autotomy());
  input.onPress('KeyI', () => hud.toggle());
  let readyToReturn = false;
  function returnToStart(): boolean {
    if (ARCHIVE && (grab.held || grabL.held)) return false;
    if (!readyToReturn || fieldEd?.active || creative?.mode || statusPanel.isOpen || crabPanel.isOpen) return false;
    if (death.t >= 0 || molt.t >= 0 || crab.pulling || crab.tumbleT > 0
      || enemy.tug.force > 0 || enemy.cf.claws.some(k => k.hold)) {
      toast('今は戻れません。動けるようになってから試してください');
      return false;
    }
    const pos = FIELD.start?.pos ?? trial?.start(world, tanks);
    const x = pos?.[0] ?? world.spawn.x, z = pos?.[2] ?? world.spawn.z;
    const y = pos?.[1] ?? world.contactSurfaceBelow(x, TANK.topY, z) + .02;
    if (![x,y,z].every(Number.isFinite) || !(world.contactSolid(x, y + crab.radius, z) >= crab.radius * .82)) {
      toast('スタート地点に体の入る空間がありません');
      return false;
    }
    setFocus(false);
    input.releaseAll();
    pad.clear();
    eat.reset();
    ability.active = ability.bury = false;
    ability.unload();
    grab.release();
    grabL.release();
    touchUi?.setGrabLatched(false);
    touchUi?.setGrabLatched(false, 'L');
    lifeTransport.update(undefined, null, null);
    crab.teleport(x, z, y);
    camera.region = crab.region = world.regionAt(crab.x, crab.y + crab.radius, crab.z);
    camera.placeBehind(crab);
    saver.markMoved();
    return true;
  }
  input.onPress('KeyR', returnToStart);
  /** ハサミ集中モードへ入る・戻る（下で中身を決める：画面の切り替え・ポインターの固定・スマホの操作） */
  let setFocus: (on: boolean) => void = () => {};
  // 自動検証用：発見の記録を消す
  const resetDiscovery = () => {
    tracker.visited.clear();
    tracker.current = null;
  };
  // 自動検証用：名前の付いた地点へ移す（x, z, 探し始める高さ）
  const S = world.stand;
  const places: Record<string, [number, number, number]> = {
    spawn: [world.spawn.x, world.spawn.z, 13],
    mouth: [S.drainAxis[0] + 1.4, S.drainAxis[1], 5.2],
    sumpDrop: [-7.5, 2.0, -8.0],
    sumpMedia: [3.2, 4.4, -7.9],
    basketTop: [3.2, 6.2, -7.0],
    pump: [6.6, -2.4, -8.6],
    stand: [12, 9.5, -6],
    room: [8, 16, -11],
    lookUp: [-3, 38, -11],
    log: [(world.landmarks.logA[0] + world.landmarks.logB[0]) / 2, (world.landmarks.logA[2] + world.landmarks.logB[2]) / 2, world.landmarks.logA[1]],
    burrow: [BURROW_XZ[0] + 0.6, BURROW_XZ[1], 6],
    // 水草の森の中（第 3 段階の検証）
    forest: [-11.0, -6.6, 6],
    // 積み木・物理パズルの検証エリアの手前
    blocks: [BLOCKS_XZ[0], BLOCKS_XZ[1] - 0.4, 6],
  };
  const goto = (name: string) => {
    const p = places[name];
    if (p) {
      stopLifeRecording('テスト用の地点移動');
      setFocus(false);
      eat.reset();
      grab.release();
      grabL.release();
      // スマホの「挟む」スイッチも開く（瞬間移動の後に閉じたままにしない）
      touchUi?.setGrabLatched(false);
      touchUi?.setGrabLatched(false, 'L');
    }
    if (p) crab.teleport(p[0], p[1], world.contactSurfaceBelow(p[0], p[2], p[1]) + 0.02);
    return crab.region;
  };
  let touchUi: TouchControls | null = null;
  if (touch) {
    // （巣穴の生き物も「挟む」で挟んで引っ張る。以前の「調べる / 引っこ抜く」ボタンは使わない）
    // カメラのボタン：短く押す = 次の視点、長押し = 視点の一覧（押したまま指を滑らせて離すと選ぶ）
    touchUi = new TouchControls(input, {
      runLabel: 'ダッシュ', jump: true, dig: true, eat: true, grab: true, grabL: true, icons: true,
      onCamera: () => cycleView(1),
      onCameraHold: () => creative?.mode ? toggleCreativeCamera() : picker.open(),
      onCameraDrag: (x, y, end) => { if (!creative?.mode) picker.drag(x, y, end); },
    });
    touchUi.canDisplay = () => !!shape.articulate && !focus.on && !grab.held && !grabL.held;
    touchUi.setButton('cam', VIEW_ICON[camera.view]);
    document.body.classList.add('touch');
  }
  // 初めて遊ぶとき（説明を閉じたことが無い）は、ボタンの名前をしばらく出す（説明を閉じてから 12 秒で消える）
  let coachT = 0;
  if (touch) try { coachT = localStorage.getItem(HELP_KEY) === 'closed' ? 0 : Infinity; } catch { coachT = Infinity; }
  uiPrefs.onChange((p) => {
    touchUi?.setLook(p.btnScale, p.btnAlpha);
    touchUi?.setLabels(p.labels || coachT > 0);
    camera.setStyle(p.camStyle);
    touchUi?.setButton('cam', VIEW_ICON[camera.view]);
    if (worms.feel !== p.wormFeel) worms.setFeel(p.wormFeel);
    if (rig.gait !== p.gait) {
      rig.gait = p.gait;
      rig.feet?.reset();
    }
    footDiag.on = p.footDiag || diagMode;
    plantField.setMode(p.plants);
    document.body.classList.toggle('aqua-guides', p.guides);
    if (touchUi) touchUi.grabMode = p.grabMode;
  });
  // 掘る ↔ 盛る：PC は G キー、スマホは掘るボタンの上の小さな切り替え（掘るボタン・F キーはどちらでも共用）
  // （切り替えは掘る・盛るの 2 つの印。いま使う方が明るい。下の細い帯が手持ちの砂の量）
  const toolBtn = document.createElement('button');
  toolBtn.type = 'button';
  toolBtn.className = 'tb tool';
  toolBtn.innerHTML = `<span class="face">${touchIcon('dig', 'i-dig')}${touchIcon('fill', 'i-fill')}</span>`;
  const showTool = () => {
    const fill = crab.tool === 'fill';
    toolBtn.classList.toggle('fill', fill);
    toolBtn.setAttribute('aria-label', fill ? '盛る（たたくと掘るへ）' : '掘る（たたくと盛るへ）');
    const dg = touchUi?.root.querySelector('.dig');
    dg?.classList.toggle('fill', fill);
    document.body.classList.toggle('tool-fill', fill);
  };
  const toggleTool = () => {
    crab.toggleTool();
    showTool();
    guideToast(crab.tool === 'fill' ? `盛る：手持ちの砂を置く（${touch ? '「盛る」ボタン' : 'F キー'}を押している間）` : '掘る：砂を掘って集める');
  };
  if (touchUi) {
    touchUi.root.appendChild(toolBtn);
    toolBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleTool();
    });
    toolBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  input.onPress('KeyG', () => creative?.mode ? toggleCreativeCollision() : toggleTool());
  // 盛った砂で仲間を埋めない（仲間の体のまわりには盛らない）
  // 挟める物も埋めない（盛った砂の中に閉じ込めない）
  let room: ReturnType<typeof installRoom> | null = null;
  const members: Partner[] = [];
  let visitorSand = 0; // Legacy shared inventory, assigned once on the first visit.
  const residents = new Map<Body, Resident>();
  const saveResidents = () => {
    const roster = new Map(residents);
    for (const guest of members) if (!isTravel(guest.body)) roster.set(guest.body, guest.snapshot());
    return [...roster.values()];
  };
  const partnerSand = () => {
    let total = visitorSand;
    for (const entry of residents.values()) total += entry.sand ?? 0;
    for (const guest of members) total += guest.crab.sandHeld;
    return total;
  };
  crab.fillBlockers = () => [
    ...members.map(p => p.blocker),
    ...(buddy.found || buddy.examined ? [{ x: buddy.x, y: buddy.y + 0.15, z: buddy.z, r: 0.3 }] : []),
    ...props.props.filter(p => !p.field).map((p) => ({ x: p.p[0], y: p.p[1], z: p.p[2], r: p.rb + 0.04 })),
    // 操作していない個体・繁殖相手も埋めない
    ...lineage.blockers(),
  ];
  // 滝の着水点の砂の侵食（AquaFall）：削った砂を下流の周りへ置く。カニ・仲間・挟める物は埋めない
  const fallErode = new FallErosion(world, () => saver.markDirty(), () => [{ x: crab.x, y: crab.y + crab.radius, z: crab.z, r: crab.radius }, ...crab.fillBlockers()]);
  // （死んだカニの砂でまだ地形へ返していない分・操作していない個体の手持ちも、操作している個体の手持ちには数えない）
  const sandBack = new SandReturn(world, () => saver.markDirty(), () => [{ x: crab.x, y: crab.y + crab.radius, z: crab.z, r: crab.radius }, ...crab.fillBlockers()]);
  // 時間をかけて落ちる・流れる通常の砂（AquaSand.SandFlow。2026-12-04）：落ちている粒・積もる待ち・返す砂（owed）は手持ちに数えない
  const sandFlow = new SandFlow(world, () => saver.markDirty(), () => [{ x: crab.x, y: crab.y + crab.radius, z: crab.z, r: crab.radius }, ...crab.fillBlockers()]);
  sandFlowRef.cur = sandFlow;
  crab.sandElsewhere = () => Math.max(0, fallErode.stats.removed - fallErode.stats.placed) + sandFlow.owed + sandBack.pending + partnerSand() +
    Math.max(0,lineage.mate?.ctrl.sandHeld ?? 0) + lineage.recs.reduce((a, r) => a + (r.body ? Math.max(0, r.body.sand) : 0), 0);

  // （レイアウトの大きさで測る：ページが拡大されたまま画面を見えている範囲へ置き直している間も、描画の大きさは変えない）
  let observation: import('./AquaObservationWindow').ObservationWindow | undefined;
  const resize = () => {
    view.setSize(Math.max(1, Math.floor(canvas.clientWidth)), Math.max(1, Math.floor(canvas.clientHeight)));
    observation?.setInsets(readInsets());
  };
  window.addEventListener('resize', resize);
  new ResizeObserver(resize).observe(canvas);
  resize();

  // ---------------- セーブ（読み込み・復元・自動保存） ----------------
  // 右上のメニュー（セーブ・仲間）と、短い知らせ
  const menu = document.createElement('div');
  menu.id = 'menu';
  menu.addEventListener('click', e => {
    if (e.target instanceof Element && e.target.closest('button:not(.status)')) audio.cue('select', .18);
  }, true);
  document.body.appendChild(menu);
  const toastEl = document.createElement('div');
  toastEl.id = 'aqua-toast';
  document.body.appendChild(toastEl);
  let toastTimer = 0;
  const toast = (msg: string) => {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2600);
  };
  const M = 1.5;
  // 手持ちの砂の帯（上限が無いので、持っている量の目安：2 で約 63%、6 で約 95%）
  const sandBar = (v: number) => 1 - Math.exp(-v / 2);
  const savedTankPlacements = FIELD.test ? tankPlacements(FIELD_STANDARD) : tankPlacements();
  const saveCtx: SaveContext = {
    spotIds: new Set(spots.map((s) => s.id)),
    // 仲間の一覧（buddies）にゴカイの個体も入れる（species = 'gokai'。体長・太さ・体色・砂の中か外かは traits）
    buddyIds: new Set([BUDDY_ID, ...worms.ids]),
    tankIds: new Set([HOME_TANK, ...savedTankPlacements.map(t => t.id)]),
    tankBoxes: new Map(savedTankPlacements.map(t => {
      const b = tankBox(t.bounds);
      return [t.id, { min: b.min.map(v => v - M) as [number,number,number], max: b.max.map(v => v + M) as [number,number,number] }];
    })),
    maxPrims: DIG.maxPrims,
    maxR: DIG.rMax,
    sandCap: SAND.maxStore,
    tankBox: { min: [TANK.minX - M, TANK.floorY - M, TANK.minZ - M], max: [TANK.maxX + M, TANK.topY + M, TANK.maxZ + M] },
    // 旧単室の端で保存したデータも検証を通し、復元時に足場を調べる。
    worldBox: { min: [Math.min(-80, ROOM.minX), ROOM.minY - 1, Math.min(-42, ROOM.minZ)], max: [Math.max(80, ROOM.maxX), Math.max(48, ROOM.ceilY), Math.max(80, ROOM.maxZ)] },
  };
  const front = titleRoute && !devOn ? new AquaFront(audio, uiPrefs, input) : null;
  let choice: import('./TitleWorlds').StartGame | undefined;
  if (front) {
    // 復元・自動保存・生活記録より前。通常の描画資源で魚、エビ、気泡を動かす。
    const preview = new AquaCamera(world);
    preview.placeBehind(crab);
    rig.update(0, crab);
    const startLight = performance.now();
    lighting.refresh();
    while (lighting.tankUpdating && performance.now() - startLight < 8000) {
      lighting.refresh();
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    await gpu.start();
    const titleSettings = { ...settings, dither:settings.dither*.28, colorLevels:Math.max(18,settings.colorLevels) };
    const initialDpr = view.dprCap;
    view.dprCap = uiPrefs.prefs.quality === 'power' ? 1 : Math.min(1.5,devicePixelRatio);
    resize();
    // 主水槽中央を泳ぐ群れに視線をゆっくり寄せる。先頭の一匹を急に追わない。
    let t = 0, schoolX = crab.x, schoolY = crab.y + 1.6, schoolZ = crab.z - 4;
    choice = await front.title(saveCtx, (dt, seconds) => {
      if (!gpu.canRender) return;
      t += dt;
      const clock = houseClock(seconds);
      lighting.windowGain = clock.windowGain;
      lighting.windowTint = clock.windowTint;
      view.nightDim = clock.night;
      view.lowLightFloor = .625 + clock.windowGain * .2;
      lighting.refresh();
      roomLightsView.update();
      const drift = front.options.drift ? t : 0;
      const portrait = innerWidth < innerHeight;
      const sweep = smoothstep(.08,.88,(1 - Math.cos(drift * .085)) / 2);
      let x = 0, y = 0, z = 0, weight = 0;
      for (const f of life.fish) {
        if (!life.fishActive(f) || f.z > crab.z - .7) continue;
        const w = 1 / (1 + (f.x - crab.x)**2 + (f.z - crab.z + 4)**2);
        x += f.x*w; y += f.y*w; z += f.z*w; weight += w;
      }
      if (weight > 0) {
        const blend = 1 - Math.exp(-dt*.52);
        schoolX += (x/weight - schoolX)*blend;
        schoolY += (y/weight - schoolY)*blend;
        schoolZ += (z/weight - schoolZ)*blend;
      }
      const angle = .75 - .57 * sweep;
      const radius = (portrait ? 2.25 : 2.6) - sweep*.8;
      const dx = Math.sin(angle), dz = Math.cos(angle);
      const offset = portrait ? 0 : -.68;
      const pose = preview.pose;
      const rise = Math.min(TANK.waterY - .45, schoolY + .6) - crab.y;
      pose.pos = [crab.x + dx*radius, crab.y + .77 + (rise - .77)*sweep, crab.z + dz*radius];
      pose.target = [crab.x + dz*offset + clamp(schoolX-crab.x,-3,3)*sweep,
        crab.y + (portrait ? .07 : .65)*(1-sweep) + (schoolY-crab.y-.3)*sweep,
        crab.z - dx*offset + (schoolZ-crab.z)*sweep];
      pose.fov = portrait ? 59 : 49;
      const threat = {x:crab.x,y:crab.y + crab.radius,z:crab.z,speed:0,display:rig.display,concealment:0};
      life.update(dt,threat,dt,equip.lightOn);
      bottomLife.update(dt,threat,equip.lightOn,[]);
      rig.update(dt,crab);
      air.update(dt);
      airView?.update(dt);
      if (audio.ready) soundscape.update(crab,world,seconds,false,false,angle,pose.pos,lineage.npcs,rig);
      view.render(titleSettings,preview,crab,t,dt);
    });
    view.dprCap = initialDpr;
    resize();
    input.releaseAll();
    coachT = touch && choice.hints ? 12 : 0;
    touchUi?.setLabels(uiPrefs.prefs.labels || coachT > 0);
  }
  loading.textContent = '保存データを読み込んでいます…';
  const store = choice?.store ?? await (storeP ?? SaveStore.open());
  const tLoad = performance.now();
  let loaded: LoadResult;
  try {
    const saved=archiveLog?.read(saveCtx);
    loaded = saved ? {status:'ok',data:saved,warnings:[]} : await store.load(saveCtx);
  } catch (e) {
    loaded = { status: 'corrupt', error: (e as Error).message };
  }
  if (choice && (loaded.status === 'corrupt' || choice.fresh !== (loaded.status === 'empty') || store.conflict)) {
    front!.m.page('保存先を再確認', () => location.reload());
    front!.m.note('記録が更新されたか、読み取れませんでした。上書きせずに停止しました。');
    front!.m.button('タイトルへ戻る', () => location.reload());
    return;
  }
  let returnNote: string | undefined;
  if (!IS_APP && !noSave && (loaded.status === 'ok' || loaded.status === 'recovered')) {
    const d = loaded.data;
    try {
      if (d.lineage.heritage) await reserve(d.lineage.heritage.world,true);
      returnNote = await comeHome(store,d);
    } catch (e) {
      if (front) {
        front.m.page('自分の水槽に戻る', () => location.reload());
        front.m.note((e as Error).message);
        front.m.button('読み直す', () => location.reload());
        return;
      }
      loading.textContent = (e as Error).message;
      const retry = document.createElement('button');
      retry.textContent = '読み直す';
      retry.onclick = () => location.reload();
      loading.append(retry);
      return;
    }
  }
  const loadMs = performance.now() - tLoad;
  let created = Date.now();
  let playTime = 0;
  let journalData=blankJournal();
  const flags: Record<string, boolean> = {};
  const ferry=new HabitatFerry(life,world,tanks);
  let worldLife=createWorldLife(), homeGarden=garden();
  const restoreInfo = { status: loaded.status, prims: 0, restoreMs: 0, flushMs: 0, loadMs, playerFallback: false, blocks: 0, fieldBodies: 0 };
  if (loaded.status === 'ok' || loaded.status === 'recovered') {
    const d = loaded.data;
    worldLife=d.worldLife ? structuredClone(d.worldLife) : worldLife;
    homeGarden=structuredClone(d.tanks[HOME_TANK]?.garden??homeGarden);
    await speciesModels.restore(d);
    selectSpecies(d.lineage.crabs.find(r=>r.id===d.lineage.active)!);
    // 現在の操作モデルにかかわらず、脱皮・死亡時の骨格で復元する。
    if (!skins.real && (d.player.growth?.sheds.some(s => s.pose?.skin) || d.lineage.corpses?.some(c => c.remnant?.skin))) {
      if (!await skins.load()) toast('リアルの殻と遺体を読み込めないため、クラシックで表示します');
    }
    created = d.created;
    playTime = d.playTime;
    Object.assign(flags, d.progress.flags);
    journalData=structuredClone(d.progress.journal??blankJournal());
    // 掘った穴：空洞を戻し、最初のフレームより前に区画をすべて作り直して当たり判定へ入れる（見た目と同時）
    const tr = performance.now();
    const tank = d.tanks[HOME_TANK];
    if (!FIELD.test && worldLife.moves?.length) worldLife.moves=ferry.restore(worldLife.moves);
    if (!FIELD.test) for (const [id, state] of Object.entries(d.tanks)) tanks.restore(id, state);
    const savedProps = Object.entries(d.tanks).flatMap(([id, state]) => {
      if (id === HOME_TANK) return state.props;
      const target = tanks.instances.get(id);
      return target ? state.props.map(prop => target.propPose(prop, true)) : [];
    });
    view.tanks?.restoreTerrain();
    if (tank) {
      restoreInfo.prims = world.dig.restore(tank.dig.prims);
      restoreInfo.fieldBodies = restoreBlocks(props, fieldBodies, savedProps);
      fractures.restore(savedProps);
      for (const piece of fractures.pieces.values()) if (piece.cuts.length) fractureView.add(piece);
      syncFieldBodies();
    }
    // 読み込んだ通常の砂山を一度ずつ調べる（フィールドの岩・流木を動かした後は、支えを失った砂が落ちる・急な所が流れる）
    sandFlow.activateBox([TANK.minX, -Infinity, TANK.minZ], [TANK.maxX, Infinity, TANK.maxZ], 0);
    // 手持ちの砂と道具（版 1 のデータは migrate で 0・掘る）
    crab.sandHeld = d.player.sand;
    if (d.player.residents || d.player.guestSand) {
      visitorSand = d.player.guestSand ?? 0;
      for (const resident of d.player.residents ?? []) {
        residents.set(resident.body, resident);
        visitorSand = Math.max(0, visitorSand - (resident.sand ?? 0));
      }
    }
    crab.tool = d.player.tool;
    const tf = performance.now();
    await view.digFx.flushAllAsync((done, total) => (loading.textContent = `掘った穴を復元しています… ${done} / ${total} 区画`));
    restoreInfo.flushMs = performance.now() - tf;
    restoreInfo.restoreMs = performance.now() - tr;
    for (const id of d.progress.visited) tracker.visited.add(id);
    // 仲間：見つけた・自由 / 同行・位置（調べたかは flags）。仲間になる前なら巣穴の中のまま
    const bs = d.buddies.find((b) => b.id === BUDDY_ID);
    if (bs) buddy.restore(bs, !!flags[FLAG_EXAMINED]);
    else buddy.examined = !!flags[FLAG_EXAMINED];
    // ゴカイ：見つけたか・砂の中なら巣穴の口・外なら頭の位置と向き・個体差（地形を戻した後なので、掘った穴・盛った砂に合わせて置く）
    swapWorms(worms.restore(d.buddies));
    // 栄養（版 3）と、食べられたエビ・小魚（食べかけは底に横たわったまま・食べ終えた個体は消えたまま）
    eat.nutrition.restore(d.player.nutrition);
    // 脱皮・成長（版 5）：段階・ソフトシェル・能力・抜け殻
    if (d.player.growth) {
      growth.restore(d.player.growth);
      modelDirty = true;
      for (const sh of d.player.growth.sheds) {
        const shed = addShed(sh.x, sh.y, sh.z, sh.s, 0, sh.q, sh.miss ?? 0, sh.pose, sh.open);
        if (d.player.growth.soft > 0 && Math.hypot(sh.x - d.player.x, sh.y - d.player.y, sh.z - d.player.z) < sh.s * 0.7) {
          props.remove(shed);
          settlingSheds.add(shed);
        }
      }
    }
    // 部位欠損（版 6）：失っている歩脚・ハサミ
    limbs.restoreSave(d.player.limbs, eat.nutrition.total);
    enemy.applyLimbs();
    setGrowthScale(growth.size);
    if(play) syncCrabModel(true);
    if (tank && !FIELD.test) { bottomLife.restore(tank.bottomFish); newts.restore(tank.newts); frogs.restore(tank.frogs); tenagas.restore(tank.tenaga); hermits.restore(tank.hermit); }
    if (tank) life.restoreEaten(tank.food.critters);
    // 旧セーブの自然個体は、現在の水槽にその種を配置する場合だけ引き継ぐ。
    if (tank?.crayfish) {
      if (population.count('crayfish')) enemy.restoreCray(tank.crayfish);
      else enemy.remains.restore(tank.crayfish.remains);
    }
    // 積み木の検証エリア（版 4）：置いた・組み立てた位置と向き
    if (tank) restoreInfo.blocks = restoreBlocks(props, blocks, savedProps);
    // 設備（版 9）：スイッチ・袋・床の粒。滝の侵食で削ってまだ返していない砂は、地形へ返す続きにする（手持ちに足さない）
    if (d.equip) {
      equip.restore(d.equip);
      fallErode.restoreOwed(d.equip.fallSand);
      sandFlow.restoreOwed(d.equip.flowSand ?? 0);
    }
    // エアレーション（版 10 のまま追加）：無い（古い保存）= ダイヤル 0.6・エアストーンは置き場所
    air.restore(d.equip?.air ?? null);
    if(d.equip?.machines)machines?.restore(d.equip.machines);
    flex.restore(d.equip?.flex);
    lighting.restore(d.equip?.rooms);
    airDialSaved = air.pump.dial;
    // プレイヤー：保存した位置が固体の中なら（あり得ないが）スタート地点へ
    const P = d.player;
    // （版 8 までは濾過槽の上縁から外へ出られた：上縁の上・濾過槽のふた（2026-12-03）の高さで保存した体は、ふたの上へ載せる）
    {
      const S = world.stand.lid;
      if (P.x > S.min[0] - 0.3 && P.x < S.max[0] + 0.3 && P.z > S.min[2] - 0.3 && P.z < S.max[2] + 0.3 && P.y > S.min[1] - crab.radius && P.y < S.max[1] + 0.02) P.y = S.max[1] + 0.02;
    }
    const inHome = P.x >= ROOM.minX && P.x <= ROOM.maxX && P.z >= ROOM.minZ && P.z <= ROOM.maxZ && P.y <= ROOM.ceilY;
    if (inHome && world.contactSolid(P.x, P.y + crab.radius, P.z) > crab.radius * 0.5) {
      crab.teleport(P.x, P.z, P.y);
      crab.heading = P.heading;
    } else {
      restoreInfo.playerFallback = true;
      crab.teleport(world.spawn.x, world.spawn.z);
    }
    camera.placeBehind(crab);
    if (P.camera !== 'adventure') camera.setView(P.camera, crab);
    // 繁殖・複数の個体（版 7）：操作していない個体・繁殖相手・卵。死んだ個体の記録・遺体（版 8）
    lineage.restore(d.lineage);
    for (const c of d.lineage.corpses ?? []) {
      const pose = c.remnant ? { bones: remnantBones(c.remnant), root: new Matrix4(), tri: remnantMesh(c.remnant) }
        : lineage.restPose(c.s / model.legacyScale, c.x, c.y, c.z);
      corpses.add({ id: c.id, name: c.name, size: c.s, miss: c.miss, colors: c.colors, remnant: c.remnant }, pose, [c.x, c.y, c.z], { q: c.q, eaten: c.eaten, age: c.age });
    }
    // まだ地形へ返していない死んだ個体の砂（砂の見直しで操作している個体の手持ちへ足さない）
    if (d.lineage.sandBack) sandBack.give(d.lineage.sandBack.x, d.lineage.sandBack.z, d.lineage.sandBack.v);
  } else {
    lineage.initFirst();
    if (!IS_APP && !noSave) await reserve(lineage.heritage.world,true);
    if (population.count('sawagani') >= 2) lineage.placeMate();
  }
  if(world.landscape.cuts.length&&world.dig.dirty.size)
    await view.digFx.flushAllAsync((n,total)=>loading.textContent='地形を組み立てています… '+n+' / '+total);
  if([...tanks.instances.values()].some(t=>t.world.dig.dirty.size))view.tanks?.restoreTerrain();
  const firstRod = hostMode && !noSave && !trial ? blocks.find(p => p.kind === 'rod') ?? null : null;
  if (firstRod && loaded.status === 'empty') besideRod(crab, camera, firstRod, -1);
  diag(`save loaded store=${store.kind} status=${loaded.status} prims=${restoreInfo.prims} sand=${crab.sandHeld.toFixed(2)} flush=${restoreInfo.flushMs.toFixed(0)}ms at ${(performance.now() - t0).toFixed(0)}ms`);
  showTool();
  // 第 10 段階（救済）：手持ちの砂を、地形から「掘って手元にあるはずの量」と見比べ、少なければ戻す（以前の版の持てる量の上限 4 で
  // 捨てた砂があっても、掘った穴を埋め直せる）。フレームに分けて測る。手持ちが 0 で盛ろうとしたときにも見直す
  crab.onSandRescue = (v) => toast(`砂を ${Math.floor(v / SAND.unit)} 杯ぶん手持ちに戻しました（掘った地形から数え直し）`);
  if (world.dig.count > 0) crab.auditSand(true);
  const bootNote =
    loaded.status === 'recovered' ? `保存データが壊れていたため、1 つ前のデータから再開しました（${loaded.error}）。壊れたデータは別に残しています。`
    : loaded.status === 'corrupt' ? `保存データを読み込めなかったため、初期状態で始めました（${loaded.error}）。読めなかったデータは別に残しています。`
    : store.info.fallback?.result === 'imported' ? '前回は保存先（IndexedDB）を開けなかったため、予備の保存先（localStorage）に保存していました。その進捗を引き継いで再開しました。'
    : store.info.fallback?.result === 'kept' ? `前回は保存先（IndexedDB）を開けず、予備の保存先（localStorage）に保存していました。両方に別の進捗があったため、保存した時刻が新しい方（${store.info.fallback.chosen === 'localStorage' ? '前回の起動' : 'IndexedDB'}の進捗）で再開し、もう一方は消さずに残しました。下のボタンで書き出す・切り替えることができます。`
    : store.info.alt ? '以前の引き継ぎで残したもう一方の進捗があります。下のボタンで書き出す・切り替えることができます。'
    : store.kind === 'localStorage' ? '保存先（IndexedDB）を開けなかったため、予備の保存先（localStorage）に保存しています。IndexedDB に以前の進捗があっても消えてはいません。次に IndexedDB を開けた起動で自動で引き継ぎます（両方に進捗があれば両方残します）。'
    : store.info.fromJournal ? '前回は閉じる・読み込み直す直前の保存が終わらなかったため、その直前の控えから再開しました（進捗は失われていません）。'
    : store.info.orphan ? '前回閉じる直前の進捗（控え）は、別のタブの保存の方が新しかったため使いませんでした。「使わなかった進捗を書き出す」でファイルに残せます。'
    : FIELD.local || FIELD.test ? '個人用の配置でプレイ中です。通常の進行セーブは読み書きしません。'
    : noSave ? '自動検証のため保存しません（?nosave）。'
    : null;
  // 知らせは利用者が気にすべきときだけ（控えから戻したのは、再読み込み・タブを閉じたときのふつうの流れなので出さない）
  const bootToast = loaded.status === 'recovered' ? '保存データを 1 つ前から復元しました' : loaded.status === 'corrupt' ? '保存データを読めず、初期状態で始めました'
    : store.info.fallback?.result === 'kept' ? '別の保存先にも進捗がありました。両方残しています（セーブのメニュー）'
    : store.info.fallback?.result === 'imported' ? '予備の保存先の進捗を引き継ぎました'
    // 予備の保存先へ落ちた起動で、そこが空のとき（以前の進捗が見えないので知らせる。いつも localStorage の環境では最初の 1 回だけ）
    : store.kind === 'localStorage' && loaded.status === 'empty' ? '保存先を開けず、予備の保存先を使っています（セーブのメニュー）'
    : store.info.orphan ? '使わなかった進捗があります（セーブのメニュー）' : null;
  if (bootToast && !noSave) setTimeout(() => toast(bootToast), 600);
  else if (skinFailed) toast('リアルを読み込めなかったためクラシックで開始します');
  // 掘った・盛った砂の量を測っている途中なら測り終えてから集める（保存する地形と手持ちの砂が食い違わない）
  // 殻が外れる前は脱皮前、外れた後は成長・再生・抜け殻を確定した状態で保存する。
  const growthSave = (): GrowthSave => growth.toSave(sheds.map((p) => ({ x: p.p[0], y: p.p[1], z: p.p[2], q: [p.q[0], p.q[1], p.q[2], p.q[3]] as [number, number, number, number], s: p.scale, ...(p.miss ? { miss: p.miss } : {}), ...shedAppearance.get(p) })));
  /** いま操作している個体の体の状態（切り替え・保存） */
  const captureBody = (): CrabBody => ({
    x: crab.x, y: crab.y, z: crab.z, heading: crab.heading, sand: Math.max(0, crab.sandHeld), tool: crab.tool,
    nutrition: eat.nutrition.toSave(), growth: growth.toSave([]), limbs: limbs.toSave(),
  });
  const gather = (): SaveData => {
    world.dig.measureStep(Infinity);
    tanks.finishMeasures();
    // 死亡の演出の途中なら、次の個体へ移ってから集める（読み込み直しても死んだ個体が戻らない・操作する個体が消えない）
    finishDeath();
    const L = lineage.toSave();
    const d = gather0();
    // 操作しているのがテスト用の個体なら、保存する操作対象は通常の個体（テスト用の個体は保存しない）
    if (L.playerBody) {
      const B = L.playerBody;
      d.player = { ...d.player, tank: tanks.idAt(B.x, B.y, B.z), x: B.x, y: B.y, z: B.z, heading: B.heading, sand: B.sand, tool: B.tool, nutrition: B.nutrition, growth: { ...B.growth, sheds: d.player.growth.sheds }, limbs: B.limbs };
    }
    d.lineage = { ...L.save, corpses: corpses.toSave(), sandBack: sandBack.toSave() };
    const bonds = friends.save();
    if (bonds.length) d.lineage.friends = bonds;
    return d;
  };
  const gatherTanks = (): SaveData['tanks'] => {
    const states = Object.fromEntries([...tanks.instances].map(([id, tank]) => [id, tank.snapshot()]));
    states[HOME_TANK] = { garden:structuredClone(homeGarden), dig: { prims: world.dig.exportPrims() }, food: { critters: life.eatenList() },
      props: [], crayfish: enemy.tankSave(), bottomFish: bottomLife.snapshot(), newts: newts.snapshot(), frogs: frogs.snapshot(), tenaga: tenagas.snapshot(), hermit: hermits.snapshot() };
    for (const p of [...blocksToSave([...blocks, ...fieldBodies]), ...fractures.save()]) {
      const target = tanks.at(p.x, p.y, p.z);
      states[target?.placement.id ?? HOME_TANK].props.push(target ? target.propPose(p, false) : p);
    }
    return states;
  };
  const rememberVisitor = (record:typeof worldLife, guest:Partner) => {
    if (!guest.visitor) return;
    const {world,owner,individual}=guest.visitor, {x,y,z,heading}=guest.crab;
    record.visitors = [{world,owner,individual,tank:tanks.idAt(x,y+guest.crab.radius,z),last:{x,y,z,heading}},
      ...record.visitors.filter(v=>v.owner!==owner || v.individual!==individual)].slice(0,16);
  };
  const sharedWorld = () => {
    const copy = structuredClone(worldLife);
    if(copy.moves)ferry.snapshot(copy.moves);
    for (const guest of members) rememberVisitor(copy,guest);
    return copy;
  };
  const gather0 = (): SaveData => ({
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    worldLife: sharedWorld(),
    created,
    savedAt: Date.now(),
    playTime,
    // 世代と識別子は SaveStore が書くときに付ける
    rev: 0,
    saveId: '',
    player: { tank: tanks.idAt(crab.x, crab.y + crab.radius, crab.z), x: crab.x, y: crab.y, z: crab.z, heading: crab.heading, camera: camera.mode, sand: Math.max(0, crab.sandHeld), ...(hostMode || residents.size || members.length || visitorSand ? { guestSand: Math.max(0, partnerSand()), residents: saveResidents() } : {}), tool: crab.tool, nutrition: eat.nutrition.toSave(), growth: growthSave(), limbs: limbs.toSave() },
    progress: { journal:structuredClone(journalData), visited: [...tracker.visited], flags: { ...flags, [FLAG_EXAMINED]: buddy.saveData().examined } },
    tanks: gatherTanks(),
    buddies: [buddy.saveData().save, ...worms.toSave()],
    lineage: { active: '', next: 1, crabs: [], mate: null },
    // 設備（版 9）：スイッチ・エサの袋・床の粒・滝の侵食で返していない砂（操作している個体の手持ちへ足さない）
    equip: { ...equip.toSave(fallErode.owed, sandFlow.owed), air: air.toSave(), flex: flex.snapshot(), machines: machines?.snapshot(), rooms: lighting.snapshot() },
  });
  const saver = new AutoSaver(store, gather);
  // The animated title runs life.update before a world is selected. Feed only inside the loaded world.
  life.meals = fishMeals;
  const inHomeTank = () => crab.region === 'tank' && crab.y <= TANK.topY && !tanks.at(crab.x,crab.y,crab.z);
  const journalEnabled=!noSave&&!devOn&&!FIELD.start&&!await selftestP&&!FIELD_TRIAL
    && ![...params.keys()].some(name=>/^(selftest|diag|editor)$|(^|-)test$/i.test(name));
  const journal=new FieldJournal(journalData,()=>{
    if(!journalEnabled||!activeLife()||saver.suspended||store.conflict||enemy.testOn!==null)return;
    const tank=tanks.at(crab.x,crab.y+crab.radius,crab.z);
    const room=crab.region==='room'&&world.stand.apartment.roomAt(crab.x,crab.y,crab.z);
    const place=tank?.placement.label??(room&&ROOM_NAMES[room]||tracker.current?.name||REGION_LABEL[crab.region]);
    return {by:lineage.activeId,at:Math.floor(playTime),place:place.slice(0,160)};
  },()=>saver.markDirty());
  kitPlantView.connect(homeGarden,tanks,()=>population.habitat,diag,toast,(id,planted)=>{
    if(planted)journal.note('kit:'+id,'planted');
    saver.markImportant();
  });
  const walk=journalEnabled?journalWalk(journal,{camera:view.camera,crab,world,tanks,life,bottomLife,fresh,frogs,newts,tenagas,hermits,worms,
    plantField,lineage,props,tracker,homeGarden,foe:enemy.cf}):undefined;
  const friends = new AquaFriends({
    found:()=>journal.award('FRIEND'),
    world, lineage, player:crab, props, host:[grab,grabL], guest:()=>members.flatMap(p=>p.hands),
    machines, equip, tracker, buddy, worms, toast, dirty:()=>saver.markDirty(), recording:recordingLife, life:lifeEnv,
    home:()=>inHomeTank() || !!tanks.at(crab.x,crab.y+crab.radius,crab.z), foe:()=>enemy.cf.present ? enemy.cf : null,
    allowed:()=>death.t<0 && molt.t<0 && !creative?.mode && !fieldEd?.active && !crabPanel.isOpen,
  }, 'data' in loaded ? loaded.data?.lineage.friends : undefined);
  const saveMenu = new SaveMenu(menu, { saver, ctx: saveCtx, bootNote, toast, onSaved: () => audio.cue('save', .28) });
  if (lineageTrial || encounter || practice || meshUi || crabTrial || labTrial || FIELD.local || FIELD.test) {
    saver.suspended = true;
    saveMenu.button.style.display = 'none';
  }
  // 右上の「？」（セーブの後ろ）と説明の欄
  help = new HelpPanel(menu, { touch, brief: helpBrief, full: helpFull });
  if (visitWorld) help.show('closed');
  if (front) {
    help.show('closed');
    help.playerControls(front.options.key);
  }
  const browserHome = !ARCHIVE && !IS_APP && !crabTrial && !meshUi && !devOn && !FIELD.test;
  const showHome = browserHome ? help.addHome(returnToStart) : null;
  let lastHomeMinute = -1;
  function updateHomeTime(before: number) {
    if (!showHome) return;
    const minute = Math.floor(playTime * 1440 / DAY_SECONDS);
    if (minute !== lastHomeMinute) {
      lastHomeMinute = minute;
      const clock = houseClock(playTime);
      lighting.windowGain = clock.windowGain;
      lighting.windowTint = clock.windowTint;
      view.lowLightFloor = .625 + clock.windowGain * .2;
      view.nightDim = clock.night;
      showHome(clock.label, homeHint(lineage.active.life.lifetime, tracker.visited.size));
    }
    if (visitDue(before, playTime)) {
      const bag = equip.bag;
      const eye = camera.pose.pos, dx = bag.px - eye[0], dz = bag.pz - eye[2];
      const distance = Math.hypot(dx, bag.y0 - eye[1], dz);
      audio.visitorSteps(.42 / (1 + distance * .04), (dx * Math.cos(camera.yaw) - dz * Math.sin(camera.yaw)) / (1 + distance));
      const filled = refillBag(bag, EQUIP_TUNE.pellets);
      if (filled) saver.markImportant();
      guideToast(filled ? '足音が遠ざかり、空だった餌袋に粒が戻った。' : '誰かが様子を見に来たようだ。');
    }
  }
  updateHomeTime(playTime);
  if (lineageTrial || encounter || trial || labTrial || practice) help.show('closed');
  if (STUDIO || meshUi || crabTrial) help.show('closed');
  // ページ自体の拡大を防ぐ・気づいて戻す（ゲーム内カメラのズームとは別）。?diag で倍率・指の座標などを画面に出す
  const viewport = new ViewportGuard({
    input,
    relayout: resize,
    // 「保存して開き直す」は保存できたときだけ開き直す（失敗・競合・?nosave では開き直さず、書き出しを勧める）。
    // 同じページの読み込み直し（reload）は Safari が前の倍率を引き継ぐので、URL を新しく開く（location.replace）
    save: {
      info: () => ({ state: saver.state, lastSavedAt: saver.lastSavedAt, unsavedFor: saver.unsavedFor, error: saver.store.stats.lastError, noSave }),
      flush: () => saver.flush(),
      exportFile: () => saveMenu.exportFile(saver.store.conflict ? '-このタブ' : ''),
      suspend: () => (saver.suspended = true),
      navigate: (url) => location.replace(url),
    },
    toast,
    diag: diagMode,
    camInfo: () => `${camera.mode} zoom ${camera[camera.mode].zoom.toFixed(2)}`,
  });
  hud.logText = () => viewport.logText();
  hud.onClearLog = () => viewport.clearLog();
  // 控えから戻したときは、すぐ保存先（IndexedDB）へ書く
  if (store.info.fromJournal) saver.markImportant();
  // ---------------- 仲間（スナモグリ） ----------------
  // 右上の「仲間」ボタン（見つけた後だけ出る）：押すと自由生活 ↔ 同行。PC は Q キーでも
  const buddyBtn = document.createElement('button');
  buddyBtn.type = 'button';
  buddyBtn.className = 'menu-btn buddy';
  menu.insertBefore(buddyBtn, menu.firstChild);
  const showBuddyBtn = () => {
    buddyBtn.style.display = buddy.found && !buddy.absent ? '' : 'none';
    // 縦長の画面では名前の代わりに「仲間」と短く出す（CSS で切り替え）
    buddyBtn.innerHTML = `<span class="nm">${BUDDY_NAME}</span><span class="nm2">仲間</span>：${buddy.mode === 'follow' ? '同行中' : '自由'}`;
    buddyBtn.classList.toggle('on', buddy.mode === 'follow');
  };
  const toggleBuddy = () => {
    const m = buddy.toggleMode();
    if (!m) return;
    toast(m === 'follow' ? `${BUDDY_NAME}がついてきます` : `${BUDDY_NAME}はこの辺りで自由に暮らします`);
    showBuddyBtn();
  };
  buddyBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  buddyBtn.addEventListener('click', toggleBuddy);
  // （Q は左のハサミ（E = 右と対）にしたので、仲間は B キー：2026-11-28）
  if(!ARCHIVE)input.onPress('KeyB', toggleBuddy);
  // ---------------- 脱皮（AquaGrowth） ----------------
  // 栄養が次の段階に届くと、右上に小さな「脱皮する」が出る（控えめに 1 回だけ知らせる）。押す・N キーで好きなときに脱皮する。
  // 脱皮：体を震わせる → 古い殻を残して後ろへ抜け出す（抜けながら新しい大きさへ）→ 白っぽく柔らかい殻（ソフトシェル）
  const moltBtn = document.createElement('button');
  moltBtn.type = 'button';
  moltBtn.className = 'menu-btn molt';
  moltBtn.textContent = '脱皮する';
  moltBtn.style.display = 'none';
  menu.insertBefore(moltBtn, menu.firstChild);
  // 自切（外敵に挟まれている間だけ出る。PC は T キー・パッドは LB+Y）
  const cutBtn = document.createElement('button');
  cutBtn.type = 'button';
  cutBtn.className = 'menu-btn molt cut';
  cutBtn.textContent = '自切';
  cutBtn.style.display = 'none';
  menu.insertBefore(cutBtn, menu.firstChild);
  cutBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  cutBtn.addEventListener('click', () => enemy.autotomy());
  /** 再生のための脱皮（部位が欠けていて、大きくなる脱皮はまだ・もうできない）ができるか */
  const canRegenMolt = () => limbs.canRegen(eat.nutrition.total) && growth.soft <= 0 && growth.molting < 0;
  const growthSnapshot = (g: GrowthSave, l: ReturnType<typeof limbs.toSave>, size: number): MoltChange['before'] => ({
    size, dimensions: { ...g.development?.dimensions }, effective: statusMultipliers(g, l, size, play?.support), lost: [...l.lost],
  });
  const regenCost = () => limbs.anyLost ? LIMB_TUNE.regenNutrition : 0;
  const moltPlan = (allocate = true) => planMolt(lineage.activeId, growth, lineage.active.life, regenCost(), allocate);
  const stagedGrowthDone = () => growth.nextAt() === null;
  let extraCheck = { id: '', number: -1, time: -1, ready: false };
  const canGrowMolt = (fresh = false) => {
    if (!stagedGrowthDone()) return growth.canMolt(eat.nutrition.total);
    if (growth.soft > 0 || growth.molting >= 0 || moltNutrition(lineage.active.life) < MOLT_DEVELOPMENT.additionalNutrition) return false;
    const { id, life } = lineage.active;
    if (fresh || extraCheck.id !== id || extraCheck.number !== life.molts || playTime >= extraCheck.time) {
      extraCheck = { id, number: life.molts, time: playTime + 0.5, ready: moltPlan().changed };
    }
    return extraCheck.ready;
  };
  const moltNeed = () => stagedGrowthDone()
    ? `今の脱皮間 ${Math.floor(moltNutrition(lineage.active.life))} / ${MOLT_DEVELOPMENT.additionalNutrition}`
    : String(growth.nextAt());
  /** 脱皮は殻を残す瞬間に、成長・再生・材料・生活履歴をまとめて確定する。 */
  const molt = { t: -1, from: 1, to: 1, shed: null as Prop | null, regenOnly: false, juv: false,
    regen: [] as string[], plan: undefined as ReturnType<typeof planMolt> | undefined };
  const startMolt = (force = false) => {
    if(ARCHIVE)return;
    if (molt.t >= 0 || death.t >= 0) return;
    const grow = canGrowMolt(true) || (force && !stagedGrowthDone());
    if (!force && !grow && !canRegenMolt()) {
      const why = growth.soft > 0 ? '殻がまだ柔らかい' : stagedGrowthDone()
        ? (moltNutrition(lineage.active.life) < MOLT_DEVELOPMENT.additionalNutrition ? moltNeed() : '発達できる部位に向いた生活経験を重ねよう')
        : growth.whyNot(eat.nutrition.total);
      if (why) toast(`まだ脱皮できない（${why}）`);
      return;
    }
    if (!grow && !limbs.anyLost && !force) return;
    if (crab.climbing || (!crab.grounded && crab.submerged < 0.5) || crab.region === 'drain' || crab.region === 'return') {
      toast('足元の落ち着いた所で脱皮しよう');
      return;
    }
    world.dig.measureStep(Infinity);
    tanks.finishMeasures();
    if (force) stopLifeRecording('脱皮の強制');
    setFocus(false);
    eat.reset();
    grab.release();
    grabL.release();
    touchUi?.setGrabLatched(false);
    touchUi?.setGrabLatched(false, 'L');
    molt.from = growth.size;
    molt.regenOnly = !grow;
    molt.juv = grow && growth.juv > 0;
    molt.plan = activeLife() ? moltPlan(grow) : undefined;
    molt.to = molt.from;
    growth.molting = 0;
    growth.soft = 0;
    resistanceTime = 0;
    lifeTransport.update(undefined, null, null);
    molt.t = 0;
    audio.warm('crack');
    audio.warm('molt');
    audio.warm('shed');
    molt.shed = null;
    moltBtn.style.display = 'none';
  };
  moltBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  moltBtn.addEventListener('click', () => startMolt());
  if(!ARCHIVE)input.onPress('KeyN', () => startMolt());
  /** 脱皮の演出を進める（脱皮の間は true：操作を止める） */
  const moltStep = (dt: number): boolean => {
    if (molt.t < 0) return false;
    const previous = molt.t;
    molt.t += dt / Math.max(1, GROWTH_TUNE.moltTime);
    const p = Math.min(1, molt.t);
    growth.molting = p;
    const tw = molt.t * Math.max(1, GROWTH_TUNE.moltTime);
    // 1. 脱皮の準備：身を低くして、体と脚をわずかに揺する（強い震えではなく、ゆっくりした力み）
    if (p < 0.36) crab.landImpact = Math.max(crab.landImpact, smoothstep(0, 0.12, p) * (0.3 + 0.07 * Math.sin(tw * 9) + 0.04 * Math.sin(tw * 23)));
    if (p >= 0.16 && !molt.shed) {
      audio.moltSound('crack');
      // 2. 古い殻：いまの体の形・姿勢・色を写して、その場に置く（脱皮の間は動かさない）。中の新しい体は白っぽく柔らかい
      //    （殻と同じ形の体は殻の内側に隠れて見える：殻を手前に描く。AquariumRenderer の抜け殻の描画）
      const scale = molt.from * baseScale();
      const snap = view.snapshotShed(crab.y, scale);
      // （脱皮の前に失っていた部位は、殻にも無い。新しい体では戻る）
      molt.shed = addShed(snap.pos[0], snap.pos[1], snap.pos[2], scale, crab.heading, snap.quat, view.crabMiss);
      props.remove(molt.shed);
      const pose = saveRemnant(snap.pose.bones, dimensions(), model.kind === 1 ? lowPolyScale() : scale, true);
      pose.off[1] = snap.pose.off;
      pose.pal = lineage.palOf(lineage.active) ?? undefined;
      shedAppearance.set(molt.shed, { pose, open: GROWTH_TUNE.moltOpen });
      view.setShedPose(molt.shed, snap.pose, 0, pose.pal);
      const before = growthSnapshot(growth.toSave([]), limbs.toSave(), molt.from);
      if (molt.juv) {
        growth.juv--;
        eat.nutrition.total = Math.max(0, eat.nutrition.total - Math.max(0, JUV_TUNE.need));
      } else if (!molt.regenOnly && !stagedGrowthDone()) growth.molts++;
      const plan = molt.plan;
      if (plan && !molt.regenOnly) {
        visualDevelopment = growth.development;
        growth.development = plan.development;
        growth.adultSize = plan.adultSize;
      }
      const expressed = plan && !molt.regenOnly ? expressTrait(lineage.active.genes,ABILITY,lineage.active.life.sinceMolt) : undefined;
      if (expressed) {
        plan!.reasons = ['暮らしから発現　'+ABILITY_LABEL[expressed], ...plan!.reasons.slice(0,1)];
        toast('眠っていた特徴が現れた　'+ABILITY_LABEL[expressed]);
        modelDirty=true;
      }
      molt.to = growth.size;
      molt.regen = enemy.regenerate(eat.nutrition.total);
      growth.soft = 1;
      const record = activeLife();
      recordMolt(record, { before, after: growthSnapshot(growth.toSave([]), limbs.toSave(), molt.to),
        reasons: plan?.reasons ?? [], regenerated: [...molt.regen] }, plan?.carry);
      lifeEnv.resample(crab);
      for (const id of molt.regen) recordCombat(record, 'regenerated', id);
      saver.markImportant();
    }
    // 3. 甲羅と腹の境目が後ろから開き、甲羅が前を軸に持ち上がる
    if (molt.shed) view.setShedOpen(molt.shed, GROWTH_TUNE.moltOpen * smoothstep(0.18, 0.4, p));
    // 4〜6. 後ろへ少しずつ抜け出す（moltBackOut）。抜けている間は体を低く保って踏ん張る
    if (previous < .34 && p >= .34) audio.moltSound('molt');
    if (p > 0.34 && p < 0.84) crab.landImpact = Math.max(crab.landImpact, 0.22 + 0.06 * Math.sin(tw * 6));
    // 7. 抜け出してから、新しい体が大きくなる（形の作り直しは 0.02 刻み）
    const k = smoothstep(0.84, 1, p);
    if (p >= 0.84 && visualDevelopment) { visualDevelopment = undefined; modelDirty = true; }
    if (k > 0) setGrowthScale(p >= 1 ? molt.to : Math.max(molt.from, Math.round((molt.from + (molt.to - molt.from) * k) * 50) / 50));
    if (p >= 1) {
      molt.t = -1;
      growth.molting = -1;
      if (molt.shed && sheds.includes(molt.shed)) {
        settlingSheds.add(molt.shed);
        audio.moltSound('shed');
      }
      audio.cue('growth', .32, 0, 1, 'music');
      molt.shed = null;
      growth.applyMul();
      saver.markImportant();
      const back = molt.regen.length ? `失っていた${molt.regen.map((id) => LIMB_LABEL[id as keyof typeof LIMB_LABEL]).join('・')}が戻った。` : '';
      toast(molt.regenOnly ? `脱皮した。${back}殻が柔らかい間は抵抗が弱い`
        : molt.juv ? (growth.juv > 0 ? `脱皮して大きくなった（幼体 あと ${growth.juv} 回）。${back}` : `脱皮して、ふつうのカニの大きさになった。${back}ここからは成体の脱皮で育つ`)
        : `脱皮した。${molt.plan?.changed ? '暮らしに応じた変化は個体記録で見られる。' : ''}${back}殻が柔らかい間は、狭い所を通れる`);
      molt.plan = undefined;
      molt.regen = [];
    }
    return true;
  };
  /**
   * 脱皮の演出の後半：古い殻から後ろへ抜け出す（体の向きはそのまま。物に当たる所へは進まない）。
   * 体の長さの分（甲羅の前後 + 脚の分）を、初めはゆっくり（脚・ハサミを殻から引き抜く）、終わりは速く抜ける
   */
  const moltBackOut = (dt: number) => {
    if (molt.t < 0.34 || molt.t > 0.84) return;
    const e = (molt.t - 0.34) / 0.5;
    const v = ((0.72 * molt.from * model.legacyScale) / (0.5 * Math.max(1, GROWTH_TUNE.moltTime))) * GROWTH_TUNE.moltPull * (0.45 + 1.1 * e);
    const nx = crab.x - Math.sin(crab.heading) * v * dt, nz = crab.z - Math.cos(crab.heading) * v * dt;
    if (world.contactSolid(nx, crab.y + crab.radius, nz) > crab.radius * 0.85) {
      crab.x = nx;
      crab.z = nz;
    }
  };
  // ---------------- 繁殖・操作する個体の切り替え（AquaLineage・AquaLineageUi） ----------------
  // 右上の「カニ」（PC：L キー・パッド：LB+X）で一覧。選ぶと、その個体の場所へカメラが移って操作が切り替わる（元の個体はその場で暮らす）。
  // 繁殖相手（青い体のサワガニ）のそばで「繁殖」（PC：P キー・パッド：LB+A）：子の種類を選ぶ → 相手が卵を抱える → 子ガニが生まれる
  const releaseForPanel = () => {
    picker.close();
    input.releaseAll();
    input.consume();
    pad.clear();
    document.exitPointerLock?.();
  };
  saveMenu.onOpen = releaseForPanel;
  const crabPanel = new LineagePanel(document.body, releaseForPanel);
  const friendPanel = !meshUi && !crabTrial && !soundTrial && (!FIELD_TRIAL || practice)
    ? new FriendPanel(menu,friends,practice,releaseForPanel) : null;
  if (friendPanel && !noSave && !devOn && !IS_APP) friendPanel.visitor={
    enabled:()=>friends.available && !population.count('crayfish') && enemy.deadT===null && population.habitat==='fresh',
    visiting:()=>enemy.visiting, toggle:()=>enemy.visit()
  };
  for (let k = 1; k <= 6; k++) input.onPress(`Digit${k}`, () => {
    if (picker.isOpen) picker.chooseIndex(k - 1);
    else if (k === 1) friendPanel?.toggle.click();
    else if (k === 2) friendPanel?.quick();
  });
  const statusBtn = document.createElement('button');
  statusBtn.type = 'button';
  statusBtn.className = 'menu-btn status';
  statusBtn.textContent = '個体記録';
  statusBtn.title = '個体記録（U）';
  statusBtn.setAttribute('aria-controls', 'aqua-status');
  statusBtn.setAttribute('aria-haspopup', 'dialog');
  statusBtn.setAttribute('aria-expanded', 'false');
  menu.insertBefore(statusBtn, menu.firstChild);
  const tankName = (id: string) => id === HOME_TANK ? 'メイン水槽' : tanks.instances.get(id)?.placement.label ?? id;
  const spotName = (id: string) => tracker.spots.find(s => s.id === id)?.name ?? id;
  let album: ReturnType<typeof import('./AquaAlbum').openAlbum> | undefined;
  let shelf: ReturnType<SaveStore['album']> | undefined;
  let openingAlbum = false;
  let guide:ReturnType<typeof import('./JournalView').openJournal>|undefined;
  let openingGuide=false;
  const showJournal=async(direct=false)=>{
    if(openingGuide||guide?.open||album?.open||!statusPanel.isOpen)return;
    openingGuide=true;
    try{
      const {openJournal}=await import('./JournalView');
      if(!statusPanel.isOpen||album?.open)return;
      shelf??=store.album(created,!journalEnabled||!created);
      guide=openJournal({journal,world,skins,spots,tanks,lineage,visited:tracker.visited,shelf,flags,tankName,
        big:crab.radius>=.31,bridge:!!ABILITY.sandBridge,
        profile:id=>statusPanel.selectCrab(id), onBack:direct ? ()=>statusPanel.close() : undefined});
    }catch(err){console.error(err);toast('図鑑を開けませんでした。');}
    finally{openingGuide=false;}
  };
  const statusPanel = new StatusPanel(statusBtn, { tank: tankName, spot: spotName,
    journal: meshUi||ARCHIVE?undefined:()=>showJournal(),
    companion: id => lineage.npcs.get(id),
    rename: (id,name)=>{
      const r=lineage.rec(id);
      if (!r || !name || name.length>24) return false;
      r.name=name;
      saver.markImportant();
      return true;
    },
    rest: id=>{
      if (!lineage.rest(id)) return false;
      saver.markImportant();
      return true;
    },
    album: IS_APP || meshUi ? undefined : async row => {
      if (openingAlbum || album?.open || openingGuide || guide?.open) return;
      openingAlbum = true;
      try {
        const {openAlbum} = await import('./AquaAlbum');
        if (!statusPanel.isOpen) return;
        shelf ??= store.album(created, noSave || FIELD.test || devOn || !created);
        const tankId = tanks.idAt(crab.x, crab.y+crab.radius, crab.z);
        const place = tracker.current?.name ?? (tankId !== HOME_TANK || crab.region === 'tank' ? tankName(tankId) : REGION_LABEL[crab.region]);
        album = openAlbum(row, shelf, spots, place, () => audio.cue('photo', .26), !!flags.tidalArchive,framePrize(journalData));
      } catch { toast('アルバムを開けませんでした。'); }
      finally { openingAlbum = false; }
    },
  });
  const computer = IS_APP || meshUi || ARCHIVE ? null : new AquaComputer(world.stand.apartment, () => {
    setFocus(false);
    input.releaseAll();
    pad.clear();
  }, noSave || devOn || FIELD.test, () => tracker.visited.size >= 3, {
    handheld:handheldSensors(world.stand.props,props),
    ready:()=>{
      if(room?.member){toast('通信中は住戸を離れられません');return false}
      if(grab.held||grabL.held){toast('持ち物を置いてから触れてください');return false}
      if(!noSave && !saver.suspended && !store.conflict)void saver.flush();
      return true;
    },
    notice:toast,
    entered:(handheld,gate)=>{
      if(gate!==undefined)journal.note('gate:'+gate,'visited');
      journal.note(handheld?'world:pocket':'world:archive','visited');
      journal.award('PORTAL');
    },
    visit:()=>({body:captureBody(),record:lineage.active,skin:playerSkin(),created}),
    reward:()=>{
      if(flags.tidalArchive)return;
      flags.tidalArchive=true;
      if(!saver.suspended && !store.conflict)void saver.flush();
    }
  });
  const crabAppearance = (size: number, active: boolean, body=active?play:null): CrabAppearance => body
    ? { model: 'legacy', carapaceMm: body.mm * size } : active && model.kind === 1
    ? { model: 'lowPoly', carapaceMm: sawagani.shell.width * lowPolyScale() / WORLD_PER_MM }
    : { model: active ? playerSkin() : 'legacy', carapaceMm: CREATURE_SCALE.sawagani.mm * size * model.legacyScale * (active && trial ? trial.mm / CREATURE_SCALE.sawagani.mm : 1) };
  const meetingPlace=(spot:string)=>spot.startsWith('tank:')?tanks.instances.get(spot.slice(5))?.placement.label??'別の水槽':spotName(spot);
  const toggleStatus = () => {
    if (statusPanel.isOpen) {
      audio.cue('cancel', .18);
      statusPanel.close();
      return true;
    }
    if (creative?.mode || fieldEd?.active || crabPanel.isOpen || death.t >= 0) return false;
    releaseForPanel();
    const live = lineage.recs.filter(r => !r.test).map(r => {
      const active = r.id === lineage.activeId;
      const { growth: g, limbs: l } = active ? captureBody() : r.body!;
      const size = active ? growth.size : bodySize(g);
      const row = statusIndividual(r, active ? 'active' : 'alive', {
        size, lost: l.lost, abilities: g.abilities, juvenile: (g.juv ?? 0) > 0, development: g.development,
        appearance: crabAppearance(active ? growthScale : size, active, lineage.npcs.get(r.id)?.species), attributes: statusMultipliers(g, l, size, active ? play?.support : lineage.npcs.get(r.id)?.species?.support),
      }, lineage.colorOf(g.abilities));
      if (!active || molt.t < 0) {
        const plan = planMolt(r.id, g, r.life, l.lost.length ? LIMB_TUNE.regenNutrition : 0);
        const next = { ...g, juv: Math.max(0, (g.juv ?? 0) - 1), soft: 1, adultSize: plan.adultSize, development: plan.development };
        const latent = emerging(r.genes,g.abilities,r.life.sinceMolt);
        if (latent) {
          next.abilities = {...g.abilities,[latent]:true};
          plan.reasons=['次に発現　'+ABILITY_LABEL[latent], ...plan.reasons.slice(0,1)];
        }
        const nutrition = active ? eat.nutrition.total : r.body!.nutrition.total;
        const need = g.juv ? JUV_TUNE.need : MOLT_AT[g.molts];
        const balance = need === undefined ? moltNutrition(r.life) : nutrition;
        row.forecast = { reasons: plan.reasons, ready: g.soft > 0 ? '殻が硬くなるまで待ちます。'
          : balance < (need ?? MOLT_DEVELOPMENT.additionalNutrition) ? `栄養 ${Math.floor(balance)} / ${need ?? MOLT_DEVELOPMENT.additionalNutrition}`
          : need === undefined && !plan.changed ? '発達する部位に向いた生活経験を重ねよう。' : '栄養がたまりました。足場が安定した場所で脱皮できます。',
          changes: { number: r.life.molts + 1, before: growthSnapshot(g, l, size),
            after: growthSnapshot(next, { ...l, lost: [] }, growthSize(next)), reasons: plan.reasons, regenerated: [...l.lost] } };
      }
      row.heredity = heredityRows(r, g.development, g.abilities, id => lineage.nameOf(id));
      if(r.species) row.profile[0]=['種類',habitatSpecies.find(s=>s[0]===r.species)![1]];
      if (play && active) {
        row.profile[0] = [labTrial?'操作比較':'種類', play.name];
        row.profile[1] = ['体色', play.color];
      }
      if (trial && active && model.kind !== 1) row.profile[0] = ['比較中の体型', trial.label];
      return row;
    });
    const dead = lineage.dead.filter(r => !r.test).slice().reverse()
      .map(r => ({ ...statusIndividual(r, 'dead', r, lineage.colorOf(r.abilities)), heredity: heredityRows(r, r.development, r.abilities, id => lineage.nameOf(id)) }));
    for (const row of [...live,...dead]) {
      const book = lineage.heritage;
      const place = (t:Trail)=>t.spot ? meetingPlace(t.spot) : 'メイン水槽';
      row.memories = [
        ...book.meetings.filter(m=>m.by===row.id).map(m=>meetingPlace(m.spot)+'で'+lineage.nameOf(m.visitor)+'に出会った'),
        ...book.trails.filter(t=>t.followed.includes(row.id)).map(t=>place(t)+'で'+lineage.nameOf(t.by)+'の'+workLabel(t)+'の跡をたどった'),
        ...book.trails.filter(t=>t.by===row.id && t.volume>=.015).map(t=>place(t)+'の'+workLabel(t)+(t.followed.length?'　'+t.followed.map(id=>lineage.nameOf(id)).join('、')+'が訪れた':'')),
      ].slice(0,10);
    }
    audio.cue('record', .28);
    statusPanel.open([...live, ...dead], lineage.activeId, lifeRecordingStop ? 'このページでは生活履歴の計測を停止しています。' : null);
    return true;
  };
  statusBtn.addEventListener('pointerdown', e => e.stopPropagation());
  statusBtn.addEventListener('click', toggleStatus);
  const openGuide=(direct=false)=>{if(!meshUi&&!ARCHIVE&&!statusPanel.isOpen&&toggleStatus())void showJournal(direct);};
  input.onPress('Digit0',()=>openGuide(true));
  const crabsBtn = document.createElement('button');
  crabsBtn.type = 'button';
  crabsBtn.className = 'menu-btn crabs';
  menu.insertBefore(crabsBtn, menu.firstChild);
  const breedBtn = document.createElement('button');
  breedBtn.type = 'button';
  breedBtn.className = 'menu-btn molt breed';
  breedBtn.textContent = '繁殖';
  breedBtn.style.display = 'none';
  menu.insertBefore(breedBtn, menu.firstChild);
  const showCrabsBtn = () => {
    const n = lineage.recs.length;
    crabsBtn.textContent = n > 1 ? `カニ ${n}` : 'カニ';
    crabsBtn.style.display = n > 1 || lineage.eggs.length ? '' : 'none';
    crabsBtn.classList.toggle('on', crabPanel.isOpen);
  };
  const lostText = (lost: readonly string[]) => (lost.length ? lost.map((id) => LIMB_LABEL[id as keyof typeof LIMB_LABEL]).join('・') : 'なし');
  /** 特殊能力の一覧（無ければ通常型） */
  const traitText = (ab: Record<string, boolean> | undefined) => {
    const on = TRAIT_KEYS.filter((k) => ab?.[k]);
    return on.length ? on.map((k) => ABILITY_LABEL[k]).join('・') : KIND_LABEL.normal;
  };
  const stageText = (g: { molts: number; juv?: number }) => ((g.juv ?? 0) > 0 ? `幼体（あと ${g.juv} 回の脱皮で成体）` : `脱皮 ${g.molts} 回`);
  const rowOf = (r: CrabRec): PanelRow => {
    const act = r.id === lineage.activeId;
    const g = act ? growth.toSave([]) : r.body!.growth;
    const lost = act ? limbs.lost : r.body!.limbs.lost;
    const size = act ? growth.size : bodySize(g);
    const c = lineage.colorOf(g.abilities);
    const n = lineage.npcs.get(r.id);
    const at=act?crab:n??r.body!;
    const location=tanks.at(at.x,at.y+(act?crab.radius:n?.radius??0),at.z)?.placement.label ?? (world.insideTank(at.x,at.z)?'主水槽':'住戸');
    const pass=act?growth.passRadius(crab.radius):n?n.radius*(1-n.ctrl.bodyGrowth.squeeze):undefined;
    const par = r.life.parentIds.map(id=>lineage.nameOf(id) ?? '記録なし').join(' × ');
    return {
      id: r.id,
      name: `${r.name}${r.test ? '（テスト用）' : ''}`,
      tag: act ? '操作中' : r.resting ? '巣ごもり中' : undefined,
      lines: [
        `第 ${r.gen} 世代　${location}・${STOCK[r.species??'sawagani']}${par ? `（親：${par}）` : ''}・${stageText(g)}・体 ${size.toFixed(2)} 倍`,
        `${traitText(g.abilities)}・欠損：${lostText(lost)}${g.soft > 0 ? `・殻が柔らかい ${Math.round(g.soft * 100)}%` : ''}${lineage.eggOf(r.id) ? '・卵を抱えている' : ''}`,
        ...(r.genes?.latent ? ['眠る特徴　'+ABILITY_LABEL[r.genes.latent.key]+'　'+AWAKEN[r.genes.latent.key].hint] : []),
        ...(pass===undefined||world.stand.lab?[]:['主水槽の管　入口 '+(pass<=world.stand.drain.inner?'通れる':'狭い')+'・帰り道 '+(pass<=world.stand.fall.inner?'通れる':'狭い')+(g.soft>0?'（硬化前）':'')]),
        ...(n ? [`いま：${NPC_MODE_LABEL[n.mode]}・ここから ${Math.hypot(n.x - crab.x, n.z - crab.z).toFixed(1)} m`] : []),
      ],
      look: { color: mixColor(c.c, c.k), size, lost, dimensions:g.development?.dimensions, pattern:r.pattern, paddle:g.abilities.swimLegs, ...(r.colors ? { pal: r.colors.map((x) => mixColor(x, PAL_TUNE.k)) as [number, number, number] } : {}) },
    };
  };
  const listNote = () => {
    const eggs = lineage.eggs.map((e) => `${e.carrier === 'mate' ? '野生の相手' : lineage.nameOf(e.carrier) ?? e.carrier}の卵：あと ${Math.ceil(Math.max(0, e.t))} 秒`);
    return `${lineage.recs.filter(r=>!r.resting).length} / ${lineage.capacity} 匹（巣ごもりを除く）${eggs.length ? `・${eggs.join('・')}` : ''}${lineage.full ? '・巣ごもり中の個体と交代すると今のカニが休みます' : ''}`;
  };
  /** 切り替えられない理由（できるなら null）：状態の切り替えの途中は待つ */
  const whyNoSwitch = (): string | null => {
    if (death.t >= 0) return '少し待ってから';
    if (molt.t >= 0) return '脱皮の途中';
    if (enemy.tug.force > 0 || enemy.cf.claws.some((k) => k.hold)) return '外敵に挟まれている';
    if (grab.held || grabL.held || ability.cargo) return '持っている物を放してから';
    if (crab.region !== 'tank' && !tanks.at(crab.x,crab.y+crab.radius,crab.z)) return '水槽の中へ戻ってから（管・濾過槽・水槽の外では切り替えない）';
    if (crab.climbing) return '壁・天井から下りてから';
    if (!crab.grounded && crab.submerged < 0.5) return '着地してから';
    if (crab.pulling || crab.tumbleT > 0) return '引っ張っている途中';
    return null;
  };
  /** 選んだ個体の体の状態を、いつもの 1 匹ぶんの仕組みへ入れる */
  const applyBody = (b: CrabBody) => {
    selectSpecies(lineage.active);
    bannerT=0;banner.classList.remove('show');
    resistanceTime = 0;
    lifeTransport.update(undefined, null, null);
    crab.teleport(b.x, b.z, b.y + 0.02);
    crab.heading = b.heading;
    crab.sandHeld = b.sand;
    crab.tool = b.tool;
    eat.nutrition.restore(b.nutrition);
    visualDevelopment = undefined;
    growth.restore({ ...b.growth, sheds: [] });
    modelDirty = true;
    limbs.restoreSave(b.limbs, eat.nutrition.total);
    enemy.applyLimbs();
    setGrowthScale(growth.size);
    syncCrabModel();
    rig.feet?.reset();
    camera.placeBehind(crab);
    showTool();
  };
  const switchCrab = (id: string): boolean => {
    const why = whyNoSwitch();
    if (why) {
      toast(`いまは切り替えられない（${why}）`);
      return false;
    }
    if (lineage.rec(id)?.resting && lineage.full && (lineage.eggOf(lineage.activeId) || lineage.active.test)) {
      toast('抱卵中やテスト中は、巣ごもり中のカニと交代できません');
      return false;
    }
    // 把持中は交代しない。空いた鋏の入力を解除し、砂の計測を終える。
    world.dig.measureStep(Infinity);
    tanks.finishMeasures();
    setFocus(false);
    releaseForPanel();
    eat.reset();
    grab.release();
    grabL.release();
    touchUi?.setGrabLatched(false);
    touchUi?.setGrabLatched(false, 'L');
    const ok = lineage.switchTo(id, captureBody, (_r, b) => applyBody(b));
    if (!ok) toast('この個体にはいま交代できません');
    if (ok) {
      toast(`${lineage.active.name}を操作します（${stageText(growth)}・${KIND_LABEL[kindOf(ABILITY)]}）`);
      if (!lineage.active.test) saver.markDirty();
    }
    showCrabsBtn();
    return ok;
  };
  const openCrabList = () => {
    if (crabPanel.isOpen) {
      crabPanel.close();
      showCrabsBtn();
      return;
    }
    const rows = lineage.recs.map(rowOf);
    crabPanel.open('操作するカニ', rows, (id) => {
      if (id !== lineage.activeId) switchCrab(id);
      showCrabsBtn();
    }, listNote(), lineage.recs.findIndex((r) => r.id === lineage.activeId));
    showCrabsBtn();
  };
  crabsBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  crabsBtn.addEventListener('click', openCrabList);
  input.onPress('KeyL', openCrabList);
  const breedInfo = () => ({ molts: growth.molts, juv: growth.juv, soft: growth.soft, molting: molt.t >= 0, total: eat.nutrition.total, x: crab.x, y: crab.y, z: crab.z, radius: crab.radius });
  /**
   * 繁殖（2026-12-11）：そばにいる条件を満たしたカニ（操作していない個体）か野生の繁殖相手と。継がせたい特殊能力を両親の特徴から 1 つ選べる
   * （おまかせも可）。子の遺伝情報は産卵の時点で確定する（AquaGenetics.conceive）。force = 条件・距離を無視（開発用設定ボード）
   */
  const openBreed = (force = false, selectedId?:string) => {
    if (crabPanel.isOpen || statusPanel.isOpen || death.t>=0 || molt.t>=0) return;
    const b = breedInfo();
    const localTank=tanks.at(crab.x,crab.y+crab.radius,crab.z);
    const contacts = force ? lineage.partners(b) : (localTank || inHomeTank()) ? lineage.contacts(b) : [];
    if (!force && !selectedId && (contacts.length!==1 || !contacts[0]?.npc || lineageTrial)) {
      const rows:PanelRow[]=contacts.map(p=>{
        const v=familyVisitor(p.id);
        const why=lineage.whyNotBreed(b,false,p);
        return {
          id:p.id, name:p.name, tag:v ? STOCK[v.species] : '近くにいる',
          lines:[
            ...(v ? [v.hint, ABILITY_LABEL[v.signature]+'　'+meetingPlace(lineage.heritage.meetings.find(m=>m.visitor===v.id)?.spot??v.places[0])
              +(v.species!=='sawagani'?'で出会った系統・異種継承は創作':'で出会った')] : [traitText(lineage.sourceOf(p.id)?.abilities)]),
            why ?? '子の特徴を選ぶ',
          ],
          look:v ? {color:v.colors[0],pal:v.colors,pattern:v.pattern,lost:[],size:1,paddle:v.signature==='swimLegs',dimensions:v.genes?.innate}
            : p.rec ? rowOf(p.rec).look : {color:KIND_TUNE.mateColor,size:1,lost:[]},
        };
      });
      if (inHomeTank() && !lineage.active.species) for (const v of ENCOUNTERS) if (!contacts.some(p=>p.id===v.id)) {
        const known=lineage.rec(v.id), met=lineage.heritage.meetings.some(m=>m.visitor===v.id);
        const assigned=[...tanks.instances.values()].find(t=>ENCOUNTERS[(t.placement.visitor??0)-1]===v);
        rows.push({id:'find-'+v.id,name:met?lineage.nameOf(v.id)??v.name:'まだ見ぬカニ',disabled:true,
          lines:known?[v.hint,known.resting?'巣ごもり中':'「仲間」の目印をたどってそばへ']:lineage.dead.some(r=>r.id===v.id)?['一族の記録に残っています']:
            [assigned?assigned.placement.label+'を探そう':met?'「水槽」から呼べます':v.places.slice(0,2).map(spotName).join('・')+'を探そう']});
      }
      crabPanel.open('一族の出会い',rows,id=>openBreed(false,id),localTank || lineage.active.species ? '同じ種類の仲間のそばへ。ガザミ・イソガニはサワガニとも継承できます。' : !inHomeTank() ? 'メイン水槽に戻ってから繁殖できます。'
        : '相手のそばで繁殖できます。遊泳脚と鉤爪は同じ脚先を使うので、どちらか一つ。');
      return;
    }
    const partner = force ? contacts.find(p=>!lineage.eggOf(p.id)) : selectedId ? contacts.find(p=>p.id===selectedId) : contacts[0];
    if (!partner) {
      toast('相手のそばへ行こう');
      return;
    }
    const why = lineage.whyNotBreed(b, force, partner);
    if (why) {
      toast(`まだ繁殖できない（${why}）`);
      return;
    }
    const self = lineage.sourceOf(lineage.activeId, growth.toSave([])), other = lineage.sourceOf(partner.id);
    if (!self || !other) return;
    const visitor=familyVisitor(partner.id);
    const offered = TRAIT_KEYS.filter((k) => self.abilities[k] || other.abilities[k]);
    const owners = (k: AbilityKey) => [self, other].filter((p) => p.abilities[k]).map((p) => p.name).join('と');
    const rows: PanelRow[] = offered.map((k) => ({
      id: k,
      name: `${ABILITY_LABEL[k]}を継がせたい`,
      lines: [TRAITS[k].desc, owners(k)+'の特徴。約 '+Math.round(GENE_TUNE.chosen*100)+'% で生まれつき発現。体格と空き枠が合えば、眠る特徴も「'+AWAKEN[k].hint+'」ことで脱皮時に現れる。'],
      look: { color: mixColor(0xffffff, 0), size: .85, lost: [], paddle:k==='swimLegs',pal:visitor?.colors,pattern:visitor?.pattern },
    }));
    if (GENE_TUNE.slots>=2) for (const pair of pairOptions(self,other)) {
      rows.push({id:pair.id,tag:'二つの特徴',name:ABILITY_LABEL[pair.keep]+' ＋ '+ABILITY_LABEL[pair.learn],
        lines:[ABILITY_LABEL[pair.keep]+'を残し、'+ABILITY_LABEL[pair.learn]+'を眠る特徴として継ぐ。',
          '「'+AWAKEN[pair.learn].hint+'」と成長脱皮で発現。体格に合う特徴だけが残ります。']});
    }
    rows.push({ id: 'auto', name: 'おまかせ（選ばない）', lines: [offered.length ? `両親の特徴は 片親だけなら約 ${Math.round(GENE_TUNE.oneParent * 100)}%・両親なら約 ${Math.round(GENE_TUNE.bothParents * 100)}% で受け継ぐ` : '両親とも特殊能力を持っていない。素質・形・体色は両親から受け継ぐ'] });
    if (selectedId) rows.push({id:'back',name:'相手を選び直す',lines:[]});
    rows.push({ id: 'cancel', name: 'やめる', lines: [] });
    crabPanel.open(`${partner.name}との繁殖`, rows, (id) => {
      if (id === 'cancel') return;
      if (id === 'back') { openBreed(); return; }
      if (!force && (self.id!==lineage.activeId || (localTank ? tanks.at(crab.x,crab.y+crab.radius,crab.z)!==localTank : !inHomeTank()) || death.t>=0 || molt.t>=0)) return;
      if (force) dbgStop('繁殖の強制');
      const egg = lineage.breed(breedInfo(), partner, growth.toSave([]), id === 'auto' ? null : id, force);
      if (!egg) toast('相手や自分の状態が変わりました。もう一度選んでください');
      if (egg && !egg.test) saver.markImportant();
      showCrabsBtn();
    }, self.name+' × '+partner.name+'　'+(self.species!==other.species && (self.species??'sawagani')!==(other.species??'sawagani')?'異種継承はゲーム独自。子はサワガニの体型。':'')
      +(!partner.npc ? self.name : partner.name)+'が卵を抱き、約'+Math.round(BREED_TUNE.hatch)+'秒で孵化。特徴は最大'+GENE_TUNE.slots+'つ。', 0);
  };
  /** 開発用設定ボードのテスト操作で自動保存を止める（dbgCtx は後で作る） */
  let dbgStop: (why: string) => void = () => {};
  // ---------------- 死亡（AquaDeath・AquaLineage） ----------------
  // 操作しているカニが死んだ：遺体を残して見せる（DEATH_TUNE.show 秒。その間は動かない・描かない）→ 生きている個体へ引き継いで一覧を開く。
  // 生きている個体がいなければ、卵があれば孵化させて子ガニへ、無ければ新しいカニ（第 1 世代・初期の体・別の体色）をスタート地点に。
  // 地形・物・探索の記録・ほかの個体の状態はそのまま。保存は演出の途中でも引き継いだ後の状態で書く（gather → finishDeath）
  const death = { t: -1, id: '', name: '', why: 'eaten' as DeathWhy, info: { size: 1, lost: [] as string[], abilities: {} as Record<string, boolean>, attributes: {} as Record<string, number>, appearance: undefined as CrabAppearance | undefined, development: undefined as CrabDevelopment | undefined }, test: false, at: 0 };
  /** 操作しているカニを死なせる（why = 理由） */
  const killActive = (why: DeathWhy) => {
    if (death.t >= 0) return;
    const r = lineage.active;
    // 掘った・盛った砂の量を測っている途中なら測り終える（手持ちの砂を確定してから返す）
    world.dig.measureStep(Infinity);
    tanks.finishMeasures();
    const record = why === 'eaten' && enemy.testOn === null ? activeLife() : undefined;
    if (record) recordCombat(record, 'preyedOn');
    // 脱皮の途中なら止める（抜け殻はその場に残す）
    if (molt.t >= 0) {
      molt.t = -1;
      growth.molting = -1;
      if (molt.shed && sheds.includes(molt.shed)) settlingSheds.add(molt.shed);
      molt.shed = null;
      molt.regen = [];
      molt.plan = undefined;
    }
    setFocus(false);
    eat.reset();
    grab.release();
    grabL.release();
    touchUi?.setGrabLatched(false);
    touchUi?.setGrabLatched(false, 'L');
    if (crabPanel.isOpen) crabPanel.close();
    statusPanel.close();
    if (enemy.cf.claws.some((k) => k.hold)) enemy.cf.releaseAll(why === 'eaten' ? 'prey' : 'debug');
    // 遺体：いまの姿勢・大きさ・欠損・体色（体の中心に置く）
    const pose = view.crabPose();
    const remnant = saveRemnant(pose.bones, dimensions(), model.kind === 1 ? lowPolyScale() : effScale(), true);
    remnant.pal = lineage.palOf(r) ?? undefined;
    corpses.add({ id: r.id, name: r.name, size: effScale(), miss: view.crabMiss, colors: r.colors, remnant }, pose, [crab.x, crab.y + crab.radius * 0.8, crab.z]);
    // 持っていた砂は地形へ返す
    sandBack.give(crab.x, crab.z, Math.max(0, crab.sandHeld));
    crab.sandHeld = 0;
    crab.vx = crab.vy = crab.vz = 0;
    view.setCrabVisible(false);
    death.t = 0;
    death.id = r.id;
    death.name = r.name;
    death.why = why;
    death.test = !record;
    death.at = playTime;
    const g = growth.toSave([]);
    death.info = {
      size: growthScale, lost: [...limbs.lost], abilities: g.abilities, appearance: crabAppearance(growthScale, true),
      development: visualDevelopment ?? g.development, attributes: statusMultipliers(g, limbs.toSave(), growth.size, play?.support),
    };
    audio.bubble(undefined, 0.5);
    vibrate([120, 60, 200]);
    toast(why === 'eaten' ? `${r.name}は ザリガニに食べられてしまった…` : `${r.name}は 動かなくなった（テスト）`);
  };
  onPrey = () => killActive('eaten');
  /** 死亡の演出を終えて、次の個体へ（演出の途中でなければ何もしない） */
  const finishDeath = () => {
    if (death.t < 0) return;
    death.t = -1;
    view.setCrabVisible(true);
    const deadId = death.id, dead = lineage.rec(deadId);
    const cx = crab.x, cz = crab.z;
    // 生きている個体（近い順）→ 卵の孵化 → 新しいカニ
    const alive = lineage.recs.filter((q) => q.id !== deadId && q.body).sort((a, b) => Math.hypot(a.body!.x - cx, a.body!.z - cz) - Math.hypot(b.body!.x - cx, b.body!.z - cz));
    let next: CrabRec | null = alive[0] ?? null, how: 'alive' | 'egg' | 'new' = 'alive';
    if (!next && lineage.eggs.length) {
      next = lineage.hatch(lineage.eggs.find((e) => e.carrier !== deadId) ?? lineage.eggs[0]);
      how = 'egg';
    }
    if (!next) {
      const sx = world.spawn.x, sz = world.spawn.z;
      next = lineage.addFounder(sx, world.contactSurfaceBelow(sx, 13, sz) + 0.02, sz, crab.heading, playTime);
      how = 'new';
    }
    const ok = lineage.succeed(next.id, (_r, b) => applyBody(b));
    if (!ok || !dead) return;
    lineage.kill(deadId, death.why, death.at, death.info, death.test);
    if (!death.test && death.why !== 'debug') saver.markImportant();
    showCrabsBtn();
    if (how === 'new') {
      const pi = PALETTES.findIndex((pl) => next!.colors && pl.c[0] === next!.colors[0] && pl.c[1] === next!.colors[1]);
      toast(`新しいカニ「${next.name}」が生まれた（${pi >= 0 ? PALETTES[pi].name : '別'}の体色）。同じ水槽で続きから`);
    } else if (how === 'egg') toast(`卵から子ガニ「${next.name}」が生まれた。この子で続ける`);
    // 生きている個体がいる：選ぶ一覧を開く（いちばん近い個体を操作中にしてある。選ぶとその個体へ切り替える）
    if (how === 'alive') {
      crabPanel.open(`${death.name}は死んでしまった。操作するカニを選ぶ`, lineage.recs.map(rowOf), (id) => {
        if (id !== lineage.activeId) switchCrab(id);
        showCrabsBtn();
      }, listNote(), lineage.recs.findIndex((q) => q.id === lineage.activeId));
    }
  };
  /** 死亡の演出を進める（演出の間は true：操作を止める） */
  const deathStep = (dt: number): boolean => {
    if (death.t < 0) return false;
    death.t += dt;
    if (death.t >= Math.max(0.2, DEATH_TUNE.show)) finishDeath();
    return true;
  };
  /** 操作していない個体を死なせる（開発用設定ボード）：その場に遺体を残す */
  const killNpc = (id: string, why: DeathWhy): boolean => {
    const r = lineage.rec(id), n = lineage.npcs.get(id);
    if (!r || !r.body || !n || id === lineage.activeId) return false;
    const p = n.pose();
    const npcScale=n.size*(n.species?.scale??model.legacyScale);
    const remnant = saveRemnant(p.bones, n.dimensions ?? {}, npcScale, false);
    remnant.species=r.species;
    if (n.ctrl.bodyGrowth.paddle) remnant.paddle=true;
    remnant.pal = lineage.palOf(r) ?? undefined;
    corpses.add({ id: r.id, name: r.name, size: npcScale, miss: p.miss, colors: r.colors, remnant }, p, [n.x, n.y + n.radius * 0.8, n.z]);
    sandBack.give(n.x, n.z, Math.max(0, r.body.sand));
    const { growth: g, limbs: l } = r.body;
    lineage.kill(id, why, playTime, {
      size: n.size, lost: l.lost, abilities: g.abilities, development: g.development,
      appearance: crabAppearance(n.size, false,n.species), attributes: statusMultipliers(g, l, n.size,n.species?.support),
    });
    return true;
  };
  breedBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  breedBtn.addEventListener('click', () => openBreed());
  input.onPress('KeyP', () => openBreed());
  if (lineageTrial || journeyTrial) {
    const {lifestyles,simulateSeason}=await import('./AquaGenerationTrial');
    if(lineageTrial) for (const v of ENCOUNTERS) meet(lineage.heritage,lineage.activeId,v.places[0]);
    const fast=document.createElement('button');
    fast.type='button';
    fast.className='menu-btn molt';
    fast.textContent='育成体験・保存なし';
    fast.onpointerdown=e=>e.stopPropagation();
    fast.onclick=()=>{
      if (crabPanel.isOpen || statusPanel.isOpen) return;
      const why=whyNoSwitch();
      if (why || grab.held || grabL.held || limbs.anyLost) { toast(why ?? '持ち物を置き、欠けた部位を再生してから試せます'); return; }
      const rows=Object.entries(lifestyles).map(([id,name])=>({id,name,lines:[]}));
      crabPanel.open('どんな暮らしを試す？',rows,id=>{
        if (whyNoSwitch() || limbs.anyLost) return;
        const g=growth.toSave([]);
        simulateSeason(id as keyof typeof lifestyles,lineage.active,g,eat.nutrition,
          (body,size)=>growthSnapshot(body,limbs.toSave(),size),BREED_TUNE.minMolts);
        growth.restore(g);
        setGrowthScale(growth.size);
        modelDirty=true;
        lineage.active.breedCd=0;
        toast(lineage.active.name+'が成長。個体記録で比較しよう');
        if(lineageTrial || lineage.nearPartner(breedInfo())) openBreed();
      },'食事と活動を再現し、繁殖できる成体まで脱皮します。相手と特徴を選ぶと3秒で孵化。「カニ」で子に交代して繰り返せます。');
    };
    menu.insertBefore(fast,breedBtn);
  }
  let trailCheck = 0;
  let nearMateWas = '';
  /** 毎フレーム：繁殖の印・卵 / 孵化の知らせ・一覧の表示の更新 */
  let panelRefreshT = 0;
  const lineageUi = (dt: number) => {
    for (const ev of lineage.drainEvents()) {
      if (ev.kind === 'eggs') toast(`${ev.carrier === 'mate' ? '野生の相手' : lineage.nameOf(ev.carrier) ?? '相手'}が卵を抱えた。しばらくすると子ガニが生まれる`);
      else {
        const mut = ev.rec.genes?.mutations.length ? `・突然変異：${ev.rec.genes.mutations.map((m) => m.label).join('、')}` : '';
        toast(`子ガニ「${ev.rec.name}」が生まれた（${traitText(ev.rec.body?.growth.abilities)}${mut}）。${touch ? '右上の「カニ」' : 'L キー / 右上の「カニ」'}から操作できる`);
        if (!ev.rec.test) { journal.birth(ev.rec); saver.markImportant(); audio.cue('hatch'); }
      }
      showCrabsBtn();
    }
    const b = breedInfo(), partner = lineage.nearPartner(b), near = partner?.id ?? '';
    breedBtn.style.display = (partner || lineageTrial || (!lineage.active.species && lineage.heritage.meetings.length && inHomeTank())) && !crabPanel.isOpen ? '' : 'none';
    if (partner && near !== nearMateWas) {
      const why = lineage.whyNotBreed(b, false, partner);
      toast(why ? `繁殖の相手：${partner.name}（${why}）` : `繁殖の相手：${partner.name}。${touch ? '「繁殖」' : 'P キー / 「繁殖」'}で繁殖できる`);
    }
    nearMateWas = near;
    if (crabPanel.isOpen && (panelRefreshT -= dt) <= 0 && crabPanel.el.querySelector('.ttl')?.textContent === '操作するカニ') {
      panelRefreshT = 0.5;
      crabPanel.refresh(lineage.recs.map(rowOf), listNote());
    }
  };
  showCrabsBtn();
  /** カメラの距離・近い切り取り面を体の大きさに合わせる（幼体だけ。成体は変えない） */
  let camScale = 1;
  const fitCamera = () => {
    const cs = growth.size < 1 ? Math.pow(growth.size, JUV_TUNE.camPow) : 1;
    if (Math.abs(cs - camScale) < 1e-3) return;
    const A = camera.adventure, r = cs / camScale;
    camScale = cs;
    (A as { minZoom: number }).minZoom = 1.4 * cs;
    A.zoom = clamp(A.zoom * r, A.minZoom, A.maxZoom);
  };
  let fullToastT = 0, lastFullBlocks = 0;
  // 右上の「音」（消音・音量・試し聞き）
  const audioMenu = new AudioMenu(menu, audio);
  let drawHomeGarden:ReturnType<typeof import('./HabitatPlants').gardenView>|undefined;
  let loadingGarden=false, gardenClock=0;
  const visits= !encounter && !lineageTrial && !hostMode && !FIELD_TRIAL && !meshUi && !practice && !crabTrial && !soundTrial
    ? (await import('./HabitatVisit')).mountVisits(menu,{
      sow:(patch,t)=>kitPlantView.sow(patch,t),
      tanks,world,crab,lineage,friends,life,ferry,models:speciesModels,props,items:blocks,flags,visitors:()=>members.map(p=>p.crab),
      observe:(key,action)=>journal.note(key,action),
      graze:(gain)=>{
        eat.nutrition.add('plant',gain);
        const record=activeLife();
        recordFood(record,'plant',gain/FOOD_KIND.plant.nutrition,gain);
        if(record)lifeEnv.work(record,crab,gain,true,'plant');
      },
      home:homeGarden,record:worldLife,now:()=>playTime,water:()=>population.habitat,toast,
      allowed:()=>death.t<0 && molt.t<0 && !fieldEd?.active && !creative?.mode && !statusPanel.isOpen && !crabPanel.isOpen && !front?.paused,
      blocked:()=>grab.held || grabL.held || ability.cargo ? '持っている物を放してから移動しよう' :
        crab.pulling || enemy.tug.force>0 || enemy.cf.claws.some(k=>k.hold) || eat.phase!=='idle' ? '作業が終わってから移動しよう' : null,
      release:releaseForPanel,ability:()=>ability,switchTo:switchCrab,
      dirty:()=>{showCrabsBtn();saver.markImportant();},
      arrive:()=>{bannerT=0;banner.classList.remove('show');setFocus(false);rig.feet?.reset();camera.placeBehind(crab);},
      quit:()=>store.kind === 'memory' ? Promise.resolve(false) : saver.flush(),
    }) : null;
  if(visits) {
    input.onPress('KeyZ',()=>{if(play && !focus.on && !creative?.mode && !fieldEd?.active && !statusPanel.isOpen && !crabPanel.isOpen)ability.toggle();});
    input.onPress('KeyX',()=>{if(play && !focus.on && !creative?.mode && !fieldEd?.active && !statusPanel.isOpen && !crabPanel.isOpen)ability.sand();});
  }
  // 同じ欄に表示の設定（ボタンの大きさ・濃さ・案内）
  // 操作ボタンの配置（スマホ）：縦横 × 通常 / 集中で覚える（AquaHudLayout）。設定の欄の「操作ボタンの配置を編集」で編集する
  const hudLayout = touch ? new HudLayout() : null;
  if (hudLayout) hudLayout.onToast = (m) => toast(m);
  mountUiPrefs(audioMenu.panel, uiPrefs, {
    touch, cam: true, plants: true, gait: true, worm: true, skins: selectable,
    onHudEdit: () => {
      audioMenu.toggle(false);
      hudLayout?.edit(focus.on ? 'focus' : 'normal');
    },
  });
  // ゲームパッド（つないだら使える。割り当ては AquaGamepad.ts の先頭）
  const machineUI=machines && new (await import('./MachineControls')).MachineControls(machines,FIELD_TRIAL==='machines',
    ()=>({id:'local',at:[crab.x,crab.y+crab.radius,crab.z],radius:crab.radius,hands:[grab.holding,grabL.holding],others:members.map(p=>p.blocker)}),
    ()=>!fieldEd?.active&&!creative?.mode&&death.t<0&&molt.t<0&&!statusPanel.isOpen&&!crabPanel.isOpen&&!debug.freeze,
    (at,joined)=>{
      if(joined)journal.award('JOIN');
      const pan=clamp((at[0]-crab.x)*.2,-1,1);
      if(!audio.hit('switch',.38,pan))audio.clawTouch('shell',pan,.48);
      saver.markImportant();
    });
  input.onPress(STATUS_KEY, () => {
    if (abilityTrial) ability.toggle();
    else if (!machineUI?.act()) toggleStatus();
  });
  input.onPress('KeyO',()=>abilityTrial?ability.sand():machineUI?.act(true));
  const pad = new AquaGamepad(input, {
    get speciesSkill(){return abilityTrial || visits && play ? ability.toggle : undefined;},
    get speciesSand(){return ability.canBury?ability.sand:undefined;},
    machine:next=>machineUI?.act(next)??false,
    toggleTool: () => creative?.mode ? toggleCreativeCollision() : toggleTool(),
    toggleCreative: devOn ? () => toggleCreative() : undefined,
    cycleView: (d) => cycleView(d),
    cameraBehind: () => {
      camera.placeBehind(crab);
      camera.fpLook.yaw = camera.fpLook.pitch = 0;
    },
    toggleClose,
    toggleBuddy,
    toggleHelp: () => front ? front.pause() : help?.toggle(),
    toast,
    toggleFocus: () => setFocus(!focus.on),
    cycleScheme: () => cycleScheme(),
    toggleFocusCam: () => toggleFocusCam(),
    focusDash: () => {
      const T = PAD_TUNE;
      if (time < padDashReady || !crab.grounded) return;
      padDashReady = time + T.dashCool + T.dashDist / T.dashSpeed;
      crab.dash(Math.sin(crab.heading), Math.cos(crab.heading), T.dashSpeed, T.dashDist / T.dashSpeed);
    },
    autotomy: () => enemy.autotomy(),
    crabList: () => openCrabList(),
    status: toggleStatus,
    breed: () => openBreed(),
    toggleClawStyle: () => {
      const v = PAD_TUNE.clawStyle ? 0 : 1;
      if (dev.defs.has('pad.clawStyle')) dev.set('pad.clawStyle', v, 'ハサミの方式');
      else PAD_TUNE.clawStyle = v;
      toast(v ? 'ハサミ：B 方式（トリガーで視点の向きへ）' : 'ハサミ：A 方式（自動照準＋手動補正）');
    },
  });
  /** 集中モードの短距離ダッシュ：次に使える時刻 */
  let padDashReady = 0;
  // キーコンフィグ・感度など（開発用設定ボードの「パッド」）・視点の範囲と自動追従（「視点」）
  registerPadTunables(dev);
  dev.bind(camera.adventure, 'look.adv', {
    minPitch: { label: '三人称：見上げる限界', cat: '視点', min: -1.5, max: 0, step: 0.01, unit: 'rad', desc: '負 = カメラが下から見上げる' },
    maxPitch: { label: '三人称：見下ろす限界', cat: '視点', min: 0.3, max: 1.55, step: 0.01, unit: 'rad' },
  });
  dev.bind(LOOK_TUNE, 'look', {
    fpYaw: { label: '一人称：左右に見回せる範囲', cat: '視点', min: 0.2, max: 3.15, step: 0.05, unit: 'rad', desc: '3.1 以上 = 一周できる（範囲なし）' },
    fpUp: { label: '一人称：見上げる範囲', cat: '視点', min: 0, max: 2.4, step: 0.05, unit: 'rad', desc: '正面より少し下（FP_TUNE.down）が基準。真上の少し手前で止まる' },
    fpDown: { label: '一人称：足元を見る範囲', cat: '視点', min: 0, max: 1.2, step: 0.05, unit: 'rad', desc: '真下の少し手前で止まる' },
    autoFollow: { label: '自動追従の速さ', cat: '視点', min: 0, max: 6, step: 0.1, unit: '1/秒', desc: '0 = しない。視点を触らずに少し経つと、進む向きの後ろへ回り込む' },
    autoDelay: { label: '自動追従を始めるまで', cat: '視点', min: 0, max: 6, step: 0.1, unit: '秒' },
    fpReturn: { label: '一人称：見回しを正面へ戻す速さ', cat: '視点', min: 0, max: 6, step: 0.1, unit: '1/秒', desc: '0 = 戻さない' },
  });
  showBuddyBtn();

  // ---------------- ハサミ集中モード ----------------
  // 右上の「集中」ボタン（PC・スマホとも）・Tab キー・パッドの B（割り当ては「パッド」の欄）
  const focusBtn = document.createElement('button');
  focusBtn.type = 'button';
  focusBtn.className = 'menu-btn focus';
  focusBtn.setAttribute('aria-label', 'ハサミ集中モード');
  focusBtn.innerHTML = `${touchIcon('clawOpen')}<span>集中</span>`;
  menu.insertBefore(focusBtn, menu.firstChild);
  focusBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  focusBtn.addEventListener('click', () => setFocus(!focus.on));
  // 集中モードの印（いまの腕の動かし方・戻り方）
  const focusTag = document.createElement('div');
  focusTag.id = 'focus-tag';
  document.body.appendChild(focusTag);
  // 4本指への切り替えだけで、キーボード・パッドの保存済みの操作方式を上書きしない。
  let fourScreen = false;
  const showFocusTag = () => {
    focusTag.classList.toggle('show', focus.on);
    const depth = focus.scheme === 'screen';
    const tips = pad.connected ? `LT・RT 挟む／LB・RB＋スティック ${depth ? '奥行き' : '高さ'}・手首／B 戻る`
      : touch ? '' : '左 Shift・右 Enter で挟む／M 切替／Tab 戻る';
    focusTag.textContent = `ハサミ集中：${FOCUS_SCHEME_LABEL[focus.scheme]}${tips ? '（'+tips+'）' : ''}`;
  };
  const focusTouch = touch ? new FocusTouch(input, () => setFocus(false), () => cycleScheme()) : null;
  /** 集中モードの視点：見下ろすカメラ ↔ 一人称（カニの目線） */
  const toggleFocusCam = () => {
    const next = uiPrefs.prefs.focusCam === 'fp' ? 'work' : 'fp';
    uiPrefs.set({ focusCam: next });
    toast(next === 'fp' ? '視点：一人称（カニの目線）' : '視点：作業を見下ろす');
  };
  if (focusTouch) {
    focusTouch.onCamera = toggleFocusCam;
    focusTouch.onGrip = k => (k === 'L' ? grabL : grab).takeControl();
    // 4 本指へ切り替えたら、腕の動かし方は「画面に沿う」を初めの設定に（指の動き = 画面の上下左右。切り替えた後も「動かし方」で変えられる）
    focusTouch.onLayout = (four) => {
      if (focus.on) {
        grab.keepGrip();
        grabL.keepGrip();
        pad.lockL = pad.lockR = false;
      }
      fourScreen = four;
      focus.setScheme(four ? 'screen' : uiPrefs.prefs.focusScheme);
      showFocusTag();
      if (four) {
        toast('左右それぞれ2本で腕を動かす。つまんで挟む、広げて離す');
      }
    };
    // スマホの把持ロック：ゲームパッドの把持ロック（pad.lockL / lockR）をそのまま使う（閉じる入力を保つだけ）
    focusTouch.lockRef = { get: (k) => (k === 'L' ? pad.lockL : pad.lockR), set: (k, on) => (k === 'L' ? (pad.lockL = on) : (pad.lockR = on)) };
    // スマホの集中モードの操作（開発用設定ボード「スティック」）：スティックで挟む・ロックの判定と、4 本指の試作
    const ST = 'スティック', relayout = () => {
      focusTouch.applyLayout();
      focusTouch.onLayout(FTOUCH_TUNE.layout === 1);
    };
    dev.bind(FTOUCH_TUNE, 'ftouch', {
      stickGrip: { label: '集中：スティックで挟む', cat: ST, desc: 'たたく = 少しの間挟む・ダブルタップ + ドラッグ = 挟んだまま動かす（押している間挟む方式のとき）' },
      gripMs: { label: '集中：たたいた後に挟んでいる時間', cat: ST, kind: 'int', min: 150, max: 3000, unit: 'ms', desc: 'この間に挟むボタン = ロック・もう一度押す = 挟んだまま動かす' },
      dblMs: { label: '集中：ダブルタップの間', cat: ST, kind: 'int', min: 120, max: 700, unit: 'ms' },
      swipePx: { label: '集中：挟むボタンのスワイプでロック', cat: ST, min: 8, max: 80, unit: 'px', desc: '押したままこれだけ動かすとロック' },
      layout: { label: '集中：操作の方式', cat: ST, kind: 'enum', options: [[0, 'スティック'], [1, '4 本指']], apply: relayout },
      fMove: { label: '4 本指：移動の感度', cat: ST, min: 0.2, max: 5, unit: '倍', desc: '指の中点の 1 px の動き × マウスと同じ鋏の動き' },
      pinchPx: { label: '4 本指：開閉の幅の上限', cat: ST, min: 20, max: 200, unit: 'px', desc: '2 本の指をこれだけ近づければ、置いた間が広くても閉じきる' },
      pinchRatio: { label: '4 本指：開閉の感度', cat: ST, min: 0.08, max: 0.8, desc: '置いたときの 2 本の間のこの割合だけ近づけると閉じきる（小さいほど敏感。指が近くても少しで挟める）' },
      pinchDead: { label: '4 本指：開閉の効き始め', cat: ST, min: 0, max: 20, unit: 'px', desc: '2 本の間がこれだけ変わるまで開閉しない（置いた瞬間の揺れ）' },
      fEdge: { label: '4 本指：押し続ける距離', cat: ST, min: 0, max: 250, unit: 'px', desc: '指の中点を置いた所からこれより離すと、その先はスティックと同じ（腕の先へ体が寄る・回る）。0 = 使わない' },
      fEdgeSpan: { label: '4 本指：押し続けの倒しきり', cat: ST, min: 10, max: 200, unit: 'px', desc: '押し続ける距離からさらにこれだけ離すと倒しきる' },
      fFollow: { label: '4 本指：追従の速さ', cat: ST, min: 2, max: 40, unit: '1/秒' },
      fDead: { label: '4 本指：デッドゾーン', cat: ST, min: 0, max: 40, unit: 'px', desc: '指を置いてからこれだけ動かすまで鋏を動かさない' },
      fStickPx: { label: '4 本指：指 1 本の移動の倒しきり', cat: ST, min: 20, max: 200, unit: 'px', desc: '左の領域に指 1 本：置いた所からこれだけ離すと体の移動が最大（中央の効かない範囲は「スティック」と同じ）' },
      fLook: { label: '4 本指：指 1 本の視点の感度', cat: ST, min: 0.2, max: 4, unit: '倍', desc: '右の領域に指 1 本：画面のドラッグに対する倍率' },
      zoneH: { label: '4 本指：操作領域の高さ', cat: ST, min: 0.25, max: 1, desc: '画面の下からの割合', apply: relayout },
      zoneW: { label: '4 本指：操作領域の幅', cat: ST, min: 0.2, max: 0.5, desc: '左右それぞれ、画面の幅に対する割合', apply: relayout },
      zoneFrame: { label: '4 本指：操作領域の枠を見せる', cat: ST, desc: '既定は隠す（指の印は出る）', apply: relayout },
    });
    relayout();
  }
  dev.bind(KNOCK_TUNE, 'knock', {
    on: { label: '壁のノック', cat: 'ハサミの反応', desc: '登れない壁（ガラス・管）へ押し続けると、壁の方を向いて空いている鋏でコンコンと叩く' },
    delay: { label: 'ノック：始めるまで', cat: 'ハサミの反応', min: 0.1, max: 5, unit: '秒', desc: '壁へ押し続けてから壁の方を向き始めるまで' },
    interval: { label: 'ノック：間隔', cat: 'ハサミの反応', min: 0.3, max: 4, unit: '秒', desc: 'コンコンの組を繰り返す間隔' },
    speed: { label: 'ノック：動きの速さ', cat: 'ハサミの反応', min: 0.3, max: 3, unit: '倍', desc: '下の時間をまとめて縮める倍率' },
    taps: { label: 'ノック：1 組の回数', cat: 'ハサミの反応', kind: 'int', min: 1, max: 4 },
    windup: { label: 'ノック：振りかぶる時間', cat: 'ハサミの反応', min: 0.03, max: 0.6, unit: '秒' },
    strike: { label: 'ノック：叩く時間', cat: 'ハサミの反応', min: 0.02, max: 0.4, unit: '秒', desc: '振りかぶった所から壁に当たるまで' },
    hold: { label: 'ノック：当てたままの時間', cat: 'ハサミの反応', min: 0, max: 0.3, unit: '秒' },
    recoil: { label: 'ノック：引き戻す時間', cat: 'ハサミの反応', min: 0.03, max: 0.6, unit: '秒' },
    back: { label: 'ノック：振り幅（壁から離す）', cat: 'ハサミの反応', min: 0.02, max: 0.2, unit: 'm', desc: '構えたときの鋏の先と壁の間（振りかぶるとさらに 2 cm）' },
    lift: { label: 'ノック：振り幅（上げる高さ）', cat: 'ハサミの反応', min: 0, max: 0.15, unit: 'm' },
    into: { label: 'ノック：壁へ向かう入力の下限', cat: 'ハサミの反応', min: 0.3, max: 1, desc: '入力の向きと壁の向きの cos（1 = 真っすぐ壁へ押したときだけ。小さいほど斜めでも叩く）' },
    flick: { label: 'ノック：手首の返し', cat: 'ハサミの反応', min: 0, max: 1.2, unit: 'rad', desc: '振りかぶると鋏の先を上へ起こし、叩くと振り下ろす（腕を伸ばさずに叩く動きを大きく見せる）' },
    lean: { label: 'ノック：体の乗り出し', cat: 'ハサミの反応', min: 0, max: 0.2, unit: 'rad', desc: '振りかぶると少し反り、叩くと前へ乗り出す' },
  });
  // 一人称の目：体の座標の前上（FP_TUNE）。体の前・上の向き（世界）
  camera.fpSource = () => {
    const o = rig.bodyToWorld([0, 0, 0], [0, 0, 0]);
    const eye = rig.bodyToWorld([0, FP_TUNE.eyeUp, FP_TUNE.eyeFwd], [0, 0, 0]);
    const f = rig.bodyToWorld([0, 0, 1], [0, 0, 0]), u = rig.bodyToWorld([0, 1, 0], [0, 0, 0]);
    const nf = Math.hypot(f[0] - o[0], f[1] - o[1], f[2] - o[2]) || 1, nu = Math.hypot(u[0] - o[0], u[1] - o[1], u[2] - o[2]) || 1;
    return { eye, fwd: [(f[0] - o[0]) / nf, (f[1] - o[1]) / nf, (f[2] - o[2]) / nf], up: [(u[0] - o[0]) / nu, (u[1] - o[1]) / nu, (u[2] - o[2]) / nu] };
  };
  /** ポインターの固定（失敗しても遊べる。新しいブラウザは Promise を返すので、拒否を握りつぶす） */
  const lockPointer = () => {
    try {
      const r = (canvas.requestPointerLock as unknown as (() => unknown) | undefined)?.call(canvas) as Promise<void> | undefined;
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch {
      /* 固定は必須ではない */
    }
  };
  const marks = new ClawMarks();
  input.onReset(() => {
    vDown = -1;
    grab.keepGrip();
    grabL.keepGrip();
  });
  const cycleScheme = () => {
    fourScreen = false;
    const s = focus.cycleScheme();
    uiPrefs.set({ focusScheme: s });
    toast(`腕の動かし方：${FOCUS_SCHEME_LABEL[s]}`);
  };
  setFocus = (on: boolean) => {
    if (on === focus.on) return;
    input.releasePointers();
    vDown = -1;
    picker.close();
    // 入る：いま食べていればやめる（挟んだ物は持ったまま）。スマホの通常の「挟む」スイッチは集中モードでは使わない
    if (on) eat.reset();
    focus.set(on);
    pad.focus = on;
    // （タッチの画面を持つ PC でもマウスで操作できるように。マウスの入力はタッチと別に届く）
    input.focusMouse = on;
    document.body.classList.toggle('claw-focus', on);
    focusBtn.classList.toggle('on', on);
    focusBtn.querySelector('span')!.textContent = on ? '通常へ' : '集中';
    focusBtn.setAttribute('aria-pressed', String(on));
    focusTouch?.show(on);
    camera.fp = on && uiPrefs.prefs.focusCam === 'fp';
    hudLayout?.apply();
    // マウスの動きをそのまま右の鋏へ（画面の端で止まらない）。固定できない環境でも動きは届く
    if (on && !touch) lockPointer();
    else if (document.pointerLockElement) document.exitPointerLock?.();
    // ロックは集中専用。保持は GrabSystem が引き継ぐ。通常のタップ式だけ「離す」に同期する。
    pad.lockL = pad.lockR = false;
    if (touchUi) {
      const toggle = !on && touchUi.grabMode === 'toggle';
      touchUi.setGrabLatched(toggle && !!grab.held && !pad.clawR && !input.isDown('KeyE'), 'R');
      touchUi.setGrabLatched(toggle && !!grabL.held && !pad.clawL && !input.isDown('KeyQ'), 'L');
      if (toggle) { grab.takeControl(); grabL.takeControl(); }
    }
    showFocusTag();
    const carrying = grab.held || grabL.held;
    toast(on ? shape.articulate && !carrying ? '両腕を外へ上げ、鋏を開いて威嚇' : `ハサミ集中モード（${FOCUS_SCHEME_LABEL[focus.scheme]}）`
      : !carrying ? '通常のモード' : pad.connected ? '通常へ。LT・RT を押して離す' : touch ? '通常へ。左右のハサミで離す' : `通常へ。左 ${front?.options.key('KeyQ') ?? 'Q'}・右 ${front?.options.key('KeyE') ?? 'E'} を押して離す`);
  };
  // タッチ対応 PC でも、持ち替えた側のキーやトリガーを離せば放す。
  const takeHand = (left: boolean) => {
    const g = left ? grabL : grab;
    g.takeControl();
    if (left ? input.touchGrabLatchL : input.touchGrabLatch) touchUi?.setGrabLatched(false, left ? 'L' : 'R');
    if (left) pad.lockL = false;
    else pad.lockR = false;
  };
  input.onPress('KeyQ', () => !focus.on && takeHand(true));
  input.onPress('KeyE', () => !focus.on && takeHand(false));
  input.onPress('ShiftLeft', () => focus.on && takeHand(true));
  input.onPress('Enter', () => focus.on && takeHand(false));
  input.onPress('Tab', () => setFocus(!focus.on));
  input.onPress('KeyM', () => focus.on && cycleScheme());
  input.trapTab = true;
  // （Esc は視点の一覧を閉じる。一覧が開いていなければ集中モードから戻る）
  input.onPress('Escape', () => (picker.isOpen ? picker.close() : setFocus(false)));
  // ポインターの固定がブラウザに外された（Esc など）：集中モードのまま、マウスはふつうに使える（クリックでまた固定）
  canvas.addEventListener('pointerdown', (e) => {
    if (focus.on && e.pointerType === 'mouse') {
      if (e.button === 0) takeHand(false);
      if (!document.pointerLockElement) lockPointer();
    }
  });
  uiPrefs.onChange((p) => {
    focus.setScheme(fourScreen ? 'screen' : p.focusScheme);
    focusTouch?.setMode(p.focusToggle);
    focusTouch?.setCamera(p.focusCam === 'fp');
    camera.fp = focus.on && p.focusCam === 'fp';
    marks.on = p.clawMarks;
    showFocusTag();
  });
  // 巣穴の案内（近くで触角が見えているとき：挟めること。引っ張っている間は出さない = 手応えの印 tugCue に任せる）
  const prompt = document.createElement('div');
  prompt.id = 'act-prompt';
  prompt.innerHTML = `<div class="who"></div><div class="what"></div>`;
  document.body.appendChild(prompt);
  // 引っ張っている間の手応えの印：つかんだ所の輪（張りの強さで色と大きさが変わる）・引く向きの矢印・短い言葉
  // （進み具合のゲージは出さない：体の伸び・砂・カニの踏ん張りで分かるようにする）
  const tugCue = document.createElement('div');
  tugCue.id = 'tug-cue';
  tugCue.innerHTML = `<i class="ring"></i><i class="arrow"></i><span class="say"></span>`;
  document.body.appendChild(tugCue);
  // 挟む：届く物の案内（PC：物の上に「E 挟む」。スマホ：挟むボタンの縁を明るくする）
  const grabHint = document.createElement('div');
  grabHint.id = 'grab-hint';
  document.body.appendChild(grabHint);
  // 挟める所の輪（スマホ・PC とも）：届く物のつかみ点に明るい輪（ready）、届かないが近い物に薄い輪（near）
  const grabCursor = document.createElement('div');
  grabCursor.id = 'grab-cursor';
  grabCursor.innerHTML = '<i></i><span></span>';
  document.body.appendChild(grabCursor);
  const showGrabHint = () => {
    const pr = grab.hint;
    touchUi?.setGrabReady(!!pr);
    touchUi?.setGrabReady(!!grabL.hint, 'L');
    // 輪：届く物 → 明るく、近い物 → 薄く（挟んでいる間・何も無いときは出さない）
    // 案内を隠している間は画面座標への変換・レイアウトの読み直しも省く。
    if (!uiPrefs.prefs.guides) return;
    const at = grab.hintAt ?? grab.near?.at ?? null;
    const qc = at && !grab.held ? view.project(at[0], at[1], at[2]) : null;
    grabCursor.className = qc ? (grab.hintAt ? 'show ready' : 'show near') : '';
    if (qc) {
      grabCursor.style.transform = `translate(${qc.x}px, ${qc.y}px)`;
      const label = grab.hintAt ? (touch ? '挟める' : '') : '';
      const sp = grabCursor.querySelector('span')!;
      if (sp.textContent !== label) sp.textContent = label;
    }
    // 巣穴の触角は巣穴の案内（act-prompt）が出すので、文字は出さない（輪は出す）
    const q = pr && !touch && pr !== buddy.tug ? view.project(pr.p[0], pr.p[1] + pr.rb + 0.12, pr.p[2]) : null;
    grabHint.classList.toggle('show', !!q);
    if (!pr || !q) return;
    const html = `<kbd>E</kbd> 挟む：${pr.name}`;
    if (grabHint.innerHTML !== html) grabHint.innerHTML = html;
    grabHint.style.transform = `translate(${q.x}px, ${q.y}px) translate(-50%, -100%)`;
  };
  // 天井・張り出しを歩いている間の案内：スティックの上（前）が画面のどちらへ進むかの矢印
  const climbCue = document.createElement('div');
  climbCue.id = 'climb-cue';
  climbCue.innerHTML = '<i class="arrow"></i><span>スティック↑</span>';
  document.body.appendChild(climbCue);
  const updateClimbCue = () => {
    const on = crab.climbing && crab.climbN[1] < -0.3;
    climbCue.classList.toggle('show', on);
    if (!on) return;
    const f = crab.climbBasis.f, n = crab.climbN;
    // 体の中心（面から半径の所）から、スティックの前に当たる向きへ
    const cx = crab.x, cy = crab.y + crab.radius, cz = crab.z;
    const q0 = view.project(cx - n[0] * 0.05, cy - n[1] * 0.05, cz - n[2] * 0.05);
    const q1 = view.project(cx + f[0] * 0.5, cy + f[1] * 0.5, cz + f[2] * 0.5);
    if (!q0 || !q1) return;
    const ang = Math.atan2(q1.y - q0.y, q1.x - q0.x);
    climbCue.style.transform = `translate(${q0.x}px, ${q0.y}px)`;
    (climbCue.querySelector('.arrow') as HTMLElement).style.transform = `rotate(${ang.toFixed(3)}rad)`;
  };
  /** 水草を挟んだまま食事ボタンを押した（抜く・ちぎる・引きが足りない）：音・震え・案内 */
  let eatWas = false;
  const onTwist = (r: TwistResult, pg: PlantGrab) => {
    if (r === 'cut') {
      audio.click(true);
      vibrate(20);
    } else if (r === 'uproot') {
      audio.grunt(0.5);
      vibrate([15, 30, 15]);
    } else if (r === 'weak') {
      audio.grunt(0.2);
      guideToast(`${pg.name}の根が強い。もっと引っ張りながら${touch ? '「抜く」' : ' J '}を押すと抜ける`);
    }
  };
  let digMode = '';
  const showDigMode = () => {
    if (!touchUi) return;
    const tool = grab.held && grabL.held ? '持ち上げる' : crab.tool === 'fill' ? '盛る' : '掘る';
    const plant = plantGrabR.holding ? plantGrabR : plantGrabL.holding ? plantGrabL : null;
    const meal = plant ? (plant.cutsHere ? 'ちぎる' : '抜く') : '食べる';
    const mode = tool + meal;
    if (digMode === mode) return;
    digMode = mode;
    touchUi.root.querySelector('.dig')?.classList.toggle('lift', tool === '持ち上げる');
    touchUi.setButton('dig', null, tool);
    touchUi.setButton('meal', plant ? (plant.cutsHere ? 'snip' : 'uproot') : 'eat', meal);
  };
  // ---------------- 食事の見た目と出来事 ----------------
  /** 食べる動きを、姿勢（口元へ運ぶ・顎脚）・鋏（滑らない）・物（口に入っている）へ写す（前のフレームの値。体の更新より前） */
  const syncFeed = () => {
    const s = eat.side;
    const F = rig.feed;
    F.side = s === 'R' ? -1 : s === 'L' ? 1 : 0;
    F.w = eat.feedW;
    F.push = eat.push;
    F.twist = eat.twist;
    F.mouth = eat.mouth;
    F.palp = eat.palp;
    grab.feeding = s === 'R' && eat.feedW > 0.02;
    grabL.feeding = s === 'L' && eat.feedW > 0.02;
    lifeGrabR.subdued = freshGrabR.subdued = grab.feeding;
    lifeGrabL.subdued = freshGrabL.subdued = grabL.feeding;
    for (const [G, sd] of [[grab, 'R'], [grabL, 'L']] as const) if (G.holding) G.holding.eating = eat.side === sd && eat.feedW > 0.3;
  };
  const assistAt: [number, number, number] = [0, 0, 0], mouthAt: [number, number, number] = [0, 0, 0];
  /**
   * 空いている方の鋏の手伝い（噛んでいる間）：食べ物の横をつまむ → 口元へ運ぶ → 口の前で開く → 食べ物へ戻る、を 1 口と半周ずらして
   * 繰り返す（その鋏が何も挟んでいない・押していないときだけ。姿勢の更新の前と、物を進めた後の 2 回書く）
   */
  const applyAssist = () => {
    const k = eat.assist;
    if (k < 0.02 || !eat.food || crab.clinging) return;
    const free = eat.side === 'R' ? { G: grabL, rg: rig.gripL, sx: 1 } : { G: grab, rg: rig.grip, sx: -1 };
    if (free.G.state !== 'idle') return;
    const fp = eat.food.at();
    rig.mouthPoint(mouthAt, 0.01);
    const ph = eat.assistPh;
    const close = ph < 0.15 ? ph / 0.15 : ph < 0.5 ? 1 : ph < 0.65 ? 1 - (ph - 0.5) / 0.15 : 0;
    const u = ph < 0.15 ? 0 : ph < 0.5 ? smooth(0.15, 0.5, ph) : ph < 0.65 ? 1 : 1 - smooth(0.65, 1, ph);
    // 食べ物の、手伝う鋏の側を少し外した所
    const hx = Math.cos(crab.heading), hz = -Math.sin(crab.heading);
    for (let i = 0; i < 3; i++) assistAt[i] = fp[i] + (mouthAt[i] - fp[i]) * u * 0.85;
    assistAt[0] += hx * free.sx * 0.025;
    assistAt[2] += hz * free.sx * 0.025;
    free.rg.on = true;
    free.rg.close = close * k;
    free.rg.hold = false;
    free.rg.target = [assistAt[0], assistAt[1], assistAt[2]];
    free.rg.shake = 0;
  };
  const smooth = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  /** 食べかすの色（種類ごと） */
  const crumbRGB = Object.fromEntries(Object.entries(FOOD_KIND).map(([k, s]) => [k, s.crumbs.map((c) => hex(c))]));
  /** 運んでいる途中の食べ物のある所（口の手前）。かけら・泡を出す */
  const eatFx = (n: number, kind: string) => {
    rig.mouthPoint(mouthAt, 0.02);
    const fx = Math.sin(crab.heading), fz = Math.cos(crab.heading);
    view.digFx.crumbs(mouthAt[0], mouthAt[1], mouthAt[2], n, crumbRGB[kind] ?? crumbRGB.plant, [fx, fz]);
  };
  const REFUSE_SAY: Record<string, (n: string) => string> = {
    companion: (n) => `${n}は仲間なので食べない`,
    inedible: (n) => `${n}は食べられない（口元で確かめて押し戻した）`,
    anchored: (n) => `${n}はまだ隙間に踏ん張っている（引き抜いてから）`,
    lively: (n) => `${n}が暴れていて口元へ運べない（挟み続けて弱らせる）`,
    rooted: (n) => `${n}は根が付いている（ちぎる・抜くと食べられる）`,
    nothing: () => 'ここには食べられる藻が無い（苔の付いた水中の岩・流木をつかむ）',
  };
  const graze = (nutrition: number) => {
    eat.nutrition.add('algae', nutrition);
    // 既存のついばみは栄養だけを計算する。食べ物1個に対する割合は未計測。
    const record = activeLife();
    recordFood(record, 'algae', 0, nutrition);
    if (record) lifeEnv.work(record, crab, nutrition, true, 'algae');
  };
  const onEatEvents = () => {
    for (const e of eat.drainEvents()) {
      if (e.kind === 'start') {
        if (e.food.kind === 'algae' && !e.resume) {
          audio.tear();
          const p = e.food.at();
          view.tugFx('bubble', p[0], p[1], p[2], 2);
        }
      } else if (e.kind === 'bite') {
        const record = activeLife();
        recordFood(record, e.food.kind, e.amount, e.gain, 0, e.side, e.work, e.helper && limbs.has(e.helper === 'L' ? 'clawL' : 'clawR') ? e.helper : undefined);
        if (record) lifeEnv.work(record, crab, e.gain, true, e.food.kind);
        if(record&&e.first){
          const k=e.food.journalKey??({worm:'gokai',crayfish:'crayfish'} as Record<string,string>)[e.food.kind];
          journal.note(k?'life:'+k:'food:'+e.food.kind,'tasted');
        }
        if (e.first && e.food.kind !== 'algae' && e.food.kind !== 'plant' && e.food.kind !== 'pellet' && e.food.kind !== 'crayfish') recordCombat(record, 'predation');
        audio.munch(FOOD_KIND[e.food.kind].sound, e.amount);
        eatFx(2 + Math.round(e.amount * 14), e.food.kind);
        if (Math.random() < 0.5) view.tugFx('bubble', mouthAt[0], mouthAt[1], mouthAt[2], 1);
        if (e.first && (e.food.kind === 'crayfish' || e.food.kind === 'shrimp' || e.food.kind === 'fish' || e.food.kind === 'worm')) saver.markImportant();
        else saver.markDirty();
      } else if (e.kind === 'finish') {
        recordFood(activeLife(), e.food.kind, 0, 0, 1);
        audio.gulp();
        eatFx(5, e.food.kind);
        view.tugFx('bubble', mouthAt[0], mouthAt[1], mouthAt[2], 3);
        vibrate(12);
        guideToast(`${e.food.name}を食べた（栄養 +${foodNutrition(e.food.kind, e.food.size).toFixed(0)}）`);
        saver.markImportant();
      } else if (e.kind === 'stop') {
        if (e.why === 'release' && e.left > 0) guideToast(`食べるのをやめた：${e.food.name}（残り ${Math.round(e.left * 100)}%。もう一度押すと続き）`);
        saver.markDirty();
      } else if (e.kind === 'refuse') guideToast(REFUSE_SAY[e.why](e.name));
      else if (e.kind === 'spit') {
        audio.spit(e.bring);
        rig.mouthPoint(mouthAt, 0.03);
        view.tugFx('bubble', mouthAt[0], mouthAt[1], mouthAt[2], e.bring ? 3 : 1);
      }
    }
  };
  /** 食べている間の注視点（冒険カメラ：口元を少し上から見る。null = 食べていない） */
  const eatFocus = (): [number, number, number] | null =>
    eat.eating && eat.feedW > 0.5 && camera.mode === 'adventure' ? rig.mouthPoint([0, 0, 0], 0.02) : null;
  /** 水草を抜いた・ちぎった食事ボタンの押し下げは、離すまで食べるに使わない（引き抜いた草をすぐ食べ始めない） */
  let twistLatch = false;
  /** 引きが足りずに「抜く」を押した水草（押したままなら、張りが届いた所で抜き始める） */
  let twistWeak: PlantGrab | null = null;
  const onGrabEvents = () => {
    for (const G of [grab, grabL]) {
      const pan = clawPan(G);
      for (const e of G.drainEvents()) {
        if (e.kind==='shut' || (e.kind==='miss' && !G.focus && G.close>=.97))
          life.snapNearShrimp(G===grab?rig.pinch:rig.pinchL);
        // 音：滑った（ズルッ + 震え）・挟んだ（材質の接触音：石 コツッ / 水草 クシュッ / 生き物 柔らかく湿った音）・
        // 何も挟まずに閉じきった（カチッ）・手放した（パチッ）。左右の鋏で音の位置を変える。振動は対応端末だけの補助
        if (e.kind === 'slip') {
          audio.slip();
          vibrate([8, 24, 8]);
        } else if (e.kind === 'grab') {
          if(journal.writable){
            const h=G.holdingCreature,p=G.holding;
            if(p)journal.note(propKey(p),'held');
            if(h instanceof LifeGrab){
              const held=h.held;
              if(held&&!held.c.debug)journal.note('life:'+(held.kind==='fish'?life.fishKind(held.c):'shrimp'),'held');
            }else if(h instanceof FreshGrab&&h.held&&!h.held.debug)journal.note('life:'+h.held.kind,'held');
            else if(h instanceof PlantGrab&&h.i>=0){
              const kit=plantField.kit.get(h.i);
              journal.note(kit?'kit:'+kit.id:'plant:'+plantField.table.kind[h.i],'held');
            }
            else if(h===buddy.tug)journal.note('life:sunamogri','held');
            else if(worms.worms.some(w=>w===h||w.grip2===h))journal.note('life:gokai','held');
            const l=grabL.holding,r=grab.holding;
            if(l&&r&&l!==r&&[l,r].every(p=>p.kind==='shell'||p.kind==='snailShell'))journal.award('TWINS');
          }
          const gripLevel = G.focus ? Math.max(0.4, G.gripNow) : 0.8;
          const kind = G.touchSound();
          if (audio.clawSample(G === grab ? 'R' : 'L', false, .25 + gripLevel * .16, pan)) {
            const mass = e.prop?.mass ?? .2, weight = mass/(mass+.3);
            audio.cue('touch-' + kind, .08 + .1*gripLevel + .08*weight, pan, 1 + .08*gripLevel - .18*weight);
          } else audio.clawTouch(kind, pan, gripLevel, e.prop?.mass);
          vibrate(12);
        } else if (e.kind === 'release') {
          audio.clawRelease(pan, true, G === grab ? 'R' : 'L');
          vibrate(5);
        } else if (e.kind === 'miss' && !G.focus && G.close >= .97) {
          // 通常操作で閉じきって空振りした場合は既に close=1 で、次の刻みに shut が来ない。
          if (soundTrial) audio.clawShut(pan, G === grab);
          else audio.clawSample(G === grab ? 'R' : 'L', false, .46, pan);
        } else if (e.kind === 'shut') {
          audio.clawShut(pan, G === grab);
          vibrate(6);
        }
        if (e.kind === 'slip' && (e.prop === buddy.tug || worms.worms.some((w) => w === e.prop && w.anchored))) {
          guideToast('ハサミが滑った！ 強く引きすぎ（暴れている間は少しゆるめる）');
          vibrate(40);
        } else if (e.kind === 'slip' && e.prop === G.fixed) guideToast(`ハサミが${G.fixed.name}から外れた（強く引きすぎ）`);
        else if (e.kind === 'slip') guideToast(`${e.prop?.name ?? '物'}がハサミから滑り落ちた`);
        else if (e.kind === 'grab' && e.prop === G.fixed) guideToast(`${G.fixed.name}をつかんだ（動かない。離れようとすると引き戻される）`);
        else if (e.kind === 'heavy') guideToast(crab.submerged > 0.5 ? `${e.prop?.name ?? '物'}は重くて、なかなか動かない…` : `${e.prop?.name ?? '物'}は重くて動かない（水の中なら少し軽くなる）`);
      }
    }
  };
  /** 鋏の音の位置（画面の左右。−0.8 … 0.8。画面の外なら右 = +0.3・左 = −0.3） */
  const clawPan = (G: GS): number => {
    const p = G === grab ? rig.pinch : rig.pinchL;
    const q = view.project(p[0], p[1], p[2]);
    return q ? clamp(((q.x / Math.max(1, window.innerWidth)) * 2 - 1) * 0.8, -0.8, 0.8) : G === grab ? 0.3 : -0.3;
  };
  /** 巣穴の生き物を挟んでいる鋏（右・左。どちらも挟んでいなければ null） */
  const tugClaw = (): GS | null => (grab.holdingCreature === buddy.tug ? grab : grabL.holdingCreature === buddy.tug ? grabL : null);
  /** 挟んでいるゴカイ（鋏と個体。巣穴に踏ん張っているか anchored） */
  const wormHeld = (): { G: GS; w: Worm } | null => {
    for (const G of [grab, grabL]) {
      const c = G.holdingCreature;
      if (c && worms.worms.includes(c as Worm)) return { G, w: c as Worm };
    }
    return null;
  };
  /** 巣穴から引っ張っているゴカイ（体の一部がまだ砂の中） */
  const wormTug = () => {
    const h = wormHeld();
    return h && h.w.anchored ? h : null;
  };
  /** 2 本の鋏の手応えを合わせる（力は足し、速さの上限は小さい方） */
  const mergeTow = (a: Tow | null, b: Tow | null): Tow | null => (!a ? b : !b ? a : { ax: a.ax + b.ax, ay: a.ay + b.ay, az: a.az + b.az, slow: Math.min(a.slow, b.slow), tethers: a.tethers || b.tethers ? [...(a.tethers ?? []), ...(b.tethers ?? [])] : undefined });
  // 抜けた瞬間の「スポン！」の文字と衝撃の輪（穴の上。カニ・生き物を隠さないよう、穴より上にずらして短く出す）
  const popWord = document.createElement('div');
  popWord.id = 'pop-word';
  popWord.innerHTML = '<i class="ring"></i><b>スポン！</b>';
  document.body.appendChild(popWord);
  let popAt: [number, number, number] | null = null, popT = 0, hitStop = 0;
  /** スマホの振動（対応している端末だけ。iPhone の Safari は対応していない） */
  const vibrate = (ms: number | number[]) => {
    // （画面に一度も触れていないうちは呼ばない：ブラウザが拒んで警告を出す）
    if (touch && typeof navigator.vibrate === 'function' && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(ms);
  };
  const showPrompt = (p: BuddyPrompt | null) => {
    const q = p && p.kind === 'peek' ? view.project(p.at[0], p.at[1] + 0.55, p.at[2]) : null;
    prompt.classList.toggle('show', !!q);
    if (!p || !q) return;
    prompt.style.transform = `translate(${q.x}px, ${q.y}px) translate(-50%, -100%)`;
    prompt.querySelector('.who')!.textContent = p.examined ? '？？？' : '穴の中で何かが動いている…';
    // ハサミが届くとき（挟む判定と同じ GrabSystem.hint）だけ「挟む」。届かなければ近づくよう促す
    const reach = grab.hint === buddy.tug || grabL.hint === buddy.tug;
    prompt.classList.toggle('ready', reach);
    const html = !reach ? 'もっと近づいて、ハサミで触角を挟む' : touch ? '「挟む」で触角を挟む' : '<kbd>E</kbd> 挟む：見えている触角';
    const el = prompt.querySelector('.what')!;
    if (el.innerHTML !== html) el.innerHTML = html;
  };
  /**
   * 引っ張っている間の手応え（毎フレーム）：つかんだ所の輪・引く向きの矢印・短い言葉と、砂粒・泡・カニの踏ん張りの砂・
   * カメラの揺れを、生き物の段階・引き戻し・張力に合わせて出す
   */
  let fxCrumble = 0, fxKick = 0, slackT = 0, sayT = 0, say = '';
  const updateTug = (dt: number) => {
    // 巣穴に踏ん張っている生き物：スナモグリ、または巣穴から体の一部が出ているゴカイ（どちらも同じ手応えの見せ方）
    const tw = wormTug();
    const TG = tugClaw() ?? tw?.G ?? null;
    const T = tugClaw() ? buddy.tug : tw?.w ?? buddy.tug;
    const held = !!TG;
    tugCue.classList.toggle('show', held);
    rig.tugShake = held ? T.env : 0;
    // ゴカイ：つかみ点と口の中ほどを、より上から見下ろす（体が鋏から口へ視線に沿って伸び、後ろからでは縮んで見えるので）
    const wm = tw ? tw.w.mouth : null;
    // 食べている間は口元を少し上から（食べ物の減り方・顎脚が見えるように）
    const ef = held ? null : eatFocus();
    camera.focus = !held ? ef : wm ? [(T.p[0] + wm[0]) / 2, (T.p[1] + wm[1]) / 2, (T.p[2] + wm[2]) / 2] : [T.p[0], T.p[1], T.p[2]];
    // （離した・抜けた後は値を変えない：寄せ具合 focusW と一緒になめらかに戻る）
    if (held) camera.focusPitch = wm ? 0.6 : 0.22;
    else if (ef) camera.focusPitch = 0.16;
    // 音：砂のこすれ・踏ん張り（張力で大きく・高く）
    audio.setTug(held ? { load: T.load, rub: T.rub, extV: T.extV, env: T.env } : null);
    if (!held) {
      slackT = 0;
      // 次に挟んだとき前の言葉が残らない
      if (say) tugCue.querySelector('.say')!.textContent = say = '';
      return;
    }
    const [bx, by, bz] = tw ? tw.w.mouth : buddy.burrow;
    const cdx = crab.x - bx, cdz = crab.z - bz, cl = Math.hypot(cdx, cdz) || 1;
    const away: [number, number] = [cdx / cl, cdz / cl];
    // 砂：終盤は激しく崩れる。滑り出ている間・横に引いて縁にこすれている間もこぼれる
    const rate = (T.stage === 'late' ? 9 : T.stage === 'give' ? 14 : 0) + Math.max(0, T.extV) * 40 + T.rub * 0.8 + T.env * 4;
    fxCrumble += dt * rate;
    while (fxCrumble >= 1) {
      fxCrumble -= 1;
      view.tugFx('crumble', bx, by, bz, T.stage === 'late' || T.stage === 'give' ? 3 : 2, T.rub > 1.5 ? away : null);
    }
    // カニの足もとの砂：強く張って下がっている間
    if (crab.pullT > 0.75 && crab.grounded && crab.speed > 0.05) {
      fxKick += dt * 3.5;
      if (fxKick >= 1) {
        fxKick = 0;
        view.tugFx('kick', crab.x + away[0] * 0.05, crab.y, crab.z + away[1] * 0.05, 1 + T.env * 2, away);
      }
    } else fxKick = Math.min(fxKick, 0.5);
    // 輪・矢印・言葉
    const g = T.p;
    const q = view.project(g[0], g[1], g[2]);
    const q2 = view.project(g[0] + away[0] * 0.45, g[1] + 0.12, g[2] + away[1] * 0.45);
    if (!q || !q2 || !TG) return;
    const warn = TG.warn;
    const level = warn > 0.25 ? 'danger' : T.load > 1 ? 'move' : T.load > 0.55 ? 'hold' : 'slack';
    tugCue.dataset.level = level;
    tugCue.style.transform = `translate(${q.x}px, ${q.y}px)`;
    tugCue.style.setProperty('--k', clamp(TG.load, 0, 1).toFixed(3));
    tugCue.style.setProperty('--w', warn.toFixed(3));
    const ang = Math.atan2(q2.y - q.y, q2.x - q.x);
    (tugCue.querySelector('.arrow') as HTMLElement).style.transform = `rotate(${ang.toFixed(3)}rad)`;
    // 張っていない時間（下がっていない）：案内を出す
    slackT = TG.load < 0.3 && crab.speed < 0.2 ? slackT + dt : 0;
    let next = '';
    if (warn > 0.3) next = '引きすぎ！ ゆるめて';
    else if (T.env > 0.5) next = T.stage === 'early' ? 'ぐいっ' : '暴れている！';
    else if (T.restT > 0) next = '力が抜けた！';
    else if (T.stage === 'give') next = 'もう少し！';
    else if (T.extV > 0.05) next = '出てきた';
    else if (slackT > 1.0) next = touch ? 'スティックで後ろへ下がる' : '後ろへ下がって引っ張る';
    else if (T.stage === 'late') next = '踏ん張っている…';
    // 言葉はすぐには切り替えない（読める間は残す）
    sayT -= dt;
    if (next !== say && (sayT <= 0 || next === '引きすぎ！ ゆるめて')) {
      say = next;
      sayT = 0.6;
      tugCue.querySelector('.say')!.textContent = say;
    }
  };
  /**
   * ゴカイの出来事：抜けた（砂煙・砂粒・泡・「ちゅぽん」・カニのよろめき。体が飛び出して縮み・くねるのは物理）・引き戻した・
   * 隠れた・掘り出された・潜った
   */
  const onWormEvents = () => {
    for (const { worm: w, e } of worms.drainEvents()) {
      if (e.kind === 'pop') {
        stir('creatureBurrow', e.x, e.y, e.z, 0.4 + e.power * 0.6);
        view.puff(e.x, e.y, e.z, e.power > 0.5);
        // 石の隙間：砂は少しだけ（根元の砂がこぼれる）。石にこすれた「カチッ」を重ねる
        view.tugFx('crumble', e.x, e.y, e.z, 4 + Math.round(e.power * 4), null);
        view.tugFx('bubble', e.x, e.y, e.z, 6 + Math.round(e.power * 8));
        audio.slurp(e.power);
        audio.click(true);
        // 張っていた力に応じて：ふつうは後ろへよろめく、目いっぱい張っていたら転ぶ
        if (e.power > 0.93) crab.tumble(e.dir[0], e.dir[1], (e.power - 0.93) * 8);
        else crab.stagger(e.dir[0], e.dir[1], e.power);
        camera.kick(e.dir[0] * 0.35 * e.power, 0.2, e.dir[1] * 0.35 * e.power);
        popAt = [e.x, e.y + 0.3, e.z];
        popT = 0.7;
        hitStop = 0.04 + 0.04 * e.power;
        popWord.classList.remove('show');
        popWord.classList.add('ring-only');
        void popWord.offsetWidth;
        popWord.classList.add('show');
        vibrate([20, 30, 45]);
        if (e.first) {
          banner.className = 'show first hidden buddy';
          banner.querySelector('.kicker')!.textContent = '見つけた！';
          banner.querySelector('.name')!.textContent = WORM_NAME;
          banner.querySelector('.desc')!.textContent = WORM_DESC;
          bannerT = 4.5;
        }
        saver.markImportant();
      } else if (e.kind === 'tug') {
        // 引き戻した：口から泡、カメラが口の方へ少し引かれる、「ぐっ」
        const m = w.mouth;
        view.tugFx('bubble', m[0], m[1], m[2], e.stage === 'early' ? 2 : 4);
        const dx = m[0] - crab.x, dz = m[2] - crab.z, l = Math.hypot(dx, dz) || 1;
        const k = e.stage === 'early' ? 0.1 : e.stage === 'mid' ? 0.18 : 0.25;
        camera.kick((dx / l) * k, -0.04, (dz / l) * k);
        audio.grunt(e.stage === 'early' ? 0.25 : e.stage === 'mid' ? 0.5 : 0.75);
        if (e.stage !== 'early') vibrate(14);
      } else if (e.kind === 'stage' && e.stage === 'late') {
        const m = w.mouth;
        view.tugFx('crumble', m[0], m[1], m[2], 6, null);
      } else if (e.kind === 'grab' && w.anchored) {
        const m = w.mouth;
        view.tugFx('bubble', m[0], m[1], m[2], 2);
      } else if (e.kind === 'hide') {
        // すばやく引っ込んだ：砂が少し跳ね、小さな泡
        view.tugFx('crumble', e.x, e.y, e.z, 2, null);
        view.tugFx('bubble', e.x, e.y, e.z, 2);
        if (Math.hypot(crab.x - e.x, crab.z - e.z) < 3) audio.bubble(undefined, 0.06);
      } else if (e.kind === 'dig') view.puff(e.x, e.y, e.z, false);
      else if (e.kind === 'buried') {
        view.tugFx('crumble', e.x, e.y, e.z, 4, null);
        saver.markDirty();
      }
    }
  };
  /** 淡水の小さな生き物の出来事：抜けた（スポッ）・剥がれた（ペリッ）・切れた・見つかった（石の下から逃げ出した） */
  const freshFirst = new Set<string>();
  // 底質の攪拌（AquaStir）：動きから出す（急な加速・着地・底のそばで暴れる・物を引きずる）。底砂が無い所・底から遠い所は描画側が出さない
  const stirSources = (dt: number) => {
    const M = stirMotion;
    M.begin();
    // カニ（操作している個体）：砂地を強く蹴る・急に走り出す（着地は CrabController の着地の出来事から）
    M.check(crab, crab.x, crab.y, crab.z, crab.vx, crab.vy, crab.vz, dt, { kind: 'crabKick', land: null, contact: crab.grounded, kickAccel: 16, thrashSpeed: 99 });
    // 操作していない個体・繁殖相手
    lineage.blockers().forEach((b, i) => M.checkPos('lin' + i, b.x, b.y - b.r / 1.6, b.z, dt, { kind: 'crabKick', land: 'crabLand', kickAccel: 16, thrashSpeed: 99, scale: 0.8 }));
    // ザリガニ：突進や地上の動き。水中の尾打ちは尾扇の位置から直接送る。
    const cf = enemy.cf;
    if (cf.present) M.checkPos(cf, cf.x, cf.y, cf.z, dt, { kind: 'creatureKick', thrash: 'creatureThrash', land: 'objectDrop', contact: !cf.swimming, kickAccel: 10, thrashSpeed: 1.8, scale: 1.2 });
    // エビ（逃げる）・小魚（底のそばで逃げる）
    for (const sh of life.shrimp) M.check(sh, sh.x, sh.y, sh.z, sh.vx, sh.vy, sh.vz, dt, { kind: 'creatureKick', thrash: 'creatureThrash', kickAccel: 14, thrashSpeed: 1.6, scale: 0.5 });
    for (const f of life.fish) if (!f.eat) M.check(f, f.x, f.y, f.z, f.vx, f.vy, f.vz, dt, { kind: 'creatureKick', thrash: 'creatureThrash', land: null, kickAccel: 22, thrashSpeed: 2.2, scale: 0.45 });
    // 挟める物・積み木：底へ落ちる・引きずる
    for (const pr of props.props) {
      if (!pr.awake || pr.fixed) continue;
      M.check(pr, pr.p[0], pr.p[1], pr.p[2], pr.v[0], pr.v[1], pr.v[2], dt, { kind: 'objectDrag', thrash: 'objectDrag', land: 'objectDrop', landSpeed: 0.35, contact: pr.contact, foot: pr.semi[1], kickAccel: 99, thrashSpeed: 0.3, scale: Math.min(2, Math.max(0.4, pr.rb / 0.15)) });
    }
  };

  const onFreshEvents = () => {
    for (const e of fresh.drainEvents()) {
      const [x, y, z] = e.at;
      // 巣から抜ける・砂にもぐる・顔を出す：底砂を少し乱す（AquaStir）
      if (e.kind === 'pop' || e.kind === 'burrow' || e.kind === 'reveal') stir('creatureBurrow', x, y, z, e.kind === 'pop' ? 0.6 : 0.3);
      const near = Math.hypot(crab.x - x, crab.z - z) < 4;
      if (e.kind === 'pop') {
        // トビケラが巣から抜けた（スポッ）：巣の口から砂粒が少し舞い、泡が出る。短く軽い音と、鋏の引いた向きへの小さな揺れ
        // （強さは開発用設定ボード「淡水の生き物」の演出・効果音の倍率）
        const fx = FRESH_TUNE.caddisFx, snd = FRESH_TUNE.caddisSnd;
        const ax = e.dir[0], az = e.dir[2];
        if (fx > 0) {
          view.tugFx('crumble', x, y, z, Math.round(4 * fx), [ax, az]);
          view.tugFx('kick', x, y, z, 1.2 * fx, [ax, az]);
          view.tugFx('bubble', x, y, z, Math.round(5 * fx));
          vibrate([8, 16, 22].map((v) => Math.round(v * Math.min(fx, 2))));
          camera.kick(ax * 0.08 * fx, 0.05 * fx, az * 0.08 * fx);
        }
        if (snd > 0) {
          audio.pop(0.3 * snd);
          audio.click(false);
        }
        saver.markDirty();
      } else if (e.kind === 'peel') {
        view.tugFx('bubble', x, y, z, 3);
        audio.pop(0.18);
        vibrate(14);
      } else if (e.kind === 'cut') {
        view.tugFx('bubble', x, y, z, 4);
        if (!audio.hit('cut')) audio.tear();
        vibrate(10);
        guideToast(e.capped ? 'プラナリアを切った（もう増えすぎ：切れ端は溶けて消える）' : 'プラナリアを切った！（切れた 2 匹はそれぞれ再生する）');
      } else if (e.kind === 'reveal') {
        if (near) {
          view.tugFx('crumble', x, y, z, 2, null);
          audio.bubble(undefined, 0.05);
        }
      } else if (e.kind === 'retract') {
        if (near) audio.click(false);
      } else if (e.kind === 'burrow') {
        if (near) audio.cue('bury', .2);
        view.tugFx('crumble', x, y, z, 3, null);
      }
      // 初めての出会い：名前（1 回だけ）
      const first = e.kind === 'pop' || e.kind === 'peel' || e.kind === 'reveal' ? e.c.kind : null;
      if (first && !freshFirst.has(first)) {
        freshFirst.add(first);
        guideToast(first === 'caddis' ? 'トビケラの幼虫を巣から引っこ抜いた！（空の巣が残る）' : first === 'snail' ? 'カワニナを剥がした！（持ち運べる）' : '石の下からカゲロウの幼虫が逃げ出した！');
      }
    }
  };
  const onBuddyEvents = () => {
    for (const e of buddy.drainEvents()) {
      if (e.kind === 'examined') {
        guideToast('何かの触角を挟んだ！ 後ろへ下がって引っ張ろう');
        saver.markImportant();
      } else if (e.kind === 'popped') {
        // 抜けた瞬間：抵抗が急に消え、「スポン！」の音と文字・衝撃の輪、砂煙・砂粒・泡の柱が舞い、カニは勢い余って後ろへ転ぶ。
        // ほんの一瞬（0.07 秒）時間を遅くして手応えを強める。カメラの揺れは小さめ（カニ・生き物を見失わない）
        view.puff(e.x, e.y, e.z, true);
        stir('creatureBurrow', e.x, e.y, e.z, 0.6 + e.power * 0.7, { radius: 0.4 });
        view.tugFx('crumble', e.x, e.y, e.z, 18, null);
        view.tugFx('bubble', e.x, e.y, e.z, 12);
        crab.tumble(e.dir[0], e.dir[1], e.power);
        camera.kick(e.dir[0] * 0.9 * e.power, 0.5, e.dir[1] * 0.9 * e.power);
        audio.pop(e.power);
        popAt = [e.x, e.y + 0.35, e.z];
        popT = 0.9;
        hitStop = 0.07;
        popWord.classList.remove('show', 'ring-only');
        void popWord.offsetWidth; // 文字の動きを最初から
        popWord.classList.add('show');
        vibrate([30, 40, 60]);
      } else if (e.kind === 'land') {
        view.puff(e.x, e.y, e.z, false);
        if (!audio.hit('bounce', .3)) audio.bubble(undefined, 0.18);
      }
      else if (e.kind === 'joined') {
        banner.className = 'show first hidden buddy';
        banner.querySelector('.kicker')!.textContent = '仲間になった！';
        banner.querySelector('.name')!.textContent = BUDDY_NAME;
        // （呼び方の説明は案内を出す設定のときだけ。ふだんは仲間の名前と一言）
        banner.querySelector('.desc')!.textContent = uiPrefs.prefs.guides ? `${BUDDY_DESC}。${touch ? '右上のボタン' : 'Q キー・右上のボタン'}で呼ぶと、ついてくる` : BUDDY_DESC;
        bannerT = 5.5;
        showBuddyBtn();
        saver.markImportant();
      } else if (e.kind === 'mode') saver.markImportant();
      else if (e.kind === 'warp') {
        view.puff(e.from[0], e.from[1], e.from[2], false);
        view.puff(e.to[0], e.to[1], e.to[2], false);
      } else if (e.kind === 'tug') {
        const t = e.e;
        const [bx, by, bz] = buddy.burrow;
        if (t.kind === 'tug') {
          // 引き戻した：穴の口から泡、カメラが穴の方へ少し引かれる
          view.tugFx('bubble', bx, by, bz, t.stage === 'early' ? 2 : 5);
          const dx = bx - crab.x, dz = bz - crab.z, l = Math.hypot(dx, dz) || 1;
          const k = t.stage === 'early' ? 0.12 : t.stage === 'mid' ? 0.22 : 0.3;
          camera.kick((dx / l) * k, -0.05, (dz / l) * k);
          // 引き戻されたときの「ぐっ」（踏ん張る音）と泡
          if (!audio.hit('resist', t.stage === 'early' ? .22 : t.stage === 'mid' ? .36 : .5)) {
            audio.grunt(t.stage === 'early' ? 0.3 : t.stage === 'mid' ? 0.6 : 0.9);
            audio.bubble();
          }
          if (t.stage !== 'early') vibrate(18);
        } else if (t.kind === 'stage' && t.stage === 'late') view.tugFx('crumble', bx, by, bz, 8, null);
        else if (t.kind === 'grab') view.tugFx('bubble', bx, by, bz, 3);
      }
    }
  };

  // 自動保存の印：掘った（かき出しの回数）・初めての場所・動いた
  let lastCarves = world.dig.stats.carves + world.dig.stats.fills;
  let lastPos = { x: crab.x, y: crab.y, z: crab.z };

  // ---------------- ループ ----------------
  // 自動検証用：freeze = true でゲームの更新を止める。step(n, dt) は通常のループと同じ処理を n 回まわす
  // （ブラウザのタブが裏にあって requestAnimationFrame が間引かれていても、実際の入力の状態で時間を進められる）
  // dig = true で掘るボタンを押したことにする。digAim = { x, y } で照準を決める（null = 実際の入力。自動検証用）
  // hold = true で「挟む」を押したことにする（自動検証用。巣穴の触角も挟める）
  // holdL = true で左の鋏（ゲームパッドの左トリガー）を押したことにする（自動検証用）
  // focusCtl = 集中モードの左右の鋏の入力（null = 実際の入力。自動検証用。値は実際の入力に足す）
  const debug: { freeze: boolean; fps: number; dig: boolean; hold: boolean; holdL: boolean; digAim: { x: number; y: number } | null; focusCtl: { R: Partial<ClawCtl>; L: Partial<ClawCtl> } | null; step: (n: number, dt?: number) => void; moveYaw: number | null } = { freeze: false, fps: 0, dig: false, hold: false, holdL: false, digAim: null, focusCtl: null, step: () => {}, moveYaw: null };
  /**
   * 集中モードの左右の鋏の入力：ゲームパッド（左右のスティック・トリガー・バンパー + スティック = 高さとひねり）・
   * PC（WASD + Q / E 高さ + Z / X ひねり + 左 Shift 閉じる = 左、マウス + 左クリック閉じる + 右ドラッグ 高さ・ひねり = 右）・
   * スマホ（左右のスティック・高さのつまみ・開閉のボタン）をまとめる。開閉はいちばん強く押している物
   */
  const focusCtls = (focusDt = 1 / 60): { R: ClawCtl; L: ClawCtl } => {
    const R = emptyCtl(), L = emptyCtl();
    const P = pad.pf;
    if (pad.connected) {
      for (const [C, s, lf, t] of [[L, P.l, P.liftL, P.lt], [R, P.r, P.liftR, P.rt]] as const) {
        C.lift += lf.y;
        C.roll += lf.x;
        C.mx += s.x;
        C.my += s.y;
        C.close = Math.max(C.close, t);
      }
    }
    // 把持ロック：押していなくても閉じたまま
    if (pad.lockL) L.close = 1;
    if (pad.lockR) R.close = 1;
    const k = (c: string) => (input.isDown(c) ? 1 : 0);
    L.mx += k('KeyD') - k('KeyA');
    L.my += k('KeyW') - k('KeyS');
    L.lift += k('KeyE') - k('KeyQ');
    L.roll += k('KeyX') - k('KeyZ');
    if (input.isDown('ShiftLeft')) L.close = 1;
    if (input.focusMouse) {
      if (input.mouseR) {
        R.liftD += input.mouseRDY;
        R.roll += clamp(input.mouseRDX * 0.08, -1, 1);
      } else {
        R.dx += input.mouseDX;
        R.dy += input.mouseDY;
      }
      if (input.mouseL) R.close = 1;
    }
    // 方向キー：右の鋏（マウスの代わり）・Enter 右を閉じる
    R.mx += k('ArrowRight') - k('ArrowLeft');
    R.my += k('ArrowUp') - k('ArrowDown');
    R.lift += k('PageUp') - k('PageDown');
    if (input.isDown('Enter')) R.close = 1;
    const T = focusTouch;
    if (T) {
      L.mx += T.stick.L.x; L.my += T.stick.L.y; L.lift += T.lift.L; L.close = Math.max(L.close, T.close.L);
      R.mx += T.stick.R.x; R.my += T.stick.R.y; R.lift += T.lift.R; R.close = Math.max(R.close, T.close.R);
      // 4 本指の試作：2 本の指の中点の動き（マウスと同じ 1 px の動き）
      const fl = T.drain('L', focusDt), fr = T.drain('R', focusDt);
      L.dx += fl.x; L.dy += fl.y;
      R.dx += fr.x; R.dy += fr.y;
      // （指の中点を置いた所から大きく離した分 = スティック：ハサミ主導の移動）
      L.mx += T.zoneStick.L.x; L.my += T.zoneStick.L.y;
      R.mx += T.zoneStick.R.x; R.my += T.zoneStick.R.y;
    }
    const D = debug.focusCtl;
    if (D) {
      for (const [C, d] of [[R, D.R], [L, D.L]] as const) {
        for (const key of ['mx', 'my', 'dx', 'dy', 'lift', 'liftD', 'roll'] as const) C[key] += d[key] ?? 0;
        if (d.close !== undefined) C.close = Math.max(C.close, d.close);
      }
    }
    for (const C of [R, L]) {
      const l = Math.hypot(C.mx, C.my);
      if (l > 1) {
        C.mx /= l;
        C.my /= l;
      }
      C.lift = clamp(C.lift, -1, 1);
      C.roll = clamp(C.roll, -1, 1);
    }
    return { R, L };
  };
  /** 離した・滑った数（集中モードのスマホの切り替え式ボタンを開く）・積み木の位置の指紋（動いて止まったら保存） */
  const slipSeen = { R: 0, L: 0 };
  /** 集中モード：体が寄る先が積み木で塞がった後、塞がったままにする残り時間（FOCUS_TUNE.blockHold） */
  let shuffleBlockT = 0;
  /** 集中モード：画面の左右のドラッグで、まだカニの向きへ渡していない分（rad） */
  let focusYawPend = 0;
  let blockSig = blocks.reduce((s, b) => s + b.p[0] * 3.1 + b.p[1] * 7.3 + b.p[2] * 1.7 + b.q[0] + b.q[1] * 2 + b.q[3] * 5, 0);
  /**
   * 鋏の印：通常モードは、いま押すと挟む所（右は常に。左は右と違う物のときか左を使っている間）。
   * 集中モードは鋏の先・下の面の影と高さの線・いま閉じると挟む所・挟んでいる所
   */
  const drawMarks = () => {
    const fw = focus.w;
    const hintR = grab.hintAt && !grab.held ? grab.hintAt : null;
    const lActive = grabHeldLNow || grabL.state !== 'idle' || fw > 0.5;
    const hintL = grabL.hintAt && !grabL.held && (lActive || grabL.hint !== grab.hint) ? grabL.hintAt : null;
    marks.draw((x, y, z) => view.project(x, y, z), fw, {
      R: { tip: rig.pinch, floor: fw > 0.5 ? focus.R.floor : null, hint: hintR, hold: fw > 0.5 ? grab.gripAt() : null, busy: grab.state === 'holding' },
      L: { tip: rig.pinchL, floor: fw > 0.5 ? focus.L.floor : null, hint: hintL, hold: fw > 0.5 ? grabL.gripAt() : null, busy: grabL.state === 'holding' },
    });
  };
  // ---------------- 性能の計測・開発用設定ボード・画質 ----------------
  if (!IS_APP && (!noSave || (hostMode && (encounter || FIELD_TRIAL === 'machines' || FIELD_TRIAL === 'workshop')))) {
    room = installRoom(menu, async (seat, resume, visitor) => {
      if (visitor && (visitor.owner===lineage.heritage.owner || visitor.world===lineage.heritage.world ||
        members.some(p=>p.visitor?.world===visitor.world && p.visitor.individual===visitor.individual)))
        throw Error('同じ世界の個体、または参加中の個体です。');
      const body:Body = isTravel(seat) ? visitor?.species ?? 'adult' : seat;
      const model = (!['adult','young','large'].includes(body)) ? await (await import('./crabLab/Playable')).playable(new URLSearchParams({ play: body })) : null;
      return () => {
        const saved = visitor ? undefined : residents.get(body);
        const last = visitor && worldLife.visitors.find(v=>v.world===visitor.world && v.owner===visitor.owner &&
          v.individual===visitor.individual)?.last;
        const partner = new Partner({
          world, view, props, life, fresh, members, host: crab, hands: [grab, grabL], mergeTow, machines,
          fixtures: [...equip.grabbables, ...air.grabbables, ...lighting.rockers.values(), ...lighting.remotes.values()],
          greet:c=>friends.greetVisitor(c),
          moved: () => saver.markMoved(), changed: () => saver.markDirty(),
          meal: (hand, prey) => eatTarget(hand, prey, null),
        }, seat, model, firstRod, visitor ? 0 : visitorSand + (saved?.sand ?? 0), saved, resume, visitor, last);
        enemy.join(partner.hands,partner.crab,partner);
        if (!visitor) residents.delete(body);
        if (!visitor) visitorSand = 0;
        return partner;
      };
    }, guest => {
      world.dig.measureStep(Infinity);
      tanks.finishMeasures();
      if (guest.visitor) {
        rememberVisitor(worldLife,guest);
        visitorSand += Math.max(0,guest.crab.sandHeld);
      } else if (!isTravel(guest.body)) residents.set(guest.body, guest.snapshot());
      enemy.leave(guest.hands);
      guest.dispose();
      saver.markImportant();
    }, toast, { members, crab, camera, world, visits, release:releaseForPanel });
  }
  const perf = new PerfMonitor(view.renderer.getContext());
  view.renderer.info.autoReset = false;
  const drawStats = { calls: 0, tris: 0, points: 0 };
  /**
   * 自動の画質（RUNTIME.autoQuality。2026-12-05 に段を見直し）：フレームの間隔が目標（RUNTIME.autoTarget。0 = 描画の上限）の 1.3 倍より
   * 長い状態が 3 秒続いたら 1 段下げる。見た目の変化が目立ちにくい順：① 遠くの詳細度を早めに粗く ② 水草・葉の円盤 75% と遠くの間引きを強く
   * ③ 水中の効果を標準へ・泡 60% ④ 画面の解像度 1.5 倍 ⑤ 1 倍 ⑥ 30 FPS。下げるのは RUNTIME.autoMax 段まで（使う人が決める下限）。
   * 下げた後 12 秒（下げ直すたびに長く）軽い状態が続いたら 1 段戻して試す。上げるのは使う人の設定（段 0）まで。
   * カニの操作・物理の結果は変えない（描画だけ）。発熱を防ぐ保証ではない（省電力の段階・描画の上限は使う人が選ぶ）
   */
  const autoQ = { level: 0, badT: 0, upT: 0, backoff: 0, changes: 0 };
  /** 直前のフレームの更新の細かさの数（1 刻みあたり。毎刻み・間引く・休む） */
  const simLast = [0, 0, 0];
  const AUTO_STEPS = ['遠くの詳細度', '円盤の量・間引き', '水中の効果・泡', '解像度 1.5 倍', '解像度 1 倍', '30 FPS'];
  /** いま自動で下げている項目 */
  const autoItems = () => AUTO_STEPS.slice(0, RUNTIME.autoQuality ? autoQ.level : 0);
  const effectiveFpsCap = () => (RUNTIME.autoQuality && autoQ.level >= 6 ? (RUNTIME.fpsCap === 0 ? 30 : Math.min(RUNTIME.fpsCap, 30)) : RUNTIME.fpsCap);
  const applyRender = () => {
    const L = RUNTIME.autoQuality ? autoQ.level : 0;
    settings.pixelScale = RUNTIME.pixelScale;
    SCALE.bias = RUNTIME.lodBias * (L >= 2 ? 2.2 : L >= 1 ? 1.6 : 1);
    view.surfelDensity = RUNTIME.surfelDensity * (L >= 2 ? 0.75 : 1);
    view.fx = L >= 3 ? Math.min(RUNTIME.fx, 1) : RUNTIME.fx;
    view.particles = RUNTIME.particles * (L >= 3 ? 0.6 : 1);
    view.dprCap = L >= 5 ? Math.min(RUNTIME.dprCap, 1) : L >= 4 ? Math.min(RUNTIME.dprCap, 1.5) : RUNTIME.dprCap;
    view.pipeline.lowPost = RUNTIME.postLow;
    resize();
  };
  /** 自動の調整を戻す（使う人の設定どおりの画質へ） */
  const resetAutoQ = () => {
    autoQ.level = autoQ.badT = autoQ.upT = autoQ.backoff = 0;
    applyRender();
  };
  const autoQuality = (dtRaw: number) => {
    if (!RUNTIME.autoQuality || debug.freeze || (COMPARE.lockQuality && (COMPARE.split || COMPARE.method !== 5 || AquaStirMod.STIR_TUNE.method !== 1 || view.siltFx.replaying))) {
      if (autoQ.level) {
        autoQ.level = 0;
        applyRender();
      }
      return;
    }
    const cap = RUNTIME.autoTarget || effectiveFpsCap() || 60;
    const frameAvg = perf.frameAverage(1, 10);
    if (frameAvg === null) return;
    const budget = 1000 / cap;
    autoQ.badT = frameAvg > budget * 1.3 ? autoQ.badT + dtRaw : 0;
    if (autoQ.level > RUNTIME.autoMax) {
      autoQ.level = RUNTIME.autoMax;
      applyRender();
    }
    if (autoQ.badT > 3 && autoQ.level < Math.min(AUTO_STEPS.length, RUNTIME.autoMax)) {
      autoQ.level++;
      autoQ.badT = 0;
      autoQ.upT = 0;
      autoQ.changes++;
      applyRender();
      diag(`autoQuality down ${autoQ.level} frame=${frameAvg.toFixed(2)}ms`);
    } else if (autoQ.level > 0) {
      autoQ.upT += dtRaw;
      if (autoQ.upT > 12 * (1 + autoQ.backoff)) {
        autoQ.level--;
        autoQ.upT = 0;
        autoQ.backoff = Math.min(6, autoQ.backoff + 1);
        autoQ.changes++;
        applyRender();
      }
    }
  };
  RUNTIME.pixelScale = settings.pixelScale;
  const applyPebbles = (d: number) => decor.setDensity(d, (k) => view.digFx.hiddenPebble[k] === 1);
  registerAquaTunables(dev, {
    camera,
    onRender: applyRender,
    onPebbles: applyPebbles,
    onMass: () => {
      for (const pr of props.props) pr.rescaleMass();
    },
    onWorm: () => worms.setFeel(worms.feel),
    pref: (k, v) => {
      if (v !== undefined && uiPrefs.prefs[k] !== v) uiPrefs.set({ [k]: v });
      return uiPrefs.prefs[k];
    },
  });
  if (soundTrial) (await import('./audio/trial')).mountSoundTrial(audioMenu, audio, params);
  // 見た目（ピクセル・後処理・ライティング・水中）の調整
  registerLookTunables(dev, settings);
  registerCompare(dev);
  // デバッグ表示（当たり判定・鋏の範囲・掘る範囲・IK・カニの状態・生き物の警戒）の入 / 切
  registerDebugViews(dev);
  // 生き物の管理（水槽の環境・再出現）と淡水の小さな生き物の調整。環境に合わない種類は通常の出現から外す
  /** テストで出したスナモグリ（開発用設定ボード）：環境に関係なく出す */
  let buddyTestOn = false;
  const applyEnv = () => {
    buddy.absent = !population.allows('sunamogri') && !buddyTestOn;
    worms.setPresent(population.allows('gokai'));
    for (const G of [grab, grabL]) {
      const c = G.holdingCreature;
      const prey = c === lifeGrabR ? lifeGrabR.held : c === lifeGrabL ? lifeGrabL.held : null;
      if (c instanceof FrogGrip && !frogs.active(c.animal)) G.release();
      if (c instanceof NewtGrip && !newts.active(c.animal)) G.release();
      if (c instanceof TenagaGrip && !tenagas.active(c.animal)) G.release();
      if (prey && !prey.c.debug && !(prey.kind === 'fish' ? life.fishActive(prey.c) : life.shrimpOn)) G.release();
      if ((c === buddy.tug && buddy.absent) || worms.worms.some((w) => w === c && w.absent)) G.release();
    }
    showBuddyBtn();
  };
  const lifeInfo = (kind: 'fish' | 'shrimp') => life.status(kind, view.lifeDrawCount(kind));
  const lifeText = (kind: 'fish' | 'shrimp') => {
    const s = lifeInfo(kind);
    return `${s.enabled ? '生息可' : '環境で無効'}・登録 ${s.registered}・生存 ${s.alive}・食べかけ ${s.partial}・描画 ${s.drawn}・捕獲 ${s.caught}・再出現待ち ${s.waiting}（距離待ち ${s.distanceWait}）・異常値 ${s.invalid}・水槽外 ${s.outside}・地形内 ${s.buried}`;
  };
  registerFreshTunables(dev, applyEnv, population);
  dev.bind(STROKE_TUNE, 'frogStroke', {
    kick: { label: 'カエル：蹴り出しの強さ', cat: '淡水の生き物', min: .35, max: 2, unit: '倍' },
    interval: { label: 'カエル：蹴りの間隔', cat: '淡水の生き物', min: .5, max: 2.8, unit: '秒' },
    glide: { label: 'カエル：滑走の減速時間', cat: '淡水の生き物', min: .18, max: 1.3, unit: '秒' },
    floatPose: { label: 'カエル：浮遊時の脚の脱力と顔の角度', cat: '淡水の生き物', min: .45, max: 1.4, unit: '倍' },
    bob: { label: 'カエル：浮遊時の揺れ', cat: '淡水の生き物', min: 0, max: 1.6, unit: '倍' },
    ripples: { label: 'カエル：波紋と航跡の強さ', cat: '淡水の生き物', min: 0, max: 2, unit: '倍' },
  });
  dev.bind(FROG_TUNE, 'frog', {
    jump: { label: 'カエル：跳躍力', cat: '淡水の生き物', min: .4, max: 1.6, unit: '倍' },
    swimSpeed: { label: 'カエル：遊泳速度', cat: '淡水の生き物', min: .15, max: 1.5, unit: 'm/秒' },
    rest: { label: 'カエル：休息時間', cat: '淡水の生き物', min: 1, max: 20, unit: '秒' },
    airTime: { label: 'カエル：呼吸間隔', cat: '淡水の生き物', min: 5, max: 90, unit: '秒' },
    voice: { label: 'カエル：鳴き声の音量', cat: '淡水の生き物', min: 0, max: 1 },
    struggle: { label: 'カエル：把持時の抵抗', cat: '淡水の生き物', min: 0, max: 3, unit: '倍' },
  });
  dev.bind(NEWT_TUNE, 'newt', {
    walkSpeed: { label: 'イモリ：歩行速度', cat: '淡水の生き物', min: .05, max: .5, unit: 'm/秒' },
    swimSpeed: { label: 'イモリ：遊泳速度', cat: '淡水の生き物', min: .15, max: 1, unit: 'm/秒' },
    airTime: { label: 'イモリ：呼吸の間隔', cat: '淡水の生き物', min: 5, max: 120, unit: '秒' },
    struggle: { label: 'イモリ：掴んだ時の抵抗', cat: '淡水の生き物', min: 0, max: 3, unit: '倍' },
  });
  dev.bind(TENAGA_TUNE, 'tenaga', {
    walk: { label: 'テナガエビ：歩く速さ', cat: '淡水の生き物', min: .1, max: .8, unit: 'm/秒' },
    forage: { label: 'テナガエビ：探餌の速さ', cat: '淡水の生き物', min: .05, max: .5, unit: 'm/秒' },
    notice: { label: 'テナガエビ：カニに気づく距離', cat: '淡水の生き物', min: .5, max: 3, unit: '体長' },
    reach: { label: 'テナガエビ：鋏の届く距離', cat: '淡水の生き物', min: .4, max: 1.6, unit: '体長' },
    strikeCool: { label: 'テナガエビ：突きの間隔', cat: '淡水の生き物', min: 1, max: 15, unit: '秒' },
    pull: { label: 'テナガエビ：突きでカニを引く強さ', cat: '淡水の生き物', min: 0, max: 1 },
    startle: { label: 'テナガエビ：跳ねて逃げるカニの速さ', cat: '淡水の生き物', min: 1, max: 6, unit: 'm/秒' },
    flip: { label: 'テナガエビ：尾で跳ねる速さ', cat: '淡水の生き物', min: 1, max: 10, unit: '体長/秒' },
    struggle: { label: 'テナガエビ：挟まれた時の抵抗', cat: '淡水の生き物', min: 0, max: 3, unit: '倍' },
  });
  dev.bind(HERMIT_TUNE, 'hermit', {
    walk: { label: 'ヤドカリ：歩く速さ（ちょうど良い殻）', cat: '汽水・海水の生き物', min: .05, max: .8, unit: 'm/秒' },
    notice: { label: 'ヤドカリ：カニに驚く距離', cat: '汽水・海水の生き物', min: 1, max: 15, unit: '甲長' },
    startle: { label: 'ヤドカリ：驚くカニの速さ', cat: '汽水・海水の生き物', min: .3, max: 5, unit: 'm/秒' },
    hide: { label: 'ヤドカリ：引っ込んでいる時間', cat: '汽水・海水の生き物', min: 1, max: 20, unit: '秒' },
    search: { label: 'ヤドカリ：空の殻に気づく距離', cat: '汽水・海水の生き物', min: 3, max: 40, unit: '甲長' },
    inspect: { label: 'ヤドカリ：殻を調べる時間', cat: '汽水・海水の生き物', min: .5, max: 8, unit: '秒' },
    swap: { label: 'ヤドカリ：住み替えの速さ（腹が出ている時間）', cat: '汽水・海水の生き物', min: .2, max: 3, unit: '秒' },
    misjudge: { label: 'ヤドカリ：殻の見積もりの外れ', cat: '汽水・海水の生き物', min: 0, max: .4 },
    margin: { label: 'ヤドカリ：住み替える良さの差', cat: '汽水・海水の生き物', min: 0, max: .5 },
  });
  // 小魚の枠の別種（タカハヤなど）の大きさを変えたら、挟んでいるその種を離す
  const heldFishKind = (g: LifeGrab) => (g.held?.kind === 'fish' ? life.fishKind(g.held.c) : undefined);
  registerCreatureSizes(dev, (species) => {
    for (const G of [grab, grabL]) {
      const c = G.creature;
      const freshHeld = c === freshGrabR ? freshGrabR.held : c === freshGrabL ? freshGrabL.held : null;
      if ((species === 'sunamogri' && c === buddy.tug) || (species === 'gokai' && worms.worms.some((w) => c === w || c === w.grip2)) ||
        freshHeld?.kind === species || (species === 'frog' && c instanceof FrogGrip) || (species === 'newt' && c instanceof NewtGrip) || (species === 'tenaga' && c instanceof TenagaGrip) ||
        (G === grab ? lifeGrabR.held?.kind : lifeGrabL.held?.kind) === species || heldFishKind(G === grab ? lifeGrabR : lifeGrabL) === species) G.release();
    }
    if (species === 'sunamogri') buddy.resize();
    if (species === 'gokai') {
      worms.setFeel(worms.feel);
      for (const w of worms.worms) w.resize(CREATURE_SIZE.gokai);
    }
    if (species === 'caddis') fresh.resizeCases();
    if (species === 'loach' || species === 'catfish') bottomLife.resize(species);
    if (species === 'frog') frogs.resize();
    if (species === 'newt') newts.resize();
    if (species === 'tenaga') tenagas.resize();
    if (species === 'hermit') hermits.resize();
  });
  applyEnv();
  // 外敵（ザリガニの体・行動・捕獲と脱出）と部位欠損の調整（形を変えたら次のフレームでメッシュを作り直す：CrayView.sync）
  registerCrayTunables(dev, () => enemy.resizeCray(), () => enemy.cf.limbs.applyMul());
  // 繁殖・個体（AquaLineage・AquaGrowth.JUV_TUNE）：幼体の大きさを変えたら、操作中の幼体の形を作り直す
  const BC = '繁殖・個体';
  const juvApply = () => {
    growth.applyMul();
    setGrowthScale(growth.size);
  };
  dev.bind(BREED_TUNE, 'breed', {
    minMolts: { label: '繁殖できる脱皮の回数（成体）', cat: BC, min: 0, max: 5, step: 1, kind: 'int' },
    range: { label: '相手との距離（体の縁どうし）', cat: BC, min: 0.1, max: 3, step: 0.05, unit: 'm' },
    nutrition: { label: '前の繁殖から得る栄養', cat: BC, min: 0, max: 200, step: 1, desc: '減らさない（経験値の方式のまま）' },
    interval: { label: '繁殖の間隔', cat: BC, min: 0, max: 900, step: 5, unit: '秒' },
    hatch: { label: '孵化までの時間', cat: BC, min: 1, max: 600, step: 1, unit: '秒' },
    cap: { label: '操作できる個体の数の上限', cat: BC, min: 1, max: 8, step: 1, kind: 'int', desc: '上限では繁殖できない（自動で消さない）' },
    childSoft: { label: '生まれた子の殻の柔らかさ', cat: BC, min: 0, max: 1, step: 0.05 },
  });
  dev.bind(JUV_TUNE, 'juv', {
    size0: { label: '幼体の生まれたときの大きさ', cat: BC, min: 0.25, max: 1, step: 0.01, unit: '倍', desc: '初期のカニに対する倍率。標準の甲幅は約 11 mm 相当', apply: juvApply },
    stages: { label: '幼体の脱皮の回数', cat: BC, min: 1, max: 6, step: 1, kind: 'int', apply: juvApply },
    need: { label: '幼体の脱皮 1 回の栄養（使う）', cat: BC, min: 0, max: 100, step: 1 },
    speedPow: { label: '幼体の速さの指数（体の大きさ^）', cat: BC, min: 0, max: 1.5, step: 0.05, apply: juvApply },
    gripPow: { label: '幼体の握る力の指数', cat: BC, min: 0, max: 3, step: 0.1, apply: juvApply },
    digPow: { label: '幼体の掘る距離の指数', cat: BC, min: 0, max: 2, step: 0.1, apply: juvApply },
    holePow: { label: '幼体の掘る穴の大きさの指数', cat: BC, min: 0, max: 2, step: 0.1 },
    sandPow: { label: '幼体の砂の所持上限の指数', cat: BC, min: 0, max: 3, step: 0.1, apply: juvApply },
    camPow: { label: '幼体のカメラの距離の指数', cat: BC, min: 0, max: 1.5, step: 0.05, apply: juvApply },
    graze: { label: '幼体が立ち止まってついばむ栄養', cat: BC, min: 0, max: 2, step: 0.01, unit: '/秒' },
  });
  dev.bind(FRIEND_TUNE, 'friends', {
    greet:{label:'あいさつの距離',cat:BC,min:.7,max:3,step:.1},
    work:{label:'手伝いを頼める距離',cat:BC,min:1,max:4,step:.1},
    search:{label:'探し物の範囲',cat:BC,min:1,max:6,step:.1},
    warning:{label:'見張りが気付く距離',cat:BC,min:2,max:8,step:.1},
  });
  dev.bind(NPC_TUNE, 'npc', {
    wander: { label: '操作していない個体の散歩の範囲', cat: BC, min: 0.2, max: 6, step: 0.1, unit: 'm' },
    pace: { label: '散歩の速さ（歩く速さに対する割合）', cat: BC, min: 0.1, max: 1, step: 0.05 },
    rest: { label: '休息の割合', cat: BC, min: 0, max: 1, step: 0.05, desc: '休息中は動かさない（負荷）' },
    shyR: { label: '速く近づくプレイヤーから離れる距離', cat: BC, min: 0, max: 3, step: 0.1, unit: 'm' },
    foeR: { label: '外敵から離れる距離', cat: BC, min: 0, max: 8, step: 0.1, unit: 'm' },
    lodNear: { label: '間引き（2 フレームに 1 回）の距離', cat: BC, min: 1, max: 30, step: 0.5, unit: 'm' },
    lodFar: { label: '間引き（4 フレームに 1 回）の距離', cat: BC, min: 1, max: 60, step: 0.5, unit: 'm' },
  });
  const GC = '繁殖・遺伝';
  dev.bind(GENE_TUNE, 'gene', {
    parentShare: { label: '継承係数：両親の素質', cat: GC, min: 0, max: 1, step: 0.01, desc: '子の素質（0〜1 の尺度）に入る両親の素質の割合。設計書の暫定値 0.80' },
    trainedShare: { label: '継承係数：親が鍛えた実績', cat: GC, min: 0, max: 0.5, step: 0.01, desc: '両親の獲得値を限界で割った割合（0〜1）の平均。暫定値 0.12' },
    speciesShare: { label: '継承係数：種の平均', cat: GC, min: 0, max: 0.5, step: 0.01, desc: '種の平均（0.5）へ戻す割合。暫定値 0.08' },
    weightLo: { label: '両親の比重の下限', cat: GC, min: 0, max: 0.5, step: 0.01, desc: '形質ごとに w × 片親 + (1 − w) × もう片親' },
    weightHi: { label: '両親の比重の上限', cat: GC, min: 0.5, max: 1, step: 0.01 },
    shapeNoise: { label: '生まれつきの形の個体差', cat: GC, min: 0, max: 0.08, step: 0.005, unit: '倍' },
    chosen: { label: '遺伝率：選んだ特徴', cat: GC, min: 0, max: 1, step: 0.05 },
    oneParent: { label: '遺伝率：片親だけの特徴', cat: GC, min: 0, max: 1, step: 0.05 },
    bothParents: { label: '遺伝率：両親が持つ特徴', cat: GC, min: 0, max: 1, step: 0.05 },
    slots: { label: '特殊能力の枠', cat: GC, min: 0, max: 4, step: 1, kind: 'int' },
    mutation: { label: '突然変異率（体色・模様・形・素質）', cat: GC, min: 0, max: 1, step: 0.01, desc: '孵化 1 匹あたり。暫定値 0.05' },
    rareMutation: { label: '突然変異率（新しい特殊能力）', cat: GC, min: 0, max: 1, step: 0.005, desc: '孵化 1 匹あたり。暫定値 0.005' },
    aptitudeStep: { label: '突然変異の素質の変化', cat: GC, min: 0, max: 0.5, step: 0.01, desc: '0〜1 の尺度' },
    shapeStep: { label: '突然変異の形の変化', cat: GC, min: 0, max: 0.2, step: 0.01, unit: '倍' },
    colorBlend: { label: '体色の混ざり', cat: GC, min: 0, max: 0.5, step: 0.05 },
  });
  dev.bind(KIND_TUNE, 'kind', {
    sandTint: { label: '砂固化型の体色の強さ', cat: BC, min: 0, max: 1, step: 0.05 },
    mateTint: { label: '繁殖相手の体色の強さ', cat: BC, min: 0, max: 1, step: 0.05 },
  });
  dev.bind(PAL_TUNE, 'pal', {
    k: { label: '個体の体色（甲羅・ハサミ・歩脚）の強さ', cat: BC, min: 0, max: 1, step: 0.05, desc: '新しい個体・その子の体色。最初のカニは元の色' },
    pick: { label: '次の新しい個体の体色の組', cat: BC, min: -1, max: PALETTES.length - 1, step: 1, kind: 'int', desc: `-1 = まだ使っていない組から自動。${PALETTES.map((pl, i) => `${i} ${pl.name}`).join('・')}` },
  });
  dev.bind(DEATH_TUNE, 'death', {
    show: { label: '死亡の演出の時間', cat: BC, min: 0.2, max: 10, step: 0.1, unit: '秒', desc: '遺体を見せてから次の個体へ移るまで' },
    corpseMax: { label: '残す遺体の数', cat: BC, min: 0, max: 10, step: 1, kind: 'int', desc: '越えたら挟んでいない古い遺体から消す' },
    corpseLife: { label: '遺体が消えるまで', cat: BC, min: 10, max: 3600, step: 10, unit: '秒' },
    corpseEat: { label: 'ザリガニが遺体を食べ終えるまで', cat: BC, min: 1, max: 300, step: 1, unit: '秒' },
    mealR: { label: 'ザリガニが食べに行く遺体の範囲（住処から）', cat: BC, min: 0, max: 20, step: 0.5, unit: 'm' },
    tintK: { label: '遺体の色をくすませる強さ', cat: BC, min: 0, max: 1, step: 0.05 },
  });
  const LC = '部位欠損と再生';
  dev.bind(LIMB_TUNE, 'limb', {
    breakForce: { label: '部位が傷み始める力', cat: LC, min: 1, max: 60, step: 0.5, unit: 'N', desc: 'ザリガニに挟まれて引かれる力がこれを越えると傷みが溜まり、取れる（ソフトシェルの間は下の倍率）' },
    breakTime: { label: '取れるまでの時間（越えた量が同じとき）', cat: LC, min: 0.1, max: 10, step: 0.1, unit: '秒' },
    softMul: { label: 'ソフトシェルの傷み始める力の倍率', cat: LC, min: 0.1, max: 1, step: 0.05, unit: '倍' },
    heal: { label: '力が抜けている間に傷みが戻る速さ', cat: LC, min: 0, max: 2, step: 0.05, unit: '/秒' },
    legSpeed: { label: '歩脚 1 本ごとの速さの低下', cat: LC, min: 0, max: 0.2, step: 0.01, apply: () => limbs.applyMul() },
    sideSpeed: { label: '片側が 2 本以下のときの追加の低下', cat: LC, min: 0, max: 0.4, step: 0.01, apply: () => limbs.applyMul() },
    minSpeed: { label: '速さの下限', cat: LC, min: 0.1, max: 1, step: 0.05, apply: () => limbs.applyMul() },
    legStep: { label: '歩脚 1 本ごとの段を越える高さの低下', cat: LC, min: 0, max: 0.2, step: 0.01, apply: () => limbs.applyMul() },
    climbSide: { label: '壁に張り付くのに要る片側の脚の数', cat: LC, min: 0, max: 4, step: 1, kind: 'int', apply: () => limbs.applyMul() },
    climbPerLeg: { label: '歩脚 1 本ごとの登る速さの低下', cat: LC, min: 0, max: 0.3, step: 0.01, apply: () => limbs.applyMul() },
    tilt: { label: '左右の脚の差 1 本あたりの傾き', cat: LC, min: 0, max: 0.2, step: 0.01, unit: 'rad', apply: () => limbs.applyMul() },
    pullPerLeg: { label: '歩脚 1 本ごとの引く力の低下', cat: LC, min: 0, max: 0.2, step: 0.01, apply: () => limbs.applyMul() },
    pieceMax: { label: '切れた部位の物の数の上限', cat: LC, min: 1, max: 20, step: 1, kind: 'int' },
    pieceLife: { label: '切れた部位の物が残る時間', cat: LC, min: 5, max: 600, step: 5, unit: '秒' },
    regenNutrition: { label: '再生の脱皮に要る栄養（前の脱皮から）', cat: LC, min: 0, max: 100, step: 1 },
    grazeRate: { label: '両方のハサミが無いときについばむ栄養', cat: LC, min: 0, max: 3, step: 0.05, unit: '/秒' },
  });
  // 画質の段階：開発用設定ボードの「標準」を差し替える（ボードで変えた値はそのまま）
  uiPrefs.onChange((p) => {
    dev.rebase(QUALITY_PROFILE[p.quality]);
    applyRender();
  });
  applyPebbles(RUNTIME.pebbleDensity);
  // 画面に小さく出す性能（デバッグ表示）
  const perfHud = document.createElement('div');
  perfHud.id = 'perf-hud';
  document.body.appendChild(perfHud);
  let perfHudT = 0;
  // 開発用設定ボードの「テスト」の欄（任意生成・削除・一時停止・コマ送り・リセット・直近の記録）とデバッグ表示。開発者モードのときだけ
  let dbgSaveStop: string | null = null;
  let dbgPaused = false;
  const dbgCtx: DebugCtx = {
    lab: labTrial,
    loadCompare: (o, onLine) => {
      // 測る間はボードを小さくする（ボードの書き直しを測る値に入れない）。終わったら元の状態へ
      let was: 'open' | 'min' | 'hidden' | null = null;
      return runLoadCompare({
        perf, dig: () => view.digFx.stats, extra: () => ({ 砂煙りの粒: AquaStirMod.STIR_STATS.grains, 泡: AIR_STATS.bubbles, 流れる砂: sandFlow.packets.length }),
        view, draw: drawStats, applyRender, fpsCap: effectiveFpsCap,
        quiet: (on) => {
          if (!board) return;
          if (on) {
            was = board.viewState;
            if (was === 'open') board.setState('min');
          } else if (was === 'open') board.setState('open');
        },
      }, o, onLine);
    },
    world, props, life, bottomLife, newts, frogs, tenagas, hermits, worms, buddy, crab, cray: enemy.cf, lineage, rig, grabs: [grab, grabL], fresh,
    addCreature: (cr) => {
      grab.creatures.push(cr);
      grabL.creatures.push(cr);
    },
    dropCreature: (cr) => {
      for (const G of [grab, grabL]) {
        if (G.holdingCreature === cr) G.consume();
        const i = G.creatures.indexOf(cr);
        if (i >= 0) G.creatures.splice(i, 1);
      }
    },
    enemyDraw: (D) => enemy.drawDebug(D),
    buddyTest: (on) => {
      if (on && buddy.absent) {
        buddy.saveSnap ??= buddy.saveData();
        buddy.absent = false;
        buddyTestOn = true;
      } else if (!on && buddyTestOn) {
        for (const G of [grab, grabL]) if (G.holdingCreature === buddy.tug) G.release();
        buddyTestOn = false;
        buddy.absent = !population.allows('sunamogri');
      }
      showBuddyBtn();
      return !buddy.absent;
    },
    setDebugProps: (l) => (view.debugProps = l),
    focusOn: () => focus.on,
    project: (x, y, z) => view.project(x, y, z),
    paused: () => dbgPaused,
    setPaused: (on) => {
      dbgPaused = debug.freeze = on;
    },
    // （一時停止中に n 刻みだけ進める。最後の刻みだけ描く）
    step: (n) => {
      stopLifeRecording('テストのコマ送り');
      debug.freeze = false;
      for (let i = 0; i < n; i++) tick(1 / 60, i === n - 1);
      debug.freeze = dbgPaused;
    },
    resetCrab: () => {
      stopLifeRecording('テスト用の地点移動');
      crab.teleport(world.spawn.x, world.spawn.z);
      camera.placeBehind(crab);
    },
    resetProps: () => {
      stopLifeRecording('テスト用の物体リセット');
      for (const G of [grab, grabL]) if (G.holding) G.consume();
      const gen = new Set(dbgTools?.spawned.map((s) => s.prop));
      for (const pr of props.props) if (!pr.fixed && pr.kind !== 'weed' && !gen.has(pr)) props.reset(pr);
      saver.markDirty();
    },
    stopSave: (why) => {
      stopLifeRecording(why);
      dbgSaveStop = why;
      saver.suspended = true;
    },
    stopLifeRecording,
    saveStopped: () => dbgSaveStop,
    reloadNoSave: () => {
      saver.suspended = true;
      location.reload();
    },
    toast,
  };
  // 開発用設定ボードの「成長」の欄：能力の切り替え・脱皮 / ソフトシェルのテスト・段階・砂。テストの操作をしたら自動保存を止める
  // （通常のセーブデータを変えない。戻すには「保存せずに読み込み直す」）
  let growthInfo: HTMLElement | null = null;
  const growthTest = (fn: () => void) => () => {
    dbgCtx.stopSave('成長のテスト操作');
    fn();
  };
  const setMolts = (n: number) => {
    growth.molts = clamp(Math.round(n), 0, MOLT_AT.length);
    growth.adultSize = undefined;
    growth.applyMul();
    setGrowthScale(growth.size);
  };
  let refreshDevelopment: (() => void) | undefined;
  const mountGrowthTab = (el: HTMLElement) => {
    el.innerHTML = `<p class="db-note">テストの操作をすると自動保存を止めます（通常のセーブデータは変わりません）。元に戻すには「保存せずに読み込み直す」。</p><pre class="db-perf db-growth"></pre><div class="db-bar db-gbtns"></div>`;
    growthInfo = el.querySelector('.db-growth');
    const panel = document.createElement('div');
    el.insertBefore(panel, el.querySelector('.db-gbtns'));
    refreshDevelopment = mountCrabDevelopment(panel, () => growth.development, () => molt.t < 0 && death.t < 0, next => {
      growthTest(() => {
        growth.development = readCrabDevelopment(next);
        growth.applyMul();
        setGrowthScale(growth.size);
        modelDirty = true;
      })();
    });
    mountMoltComparison(panel, () => ({ id: lineage.activeId, body: growth.toSave([]), life: lineage.active.life }));
    const bar = el.querySelector('.db-gbtns')!;
    const btn = (label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', fn);
      bar.appendChild(b);
    };
    for (const k of Object.keys(ABILITY) as AbilityKey[]) btn(`${ABILITY_LABEL[k]}：入 / 切`, growthTest(() => {
      ABILITY[k] = !ABILITY[k];
      toast(`${ABILITY_LABEL[k]}：${ABILITY[k] ? '使える' : '使えない'}`);
    }));
    btn('栄養を次の脱皮まで足す', growthTest(() => {
      const n = growth.nextAt();
      if (n !== null) eat.nutrition.total = Math.max(eat.nutrition.total, n);
    }));
    btn('すぐ脱皮する（栄養・硬さを無視）', growthTest(() => {
      growth.soft = 0;
      startMolt(true);
    }));
    btn('ソフトシェルにする', growthTest(() => (growth.soft = 1)));
    btn('硬くする', growthTest(() => (growth.soft = 0)));
    btn('段階 −1（演出なし）', growthTest(() => setMolts(growth.molts - 1)));
    btn('段階 +1（演出なし）', growthTest(() => setMolts(growth.molts + 1)));
    btn('砂を上限まで', growthTest(() => (crab.sandHeld = crab.sandCap)));
    btn('砂を 0 に', growthTest(() => (crab.sandHeld = 0)));
    btn('抜け殻を全部消す', growthTest(() => {
      settlingSheds.clear();
      for (const pr of sheds.splice(0)) props.remove(pr);
    }));
    btn('濾過槽（ポンプ室）へ移す', growthTest(() => {
      crab.teleport(7.2, -2.0, -11.0);
      camera.placeBehind(crab);
    }));
    btn('滝の頂上へ移す', growthTest(() => {
      crab.teleport(world.summit.c[0], world.summit.c[2], world.summit.c[1] + 0.3);
      camera.placeBehind(crab);
    }));
    btn('保存せずに読み込み直す', () => dbgCtx.reloadNoSave());
  };
  const growthTabTick = () => {
    if (!growthInfo) return;
    refreshDevelopment?.();
    const M = GROWTH_MUL;
    growthInfo.textContent = [
      `段階 ${growth.molts} / ${MOLT_AT.length}・体 ${growth.size.toFixed(3)} 倍（半径 ${crab.radius.toFixed(3)} m）・管を通る半径 ${growth.passRadius(crab.radius).toFixed(3)}（入り口 ${world.stand.drain.inner} ${growth.passRadius(crab.radius) < world.stand.drain.inner ? '通れる' : '通れない'}・帰り道 ${world.stand.fall.inner} ${growth.passRadius(crab.radius) < world.stand.fall.inner ? '通れる' : '通れない'}）`,
      `栄養 ${eat.nutrition.total.toFixed(1)}・次の脱皮 ${moltNeed()}${canGrowMolt() ? '（できる）' : ''}`,
      `ソフトシェル ${(growth.soft * 100).toFixed(0)}%${growth.paused ? '（硬化停止中）' : ''}${molt.t >= 0 ? `・脱皮中 ${(molt.t * 100).toFixed(0)}%` : ''}`,
      `倍率：速さ ${M.speed.toFixed(2)}・握る力 ${M.grip.toFixed(2)}・掘る距離 ${M.dig.toFixed(2)}・段 ${M.step.toFixed(2)}`,
      `右／左：腕力 ${M.armR.toFixed(2)}／${M.armL.toFixed(2)}・把持補正 ${M.gripR.toFixed(2)}／${M.gripL.toFixed(2)}・開閉 ${M.clawSpeedR.toFixed(2)}／${M.clawSpeedL.toFixed(2)}`,
      `砂 ${crab.sandHeld.toFixed(2)} / ${crab.sandCap.toFixed(2)}（${Math.floor(crab.sandHeld / SAND.unit)} / ${Math.floor(crab.sandCap / SAND.unit)} 杯）`,
      `能力：${(Object.keys(ABILITY) as AbilityKey[]).map((k) => `${ABILITY_LABEL[k]} ${ABILITY[k] ? '有' : '無'}`).join('・')}・抜け殻 ${sheds.length}・頂上 ${flags[FLAG_SUMMIT] ? '到達' : '未到達'}`,
    ].join(String.fromCharCode(10));
  };
  // 開発用設定ボードの「外敵」の欄：ザリガニの出す / 消す・住処へ戻す・近くへ移す・空腹、部位の欠損 / 再生のテスト、状態の表示
  let enemyInfo: HTMLElement | null = null;
  const enemyTest = (fn: () => void) => () => {
    dbgCtx.stopSave('外敵・部位欠損のテスト操作');
    fn();
  };
  const mountEnemyTab = (el: HTMLElement) => {
    el.innerHTML = `<p class="db-note">テストの操作をすると自動保存を止めます。調整値は「調整」の「外敵：…」「部位欠損と再生」、図は「デバッグ表示」の「外敵（ザリガニ）…」。一時停止・コマ送りは「テスト」の欄。</p><pre class="db-growth"></pre><div class="db-bar db-ebtns"></div><div class="db-bar db-lbtns"></div>`;
    enemyInfo = el.querySelector('.db-growth');
    const btn = (bar: Element, label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', fn);
      bar.appendChild(b);
    };
    const eb = el.querySelector('.db-ebtns')!, lb = el.querySelector('.db-lbtns')!;
    btn(eb, 'ザリガニを出す', enemyTest(() => (enemy.testOn = true)));
    btn(eb, 'ザリガニを消す', enemyTest(() => (enemy.testOn = false)));
    btn(eb, '環境に任せる', () => (enemy.testOn = null));
    btn(eb, '住処へ戻す（リセット）', enemyTest(() => enemy.reset()));
    btn(eb, '後方遊泳テスト', enemyTest(() => enemy.testEscape()));
    btn(eb, 'カニの前へ移す', enemyTest(() => {
      const cf = enemy.cf, h = crab.heading, d = 1.3;
      cf.x = crab.x + Math.sin(h) * d;
      cf.z = crab.z + Math.cos(h) * d;
      cf.y = world.surfaceBelow(cf.x, crab.y + 1, cf.z);
      cf.heading = h + Math.PI;
      cf.cooldown = 0;
    }));
    btn(eb, '空腹にする', enemyTest(() => {
      enemy.cf.hunger = 1;
      enemy.cf.cooldown = 0;
    }));
    btn(eb, '放させる', enemyTest(() => enemy.cf.releaseAll('debug')));
    btn(eb, '自切', enemyTest(() => enemy.autotomy() || toast('挟まれている脚・ハサミがありません')));
    for (const id of LIMB_IDS) btn(lb, `${LIMB_LABEL[id]}：失う / 戻す`, enemyTest(() => (limbs.has(id) ? enemy.debugLose(id) : enemy.debugRestore(id))));
    btn(lb, '全部戻す', enemyTest(() => enemy.debugRestore('all')));
    btn(lb, '再生の脱皮の栄養を満たす', enemyTest(() => (eat.nutrition.total = Math.max(eat.nutrition.total, limbs.regenFrom + LIMB_TUNE.regenNutrition))));
    btn(lb, 'ソフトシェルにする', enemyTest(() => (growth.soft = 1)));
    btn(lb, '硬くする', enemyTest(() => (growth.soft = 0)));
    btn(lb, '保存せずに読み込み直す', () => dbgCtx.reloadNoSave());
  };
  // 開発用設定ボードの「設備」の欄：電源の入 / 切・袋を戻す・確かめる場所へ移す・脱皮の回数（テストの操作は自動保存を止める）
  let equipInfo: HTMLElement | null = null;
  const equipTest = (fn: () => void) => () => {
    dbgCtx.stopSave('設備のテスト操作');
    fn();
  };
  const lightActions = [
    { label: '水槽照明の電源タップ', isOn: () => equip.lightOn, toggle: equipTest(() => equip.setPower('light', !equip.lightOn)) },
    ...lighting.lamps.map(lamp => ({
      label: lamp.name, isOn: () => lighting.isOn(lamp.id),
      toggle: equipTest(() => lighting.set(lamp.id, !lighting.isOn(lamp.id))),
    })),
  ];
  const mountEquipTab = (el: HTMLElement) => {
    el.innerHTML = `<p class="db-note">テストの操作をすると自動保存を止めます。器具は「フィールド → 設備」、スイッチの固さやポンプ・袋は「調整 → 設備・エサの袋」で変更できます。通常プレイではスイッチを鋏で挟んで押す・引くと切り替わります。</p><pre class="db-growth"></pre><div class="db-bar db-qbtns"></div><div class="db-bar db-qtp"></div>`;
    equipInfo = el.querySelector('.db-growth');
    const btn = (bar: Element, label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', fn);
      bar.appendChild(b);
    };
    const qb = el.querySelector('.db-qbtns')!, qt = el.querySelector('.db-qtp')!;
    btn(qb, 'ポンプ：入 / 切', equipTest(() => equip.setPower('pump', !equip.pumpOn)));
    for (const action of lightActions) btn(qb, action.label + '：点灯 / 消灯', action.toggle);
    btn(qb, '袋を戻す（中身も満タン）', equipTest(() => equip.resetBag()));
    btn(qb, 'エアポンプ：入 / 切', equipTest(() => equip.setPower('air', !equip.airOn)));
    btn(qb, 'ダイヤル：最小', equipTest(() => (air.pump.dial = 0)));
    btn(qb, 'ダイヤル：中', equipTest(() => (air.pump.dial = 0.5)));
    btn(qb, 'ダイヤル：最大', equipTest(() => (air.pump.dial = 1)));
    btn(qb, 'エアストーンを戻す', equipTest(() => air.resetStone()));
    btn(qb, '保存せずに読み込み直す', () => dbgCtx.reloadNoSave());
    const tp = (x: number, z: number, y: number) => {
      crab.teleport(x, z, world.contactSurfaceBelow(x, y, z) + 0.02);
      camera.placeBehind(crab);
    };
    const P = POWER_STRIP;
    btn(qt, '頂上の尖った岩の上へ', equipTest(() => tp(8.6, -7.3, SPIRE_TOP + 0.5)));
    for (const lamp of fixtures.lights()) {
      btn(qb, lamp.label + '：個別点灯 / 消灯', () => {
        fixtures.set(lamp.id,!fixtures.isOn(lamp.id));
        saver.markImportant();
      });
      btn(qt, lamp.label + 'の上へ', equipTest(() => {
        const [x,y,z] = lamp.face!.centre;
        tp(x,z,Math.max(y,lamp.box.max[1])+.5);
      }));
    }
    btn(qt, '裏の棚の上へ', equipTest(() => tp(RACK.x0 + 9, (RACK.z0 + RACK.z1) / 2, RACK.top + 0.5)));
    btn(qt, '電源タップの前へ', equipTest(() => tp(P.x0 + P.pitch * 1.5, P.z1 + 0.7, CABINET.floorTop + 0.5)));
    btn(qt, 'エアポンプの前へ', equipTest(() => tp(air.pump.x + 1.2, air.pump.z + 1.4, RACK.top + 0.5)));
    btn(qt, 'エアストーンの前へ', equipTest(() => tp(air.stone.p[0] + 0.4, air.stone.p[2] + 1.6, TANK.waterY)));
    btn(qt, '袋の前へ', equipTest(() => tp(equip.bag.px - BAG.W / 2, equip.bag.pz + BAG.D / 2 + 0.6, CABINET.floorTop + 0.5)));
    btn(qt, '開いた扉の前へ', equipTest(() => tp(world.stand.doorway.x1 - 2, CABINET.maxZ + 3.2, ROOM.floorY + 0.5)));
    btn(qt, '住戸の廊下へ', equipTest(() => {
      const [x,y,z] = planPoint(4.15, .2, 4);
      tp(x, z, y);
    }));
    for (const n of [0, 2, 3, 5]) btn(qt, `脱皮 ${n} 回の大きさ`, equipTest(() => setMolts(n)));
  };
  const equipTabTick = () => {
    if (!equipInfo) return;
    const B = equip.bag, S = world.stand.power, st = equip.stats;
    const lit = lighting.lamps.filter(l => lighting.isOn(l.id)).map(l => l.name);
    const lux = lighting.sample(crab.x, crab.y + crab.radius, crab.z);
    equipInfo.textContent = `室内灯：${lit.join('、') || '全室消灯'}／カニの位置の明るさ ${lux.toFixed(2)}／照明更新 ${lighting.bakeMs.toFixed(1)} ms
`
      + `ポンプ ${equip.pumpOn ? '入' : '切'}（流れ ${(S.pumpK * 100).toFixed(0)}%）・水槽照明 ${equip.lightOn ? '入' : '切'}（${(S.lampK * 100).toFixed(0)}%）・タップの切り替え ${st.clicks} 回
`
      + `袋：${B.open ? '開いている' : '閉じている'}・${B.lying ? '倒れている' : B.phi > 0.01 ? `傾き ${(B.phi * 57.3).toFixed(0)}°` : '立っている'}・残り ${B.left} 粒・封の張力 ${B.tension.toFixed(1)} / ${EQUIP_TUNE.bagTear}（破れ ${(B.tear * 100).toFixed(0)}%）
`
      + `床の粒 ${equip.pellets.length} / ${EQUIP_TUNE.pelletMax}・こぼれた ${st.spilled}・食べた ${st.eaten}・開封 ${st.opened} 回・滝の侵食で返していない砂 ${fallErode.owed.toFixed(3)}
`
      + `カニ (${crab.x.toFixed(1)}, ${crab.y.toFixed(2)}, ${crab.z.toFixed(1)})・${crab.region}・半径 ${crab.radius.toFixed(3)}・脱皮 ${growth.molts} 回
`
      + `エアポンプ ${equip.airOn ? '入' : '切'}・ダイヤル ${(air.pump.dial * 100).toFixed(0)}%（設定 ${air.pump.setFlow.toFixed(2)} L/分）・風量 ${air.pump.air.toFixed(2)} L/分（水深の割合 ${(air.depthK * 100).toFixed(0)}%）・水流 ${(air.curK * 100).toFixed(0)}%・上昇流 ${air.upSpeed().toFixed(2)} m/秒・底 ${air.bedSpeed().toFixed(2)} m/秒
`
      + `エアストーン (${air.stone.p.map((v) => v.toFixed(2)).join(', ')})・${air.submerged ? '水中' : '水の外'}・${air.stone.held ? '挟まれている' : air.stone.awake ? '動いている' : '止まっている'}・チューブが張った ${air.stats.taut} 回・砂を起こした ${AIR_STATS.sandWakes} 回
`
      + `負荷（1 フレームの平均）：流れる砂 ${fxLoad.sand.toFixed(2)}ms・砂煙り ${fxLoad.silt.toFixed(2)}ms・エアレーション ロジック ${AIR_STATS.logicMs.toFixed(2)}ms / 描画の準備 ${AIR_STATS.viewMs.toFixed(2)}ms・泡 ${AIR_STATS.bubbles} 個`;
  };
  const enemyTabTick = () => {
    if (enemyInfo) enemyInfo.textContent = `${enemy.debugText()}\nザリガニの大きさ ${CRAY_TUNE.size.toFixed(2)} 倍・三角形 ${enemy.view.triCount.toLocaleString('ja-JP')}`;
  };
  // 開発用設定ボードの「繁殖・個体」の欄：一覧・切り替え・名前・テスト用の個体の生成 / 削除・成長段階・能力・繁殖 / 孵化の強制・行動の状態。
  // テスト用の個体は保存しない（自動保存は続ける）。それ以外のテスト操作（強制・段階・能力・削除）は自動保存を止める
  let lineageInfo: HTMLElement | null = null;
  let lineageSel: HTMLSelectElement | null = null;
  let lifeSel: HTMLSelectElement | null = null;
  let lifeRecordInfo: HTMLElement | null = null;
  let lifeOptions = '';
  const lineageTest = (fn: () => void) => () => {
    dbgCtx.stopSave('繁殖・個体のテスト操作');
    fn();
  };
  const fillLineageSel = () => {
    if (!lineageSel) return;
    const cur = lineageSel.value;
    lineageSel.textContent = '';
    for (const r of lineage.recs) {
      const o = document.createElement('option');
      o.value = r.id;
      o.textContent = `${r.name}（${r.id}${r.id === lineage.activeId ? '・操作中' : ''}${r.test ? '・テスト用' : ''}）`;
      lineageSel.appendChild(o);
    }
    if (lineage.rec(cur)) lineageSel.value = cur;
  };
  const selRec = () => (lineageSel ? lineage.rec(lineageSel.value) : undefined);
  const mountLineageTab = (el: HTMLElement) => {
    el.innerHTML = `<div role="region" aria-label="生活記録">
      <div class="db-bar"><label>生活記録の個体 <select class="db-life-sel"></select></label></div>
      <pre class="db-growth db-life"></pre></div>
      <p class="db-note">テスト用の個体は保存しません（自動保存は続けます）。強制・段階・能力・削除の操作は自動保存を止めます（元に戻すには「保存せずに読み込み直す」）。調整値は「調整」の「繁殖・個体」。</p><div class="db-bar db-lsel"></div><div class="db-bar db-lbtns1"></div><div class="db-bar db-lbtns2"></div><div class="db-bar db-lbtns3"></div><div class="db-bar db-lbtns4"></div><pre class="db-growth db-gene"></pre><pre class="db-growth db-lineage"></pre>`;
    lifeSel = el.querySelector('.db-life-sel');
    lifeRecordInfo = el.querySelector('.db-life');
    lifeOptions = '';
    lineageInfo = el.querySelector('.db-lineage');
    const bar1 = el.querySelector('.db-lbtns1')!, bar2 = el.querySelector('.db-lbtns2')!, bar3 = el.querySelector('.db-lbtns3')!, sb = el.querySelector('.db-lsel')!;
    const bar4 = el.querySelector('.db-lbtns4')!, geneInfo = el.querySelector<HTMLElement>('.db-gene')!;
    geneInfo.textContent = '遺伝の比較：操作中の個体と、選んだ個体（操作中を選んだときは野生の繁殖相手）の産卵を試算します。調整は「調整」の「繁殖・遺伝」。';
    lineageSel = document.createElement('select');
    sb.appendChild(lineageSel);
    fillLineageSel();
    const btn = (bar: Element, label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', () => {
        fn();
        fillLineageSel();
        showCrabsBtn();
      });
      bar.appendChild(b);
    };
    btn(sb, 'この個体を操作する', () => {
      const r = selRec();
      if (r && r.id !== lineage.activeId) switchCrab(r.id);
    });
    btn(sb, '名前を変える', () => {
      const r = selRec();
      const n = r && window.prompt('新しい名前（24 文字まで）', r.name);
      if (r && n && n.trim()) {
        r.name = n.trim().slice(0, 24);
        if (!r.test) saver.markDirty();
      }
    });
    btn(sb, '削除（操作中の個体以外）', () => {
      const r = selRec();
      if (!r || r.id === lineage.activeId) return toast('操作中の個体は削除できません');
      if (!r.test && !window.confirm(`「${r.name}」を削除します（テスト用ではない個体です）`)) return;
      if (!r.test) dbgCtx.stopSave('個体の削除');
      lineage.remove(r.id);
    });
    const front = (): [number, number, number] => {
      const h = crab.heading, d = crab.radius + 0.35, x = crab.x + Math.sin(h) * d, z = crab.z + Math.cos(h) * d;
      return [x, world.contactSurfaceBelow(x, crab.y + 0.6, z) + 0.02, z];
    };
    btn(bar1, 'テスト用の子ガニ（通常型）', () => {
      if (lineage.full) return toast('上限です');
      stopLifeRecording('テスト用の個体の生成');
      lineage.addTest(...front(), { ...ABILITY, sandBridge: false });
    });
    btn(bar1, 'テスト用の子ガニ（砂固化型）', () => {
      if (lineage.full) return toast('上限です');
      stopLifeRecording('テスト用の個体の生成');
      lineage.addTest(...front(), { ...ABILITY, sandBridge: true });
    });
    btn(bar1, 'テスト用の成体（砂固化型）', () => {
      if (lineage.full) return toast('上限です');
      stopLifeRecording('テスト用の個体の生成');
      lineage.addTest(...front(), { ...ABILITY, sandBridge: true }, 0);
    });
    btn(bar1, '幼体の段階 −1（成長）', lineageTest(() => {
      if (growth.juv <= 0) return;
      growth.juv--;
      growth.applyMul();
      setGrowthScale(growth.size);
    }));
    btn(bar1, '幼体の段階 +1（小さく）', lineageTest(() => {
      if (growth.molts > 0) return toast('成体の脱皮をした個体は幼体に戻せません');
      growth.juv = Math.min(Math.round(JUV_TUNE.stages), growth.juv + 1);
      growth.applyMul();
      setGrowthScale(growth.size);
    }));
    btn(bar1, '砂の固化：入 / 切（操作中）', lineageTest(() => {
      ABILITY.sandBridge = !ABILITY.sandBridge;
      toast(`${lineage.active.name}：${KIND_LABEL[kindOf(ABILITY)]}`);
    }));
    btn(bar2, '繁殖を強制（条件を無視）', () => openBreed(true));
    btn(bar2, '孵化を強制', lineageTest(() => {
      if (lineage.eggs.length) for (const e of lineage.eggs) e.t = 0;
      else toast('卵がありません');
    }));
    btn(bar2, '繁殖の間隔を 0 に', lineageTest(() => (lineage.active.breedCd = 0)));
    btn(bar2, '繁殖相手をカニの前へ', lineageTest(() => {
      const [x, y, z] = front();
      lineage.mate?.ctrl.teleport(x, z, y);
    }));
    btn(bar2, '繁殖相手を住みかへ', lineageTest(() => lineage.mate?.rescue()));
    btn(bar2, '保存せずに読み込み直す', () => dbgCtx.reloadNoSave());
    // 死亡・再開のテスト（自動保存を止める）
    btn(bar3, '操作中の個体を死亡させる', lineageTest(() => killActive('debug')));
    btn(bar3, '選んだ個体を死亡させる', lineageTest(() => {
      const r = selRec();
      if (!r) return;
      if (r.id === lineage.activeId) killActive('debug');
      else if (!killNpc(r.id, 'debug')) toast('死亡させられませんでした');
    }));
    btn(bar3, '全個体を死亡させる（再開のテスト）', lineageTest(() => {
      for (const r of [...lineage.recs]) if (r.id !== lineage.activeId) killNpc(r.id, 'debug');
      killActive('debug');
    }));
    btn(bar3, '捕食の進みを 90% に（挟まれている間）', lineageTest(() => {
      if (!enemy.cf.claws.some((k) => k.hold)) return toast('ザリガニに挟まれていません');
      enemy.cf.prey = 0.9;
    }));
    btn(bar3, '遺体を全部消す', lineageTest(() => corpses.clear()));
    btn(bar3, '次の新しい個体の体色を変える', () => {
      PAL_TUNE.pick = (Math.round(PAL_TUNE.pick) + 1) % PALETTES.length;
      toast(`次の新しい個体の体色：${PALETTES[PAL_TUNE.pick].name}`);
    });
    btn(bar3, '体色の組を試す（操作中・保存しない）', lineageTest(() => {
      const a = lineage.active, i = a.colors ? PALETTES.findIndex((pl) => pl.c[0] === a.colors![0] && pl.c[1] === a.colors![1]) : -1;
      a.colors = i + 1 >= PALETTES.length ? undefined : [...PALETTES[i + 1].c];
      toast(`${a.name}：${a.colors ? PALETTES[i + 1].name : '元の色'}`);
    }));
    // 遺伝の比較（卵は作らない・保存に影響しない）：同じ両親で調整値を変えて結果を並べる
    let lastGene = '';
    const comparePair = (choice: 'auto' | 'first') => {
      const r = selRec(), self = lineage.sourceOf(lineage.activeId, growth.toSave([]));
      const other = lineage.sourceOf(r && r.id !== lineage.activeId ? r.id : 'mate');
      if (!self || !other) return toast('比べる相手がいません');
      const first = TRAIT_KEYS.find((k) => self.abilities[k] || other.abilities[k]) ?? null;
      const text = breedStatsText(compareBreeding(self, other, choice === 'first' ? first : null, 200), [self.name, other.name])
        + (choice === 'first' ? `\n選んだ特徴：${first ? ABILITY_LABEL[first] : 'なし（両親とも持たない）'}` : '\n選んだ特徴：おまかせ');
      geneInfo.textContent = `今回\n${text}${lastGene ? `\n\n前回\n${lastGene}` : ''}`;
      lastGene = text;
    };
    btn(bar4, '繁殖結果を比較（おまかせ・200 匹）', () => comparePair('auto'));
    btn(bar4, '繁殖結果を比較（特徴を選ぶ・200 匹）', () => comparePair('first'));
    btn(bar4, '選んだ個体を繁殖できる状態に', lineageTest(() => {
      const r = selRec();
      if (!r) return;
      if (r.id === lineage.activeId) {
        growth.juv = 0;
        growth.molts = Math.max(growth.molts, Math.round(BREED_TUNE.minMolts));
        growth.soft = 0;
        growth.applyMul();
        setGrowthScale(growth.size);
        r.breedFrom = eat.nutrition.total - BREED_TUNE.nutrition;
      } else if (r.body) {
        const g = r.body.growth;
        g.juv = 0;
        g.molts = Math.max(g.molts, Math.round(BREED_TUNE.minMolts));
        g.soft = 0;
        r.breedFrom = r.body.nutrition.total - BREED_TUNE.nutrition;
        lineage.spawn(r);
      }
      r.breedCd = 0;
    }));
    btn(bar4, '選んだ個体を操作中のカニの前へ', lineageTest(() => {
      const r = selRec(), n = r && lineage.npcs.get(r.id);
      if (!n) return toast('操作していない個体を選んでください');
      const [x, y, z] = front();
      n.ctrl.teleport(x, z, y);
    }));
  };
  const lineageTabTick = () => {
    if (!lineageInfo) return;
    if (lifeSel && lifeRecordInfo) {
      const records = [...lineage.recs, ...lineage.dead].filter(r => !r.test);
      const key = JSON.stringify([lineage.activeId, ...records.map(r => [r.id, r.name, 'died' in r])]);
      if (key !== lifeOptions) {
        const previous = lifeSel.value || lineage.activeId;
        lifeSel.replaceChildren(...records.map(r => new Option(
          `${r.name}（${r.id}・${'died' in r ? '死亡' : r.id === lineage.activeId ? '操作中' : '生存'}）`, r.id)));
        if (records.some(r => r.id === previous)) lifeSel.value = previous;
        lifeOptions = key;
      }
      const r = records.find(r => r.id === lifeSel!.value);
      if (r) {
        const { legacy, lifetime, sinceMolt, parentIds, molts } = r.life;
        const born = legacy && !r.born && r.id !== 'c1' ? '不明' : `プレイ開始から ${r.born.toFixed(1)} 秒`;
        const detail = [
          `第 ${r.gen} 世代・誕生 ${born}・親ID ${parentIds.join('、') || '—'}`,
          `生存時間 ${((legacy?.seconds ?? 0) + lifetime.seconds).toFixed(1)} 秒${legacy && legacy.seconds === undefined ? '（記録分）' : ''} / 脱皮 ${molts} 回${legacy ? '（保存済みの回数を含む確認分）' : ''}`,
          ...('died' in r ? [
            `死亡 ${DEATH_LABEL[r.why]} / プレイ開始から ${r.died.toFixed(1)} 秒 / 体格 ${r.size.toFixed(2)} 倍 / 欠損 ${lostText(r.lost)}`,
            `死亡時の能力 ${Object.entries(r.abilities).map(([k, v]) => `${k} ${v ? '入' : '切'}`).join(' / ') || '—'}`,
            ...(r.attributes ? [`死亡時の数値 ${Object.entries(r.attributes).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' / ')}`] : []),
          ] : []),
          ...(legacy ? ['旧版の保存済み情報を含みます。滞在割合・摂取量・前回の脱皮からの内訳は観測分です。'] : []),
          ...(legacy?.nutrition !== undefined ? [`移行時の栄養残高 ${legacy.nutrition.toFixed(1)}`] : []),
          ...(lifeRecordingStop ? [`記録停止中（${lifeRecordingStop}）。再開するときはページを開き直してください。`] : []),
          '', '生涯', lifePeriodText(lifetime, tankName, spotName),
          '', '前回の脱皮から', lifePeriodText(sinceMolt, tankName, spotName),
        ].join('\n');
        if (detail !== lifeRecordInfo.textContent) lifeRecordInfo.textContent = detail;
      } else lifeRecordInfo.textContent = '通常プレイの記録がありません';
    }
    if (lineageSel && lineageSel.options.length !== lineage.recs.length) fillLineageSel();
    const b = breedInfo(), m = lineage.mate;
    const lines = lineage.recs.map((r) => {
      const act = r.id === lineage.activeId, n = lineage.npcs.get(r.id);
      const g = act ? growth.toSave([]) : r.body!.growth, lost = act ? limbs.lost : r.body!.limbs.lost;
      const nu = act ? eat.nutrition.total : r.body!.nutrition.total, sand = act ? crab.sandHeld : r.body!.sand;
      const px = act ? crab.x : n?.x ?? 0, pz = act ? crab.z : n?.z ?? 0;
      return `${act ? '▶' : '・'}${r.id} ${r.name}${r.test ? '（テスト用）' : ''}：生存${act && death.t >= 0 ? '（死亡の演出中）' : ''}・体色 ${r.colors ? PALETTES.find((pl) => pl.c[0] === r.colors![0] && pl.c[1] === r.colors![1])?.name ?? '指定' : '元の色'}・第 ${r.gen} 世代・親 ${r.parent ?? '—'}・${stageText(g)}・体 ${(act ? growth.size : bodySize(g)).toFixed(2)} 倍・${KIND_LABEL[kindOf(g.abilities)]}・栄養 ${nu.toFixed(1)}・砂 ${sand.toFixed(2)}・欠損 ${lostText(lost)}・殻 ${Math.round(g.soft * 100)}%・繁殖まで ${Math.ceil(r.breedCd)} 秒・位置 (${px.toFixed(1)}, ${pz.toFixed(1)})${n ? `・${NPC_MODE_LABEL[n.mode]}・住みかへ戻した ${n.rescues} 回` : ''}`;
    });
    lineageInfo.textContent = [
      ...lines,
      `野生の繁殖相手：${m ? `(${m.x.toFixed(1)}, ${m.z.toFixed(1)})・${NPC_MODE_LABEL[m.mode]}・距離 ${Math.hypot(m.x - crab.x, m.z - crab.z).toFixed(2)} m` : 'いない'}・そばの相手 ${lineage.nearPartner(b)?.name ?? 'なし'}`,
      `卵：${lineage.eggs.length ? lineage.eggs.map((e) => `${e.id} ${e.carrier} が抱える・あと ${e.t.toFixed(1)} 秒（親 ${e.parents.join(' × ')}・${traitText(e.abilities)}${e.child?.genes.mutations.length ? `・変異 ${e.child.genes.mutations.map((m) => m.label).join('、')}` : ''}${e.child ? '' : '・旧形式'}${e.test ? '・テスト' : ''}）`).join(' / ') : 'なし'}・繁殖 ${lineage.whyNotBreed(b) ?? 'できる'}・${lineage.recs.length} / ${Math.round(BREED_TUNE.cap)} 匹`,
      `これまで：繁殖 ${lineage.stats.breeds} 回・孵化 ${lineage.stats.hatches} 匹・捕食された ${enemy.cf.stats.preys} 回`,
      ...lineage.dead.slice(-8).map((r) => `✝${r.id} ${r.name}${r.test ? '（テスト用）' : ''}：死亡（${DEATH_LABEL[r.why]}・${Math.floor(r.died / 60)} 分）・第 ${r.gen} 世代・親 ${r.parent ?? '—'}・体 ${r.size.toFixed(2)} 倍・欠損 ${lostText(r.lost)}`),
      `${corpses.debugText()}・返している砂 ${sandBack.pending.toFixed(2)}（返した ${sandBack.stats.placed.toFixed(2)} / ${sandBack.stats.given.toFixed(2)}）・次の新しい個体の体色 ${PAL_TUNE.pick >= 0 ? PALETTES[Math.round(PAL_TUNE.pick) % PALETTES.length].name : '自動'}`,
    ].join(String.fromCharCode(10));
  };
  dbgStop = (why) => dbgCtx.stopSave(why);
  const dbgTools = devOn ? new DebugTools(dbgCtx) : null;
  const dbgOverlay = devOn ? new DebugOverlay(dbgCtx) : null;
  if (dbgTools) dbgTools.time = () => time;
  // 生き物検証場（AquaCreatureLab）：実装済みの生き物を一覧から選んで、そのいる所・開けた所へ移る。開発用設定ボードの「生き物検証場」
  const creatureLab = dbgTools ? new CreatureLab({
    tools: dbgTools, world, plants: plantField, population, crab, labMode: labTrial, toast,
    ready: () => death.t < 0 && molt.t < 0 && !creative?.mode,
    singleton: (id,x,z,yaw) => {
      if (id === 'crayfish') {
        const cf = enemy.cf, y = world.surfaceBelow(x, 8, z);
        if (y > TANK.waterY - .6 || !cf.fits(x,y,z,yaw)) return false;
        enemy.testOn = true;
        enemy.setPresent(false);
        cf.setHome(x,z);
        cf.homeYaw = yaw;
        if (enemy.deadT !== null) enemy.restoreCray({ at: cf.home, heading: yaw, lost: [], regenT: 0, moltT: 0, deadT: null, remains: [] });
        enemy.setPresent(true);
        return cf.present;
      }
      if (id === 'sunamogri') {
        buddyTestOn = true;
        buddy.absent = false;
        buddy.restore({ ...buddy.toSave(), found: true, mode: 'free', home: [x,z], x, y: world.groundAt(x,z), z }, true);
        return !buddy.absent;
      }
      return false;
    },
    where: (id, arrival) => {
      const out: (readonly number[])[] = [];
      if (id === 'fish' || id in FISH_KINDS) {
        for (const f of life.fish) if (life.fishActive(f) && !f.eat?.gone && (id === 'fish' ? life.fishKind(f) === life.fishSpecies : life.fishKind(f) === id)) out.push([f.x, f.y, f.z]);
      } else if (id === 'shrimp') {
        for (const s of life.shrimp) if ((life.shrimpOn || s.debug) && !s.eat?.gone) out.push([s.x, s.y, s.z]);
      } else if (id === 'loach' || id === 'catfish') {
        for (const f of bottomLife.fish) {
          if (f.kind !== id || !bottomLife.active(f) || f.state === 'burrow') continue;
          // 採食・逃避の終了時に潜砂へ移ることがある。着く直前に隠れる候補だけ避け、行動や個体数は変えない。
          if (arrival && f.kind === 'loach' && (f.state === 'flee' || (f.state === 'forage' && f.timer < 1.5))) continue;
          out.push([f.x, f.y, f.z]);
        }
      } else if (id === 'newt') {
        for (const f of newts.animals) if (newts.active(f)) out.push([f.x, f.y, f.z]);
      } else if (id === 'frog') {
        for (const f of frogs.animals) if (frogs.active(f)) out.push([f.x, f.y, f.z]);
      } else if (id === 'gokai') {
        // 砂に潜った個体は全身が見えないので移動先から外す。
        for (const w of worms.worms) if (!w.absent && !w.gone && (w.life === 'free' || w.life === 'seek')) out.push([w.x[0], w.x[1], w.x[2]]);
      } else if (id === 'sunamogri') {
        if (!buddy.absent && buddy.found) out.push([buddy.x, buddy.y, buddy.z]);
      } else if (id === 'crayfish') {
        if (enemy.cf.present) out.push([enemy.cf.x, enemy.cf.y, enemy.cf.z]);
      } else {
        const list = id === 'caddis' ? fresh.larvae : id === 'mayfly' ? fresh.mayflies : id === 'snail' ? fresh.snails : id === 'planaria' ? fresh.planaria : [];
        for (const c of list) if (fresh.active(c) && !c.eat?.gone && c.state !== 'hidden') out.push([c.x, c.y, c.z]);
      }
      return out;
    },
    moveCrab: (x, z, heading, zoom, pitch) => {
      if (death.t >= 0 || molt.t >= 0 || creative?.mode) return false;
      const y = world.contactSurfaceBelow(x, TANK.topY, z) + .02;
      if (![x, y, z].every(Number.isFinite) || !(world.contactSolid(x, y + crab.radius, z) >= crab.radius * .82)) return false;
      setFocus(false);
      input.releaseAll();
      pad.clear();
      eat.reset();
      grab.release();
      grabL.release();
      crab.teleport(x, z, y);
      crab.heading = heading;
      camera.region = crab.region = world.regionAt(crab.x, crab.y + crab.radius, crab.z);
      setView('tps');
      camera.frameSubject(crab, zoom, pitch);
      hud.setOpen(false, false);
      moveLatch = null;
      help.show('closed');
      board?.setState('min');
      return true;
    },
    setHabitat: (h) => {
      if (h !== 'fresh') {
        enemy.testOn = false;
        enemy.setPresent(false);
      }
      population.environment.env = HABITATS.indexOf(h);
      applyEnv();
    },
  }) : null;
  // 引っ掛かりの診断（CrabController.STUCK_DIAG）：開発者モードだけ、進めない状態が続いたら記録する。記録に足すゲームの情報
  // （歩き方・鋏の把持・集中モード・描画の上限・自動の画質・区画と詳細度（AquaScale）・水槽の外の場所）
  STUCK_DIAG.on = devOn;
  if (devOn) STUCK_DIAG.extra = () => ({
    gait: rig.gait, focus: focus.on, touch, climb: crab.climbInfo,
    clawR: { state: grab.state, held: grab.held?.name ?? null }, clawL: { state: grabL.state, held: grabL.held?.name ?? null },
    enemyHold: enemy.cf.claws.some((k) => k.hold), fpsCap: effectiveFpsCap(), autoLevel: autoQ.level, quality: uiPrefs.prefs.quality, scaleOn: SCALE.on,
  });
  Object.assign(debug, { ability, fractures, fractureView, population, lighting, fixtures, LIGHT_TUNE });
  const syncCreativeUi = () => {
    const active = !!creative?.mode;
    camera.creativePose = active ? creative!.pose : null;
    document.body.classList.toggle('aq-creative', active);
    touchUi?.setButton('jump', null, active ? '上昇' : 'ジャンプ');
    touchUi?.setButton('run', null, active ? '下降' : 'ダッシュ');
    touchUi?.setButton('cam', active ? 'camFree' : VIEW_ICON[camera.view], active ? '飛行する対象を切替' : '視点');
  };
  const startCreative = (mode: CreativeMode) => {
    if (!creative || molt.t >= 0 || death.t >= 0) return false;
    if (fieldEd?.active) fieldEd.setActive(false);
    if (!creative.mode) {
      saver.protectSession();
      dbgCtx.stopSave('クリエイティブモード');
      crabPanel.close();
      statusPanel.close();
      picker.close();
      vDown = -1;
      setFocus(false);
      eat.reset();
      grab.release();
      grabL.release();
      touchUi?.setGrabLatched(false);
      touchUi?.setGrabLatched(false, 'L');
      input.releaseAll();
      camera.setView(camera.style, crab);
      camera.placeBehind(crab);
      dbgCtx.setPaused(false);
      toast('クリエイティブモード。セーブを保護中');
    }
    creative.start(mode, camera.creativePose ?? camera.pose);
    syncCreativeUi();
    creativeBoard?.tick();
    board?.setState('min');
    return true;
  };
  const stopCreative = () => {
    if (!creative?.mode) return;
    if (!creative.stop()) return toast('空いている場所へ移動してから通常プレイに戻ってください');
    camera.placeBehind(crab);
    rig.update(0, crab);
    input.releaseAll();
    pad.clear();
    pad.map.swallow(pad.raw);
    syncCreativeUi();
    creativeBoard?.tick();
    toast('通常プレイに戻りました。このページではセーブを保護中');
  };
  toggleCreativeCamera = () => { if (creative?.mode) startCreative(creative.mode === 'crab' ? 'camera' : 'crab'); };
  toggleCreativeCollision = () => {
    if (!creative?.mode) return;
    creative.setCollision(!creative.collision);
    toast(creative.collision ? 'カニの衝突を有効にしました' : 'カニの衝突を無効にしました');
  };
  toggleCreative = () => {
    if (fieldEd?.active || crabPanel.isOpen) return;
    if (creative?.mode) stopCreative();
    else startCreative('crab');
  };
  if (creative) {
    input.onPress('KeyK', toggleCreative);
    input.actionAllowed = code => !creative.mode || ['KeyK', 'KeyC', 'KeyG', 'KeyH', 'KeyI'].includes(code);
  }
  const destinations: Destination[] = [];
  if (creative) {
    destinations.push({ label: 'メイン水槽', point: [world.spawn.x, world.groundAt(world.spawn.x, world.spawn.z)+.4, world.spawn.z] });
    for (const t of tanks.instances.values()) {
      destinations.push({ label: t.placement.label, point: t.toWorld(0, t.placement.substrate+.4, 0) });
    }
    for (const l of lighting.lamps) destinations.push({ label: l.name, point: [l.p[0], ROOM.floorY + 3, l.p[2]] });
    destinations.push({ label: 'バルコニー', point: housePoint(planPoint(APARTMENT.width * .5, .3, -APARTMENT.balcony * .5)) });
    const control = (label: string, target: Destination['point'], x: number, z: number) =>
      destinations.push({ label, point: [target[0] + x * 1.7, target[1], target[2] + z * 1.7], target });
    for (const r of lighting.rockers.values()) control(r.name, r.pivot, Math.sin(r.yaw), Math.cos(r.yaw));
    for (const r of lighting.remotes.values()) control(r.name, r.origin, r.normal[0], r.normal[2]);
    for(const r of equip.switches.rockers)control('電源タップ '+(r.i+1)+'口目',r.pivot,0,1);
  }
  const creativeBoard = creative ? new CreativeBoard(creative, {
    start: startCreative, stop: stopCreative, destinations,
    go: (point, target) => {
      if ((!creative.mode && !startCreative('crab')) || !creative.go(point, target)) {
        toast('座標と移動先の空きスペースを確認してください');
        return;
      }
      board?.setState('min');
    },
  }) : null;
  if (creative) Object.assign(debug, { creative, tanks });
  // フィールドの確認・編集（AquaFieldEditor。開発用設定ボードの「フィールド」の欄）
  const fieldEd = devOn
    ? new FieldEditor({
        view, world, canvas, toast,
        crabPos: () => [crab.x, crab.y, crab.z],
        crabRadius: () => ({ now: crab.radius, base: crab.radius / Math.max(1e-3, growth.size) }),
        molts: () => growth.molts,
        soft: () => growth.soft,
        gamePose: () => camera.creativePose ?? camera.pose,
        visitObject: (box, dir) => {
          if (startCreative(creative?.mode ?? 'camera') && !creative!.goToObject(box, dir)) toast('選んだ物の前に空きスペースがありません');
        },
        setPaused: (on) => dbgCtx.setPaused(on),
        paused: () => dbgCtx.paused(),
        reloadNoSave: () => dbgCtx.reloadNoSave(),
        saveFile: async (text, name) => {
          try {
            return (await saveTextFile(text, name)) === 'saved';
          } catch (e) {
            toast(`保存できません：${(e as Error).message}`);
            return false;
          }
        },
        params: dev,
      })
    : null;
  // （自動検証・調べ物用：開発者モードのときだけ window から触れる）
  if (fieldEd) (window as unknown as { __fieldEd?: FieldEditor }).__fieldEd = fieldEd;
  const media=mediaEnabled?(await import('./media/world')).install(view,world,props,equip,flex,audio,fieldEd,toast,
    !hostMode&&!params.has('coop')&&!params.has('friends')&&(STUDIO||FIELD.test||FIELD.local||devOn)):null;
  if (creatureLab) (window as unknown as { __creatureLab?: CreatureLab }).__creatureLab = creatureLab;
  if (trial && !FIELD.start?.pos && !(workshopHome && (loaded.status === 'ok' || loaded.status === 'recovered'))) {
    const pos = trial.start(world,tanks);
    if (pos && pos.every(Number.isFinite) && world.contactSolid(pos[0],pos[1]+crab.radius,pos[2]) >= crab.radius*.82) {
      crab.teleport(pos[0],pos[2],pos[1]);
      if (FIELD_TRIAL === 'workshop') crab.heading = params.get('start')==='plug'?-Math.PI/2:Math.PI;
      if (FIELD_TRIAL === 'machines') crab.heading = Math.PI;
      if (FIELD_TRIAL === 'desk') crab.heading = Math.PI/2;
      if (FIELD_TRIAL === 'household') crab.heading = -Math.PI/2;
      camera.placeBehind(crab);
    }
    if(FIELD_TRIAL==='machines'){
      lighting.set('bed',true);
    } else if(FIELD_TRIAL==='workshop'){
      const hints:Record<string,string>={
        hose:'水中の掃除スポイト。橙の球をつまむと先から水が出ます。',
        plug:'プラグを上に抜き、空き口の上で押し下げる。赤いスイッチは手前側。',
        pedal:'踏み板に乗るか、ろ材を置く。ふたの縁も挟めます。',
        drawer:'上段の丸い縁か横棒を挟んで後ずさり。両方の鋏で引くと力が合わさります。',
        door:'引き手のひもを挟んで後ろへ。扉は左の軸で開きます。',
        box:'隔離箱のふたの手前を挟んで持ち上げる。',
      };
      const hint=hints[params.get('start')??'']??'黄色いボタンを左でつまむ（Q／LT）。';
      trial.workshopMenu(hint);
      setTimeout(()=>guideToast(hint),1500);
    } else if (FIELD_TRIAL === 'household') {
      const hint=params.get('start')==='floor' ? '白い棚に向かって登り、天板で左へ。橙のマットから主槽へ。'
        : params.get('start')==='hose' ? '青緑のホースを伝って隣の槽へ。床からは白い棚の側面を登れます。'
        : '橙のマットに向かって進むと登れます。白い棚から青緑のマットで隣の槽へ。帰りはホースも使えます。';
      setTimeout(() => toast('水換え中・保存なし。'+hint), 1500);
    } else if(FIELD_TRIAL==='shoal'){
      const fish=tanks.comparison?.previewFish;
      setTimeout(()=>toast(fish ? fish.label+'と'+trial.label+'の遊泳比較・保存なし。'
        : '観察する魚と水域、水深、槽の大きさを確認してください。'),1500);
    } else if (!FIELD.test && FIELD_TRIAL !== 'nursery') setTimeout(() => toast(trial.label+'の操作比較・保存なし。DEV → フィールドで配置を編集できます。'), 1500);
  }
  // フィールドの編集テスト中（「反映してプレイ」で読み込み直した）：自動保存を止め、設備の値・開始の条件を当てる
  if (!fieldEd) applyFieldLive(FIELD.layout, dev);
  if (FIELD.local && !FIELD_TRIAL) {
    setTimeout(() => toast('このブラウザの保存配置でプレイ中。進行は保存されません。'), 1500);
  }
  if (FIELD.test) {
    dbgCtx.stopSave('フィールドの編集テスト（反映してプレイ）');
    const st = FIELD.start;
    if (st?.molts !== undefined) setMolts(st.molts);
    if (st?.soft) growth.soft = st.soft;
    if (st?.pos) {
      crab.teleport(st.pos[0], st.pos[2], st.pos[1]);
      camera.placeBehind(crab);
    }
    if (!STUDIO) setTimeout(() => toast('フィールドの編集テスト中：下書きの配置で組み立てています（自動保存は停止。戻すには「フィールド」の「通常のプレイへ戻る」）'), 1500);
  }
  const compareBoard = devOn ? new AquaCompareBoard(view, dev, perf, () => ({ kind: 'test', x: crab.x, y: world.contactSurfaceBelow(crab.x, crab.y + 0.2, crab.z) + 0.03, z: crab.z, power: 1, radius: 0.5 }),
    { get: () => debug.freeze, set: v => { debug.freeze = v; } }, applyRender) : null;
  if(MEDIA_LAB){
    lighting.set('fish',true);
    lighting.set('living',true);
    view.lowLightFloor=1.06;
    if(FIELD.test){
      crab.heading=Math.PI;
      camera.region=crab.region=world.regionAt(crab.x,crab.y+crab.radius,crab.z);
      camera.frameSubject(crab,5.8,.42);
    }
  }
  if (crabTrial) {
    lighting.set('fish', true);
    view.lowLightFloor = 1.06;
    camera.adventure.yaw = crab.heading + .35;
    camera.adventure.pitch = .58;
    camera.adventure.zoom = window.innerWidth < window.innerHeight ? 2.55 : 1.85;
    (await import('./crabLab/Trial')).mountCrabTrial(uiPrefs);
  }
  // 読み込み中の再選択は最後の操作を優先。失敗時も現在の体と把持を残す。
  let requested: CrabSkin = selected;
  if (selectable) uiPrefs.onChange(async ({ crabSkin }) => {
    if (requested === crabSkin) return;
    requested = crabSkin;
    if (crabSkin !== 'legacy' && !skins.real) {
      toast('リアルサワガニを読み込み中…');
      const ok = await skins.load();
      if (requested !== crabSkin) return;
      if (!ok) {
        requested = selected;
        uiPrefs.set({ crabSkin: selected });
        toast('リアルを読み込めませんでした。もう一度選んでください');
        return;
      }
    }
    if (molt.t >= 0 || death.t >= 0) toast('動作が終わってからモデルを切り替えます');
    else if (crabSkin !== 'legacy') toast(focus.on ? '両腕を外へ上げ、鋏を開いて威嚇'
      : touch ? '左右の鋏を同時に上へスワイプして威嚇' : `${front?.options.key('KeyY') ?? 'Y'} 長押しで威嚇`);
  });
  if (trial) {
    // 初期位置から遠い区画へ補間すると、途中の壁に三人称カメラだけが残る。
    camera.region = crab.region = world.regionAt(crab.x, crab.y + crab.radius, crab.z);
    lighting.set(FIELD_TRIAL === 'desk' ? 'bed' : FIELD_TRIAL === 'household'||FIELD_TRIAL==='workshop' ? 'living' : 'fish', true);
    if (FIELD_TRIAL !== 'desk') {
      // 大きな個体の背から脚先まで見えるよう、比較槽内では斜め上から開始。
      const school = FIELD_TRIAL === 'shoal';
      camera.adventure.pitch = FIELD_TRIAL === 'reef' || school ? .94 : .58;
      camera.adventure.zoom = school ? 7.8 : Math.min(7.8, 3.2 * trial.scale);
      if(FIELD_TRIAL==='machines'){
        camera.adventure.yaw=0;
        camera.adventure.pitch=.88;
        camera.adventure.zoom=benchMode==='lift'?6.2:4.1;
        lighting.set('bed',true);
      }
      if(FIELD_TRIAL==='workshop'){
        camera.adventure.yaw=params.get('start')==='plug'?Math.PI/2:0;
        const start=params.get('start')??'tin';
        const shots:Record<string,[number,number]>={
          hose:[.9,5.4],tin:[.64,3.65],drawer:[.88,7],box:[.78,5.6],door:[.42,5.8],pedal:[.62,3.15]
        };
        const [pitch,zoom]=shots[start]??[.55,2.7];
        camera.adventure.pitch=pitch;
        camera.adventure.zoom=zoom;
        lighting.set('fish',true);
      }
      if (FIELD_TRIAL === 'household') {
        camera.adventure.yaw = Math.PI/2;
        camera.adventure.zoom = 5.4;
        // 棚の下では床の隙間を、マットの下では水面に向かう面を見通す。
        if(params.get('start')==='floor') {
          camera.adventure.pitch=.28;
          camera.adventure.zoom=2.8;
        } else if(params.get('start')!=='hose') {
          camera.adventure.pitch=.44;
          camera.adventure.zoom=2.45;
        }
      }
      LIGHT_TUNE.ambient = Math.max(FIELD_TRIAL === 'nursery' || school ? .94 : .45, LIGHT_TUNE.ambient);
    }
  }
  const nursery = trial && FIELD_TRIAL === 'nursery' && tanks.comparison
    ? (await import('./AquaNurseryView')).mountNursery(tanks.comparison, view,
      FIELD.test || params.has('nosave') || params.has('dev'), () => { input.releaseAll(); pad.clear(); })
    : null;
  const board = devOn && !STUDIO
    ? new DevBoard(dev, perf, {
        playerSettings: () => audioMenu.toggle(true),
        temporary: !!trial || labTrial || !!tool,
        initialCategory: tool && dev.categories().includes(params.get('category') ?? '') ? params.get('category')! : play ? 'カニの移動' : 'カメラ',
        openHub: IS_APP ? undefined : openHub,
        tuneActions: cat => cat === LOOK_CATS.light ? lightActions : [],
        tuneNote: (cat) => {
          if (cat === LOOK_CATS.post) return 'ピクセル解像度（ドットの大きさ）・画面の解像度の上限は「描画と電力」にあります';
          if (!Object.values(CRAB_MODEL_CATEGORIES).includes(cat)) return '';
          return `三角ポリゴン数（現在の設定） ${modelTris()}`;
        },
        state: () => ({
          crab: { x: crab.x, y: crab.y, z: crab.z, heading: crab.heading, state: crab.state, region: crab.region, ...crab.climbInfo },
          focus: focus.snapshot(), camera: { view: camera.view, mode: camera.mode, fp: camera.fpW, yaw: camera.yaw },
          grab: { R: { state: grab.state, held: grab.held?.name ?? null, warn: grab.warn }, L: { state: grabL.state, held: grabL.held?.name ?? null, warn: grabL.warn } },
          enemy: { state: enemy.cf.state, present: enemy.cf.present, x: enemy.cf.x, z: enemy.cf.z, hold: enemy.cf.claws.map((k) => k.hold), force: enemy.tug.force }, limbsLost: limbs.lost,
          eat: eat.phase, nutrition: eat.nutrition.total, sand: crab.sandHeld, holes: world.dig.count, save: saver.state, prefs: uiPrefs.prefs, autoQuality: { ...autoQ },
          debug: { paused: dbgPaused, saveStopped: dbgSaveStop, spawned: dbgTools?.spawned.map((s) => s.label) ?? [] },
          // 直近の操作入力と内部状態（10 回 / 秒・30 秒分。cols の順の配列）とボードの操作
          life: { fish: lifeInfo('fish'), shrimp: lifeInfo('shrimp') },
          debugLog: dbgTools?.log.dump() ?? null,
          // 引っ掛かりの記録（移動入力があるのに進めない状態が続いた・ボードの「テスト」で記録した。CrabController.captureStuck）
          stuck: { count: crab.blockCount, blockedFor: crab.blockedFor, log: crab.stuckLog },
        }),
        perfInfo: () => {
          const c = view.renderer.domElement, P = view.pipeline, SS = SCALE_STATS;
          let awake = 0;
          for (const pr of props.props) if (pr.awake) awake++;
          return {
            '描画の解像度': `画面 ${c.width}×${c.height}（倍率 ${view.renderer.getPixelRatio().toFixed(2)} / 端末 ${window.devicePixelRatio}）・ドット ${P.lowW}×${P.lowH}（1 ドット = 画面 ${P.scale} px）・後処理 ${P.lowPost ? 'ドットごと' : '画面の画素ごと'}`,
            '描画の数': `${drawStats.calls} 回・パス ${view.stats.passes}・三角形 ${(drawStats.tris / 1000).toFixed(0)}k・点 ${(drawStats.points / 1000).toFixed(1)}k・円盤 ${(view.stats.surfels / 1000).toFixed(0)}k`,
            'GPU の時間': perf.gpuWhy ? `測れない：${perf.gpuWhy}` : '測れる',
            '物理の数': `動いている物 ${awake} / ${props.props.length}・景色の小石 ${decor.count - decor.stats.thinned} / ${decor.count}・泡 ${view.stats.bubbles}`,
            '小魚': lifeText('fish'),
            'エビ': lifeText('shrimp'),
            '生き物': `小魚の更新間引き ${life.lodSkipped}・ゴカイ ${worms.worms.filter((w) => !w.absent).length}${buddy.absent ? '' : '・スナモグリ 1'}・${fresh.counts()}`,
            'カニの三角形': modelTris(),
            '描画の上限': `${effectiveFpsCap() || '画面'}${autoQ.level ? `（自動で ${autoQ.level} 段下げ中）` : ''}・画質 ${uiPrefs.prefs.quality}`,
            '自動の画質': RUNTIME.autoQuality ? (autoQ.level ? `下げ中：${autoItems().join('・')}（変更 ${autoQ.changes} 回・下限 ${RUNTIME.autoMax} 段・目標 ${RUNTIME.autoTarget || '描画の上限'}）` : `入（下げていない・下限 ${RUNTIME.autoMax} 段）`) : '切（手動の設定）',
            '区画・視野外': SCALE.on ? `静的な物 ${SS.cellsDrawn} / ${SS.cells} 区画（視野外 ${SS.cellsCulled}・段 ${SS.cellLod.slice(0, 2).join(' / ')}）・円盤 ${SS.surfelCellsDrawn} / ${SS.surfelCells} 区画（段 ${SS.surfelLod.join(' / ')}）` : '切（変更前の方式）',
            '生き物の描画': SCALE.on ? `個体 ${SS.inst - SS.instCulled} / ${SS.inst}（視野外 ${SS.instCulled}・段 ${SS.instLod.slice(0, 3).join(' / ')}）・ほかのカニ等 ${SS.boned - SS.bonedCulled} / ${SS.boned}（段 ${SS.bonedLod.slice(0, 3).join(' / ')}）` : '切',
            '更新の細かさ': `毎刻み ${simLast[0]}・間引く ${simLast[1]}・休む ${simLast[2]}（1 フレームあたり・近く ${SIM.near || '間引かない'} m / 遠く ${SIM.far} m）・物 動いている ${awake} / 止まって眠る ${props.props.length - awake}`,
          };
        },
        meta: () => ({ ua: navigator.userAgent, dpr: window.devicePixelRatio, view: `${window.innerWidth}x${window.innerHeight}`, app: IS_APP, touch, quality: uiPrefs.prefs.quality, autoLevel: autoQ.level, fpsCap: effectiveFpsCap() }),
        errors: () => [...recentErrors, ...diagLog.slice(-20)],
        save: async (text, name) => {
          try {
            return (await saveTextFile(text, name)) === 'saved';
          } catch (e) {
            toast(`保存できません：${(e as Error).message}`);
            return false;
          }
        },
        open: IS_APP ? async () => (await openTextFile(2_000_000))?.text ?? null : null,
        extraTabs: [{ id: 'creative', label: 'クリエイティブ', mount: el => creativeBoard!.mount(el), tick: () => creativeBoard!.tick() }, { id: 'compare', label: '描画比較', mount: el => compareBoard!.mount(el), tick: () => compareBoard!.tick() }, padConfigTab(dev, pad, toast, ['視点']), { id: 'test', label: 'テスト', mount: (el) => dbgTools!.mount(el), tick: () => dbgTools!.render() }, { id: 'creatures', label: '生き物検証場', mount: (el) => creatureLab!.mount(el), tick: () => creatureLab!.tick() }, { id: 'growth', label: '成長', mount: (el) => mountGrowthTab(el), tick: () => growthTabTick() }, { id: 'enemy', label: '外敵', mount: (el) => mountEnemyTab(el), tick: () => enemyTabTick() }, { id: 'flex', label: '柔軟物', mount: el => flexBoard.mount(el), tick: () => flexBoard.tick() }, { id: 'equip', label: '設備', mount: (el) => mountEquipTab(el), tick: () => equipTabTick() }, { id: 'lineage', label: '繁殖・個体', mount: (el) => mountLineageTab(el), tick: () => lineageTabTick() }, { id: 'field', label: 'フィールド', mount: (el) => fieldEd!.mount(el), tick: () => fieldEd!.tick() }],
        toast,
        onHover: (over) => (input.mouseBlocked = over),
      })
    : null;
  if (labTrial && board) {
    if ((!play || params.has('species')) && !LANDSCAPE_LAB) board.openTab(params.has('flex') ? 'flex' : 'creatures');
    lighting.set('fish', true);
  }
  if (LANDSCAPE_LAB && board && fieldEd && !FIELD.test && !FIELD.local) {
    board.openTab('field');
    fieldEd.openLandscape();
  } else if(LANDSCAPE_LAB && board && fieldEd){
    board.setState('min');
    const edit=document.createElement('button');
    edit.className='ls-return';
    edit.textContent='景観に戻る';
    edit.onclick=()=>{board.openTab('field');fieldEd.openLandscape();};
    document.body.append(edit);
  } else if (params.has('editor') && board && fieldEd) {
    board.openTab('field');
    if (params.get('editor') === 'studio' && !FIELD_TRIAL && !visitWorld) {
      fieldEd.setActive(true);
      fieldEd.openStudio();
    } else fieldEd.openCatalog(params.get('editor') === '1' ? '' : params.get('editor')!);
    // 反映後のリロードは通常のプレイで開始する。
    const url = new URL(location.href);
    url.searchParams.delete('editor');
    url.searchParams.delete('tools');
    history.replaceState(history.state, '', url);
  } else if (tool && board) {
    board.openRegisteredTab(tool);
  }
  readyToReturn = true;
  if(archiveLog){
    document.title='潮汐書庫 ｜ 水槽探検';
    if(visitor){
      const rec=structuredClone(visitor.record);
      lineage.recs[0]={...rec,test:false,body:null};
      lineage.activeId=rec.id;
      const {x,y,z,heading,sand,tool}=captureBody();
      applyBody({...structuredClone(visitor.body),x,y,z,heading,sand,tool});
    }
    if(loaded.status!=='ok')crab.heading=Math.PI;
    camera.frameSubject(crab,4.3,.18);
    settings.dither*=.4;
    settings.colorLevels=Math.max(22,settings.colorLevels);
  }
  const archive=archiveLog ? new (await import('./ArchiveGame')).ArchiveGame(archiveLog,view,crab,camera,
    gather,()=>!!(grab.held||grabL.held),()=>limbs.has('clawR')&&!grab.held?rig.pinch:
      limbs.has('clawL')&&!grabL.held?rig.pinchL:null,()=>audio.cue('switch',.32)) : null;
  if(archive){
    input.onPress('KeyB',archive.beam);
    input.onPress('KeyN',archive.warp);
  }
  // ブラウザの通常プレイでは hub/access が再読み込みなしで総合メニューを開く。
  if (board || IS_APP) secretGesture(() => {
    if (hub.open) return;
    if (!devOn) {
      if (explicitTitle) return;
      setDevMode(true);
      location.reload();
    } else board?.setState('open');
  });
  /** フレームの最後：自動の画質・ボード・画面の性能 */
  const afterFrame = (dtRaw: number, cpu: number) => {
    // GPU の時間は、見ている（性能・記録タブを開いている・画面に性能を出している・記録中・負荷の比較中）ときだけ測る
    if (perf.gpuTimer) perf.gpuTimer.enabled = !!board?.showsPerformance || RUNTIME.perfHud || loadStop.running || perf.recording !== null;
    autoQuality(dtRaw);
    view.measureComparison=!!board?.showsComparison || perf.recording!==null;
    board?.update(dtRaw);
    // 開いている比較タブは DevBoard.update が更新する。
    compareBoard?.updateBadge();
    perfHudT += dtRaw;
    perfHud.classList.toggle('show', RUNTIME.perfHud);
    if (RUNTIME.perfHud && perfHudT > 0.25) {
      perfHudT = 0;
      const s = perf.summary(1);
      perfHud.textContent = `${s.fps.toFixed(0)} FPS ${s.frameAvg.toFixed(1)}ms CPU ${cpu.toFixed(1)}ms${s.gpuAvg !== null ? ` GPU ${s.gpuAvg.toFixed(1)}ms` : ''}${autoQ.level ? ` 自動${autoQ.level}（${autoItems().at(-1)}）` : ''}`;
    }
  };
  if (meshUi) {
    const { ObservationWindow } = await import('./AquaObservationWindow');
    observation = new ObservationWindow(view, () => ({
      name: lineage.active.name, generation: lineage.active.gen, molts: growth.molts,
      hardness: Math.round(100 * (1 - growth.soft)), nutrition: eat.nutrition.total, next: growth.nextAt(),
    }), () => { input.releaseAll(); pad.clear(); }, () => statusPanel.isOpen || crabPanel.isOpen || death.t >= 0 || picker.isOpen);
  }
  const hints = front && choice && new AquaHints(front, touch, choice.fresh ? choice.hints : null, created, choice.slot);
  let grabHeldLNow = false;
  let time = 0;
  let last = performance.now();
  let acc = 0, frames = 0, hudT = 0, frameMax = 0, frameMaxShown = 0;
  function syncCrabModel(restoring=false) {
    if (modelDirty) {
      if (play) model.kind = 0;
      modelDirty = false;
      const key = meshKey();
      if (activeModel !== model.kind || modelKey !== key) {
        const next = readShape();
        const reposition = !modelKey || JSON.stringify(next) !== JSON.stringify(shape);
        shape = next;
        view.crabMeshScale = effScale();
        view.setCrabMesh(meshForModel());
        activeModel = model.kind;
        modelKey = key;
        if (reposition) {
          crab.shape = shape;
          world.contactRadius = crab.radius;
          rig.setShape(shape);
          grab.setClawShape(shape, 'R');
          grabL.setClawShape(shape, 'L');
          rig.update(0, crab);
        }
      }
      if(!restoring) board?.refreshTuneNote();
    }
  }
  /** 描くまでに進めた時間（固定の刻みで何回か進めた分。泡・砂の効果を描くときに渡す） */
  let renderDt = 0;
  const panelPad = new PanelPad();
  /** draw = このフレームで描く（固定の刻みで 2 回進めるときは最後だけ）。frameDt = 実際のフレームの間隔（FPS の数え方） */
  const tick = (dtRaw: number, draw = true, frameDt = dtRaw, alpha = 1) => {
    if (selected !== requested && (requested === 'legacy' || skins.real) && molt.t < 0 && death.t < 0) {
      selected = requested;
      modelDirty = true;
    }
    syncCrabModel();
    // 抜けた瞬間の「間」（hitStop の間だけ時間を 1/4 に）
    if (hub.open && !room?.member) return;
    const slow = hitStop > 0 ? 0.25 : 1;
    if (hitStop > 0) hitStop -= Math.min(dtRaw, 0.05);
    // 最初の描画は loop の前にも通る。開始・再開を決めたボタンは離すまでゲームへ渡さない。
    const dialog = album?.open ? album.root : room?.dialog.open ? room.dialog : visits?.paused ? visits.dialog : null;
    const overlay = dialog ?? (saveMenu.isOpen ? saveMenu.panel : friendPanel?.isOpen ? friendPanel.panel : null);
    const panel = (!statusPanel.isOpen || album?.open) && !crabPanel.isOpen && !front?.m.blockPad && panelPad.poll(overlay, () => {
      if (dialog) dialog.close();
      else if (saveMenu.isOpen) saveMenu.back();
      else friendPanel?.open(false);
    }, pad.index);
    if (panel && statusPanel.isOpen) statusPanel.resetPad();
    if (!panel && !front?.m.blockPad) {
      if (!guide?.open) statusPanel.pollPad(dtRaw, pad.index);
      if (!statusPanel.isOpen && !debug.freeze && !creative?.mode) crabPanel.pollPad(pad.index);
      if (!statusPanel.isOpen && !statusPanel.padHold && !fieldEd?.active && !crabPanel.isOpen && !crabPanel.padHold && (!debug.freeze || creative?.mode)) pad.poll(dtRaw, !!creative?.mode);
    }
    if (!room?.member && (front?.paused || visits?.paused || saveMenu.isOpen)) {media?.pause(true);return;}
    if (creative?.mode && !fieldEd?.active) {
      creative.step(Math.min(dtRaw, 0.05), input);
      equip.updatePower(dtRaw);
      if (creative.mode === 'crab') rig.update(0, crab);
    }
    const freezeForStatus = statusPanel.isOpen && !room?.member;
    const dt = debug.freeze || creative?.mode || freezeForStatus ? 0 : Math.min(dtRaw, 0.05) * slow;
    time += dt;
    renderDt += dt;
    if (!debug.freeze && !creative?.mode && !freezeForStatus) {
      // ゲームパッド：左スティック・ボタン・トリガー・右スティックを Input と左右の鋏へ
      // （カニの一覧・繁殖の選択を開いている間と、閉じたボタンが離されるまでは、パッドの通常の割り当てを止める）
      // 挟む：PC は E（押している間）、スマホは「挟む」スイッチ（たたくと閉じ、もう一度で開く）、ゲームパッドは右トリガー。
      // 小石・貝殻・重い石も、景色の小石・貝殻も、巣穴から見えている触角も、岩・流木も同じ操作。左の鋏は左トリガー
      // 左のハサミ：Q（押している間）・スマホの左の「挟む」スイッチ・左トリガー（2026-11-28：PC・スマホでも使える）
      const inFocus = focus.on;
      if (!inFocus) {
        if (pad.clawL || input.isDown('KeyQ')) takeHand(true);
        if (pad.clawR || input.isDown('KeyE')) takeHand(false);
      }
      const grabHeld = molt.t < 0 && !crabPanel.isOpen && !inFocus && (input.touchGrabLatch || input.isDown('KeyE') || pad.clawR || pad.lockR || debug.hold);
      const grabHeldL = molt.t < 0 && !crabPanel.isOpen && !inFocus && (input.touchGrabLatchL || input.isDown('KeyQ') || pad.clawL || pad.lockL || debug.holdL);
      grabHeldLNow = grabHeldL;
      // 握る強さ（通常モード）：トリガーの押し込み（0.35 で閉じる）を 0.25〜1 にする。ボタン・キーは 1
      if (!inFocus) {
        grab.squeeze = pad.clawR && pad.analog && !input.isDown('KeyE') && !input.touchGrabLatch && !debug.hold ? clamp((pad.clawRv - 0.2) / 0.7, 0.25, 1) : 1;
        grabL.squeeze = pad.clawL && pad.analog && !input.isDown('KeyQ') && !input.touchGrabLatchL && !debug.holdL ? clamp((pad.clawLv - 0.2) / 0.7, 0.25, 1) : 1;
      }
      // 腕の向き（ゲームパッドの右スティック・E を押したままのマウス = 両方。Q を押したままのマウス = 左だけ）
      const aim = inFocus ? { x: 0, y: 0 } : input.armAim();
      const aimQ = inFocus ? null : input.armAimL();
      grab.aiming = Math.hypot(aim.x, aim.y) > 0.15;
      grabL.aiming = grab.aiming || (!!aimQ && Math.hypot(aimQ.x, aimQ.y) > 0.15);
      let aimL = aimQ ?? { x: aim.x, y: aim.y };
      // B 方式（パッド）：トリガーを押している間、そのハサミを視点の向きへ（視点を動かすと付いてくる）。押していない方は構えのまま
      if (!inFocus && PAD_TUNE.clawStyle === 1 && pad.connected) {
        const P = camera.pose, dx = P.target[0] - P.pos[0], dy = P.target[1] - P.pos[1], dz = P.target[2] - P.pos[2];
        const l = Math.hypot(dx, dy, dz) || 1, h = crab.heading, T = PAD_TUNE;
        const lat = (dx * -Math.cos(h) + dz * Math.sin(h)) / l, fwd = (dx * Math.sin(h) + dz * Math.cos(h)) / l;
        const hff = { x: clamp(Math.atan2(lat, Math.max(0.05, fwd)) * T.hffYaw, -1, 1), y: clamp((dy / l + T.hffPitch0) * T.hffPitch, -1, 1) };
        if (!input.armAimExtra && !input.isDown('KeyE')) {
          aim.x = pad.hffR ? hff.x : 0;
          aim.y = pad.hffR ? hff.y : 0;
        }
        if (!aimQ) aimL = pad.hffL ? { ...hff } : { x: 0, y: 0 };
        grab.aiming = Math.hypot(aim.x, aim.y) > 0.15;
        grabL.aiming = Math.hypot(aimL.x, aimL.y) > 0.15;
      }
      // 狙いの補助（腕）：手で向けていない・閉じている・まだ挟んでいない間は、近くの挟める物の方へ腕を下げる・横へ向ける
      // （ふだんの構えは体の右 0.06・高さ 0.33。体の向きは下の face で物へ向く。左の鋏は左へ 0.06）
      for (const [G, A, held, sx] of [[grab, aim, grabHeld, 1], [grabL, aimL, grabHeldL, -1]] as const) {
        const na = G.near?.at;
        if (G.aiming || !held || G.held || !na) continue;
        // （吸着の強さ CLAW_TUNE.snap：1 = 物の方へ腕を向けきる。小さいほど控えめに向ける）
        const dx = na[0] - crab.x, dz = na[2] - crab.z, h = crab.heading, k = Math.min(CLAW_TUNE.snap, 1.5);
        A.x = clamp(k * (dx * -Math.cos(h) + dz * Math.sin(h) - 0.06 * sx) / 0.13, -1, 1);
        A.y = clamp(k * (na[1] - crab.y - 0.33) / 0.12, -1, 1);
      }
      rig.armAim.x = aim.x;
      rig.armAim.y = aim.y;
      rig.armAimL = aimL;
      // 集中モード：左右の鋏の目標・開閉（カニの姿勢を決める前に。届く範囲は前のフレームの付け根で決める）
      focus.update(dt, ...(((c) => [c.R, c.L])(focusCtls(dt)) as [ClawCtl, ClawCtl]), input);
      // 仲間・巣穴（触角の出具合・引っ張っている間の体。引っ張っている間はカニを穴へ向け、穴の上に乗せない）
      const br = buddy.update(dt, crab);
      showPrompt((grab.busy && !grab.holdingCreature) || (grabL.busy && !grabL.holdingCreature) ? null : br.prompt);
      onBuddyEvents();
      // ゴカイ（挟まれていない個体。挟まれている個体は鋏の側 GrabSystem.post で進む）
      worms.update(dt, { x: crab.x, y: crab.y + crab.radius, z: crab.z, speed: crab.speed, grounded: crab.grounded, vy: crab.vy, inTank: crab.region === 'tank' }, world.dig.stats.carves + world.dig.stats.fills);
      onWormEvents();
      // 巣穴からゴカイを引っ張っている間も、スナモグリと同じくカニは巣穴の口へ向き、口の上に乗らない
      const wt = wormTug();
      const pull = br.pull ?? (wt ? { x: wt.w.mouth[0], z: wt.w.mouth[2], t: clamp(wt.w.load, 0, 1) } : null);
      // 狙いの補助：「挟む」を押している（閉じている）がまだ挟んでいない間は、鋏の側を近くの挟める物へ向け直す
      // （横歩きで横を向いていても届く。巣穴の触角は少し遠くからでも向く）。押していないときは向きを変えない（勝手につかまない）
      const [bx, , bz] = buddy.burrow;
      const nearAt = grab.near?.at ?? grabL.near?.at ?? null;
      const face = !(grabHeld || grabHeldL) || grab.held || grabL.held || grab.aiming ? null
        : br.prompt?.kind === 'peek' && Math.hypot(crab.x - bx, crab.z - bz) < 0.9 ? { x: bx, z: bz }
        : nearAt ? { x: nearAt[0], z: nearAt[2] } : null;
      // V キー：離したら次の視点、長く押したら一覧（第 6 段階）
      if (vDown >= 0) {
        if (input.isDown('KeyV')) {
          vDown += dtRaw;
          if (vDown > 0.4 && vDown < 1e6) {
            picker.open();
            vDown = 1e6;
          }
        } else {
          if (vDown < 1e6) cycleView(1);
          vDown = -1;
        }
      }
      // 水草を挟んでいる間の食事ボタン：抜く・ちぎる（第 6 段階。引くだけでは抜けない。押した瞬間だけ）
      const eatNow = input.isEatHeld() && molt.t < 0 && !crabPanel.isOpen;
      const digNow = (input.isDigHeld() || debug.dig) && !eatNow;
      const pg = plantGrabR.holding ? plantGrabR : plantGrabL.holding ? plantGrabL : null;
      const freshPress = eatNow && !eatWas;
      const hasMeal = freshPress && eatClaws().some(claw => claw.target?.kind === 'food');
      if (freshPress && pg && !hasMeal) {
        const r = pg.twist();
        onTwist(r, pg);
        twistLatch = true;
        twistWeak = r === 'weak' ? pg : null;
      } else if (eatNow && twistWeak && twistWeak === pg && pg.tension >= pg.uprootNeed) {
        // 引きが足りずに押した後も、押したまま引き続ければ、張りが届いた所で抜き始める（押し直さなくてよい。実機レビュー 2026-12-14）
        onTwist(pg.twist(), pg);
        twistWeak = null;
      }
      if (!eatNow || !pg) twistWeak = null;
      // プラナリアを挟んでいる間の食事ボタン：大きい個体は切る（小さい切れ端は食べる）。押した瞬間だけ
      const fg = grab.holdingCreature === freshGrabR ? freshGrabR : grabL.holdingCreature === freshGrabL ? freshGrabL : null;
      if (freshPress && !pg && fg?.held?.kind === 'planaria' && eat.phase === 'idle' && fg.cut()) twistLatch = true;
      if (!eatNow) twistLatch = false;
      eatWas = eatNow;
      // 食事（前のフレームの食べる動き）を姿勢・鋏へ
      syncFeed();
      // 両方のハサミが無い：掘るボタンを押している間、口で底・岩の表面の餌をついばむ（少しずつ栄養。詰まない）
      // 幼体：立ち止まっている間、底・岩の表面の小さな餌をついばむ（小さな体でも育てる。成体の段階には効かない量）
      if (growth.juv > 0 && crab.grounded && crab.speed < 0.05 && crab.region === 'tank' && molt.t < 0 && eat.phase === 'idle' && dt > 0) graze(JUV_TUNE.graze * dt);
      if (enemy.clawless && (digNow || eatNow) && crab.grounded && crab.region === 'tank' && molt.t < 0 && dt > 0) {
        graze(LIMB_TUNE.grazeRate * dt);
        rig.feed.mouth = 0.5 + 0.5 * Math.sin(time * 9);
        rig.feed.palp = 1;
      }
      // （水草を挟んでいる間は、正面（鋏の側）を挟んだ所へ向けたまま下がる・回り込む：背を向けて鋏が届かなくならない）
      // 切り替えた直後の移動の基準：倒したままなら前の視点の向き（離す・大きく倒し直すまで）
      // 集中モード：カニはその場に留まる（移動・走る・跳ぶ・掘るは使わない。物の反作用・水流では少し動く）
      // （腕を伸ばしきっても届かない向きへは、ゆっくり寄る：AquaClawFocus.bodyMove。世界の向き → スティックの向き）
      let bm: readonly number[] = focus.bodyMove, bml = Math.hypot(bm[0], bm[1]);
      const cyaw = camera.yaw;
      // （寄る先に物・箱・岩があれば寄らない：積んだ物へ体をぶつけて崩さない）
      // （今いる所より近くに面がある＝寄る先に何か立っている。乗っている床・石の床そのものは止めない：体の中心から床までは
      //   ちょうど体の半径なので、半径との比べだけでは、石の床の上では一度も寄れなかった）
      const here = bml > 1e-4 && FOCUS_TUNE.terrainProbe ? world.contactSolid(crab.x, crab.y + crab.radius, crab.z) : 1;
      // 集中モードのカメラ：画面の左右のドラッグ = カニの向きを変える（カメラは正面に付いてくる。AquaCamera.yawLock）。上下は自由。
      // 向きを変える速さは camTurnMax まで・挟んだ物が強く引っ張られている間は弱める（把持・物理が破綻しない）
      const lockYaw = inFocus && FOCUS_TUNE.camLock && camera.mode === 'adventure';
      if (lockYaw && dt > 0) {
        focusYawPend = clamp(focusYawPend - input.dragDX * (camera.fpW > 0.5 ? 0.004 : 0.006), -1.2, 1.2);
        if (!crab.climbing && crab.tumbleT <= 0) {
          let st = 0;
          for (const G of [grab, grabL]) if (G.state === 'holding') st = Math.max(st, G.stretch);
          const rate = FOCUS_TUNE.camTurnMax * (grab.state === 'holding' || grabL.state === 'holding' ? FOCUS_TUNE.camTurnHold : 1) * clamp(1 - (st - 0.04) / 0.08, 0.15, 1);
          const dh = clamp(focusYawPend, -rate * dt, rate * dt);
          focusYawPend -= dh;
          const h = crab.heading + dh;
          crab.heading = Math.atan2(Math.sin(h), Math.cos(h));
        }
      } else focusYawPend = 0;
      // 左右の腕のねじりで体の向きを変える（AquaClawFocus.bodyTurn。地面の上・壁に張り付いていないときだけ）
      if (inFocus && focus.bodyTurn !== 0 && dt > 0 && !crab.climbing && crab.tumbleT <= 0) {
        const h = crab.heading + focus.bodyTurn * dt;
        crab.heading = Math.atan2(Math.sin(h), Math.cos(h));
      }
      // （動かせる箱は、体の球を寄る向きへ 8 cm 進めた所で測る：下の地形の測り方は体の中心の高さ・14 cm 先なので、低い積み木の列を
      //   見落として、体で押しのけていた）
      // （2026-11-29：地形の先の確かめ（terrainProbe）は既定で使わない。体の中心の高さで 14 cm 先を測るので、上り坂・段差・岩の前では
      //   いつも「塞がっている」になり、寄れなかった。地形は通常のモードと同じ接地・段差の乗り越え・壁登り（CrabController）に任せる。
      //   動かせる箱（積み木など）だけは先に確かめて、体で押しのけない）
      const clear = (dx: number, dz: number, l: number) =>
        (!FOCUS_TUNE.terrainProbe || world.contactSolid(crab.x + (dx / l) * 0.14, crab.y + crab.radius, crab.z + (dz / l) * 0.14) > Math.min(crab.radius + 0.03, here - 0.02)) &&
        props.movableDist(crab.x + (dx / l) * 0.08, crab.y + crab.radius, crab.z + (dz / l) * 0.08, crab.y + FOCUS_TUNE.stepTop, FOCUS_TUNE.pushMass) > crab.radius + (shuffleBlockT > 0 ? 0.05 : 0.03);
      // （低い積み木（上面が stepTop より低い）は、通常の接地・段差の乗り越えで上に乗る・またぐ。軽い物（pushMass 未満）は体で押して進む
      //   ＝ AquaGrab の体の押し出しと同じ。塞がったら blockHold 秒は塞がったまま・離れる距離も広く：境目で寄る・止まるを繰り返して震えない）
      let shuffle = inFocus && bml > 0.03 && shuffleBlockT <= 0 && clear(bm[0], bm[1], bml);
      // 寄る向きに物があれば、体の横向き（カニは横へ歩く）の分だけで寄る（前の積み木の列に体を当てずに、横の物へ腕を届かせる）
      if (inFocus && bml > 0.03 && !shuffle) {
        const sx = -Math.cos(crab.heading), sz = Math.sin(crab.heading), d = bm[0] * sx + bm[1] * sz;
        if (Math.abs(d) > 0.03 && clear(sx * d, sz * d, Math.abs(d))) {
          bm = [sx * d, sz * d];
          bml = Math.abs(d);
          shuffle = true;
        }
      }
      if (inFocus && bml > 0.03 && !shuffle && shuffleBlockT <= 0) shuffleBlockT = FOCUS_TUNE.blockHold;
      else if (shuffleBlockT > 0) shuffleBlockT = bml > 0.03 ? shuffleBlockT - dt : 0;
      // 集中モードの体の移動（パッド：標準は L3 を押している間の左スティック。挟んでいる物は持ったまま）
      // （スマホの 4 本指：左の領域に指 1 本 = 体の移動。パッドと同じ扱い）
      const tbm = focusTouch && FTOUCH_TUNE.layout === 1 ? focusTouch.bodyMove : null;
      const fm = tbm && Math.hypot(tbm.x, tbm.y) > Math.hypot(pad.focusMove.x, pad.focusMove.y) ? tbm : pad.focusMove, fmOn = inFocus && Math.hypot(fm.x, fm.y) > 0.05;
      const mv = !inFocus ? input.moveAxis() : fmOn ? { x: fm.x, y: fm.y } : shuffle ? { x: bm[0] * Math.cos(cyaw) - bm[1] * Math.sin(cyaw), y: -bm[0] * Math.sin(cyaw) - bm[1] * Math.cos(cyaw) } : { x: 0, y: 0 };
      const riding=machines&&crab.grounded?props.fieldAt([crab.x,crab.y,crab.z],.1):null;
      const driver=riding&&machines?.group(riding);
      const steering=driver?.direction && driver.wheels.length && !inFocus ? mv.x : 0;
      if (moveLatch && (Math.hypot(mv.x, mv.y) < 0.2 || Math.abs(Math.atan2(Math.sin(Math.atan2(mv.x, mv.y) - moveLatch.ang), Math.cos(Math.atan2(mv.x, mv.y) - moveLatch.ang))) > 1.0)) moveLatch = null;
        // （集中モード：脚を踏ん張ってその場に留まる。挟んだ物の反作用で体が横へ流されない）
      const escapeR = enemy.escapeTow(grab), escapeL = enemy.escapeTow(grabL);
      const towAll = mergeTow(mergeTow(escapeR ? null : grab.bodyTow, escapeL ? null : grabL.bodyTow), eat.feedW > 0 ? { ax: 0, ay: 0, az: 0, slow: eat.slow } : null);
      const tow0 = inFocus && towAll ? { ax: 0, ay: towAll.ay, az: 0, slow: towAll.slow } : towAll;
      // 外敵に挟まれている：その力は集中モードでも横へ効く（踏ん張れるのはカニの引く力まで：driveCap）
      const foe = enemy.step(dt, !inFocus && input.isRunning(), Math.hypot(mv.x, mv.y) > 0.2);
      const tow = mergeTow(tow0, mergeTow(foe.tow, mergeTow(escapeR, escapeL)));
      // （カニ自身の体・脚の当たりは、挟んでいる箱を数えない：自分の持つ板に乗って浮かない）
      props.skipHeld = true;
      const moltOn = moltStep(dt) || deathStep(dt) || crabPanel.isOpen;
      crab.digRight = limbs.has('clawR') && !grab.held;
      crab.digLeft = limbs.has('clawL') && !grabL.held;
      const working = !moltOn && !inFocus && digNow;
      if (working) audio.warm(crab.tool === 'fill' ? 'fill' : 'dig');
      rig.displayTarget = shape.articulate && !moltOn && !working && !inFocus && !grabHeld && !grabHeldL
        && !grab.busy && !grabL.busy && (input.isDown('KeyY') || touchUi?.displayHeld) ? 1 : 0;
      const handsBusy = moltOn || working || inFocus || grabHeld || grabHeldL || grab.busy || grabL.busy || eat.feedW > .01;
      const moving=Math.hypot(mv.x,mv.y)>.05;
      const ctx={props,graze,stopped:moltOn||death.t>=0,right:grab.holding,dig:working&&crab.tool!=='fill',jump:input.isJumpHeld(),
        freeL:!grabHeldL&&!grabL.busy,freeR:!grabHeld&&!grab.busy};
      const swim=play?.prepare(dt,crab,rig,limbs,world,handsBusy,!!rig.displayTarget,moving,ctx);
      if(!play && (abilityTrial || !FIELD_TRIAL && !meshUi && (ctx.dig || ability.flipping))){
        ability.update(dt,crab,rig,limbs,world,handsBusy,moving,ctx);
        showStone?.(crabMm(),false,false,ability.note);
      }
      rig.lifting = working && !!grab.held && !!grabL.held;
      rig.liftStrain = Math.max(grab.strain, grabL.strain);
      rig.workBlocked = working && !rig.lifting && !crab.digRight && !crab.digLeft;
      view.shedCapture = molt.t < 0;
      const allowBurst = !moltOn && !inFocus && !working && !input.padEat && !pull && death.t < 0;
      const burst = input.consumeDoubleRun(allowBurst);
      archive?.lift(dt,!moltOn&&!inFocus&&!working&&input.isJumpHeld());
      crab.update(dt, { burst, blockBurst: !allowBurst, move: moltOn ? { x: 0, y: 0 } : steering ? {x:0,y:mv.y} : mv, run: !moltOn && !inFocus && input.isRunning(), jumpHeld: !moltOn && !inFocus && (input.isJumpHeld() || !!swim), cameraYaw: debug.moveYaw ?? moveLatch?.yaw ?? camera.yaw, dig: working && (crab.digRight || crab.digLeft), digAim: debug.digAim ?? input.digAim(), pull: inFocus ? null : pull, face: inFocus ? { x: crab.x + Math.sin(crab.heading), z: crab.z + Math.cos(crab.heading) } : pg ? { x: pg.p[0], z: pg.p[2] } : (face ?? knock.face), tow, driveCap: foe.driveCap, support: rig.gait !== 'cycle' && rig.feet && rig.ikW > 0.5 ? rig.feet.support : null, lead: rig.gait === 'lead' || rig.gait === 'hybrid' });
      enemy.after(dt);
      if (enemy.tug.force <= 0) resistanceTime = 0;
      const fighting = activeLife();
      if (fighting && enemy.testOn === null && enemy.tug.force > 0 && (Math.hypot(mv.x, mv.y) > 0.2 || input.isRunning())) {
        const impulse = enemy.tug.force * Math.min(dt, Math.max(0, 5 - resistanceTime));
        resistanceTime += dt;
        eachPeriod(fighting, p => { p.resistance = (p.resistance ?? 0) + impulse; });
      }
      // 繁殖・複数の個体：操作していない個体・繁殖相手・卵（体どうしは重ならない：操作している個体を押し返す）
      friends.before(dt);
      lineage.update(dt, camera.pose.pos, { x: crab.x, z: crab.z, speed: crab.speed, radius: crab.radius,
        tank:tanks.at(crab.x,crab.y+crab.radius,crab.z)?.placement.id, inHome: inHomeTank() || lineage.mate?.practiceFloor !== undefined });
      friends.afterMove();
      {
        const [px, pz] = lineage.pushOut(crab.x, crab.z, crab.radius,crab.y);
        if (px || pz) {
          const nx = crab.x + px, nz = crab.z + pz;
          if (world.contactSolid(nx, crab.y + crab.radius, nz) > crab.radius * 0.85) {
            crab.x = nx;
            crab.z = nz;
          }
        }
      }
      lineageUi(dt);
      dbgTools?.log.tick(dt, time, () => [mv.x, mv.y, !inFocus && input.isRunning(), !inFocus && input.isJumpHeld(), grabHeld, grabHeldL, digNow, inFocus, crab.x, crab.y, crab.z, crab.vx, crab.vy, crab.vz, crab.heading, crab.state, crab.grounded, crab.climbing, grab.state, grabL.state, props.stats.awake]);
      camera.yawLock = lockYaw ? crab.heading + Math.PI : null;
      // （左右のドラッグはカニの向きへ渡したので、カメラ自身は回さない：camera.update が引く分を先に足しておく。触った判定は残す）
      if (lockYaw) camera.adventure.yaw += input.dragDX * 0.006;
      if (moltOn) moltBackOut(dt);
      if (!labTrial) fallErode.update(dt);
      sandFlow.update(dt);
      corpses.update(dt, enemy.cf.present ? enemy.cf : null);
      sandBack.update(dt);
      // 成長：硬化（濾過槽・管の中では止まる）・体の大きさに応じた倍率・管の口の格子（体が管を通れないときだけ閉じる。管の中では開けたまま）
      // （濾過槽のかごの上など、体の中心が上縁より少し上でも濾過槽の中とみなす）
      growth.paused = crab.region === 'sump' || crab.region === 'drain' || crab.region === 'return'
        || (crab.region === 'stand' && crab.x > SUMP.minX && crab.x < SUMP.maxX && crab.z > SUMP.minZ && crab.z < SUMP.maxZ && crab.y < SUMP.rimY + 0.1);
      growth.update(dt);
      growth.applyMul((+limbs.has('L3') + +limbs.has('R3')) * .5);
      {
        // （管を通れるかは管の内径と体の当たり判定で決まる。ここでは口をふさいでいる間の流れを弱めるだけ）
        const pr = growth.passRadius(crab.radius), S = world.stand;
        S.gate.drain = pr > S.drain.inner && crab.region !== 'drain';
        S.gate.ret = pr > S.ret.inner && crab.region !== 'return';
        S.gate.fall = pr > S.fall.inner && crab.region !== 'return';
        const sc = GROWTH_TUNE.softColor;
        // 体色：ソフトシェルの白っぽい色、硬いときは能力の色（砂固化型の砂色）
        const kc = lineage.colorOf(ABILITY), sk = growth.soft * GROWTH_TUNE.softTint;
        if (sk >= kc.k) view.crabSoftU.value.set(((sc >> 16) & 255) / 255, ((sc >> 8) & 255) / 255, (sc & 255) / 255, sk);
        else view.crabSoftU.value.set(((kc.c >> 16) & 255) / 255, ((kc.c >> 8) & 255) / 255, (kc.c & 255) / 255, kc.k);
        fitCamera();
        world.dig.radiusScale = growth.juv > 0 ? Math.pow(growth.size, JUV_TUNE.holePow) : 1;
        const canGrow = canGrowMolt();
        const can = canGrow || canRegenMolt();
        if (can && molt.t < 0) audio.warm('crack');
        moltBtn.style.display = !ARCHIVE && can && molt.t < 0 ? '' : 'none';
        const moltText = canGrow ? '脱皮する' : '再生の脱皮';
        if (moltBtn.textContent !== moltText) moltBtn.textContent = moltText;
        cutBtn.style.display = enemy.heldLimb() ? '' : 'none';
        if (can && growth.notified < lineage.active.life.molts) {
          growth.notified = lineage.active.life.molts;
          toast(`体がむずむずする…脱皮できそうだ（${touch ? '右上の「脱皮する」' : 'N キー / 右上の「脱皮する」'}）`);
        }
        // 砂の所持上限：いっぱいで掘ろうとしたら、ときどき知らせる
        fullToastT -= dt;
        if (crab.sandStats.fullBlocks !== lastFullBlocks) {
          lastFullBlocks = crab.sandStats.fullBlocks;
          if (fullToastT <= 0) {
            fullToastT = 8;
            toast('砂がいっぱいで掘れない。穴から出て、別の場所に盛って減らそう');
          }
        }
        const shells = hermits.shells.length ? [...fresh.shells, ...hermits.shells] : fresh.shells;
        view.extraProps = sheds.length || enemy.pieces.list.length || enemy.remains.props.length || corpses.list.length || equip.pellets.length ? [...shells, ...sheds, ...enemy.pieceProps, ...corpses.propList, ...equip.pellets] : shells;
        AquariumRenderer.setPal(view.crabPalU.value, lineage.palOf(lineage.active));
      }
      camera.update(dt, input, crab);
      // 挟む：鋏の構え → 体と鋏の姿勢 → 左右の鋏の状態 → 物・生き物を進める（ばね。2 本で 1 回）→ 動いた物へ鋏を伸ばし直す・生き物の体を置き直す
      // 壁のノック：手で鋏を使っている（挟む・狙う・食べる・集中モード）間はやめる。挟んでいる鋏は使わない
      knock.update(dt, crab, Math.atan2(mv.x, mv.y), crab.clinging || rig.displayTarget > 0 || inFocus || grabHeld || grabHeldL || grab.aiming || grabL.aiming || eat.feedW > 0 || eat.assist > 0.02 || digNow, { R: grab.state === 'idle' && limbs.has('clawR'), L: grabL.state === 'idle' && limbs.has('clawL') }, { anchorR: rig.anchor, anchorL: rig.anchorL, pinchR: rig.pinch, pinchL: rig.pinchL });
      Object.assign(rig.grip, grab.rigGrip());
      Object.assign(rig.gripL, grabL.rigGrip());
      applyAssist();
      knock.apply({ R: rig.grip, L: rig.gripL });
      rig.update(dt, crab);
      props.skipHeld = false;
      for (const sh of settlingSheds) if (props.settleShed(sh, crab, dt)) settlingSheds.delete(sh);
      const reqR = grab.pre(dt, grabHeld, crab, rig);
      const reqL = grabL.pre(dt, grabHeldL, crab, rig.left);
      const reqs = [reqR, reqL].filter((r) => r !== null);
      const rear=ability.rearGrip(crab,dt);
      if(rear) reqs.push(rear);
      for (const p of members) p.before(dt, room!.controls(p), reqs);
      const visitors = members.map(p => p.crab);
      const helper = friends.grip;
      helper?.before(dt,reqs);
      // 集中モード：開いている鋏の先で物を押せる（挟んでいる物は押さない）
      // （集中モードに入り切っている間だけ：戻るときに鋏がいつもの構えへ戻る途中で、横の物を払い飛ばさない）
      const tips = focus.on && focus.w > 0.95 ? [
        // （鋏の先の小さな球：挟める距離 FOCUS_REACH よりずっと小さく。近づくだけで物を押しのけて挟めない、を防ぐ）
        // （閉じていく途中の物・離した直後の物は押さない）
        // （目標は物の面から 1.2 cm 離すので、それより小さく：触れて止まっているだけの物は押さない。さらに押し込むと押す）
        { p: rig.pinch, r: shape.pressRadius.R, skip: grab.holding ?? (grab.state === 'closing' ? grab.target : null) ?? grab.justReleased },
        { p: rig.pinchL, r: shape.pressRadius.L, skip: grabL.holding ?? (grabL.state === 'closing' ? grabL.target : null) ?? grabL.justReleased },
      ].filter((t, i) => (i === 0 ? grab : grabL).state !== 'holding' && limbs.has(i === 0 ? 'clawR' : 'clawL')) : [];
      if (dt > 0 && death.t < 0 && molt.t < 0 && !creative?.mode && !fieldEd?.active) {
        computer?.press(tips);
        media?.press(tips);
      }
      if(machines){
        const ride=crab.grounded?props.fieldAt([crab.x,crab.y,crab.z],.1):null;
        archive?.floatDeck(dt,machines);
        machines.step(dt,ride,.85*(crab.radius/.24)**3,steering,members.flatMap(p=>p.rider?[p.rider]:[]));
      }
      const carryRider = fieldRider(world, props, crab, dt, rig.feet ?? undefined);
      fractures.updateMaterials();
      for (const p of members) tips.push(...p.tips());
      const res = props.updateMany(dt, crab, reqs, tips, visitors, helper?.n.ctrl);
      const carried = carryRider?.();
      if (syncFieldBodies() || [...fractures.pieces.keys()].some(p => p.awake && Math.hypot(...p.v, ...p.w) > 0.005)) saver.markMoved();
      let crushed = ability.crush(crab, rig, reqR, reqs, fractures, props);
      for (const p of members) crushed ??= p.crush(reqs, fractures);
      const hostFocus = focus.on && focus.w > .95;
      // 分割片へ移せる把持は2点まで。人の両鋏と仲間で持っている間は分割を保留。
      const cutting = members[0]?.cutting(reqs, res, hostFocus) ??
        (helper && helper.target.holders>2 ? {holds:[],forces:[]} : undefined);
      const splits = crushed ? [crushed] : fractures.step(dt, cutting?.holds ?? reqs, cutting?.forces ?? res, cutting ? !!cutting.holds.length : hostFocus);
      for (const e of splits) {
        for (const { request, piece, point } of e.grips) {
          const hand = request === reqR ? grab : request === reqL ? grabL : helper?.owner(request) ?? members.find(p=>p.owner(request))?.owner(request);
          hand?.transferHold(e.old.body, piece, point);
        }
        fractureView.split(e);
        if (!audio.hit('crush')) {
          audio.tear();
          audio.pop(0.22);
        }
        saver.markImportant();
      }
      const none = { force: [0, 0, 0] as [number, number, number], stretch: 0, slide: 0 };
      grab.post(dt, crab, rig, reqR ? res[0] : none);
      grabL.post(dt, crab, rig.left, reqL ? res[reqR ? 1 : 0] : none);
      for (const p of members) p.after(dt, reqs, res);
      if (helper) helper.after(dt,reqs,res,friends.recordCarry());
      flex.step(dt, crab, tips, visitors);
      if(flex.puff)audio.bubble(undefined,.22);
      if (flex.changing) saver.markMoved();
      lifeTransport.update(activeLife(), grab.holding, grabL.holding, dt, grab, grabL, crab);
      enemy.stepCrayBody(dt);
      // 抜けた・ちぎれた水草のかけらを、その鋏に挟ませる
      plantGrabR.flush();
      plantGrabL.flush();
      // 設備：スイッチの板・袋を鋏の力で動かす → 電源（ポンプ・照明）の切り替え・袋の開封と粒の餌（音と案内）
      FOOD_KIND.pellet.nutrition = EQUIP_TUNE.pelletNutri;
      const blockers = [{ x: crab.x, y: crab.y + crab.radius, z: crab.z, r: crab.radius }];
      if(!buddy.absent&&buddy.found)blockers.push({x:buddy.x,y:buddy.y+.1,z:buddy.z,r:.1});
      for (const p of members) blockers.push(p.blocker);
      for (const id of friends.bonds.keys()) {
        const n=friends.npc(id);
        if (n?.ctrl.grounded && n.practiceFloor!==undefined)
          blockers.push({x:n.x,y:n.y+n.radius,z:n.z,r:n.radius});
      }
      equip.update(dt,blockers);
      if(equip.moved)saver.markMoved();
      for (const e of equip.drain()) {
        const pan = Math.max(-1, Math.min(1, (e.at[0] - crab.x) * 0.2));
        if (e.kind === 'switch') {
          if (!audio.hit('switch', .42, pan)) {
            audio.click(e.on);
            audio.clawTouch('shell', pan, 0.6);
          }
          saver.markDirty();
          if (e.device !== 'none') guideToast(`${e.device === 'pump' ? 'ポンプ' : e.device === 'light' ? '照明' : 'エアポンプ'}のスイッチを${e.on ? '入れた' : '切った'}`);
        } else if (e.kind === 'plug') {
          if(!audio.hit('switch',.45,pan))audio.clawTouch('shell',pan,.6);
          guideToast(e.slot<0?e.label+'のプラグを抜いた':e.label+'を'+(e.slot+1)+'口目に接続・'+(equip.switches.rockers[e.slot].on?'入':'切'));
          saver.markImportant();
        } else if(e.kind==='joint'){
          const {phase,joint}=e;
          const wood=joint.joint.axis==='slide' || joint.joint.axis==='y';
          if(phase==='press'||phase==='release'){
            if(!audio.hit('switch',phase==='press'?.54:.27,pan,phase==='press'?1.05:.85))audio.click(phase==='press');
            if(phase==='press' && joint.press && !inFocus)camera.reveal(joint.press.center,joint.center,crab);
          }else if(phase==='blocked')audio.clawTouch(wood?'wood':'shell',pan,.42,.65);
          else if(phase==='move')audio.clawTouch(wood?'wood':'shell',pan,.55,.45);
          else if(!audio.hit(wood?'touch-wood':'touch-shell',phase==='closed'?.74:.62,pan,phase==='closed'?.7:1.16))
            audio.clawTouch(wood?'wood':'shell',pan,.92,.7);
          saver.markDirty();
        } else if (e.kind === 'thud') {
          if (!audio.hit('bagThud', .3 + e.power * .4, pan)) audio.clawTouch('wood', pan, Math.min(1, 0.4 + e.power));
        } else if (e.kind === 'rip') {
          if (!audio.hit('bagRip', .45, pan)) {
            audio.tear();
            audio.pop(0.3);
          }
          saver.markImportant();
          guideToast('エサの袋の封が破れた。傾けると粒の餌がこぼれる');
        } else if (e.kind === 'spill' && !audio.hit('spill', .25, pan)) audio.clawTouch('stone', pan, 0.25);
      }
      lighting.stepSwitches(dt, (id, control) => {
        const on = lighting.isOn(id);
        audio.click(on);
        saver.markImportant();
        guideToast(`${control.name}で${on ? '点灯した' : '消灯した'}`);
        lighting.refresh();
      });
      equipView?.update(dt);
      // エアレーション：電源・ダイヤル → 風量 → 共通の水流・エアストーンのチューブの長さ・底の砂。見た目（泡・チューブ）と音
      if (!labTrial) air.update(dt);
      for (const e of air.drain()) {
        const pan = Math.max(-1, Math.min(1, (e.at[0] - crab.x) * 0.2));
        if (e.kind === 'dialStop' && !audio.hit('dial', .3, pan)) audio.clawTouch('shell', pan, 0.3);
      }
      if (Math.abs(air.pump.dial - airDialSaved) > 0.01 && !air.pump.held) {
        airDialSaved = air.pump.dial;
        saver.markDirty();
      }
      airView?.update(dt);
      fxLoad.sand += (AquaSandMod.SAND_STATS.flowMs - fxLoad.prevSand - fxLoad.sand) * 0.05;
      fxLoad.prevSand = AquaSandMod.SAND_STATS.flowMs;
      fxLoad.silt += (AquaStirMod.STIR_STATS.lastMs - fxLoad.silt) * 0.05;
      // 食べる：挟んだまま「食べる」を押している間（根の付いた水草を挟んでいる・抜いた直後の押し下げを除く）。
      // 口元へ運ぶ・噛み取る・ちぎる・確かめて押し戻す（AquaEat）。食べ終えた物は鋏を空にして世界から消える
      eat.update(dt, !moltOn && eatNow && !twistLatch, eatClaws(), GROWTH_MUL);
      if (eat.eating && eat.food) {
        audio.warm('eat-' + FOOD_KIND[eat.food.kind].sound);
        audio.warm('gulp');
      }
      onEatEvents();
      algae.update(dt);
      Object.assign(rig.grip, grab.rigGrip());
      Object.assign(rig.gripL, grabL.rigGrip());
      applyAssist();
      knock.apply({ R: rig.grip, L: rig.gripL });
      if (carried) {
        props.skipHeld = true;
        rig.update(0, crab);
        props.skipHeld = false;
      } else rig.reaimGrip();
      play?.finish(dt, crab, rig, handsBusy || grab.busy || grabL.busy);
      buddy.placeInBurrow();
      // 物理の物になった景色の小石・貝殻の頂点を動かす・遠くで止まった物を景色へ戻す
      decor.update({ x: crab.x, y: crab.y + crab.radius, z: crab.z });
      // 「挟む」を押している間、鋏で狙っている植物（届く・近い・閉じている）は体で押しのけない（第 6 段階：太い株が体に押されて
      // 鋏の届かない所へ逃げ、挟めなかった）
      plantField.nopush.length = 0;
      // （株立ちの模型・太い株（シダ・葉の広い草）は押していなくても：押した瞬間に届く所にいるように）
      for (const [G, PGx, on] of [[grab, plantGrabR, grabHeld], [grabL, plantGrabL, grabHeldL]] as const) {
        if (!(G.creature === PGx || G.near?.target === PGx || G.hint === PGx)) continue;
        const k = PGx.i >= 0 ? PGx.i : PGx.candIndex;
        if (k >= 0 && (on || plantField.kit.has(k) || plantField.table.kind[k] === 2 || plantField.table.kind[k] === 3)) plantField.nopush.push(k);
      }
      updatePlants(dt);
      weeds.update(dt);
      kitPlantView.update();
      updateTug(dt);
      if (draw) {
        showGrabHint();
        showDigMode();
      }
      // 初回のボタンの名前：説明を閉じてから 12 秒で消す
      if (coachT > 0) {
        if (coachT === Infinity && help && help.state === 'closed') coachT = 12;
        else if (coachT !== Infinity && (coachT -= dtRaw) <= 0) touchUi?.setLabels(uiPrefs.prefs.labels);
      }
      onGrabEvents();
      // スマホの「挟む」スイッチ：閉じているのにハサミが開いた（滑った・抜けた・水流に乗った・瞬間移動）ら、スイッチも開く
      if (input.touchGrabLatch && grab.state === 'idle') touchUi?.setGrabLatched(false);
      if (input.touchGrabLatchL && grabL.state === 'idle') touchUi?.setGrabLatched(false, 'L');
      // 集中モードのスマホの開閉（たたいて切り替え）：滑った・離れたら開く
      if (focusTouch && focus.on) {
        if (grab.state === 'idle' && focusTouch.close.R > 0 && grab.stats.slips + grab.stats.releases !== slipSeen.R) focusTouch.open('R');
        if (grabL.state === 'idle' && focusTouch.close.L > 0 && grabL.stats.slips + grabL.stats.releases !== slipSeen.L) focusTouch.open('L');
      }
      slipSeen.R = grab.stats.slips + grab.stats.releases;
      slipSeen.L = grabL.stats.slips + grabL.stats.releases;
      // 挟んでいるか（ボタンの太い輪・スティックの輪）と、滑りそうなときのきしみの音（鋏の震えと同じ値）
      touchUi?.setGrabHeld(grab.state === 'holding', 'R');
      touchUi?.setGrabHeld(grabL.state === 'holding', 'L');
      focusTouch?.setHeld('R', grab.state === 'holding');
      focusTouch?.setHeld('L', grabL.state === 'holding');
      focusTouch?.tick();
      audio.setClawStrain('R', grab.warn, clawPan(grab));
      audio.setClawStrain('L', grabL.warn, clawPan(grabL));
      // 共通の更新の細かさ（AquaScale.SIM）：「遠くの生き物の更新を間引く距離」から近く・遠くの境を決める（0 = 間引かない）
      SIM.near = RUNTIME.lifeLod;
      SIM.far = RUNTIME.lifeLod * 2;
      drawMarks();
      // 積み木が動いた（止まった後）：保存する
      const bsig = blocks.reduce((s, b) => s + b.p[0] * 3.1 + b.p[1] * 7.3 + b.p[2] * 1.7 + b.q[0] + b.q[1] * 2 + b.q[3] * 5, 0);
      if (Math.abs(bsig - blockSig) > 1e-3 && !blocks.some((b) => b.awake)) {
        blockSig = bsig;
        saver.markDirty();
      }
      updateClimbCue();
      // 「スポン！」の文字と輪：穴の上に置いて、0.9 秒で消える
      if (popT > 0 && popAt) {
        popT -= dtRaw;
        const q = view.project(popAt[0], popAt[1], popAt[2]);
        if (q) popWord.style.transform = `translate(${q.x}px, ${q.y}px)`;
        if (popT <= 0) popWord.classList.remove('show');
      }
      rig.updateDisplay(crab, effScale(), GROWTH_MUL.armL, GROWTH_MUL.armR,
        !moltOn && !working && !grab.held && !grabL.held && (inFocus || rig.displayTarget > 0));
      if(ability.signal>0){
        rig.display.power=Math.max(rig.display.power,Math.min(1,ability.signal*GROWTH_MUL.armR));
        rig.display.size=effScale()*1.55;
        rig.display.heading=crab.heading;
      }
      const threat = { x: crab.x, y: crab.y + crab.radius, z: crab.z, speed: crab.speed, display: rig.display, concealment:ability.concealment, radius: crab.radius };
      const nearby: import('./AquaLife').Threat[]=members.map(p=>p.threat);
      tanks.update(dt, threat, nearby);
      visits?.update(dt);
      if(homeGarden.patches.length && (gardenClock+=dt)>.5) {
        homeGarden.light=equip.lightOn;
        advance(homeGarden,gardenClock,life);
        gardenClock=0;
        if(!loadingGarden && homeGarden.patches.some(p=>!p.kit)) {
          loadingGarden=true;
          void import('./HabitatPlants').then(m=>{
            const host=view.equipHost();
            drawHomeGarden=m.gardenView(host.scene,host.solid,world);
          });
        }
        drawHomeGarden?.(homeGarden);
      }
      view.tanks?.updateTerrain(tanks.at(threat.x, threat.y, threat.z)?.placement.id);
      const predator=enemy.cf;
      if (predator.present && !predator.swimming) nearby.push({x:predator.x,y:predator.y+.16*predator.s,z:predator.z,speed:predator.speed});
      if (life.update(dt, threat, dt, equip.lightOn, nearby)) saver.markMoved();
      if (frogs.update(dt, threat, fresh, equip.pellets, eatPellet)) saver.markMoved();
      // 標準でイモリの居ない水槽でも、開発用の生成などでイモリが現れたら可動版を読んで差し込む（読むまでは従来の形）
      if (!newtRig && !newtRigLoading && params.get('newt') !== 'old' && newts.animals.some((f) => newts.active(f))) {
        newtRigLoading = true;
        NewtRig.load(`${import.meta.env.BASE_URL}creature-kit/ffish/newt.glb`).then((r) => view.attachNewtRig(r)).catch((e) => diag(`イモリの可動版を読めない：${e}`));
      }
      // 小魚・ドジョウも同じ：起動時に居なかった種（開発用の生成・生き物検証場の種の切り替え・後から足した水槽）は、描かれた時に配布の模型を読む
      for (const sp of view.kitWanted) {
        if (kitAsked.has(sp)) continue;
        kitAsked.add(sp);
        if(sp==='loach'?params.get('loach')==='old':!isKitFish(sp))continue;
        const bottom=sp==='loach';
        void loadKitFishModel(params,diag,bottom?'dojou':sp,GROUP_CAP,bottom?CREATURE_SCALE.loach.model:undefined).then(m=>{
          if(m){
            if(sp==='loach')view.attachBottomKit(sp,m);
            else view.attachFishModel(sp,m);
          }else if(!kitRetried.has(sp)){
            // 一時的な通信断のみ。再び表示中なら一度だけ読み直す。
            kitRetried.add(sp);
            setTimeout(()=>kitAsked.delete(sp),3000);
          }
        });
      }
      view.kitWanted.clear();
      if (newts.update(dt, threat, undefined, plantField, fresh, equip.pellets, eatPellet)) saver.markMoved();
      if (tenagas.update(dt, threat, undefined, fresh, equip.pellets, eatPellet)) saver.markMoved();
      if (hermits.update(dt, threat, [rig.pinch, rig.pinchL])) saver.markMoved();
      if (!tenagaLoading && tenagas.animals.some((f) => tenagas.active(f))) {
        tenagaLoading = true;
        const len = CREATURE_SIZE.tenaga;
        void import('./KitShrimp').then(({ loadKitShrimpHerd }) => loadKitShrimpHerd(`${import.meta.env.BASE_URL}creature-kit/`, len, 2, false, 'tenaga'))
          .then((h) => view.attachTenaga(h, tenagas, len)).catch((e) => diag(`テナガエビの形を読めない：${e}`));
      }
      bottomLife.aerated = !!equip.airOn && air.curK > 0.05;
      if (bottomLife.update(dt, threat, undefined, equip.pellets)) saver.markMoved();
      freshGrabR.crab.x = freshGrabL.crab.x = crab.x;
      freshGrabR.crab.z = freshGrabL.crab.z = crab.z;
      fresh.update(dt, { x: crab.x, y: crab.y + crab.radius, z: crab.z, speed: crab.speed, tips: [rig.pinch, rig.pinchL] });
      onFreshEvents();
      stirSources(dt);
      if (dt > 0 && recordingLife()) {
        if (activeLife() && (trailCheck-=dt)<=0) {
          trailCheck=.6;
          const book=lineage.heritage;
          if (book.trails.length && lineage.active.gen>1 && crab.grounded && crab.speed>.05) {
            const trail=retrace(book,lineage.activeId,lineage.ancestors(lineage.activeId),crab);
            if (trail) {
              journal.award('LEGACY');
              toast((lineage.nameOf(trail.by) ?? '先祖')+'の'+workLabel(trail)+'の跡をたどった');
              saver.markImportant();
            }
          }
        }
        for (const r of lineage.recs) {
          if (r.test) continue;
          const controller = r.id === lineage.activeId ? (death.t < 0 && (molt.t < 0 || molt.shed) ? crab : undefined) : lineage.npcs.get(r.id)?.ctrl;
          if (controller) lifeEnv.observe(r.life, controller, playTime, dt);
        }
        saver.markMoved();
      }
      if (activeLife()) tracker.update(dt, crab.x, crab.y + crab.radius, crab.z);
      if(dt>0&&walk){
        if(!statusPanel.isOpen&&!front?.paused&&!visits?.paused)walk(dt);
        if(members.length&&members.some(m=>m.hands.some(h=>h.holding&&(h.holding===grab.holding||h.holding===grabL.holding))))journal.award('TANDEM');
      }
      // 探索目標：滝の頂上に着いた
      if (!flags[FLAG_SUMMIT] && tracker.visited.has('overlook')) {
        flags[FLAG_SUMMIT] = true;
        saver.markImportant();
      }
      for (const e of tracker.drainEvents()) {
        eachPeriod(activeLife(), (p) => {
          recordVisit(p, 'spots', e.spot.id);
          recordVisit(p, 'spots', e.spot.parent);
        });
        if(e.spot.kind==='hidden')journal.secret(e.spot.id,lineage.active);
        else journal.note('spot:'+e.spot.id,'visited');
        if(e.spot.id==='overlook')journal.award('SUMMIT');
        if (!labTrial) showBanner(e.spot, e.first, e.parentFirst);
        if (activeLife() && inHomeTank() && !ARCHIVE && !FIELD_TRIAL) {
          visits?.discover(e.spot.id);
        }
        if (e.first) {
          saver.markImportant();
          if (!labTrial) {
            audio.cue('discover', .3);
            audio.cue('discovery', .3, 0, 1, 'music');
          }
        }
      }
      camera.setVista(labTrial ? null : tracker.current?.vista ?? null);
      const before = playTime;
      playTime += dt;
      updateHomeTime(before);
      if (world.dig.stats.carves + world.dig.stats.fills !== lastCarves) {
        lastCarves = world.dig.stats.carves + world.dig.stats.fills;
        saver.markDirty();
      }
      if (Math.hypot(crab.x - lastPos.x, crab.y - lastPos.y, crab.z - lastPos.z) > 0.5) {
        lastPos = { x: crab.x, y: crab.y, z: crab.z };
        saver.markMoved();
      }
      if (visits && Math.floor(before/15)!==Math.floor(playTime/15)) saver.markMoved();
      if (hints?.on && bannerT <= 0 && help?.state === 'closed' && !crabPanel.isOpen && !statusPanel.isOpen && molt.t < 0 && death.t < 0) {
        hints.update(dt, { life: lineage.active.life.lifetime, held: !!grab.held || !!grabL.held, sand:crab.sandHeld,
          focus:focus.on, ready:canGrowMolt() || canRegenMolt(), looking:!!input.dragDX || !!input.dragDY || pad.looking,
          pad:pad.looking || !!input.padMove.x || !!input.padMove.y || pad.clawL || pad.clawR });
      }
      archive?.step(dt,world.dig.stats.carves);
      saver.update(dt);
    }
    // 開発用設定ボードの一時停止中もカメラは動かせる
    if (debug.freeze && dbgPaused && !statusPanel.isOpen) {
      camera.update(Math.min(dtRaw, 0.05), input, crab);
      // フィールドエディターで動かした設備の形（吸盤・チューブ・ポンプ）は止めている間も引き直す
      airView?.syncShape();
    }
    if (bannerT > 0) {
      bannerT -= dtRaw;
      if (bannerT <= 0) banner.classList.remove('show');
    }
    vistaTag.classList.toggle('show', camera.viewing);
    input.consume();
    if (draw) present(dtRaw, frameDt, alpha, dt);
  };
  // 物理の間の画面更新では入力・音・イベントを二度進めない。
  // 明るい検証場の直接リンクだけ。通常カメラの操作量を使い、対象の全長で距離を決める。
  const closeup = labTrial && params.has('closeup') ? params.get('species') : null;
  let followLab: (() => void) | undefined;
  const present = (dtRaw:number, frameDt:number, alpha:number, dt:number, between=false) => {
    if (!between) nursery?.(time, !!fieldEd?.active);
    // 一人称：自分の胴体・脚を描かない・近い切り取り面を小さく
    view.hideBody = !creative?.mode && camera.fpW > 0.5;
    // （幼体はカメラが近いので、近い切り取り面も体に合わせて近く：fitCamera の camScale）
    view.near = camera.fpW > 0.5 ? FP_TUNE.near : 0.05 * Math.max(0.3, camScale);
    const R = view.renderer;
    R.info.reset();
    perf.gpuTimer?.begin();
    const blend = (between || dt > 0) && !fieldEd?.active &&
      (!grab.holdingCreature || grab.holdingCreature instanceof FlexGrip) &&
      (!grabL.holdingCreature || grabL.holdingCreature instanceof FlexGrip);
    flex.draw(!!fieldEd?.active, blend ? alpha : 1);
    if (!between) {
      fractureView.update(fractures);
      if (dbgPaused && !creative?.mode) equip.updatePower(dtRaw);
      if (creative?.mode || dbgPaused) equipView?.update(0);
      lighting.refresh();
      roomLightsView.update();
    }
    if (dt > 0 && !labTrial && audio.ready) {
      soundscape.hand(grab, 0, dt);
      soundscape.hand(grabL, 1, dt);
      soundscape.update(crab, world, playTime, tracker.current?.kind === 'hidden', enemy.tug.force > 0, camera.yaw, camera.pose.pos, lineage.npcs, rig);
    }
    followLab?.();
    if (room?.member) {
      const hide = view.hideBody, near = view.near;
      room.draw(view, settings, time);
      view.hideBody = hide;
      view.near = near;
    }
    media?.pause(!!front?.paused||debug.freeze||!!computer?.open);
    view.render(settings, camera, crab, time, renderDt, blend ? alpha : 1, between);
    if (room?.member) room.speakers(view);
    if (album?.open) album.frame(canvas);
    observation?.draw();
    perf.gpuTimer?.end();
    drawStats.calls = R.info.render.calls;
    drawStats.tris = R.info.render.triangles;
    drawStats.points = R.info.render.points;
    renderDt = 0;
    machineUI?.draw(p=>view.project(...p),pad.connected,touch);
    friendPanel?.draw((x,y,z)=>view.project(x,y,z),camera.yaw);
    footDiag.draw(rig.feet, (x, y, z) => view.project(x, y, z), rig.gait !== 'cycle' && rig.ikW > 0.05, rig.gait === 'lead' || rig.gait === 'hybrid' ? crab : null);
    dbgOverlay?.draw();

    // 箱庭カメラ・ガラス越しで砂に隠れているときは、カニの位置に印を出す
    if (camera.mode === 'diorama' || (camera.mode === 'observe' && camera.crabHidden)) {
      const p = view.project(crab.x, crab.y + 0.7, crab.z);
      marker.style.display = p ? 'block' : 'none';
      if (p) marker.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    } else marker.style.display = 'none';
    labelRoot.classList.toggle('show', camera.mode === 'diorama');
    if (camera.mode === 'diorama') {
      for (const sp of spots) {
        const el = labels.get(sp.id)!;
        const seen = tracker.visited.has(sp.id);
        const q = seen ? view.project(sp.c[0], sp.c[1] + sp.r[1] * 0.6, sp.c[2]) : null;
        el.style.display = q ? 'block' : 'none';
        if (q) el.style.transform = `translate(${q.x}px, ${q.y}px) translate(-50%, -100%)`;
      }
    }

    acc += frameDt;
    frames++;
    hudT += frameDt;
    frameMax = Math.max(frameMax, frameDt);
    if (acc >= 0.5) {
      debug.fps = frames / acc;
      acc = 0;
      frames = 0;
      frameMaxShown = frameMax;
      frameMax = 0;
    }
    if (hudT > 0.15) {
      hudT = 0;
      const under = crab.submerged > 0.5;
      const region = crab.region;
      const visiting=tanks.at(crab.x,crab.y+crab.radius,crab.z)?.placement;
      // 穴掘り：照準の先の物（掘れる / 掘れない）。盛るときは届かない・砂が足りないも出す（盛れない理由が分かるように）
      // （照準の先に何も無いときは文字を出さない。カニが空振りする動きで分かる）
      const A = crab.digAim;
      const showFill = A.active && A.tool === 'fill' && (A.face || A.fillWhy === 'empty');
      const dig = showFill
        ? { text: A.fillOk ? `盛れる：${DIG_MATERIAL_LABEL[A.material]}の上` : `盛れない：${FILL_BLOCK_LABEL[A.fillWhy ?? 'other']}`, ng: !A.fillOk }
        : A.active && A.face && crab.sandFull && diggable(A.material) ? { text: '掘れない：砂がいっぱい（盛って減らす）', ng: true }
        : A.active && A.face ? { text: diggable(A.material) ? `掘れる：${DIG_MATERIAL_LABEL[A.material]}` : `掘れない：${DIG_MATERIAL_LABEL[A.material]}`, ng: !diggable(A.material) } : null;
      // 挟む：挟んでいる物（重さで引っ張られているときは「重い」）・空振り
      // （左の鋏も使っているときは「右：… / 左：…」）
      const clawText = (G: GS) => {
        const held = G.held, strain = G.strain;
        // （集中モード・アナログのトリガー：握る強さも）
        const gp = held && (focus.on || G.squeeze < 1) ? `・握る ${Math.round(G.gripNow * 100)}%` : '';
        return held ? `${held.name}${strain > 0.8 ? '（重い！）' : strain > 0.45 ? '（ずっしり）' : ''}${gp}` : G.state === 'closing' ? '…' : focus.on ? '—' : '空振り';
      };
      const both = grabL.state !== 'idle' || focus.on;
      const eatingText = eat.eating && eat.food ? `食べている：${eat.food.name}（残り ${Math.round(eat.food.left * 100)}%）` : null;
      const grabChip = rig.display.power > .04 ? { text: '威嚇　' + Math.round(100 * rig.display.power) + '%', heavy: false }
        : grab.state === 'idle' && !both && !eatingText ? null : {
        text: eatingText ?? (both ? `右：${grab.state === 'idle' ? '—' : clawText(grab)} / 左：${clawText(grabL)}` : `挟む：${clawText(grab)}`),
        heavy: !eatingText && ((!!grab.held && grab.strain > 0.45) || (!!grabL.held && grabL.strain > 0.45)),
      };
      // 栄養（一度でも食べたら出す）。詳細の欄：合計・次の脱皮の目安・種類ごと
      const NU = eat.nutrition;
      const nutrition = {
        total: NU.total,
        show: NU.total > 0 || eat.stats.starts > 0,
        bar: stagedGrowthDone() ? clamp(moltNutrition(lineage.active.life) / MOLT_DEVELOPMENT.additionalNutrition, 0, 1)
          : growth.juv > 0 ? clamp(NU.total / Math.max(1, JUV_TUNE.need), 0, 1) : NU.progress,
        detail: `${NU.total.toFixed(1)}（${growth.juv > 0 ? `幼体 あと ${growth.juv} 回` : `脱皮 ${lineage.active.life.molts} 回`}・体 ${growth.size.toFixed(2)} 倍${growth.soft > 0 ? `・殻が柔らかい ${Math.round(growth.soft * 100)}%${growth.paused ? '（硬化が止まっている）' : ''}` : ''}・次の脱皮 ${moltNeed()}${canGrowMolt() ? '（できる）' : ''}）　${(['algae', 'plant', 'shrimp', 'fish', 'worm'] as const).map((k) => `${FOOD_KIND[k].name} ${NU.byKind[k].toFixed(1)}（${NU.eaten[k]}）`).join('・')}`,
      };
      // 手持ちの砂（1 杯 = SAND.unit）
      // （2026-12-02：所持上限あり。成長で増える：crab.sandCap）
      const held = Math.max(0, crab.sandHeld), cups = Math.floor(held / SAND.unit + 1e-6), capCups = Math.floor(crab.sandCap / SAND.unit + 1e-6);
      const st = saver.state;
      const fs = view.digFx.stats;
      const nf = world.dig.fillCount;
      hud.update({
        place: ARCHIVE ? '潮汐書庫' : LANDSCAPE_LAB ? '景観制作場' : labTrial && creatureLab ? creatureLab.label : visiting ? visiting.label : tracker.current ? tracker.current.name : `${REGION_LABEL[crab.region]}のどこか`,
        placeHidden: tracker.current?.kind === 'hidden',
        sand: Math.min(1, held / Math.max(1e-6, crab.sandCap)),
        cups,
        capCups,
        fill: crab.tool === 'fill',
        nutrition,
        swim: crab.swimStamina,
        // 遊泳の体力は、泳いでいる・減っている間だけ小さな表示に出す
        swimShow: crab.state === 'swim' || crab.swimStamina < 0.98,
        // 照準の先の物・挟んでいる物の文字は、案内を出す設定のときだけ小さな表示に（ふだんは詳細の欄だけ）
        dig,
        grab: grabChip,
        guides: uiPrefs.prefs.guides,
        // 警告：保存できていない・別のタブと競合（ふだんはセーブのボタンの印だけ）
        warn: st === 'error' ? '保存できていません（セーブ）' : st === 'conflict' ? '別のタブと競合中（保存していません）' : null,
        // 区画（水槽・濾過槽は水中 / 陸上も）
        zone: visiting || region === 'tank' ? (under ? '水中' : '陸上') : region === 'sump' ? `濾過槽・${under ? '水中' : '陸上'}` : REGION_LABEL[region],
        land: !under,
        cam: VIEW_LABEL[camera.view],
        state: CRAB_STATE_LABEL[crab.state],
        found: `${tracker.visited.size} / ${tracker.total}　（ひみつ ${tracker.hiddenFound} / ${tracker.hiddenTotal}）`,
        perf: `${debug.fps.toFixed(0)} FPS ・ E ${(view.stats.tris / 1000).toFixed(0)}k 三角形 + C ${(view.stats.surfels / 1000).toFixed(0)}k 円盤 ・ 描画 ${drawStats.calls} 回`,
        frame: `フレーム ${debug.fps > 0 ? (1000 / debug.fps).toFixed(1) : '-'} ms（0.5 秒の最大 ${(frameMaxShown * 1000).toFixed(1)} ms）`,
        digPerf: world.dig.count ? `穴 ${world.dig.count - nf} 個${nf ? `・砂山 ${nf} 個` : ''} ・ 区画 ${fs.chunks} ・ 作り直し ${fs.lastMs.toFixed(1)} ms（最大 ${fs.maxMs.toFixed(1)}）・ 待ち ${fs.pending}` : '地形の作り直し：まだ掘っていません',
        viewport: viewport.viewportText(),
        device: ` ・ 音：（）`,
      });
      toolBtn.style.setProperty('--sand', Math.min(1, held / Math.max(1e-6, crab.sandCap)).toFixed(3));
      // 道具がほかの道（保存データの復元・自動検証）で変わったときも、切り替えとボタンの文字を合わせる
      if (toolBtn.classList.contains('fill') !== (crab.tool === 'fill')) showTool();
    }
  };
  debug.step = (n: number, dt = 1 / 60, drawEach = true) => {
    if(journalEnabled)stopLifeRecording('テストのコマ送り');
    for (let i = 0; i < n; i++) tick(dt, drawEach || i === n-1);
  };
  // 前のフレームからの時間。requestAnimationFrame の時刻は「フレームの始まり」なので、重い初期化の直後や
  // 裏から戻った直後には直前の performance.now() より過去になることがある（負の時間差）。負の時間で進めると
  // カメラの追従（1 − exp(−dt × k)）が発散して視点が戻らなくなるので、負は 0、大きすぎる値は 0.25 秒で止める
  // 描画を失っている・準備中の間は、描画もゲームの更新も止める（戻ったときに時間が飛ばないよう、時刻だけ進める）
  let rendered = 0, beatT = 0;
  const selftest: { mode: string | null } = { mode: null };
  const beat = () =>
    diag(`frame ${rendered} fps=${debug.fps.toFixed(0)} gpu=${gpu.state} holes=${world.dig.count} sand=${crab.sandHeld.toFixed(2)} buddy=${buddy.found ? buddy.mode : 'hidden'} worms=${worms.worms.map((w) => w.life).join('/')} pos=${crab.x.toFixed(2)},${crab.z.toFixed(2)} save=${saver.state} writes=${store.stats.writes}`);
  // 描画の上限（RUNTIME.fpsCap・自動の画質）：上限より早く来たフレームは何もしない。物理・操作は 1/60 秒の固定の刻みで進め
  // （30 FPS なら 1 フレームで 2 回、45 FPS なら 1・1・2 回）、描くのは最後だけ。描画の上限を変えても、物の動き・鋏の操作感・
  // ゴカイの体の速さ・砂・水流は変わらない（2026-12-05：経過時間を貯めて刻みの数を決める。以前は 1 フレームの時間を刻みの数で
  // 割っていたので、45 FPS・120 Hz の画面では 1 回の刻みの長さが 1/60 秒からずれていた）。
  // 刻みが進まないフレーム（120 Hz の画面など）は描かない（同じ絵を描き直さない）
  const STEP = 1 / 60;
  let lastDraw = 0, stepAcc = 0, stepT = performance.now();
  const drawPausedWorld = () => view.render(settings, camera, crab, time, 0);
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    if (!gpu.canRender) {
      last = stepT = Math.max(last, now);
      return;
    }
    if (computer?.open) {
      last = stepT = Math.max(last, now);
      return;
    }
    if (front?.m.poll() && !room?.member) {
      last = stepT = Math.max(last, now);
      stepAcc = 0;
      return;
    }
    if(guide?.open){
      if(!front?.m.blockPad)guide.pad(Math.min(.05,Math.max(0,(now-last)*.001)),pad.index);
      statusPanel.resetPad();
      // 通信相手の時計と入力は、ホストが図鑑を開いても進める。
      if(!room?.member){
        last = stepT = Math.max(last, now);
        stepAcc=0;
        return;
      }
    }
    if (!room?.member && observation?.paused()) {
      last = stepT = Math.max(last, now);
      observation.redrawPaused(drawPausedWorld);
      return;
    }
    const cap = effectiveFpsCap();
    // （描く予定の時刻を上限の間隔ずつ進める：画面の更新（60・70・120 Hz）と上限が割り切れなくても、平均で上限に近い回数だけ描く）
    // 60 Hz 以上では物理の時計だけで描画する。独立した 60 FPS のゲートを
    // 先に進めると、75 Hz で物理が 0 回のコマを消費して 45 FPS に落ちる。
    const iv = cap > 0 && cap < 60 ? 1000 / cap : 0;
    if (iv && now - lastDraw < iv - 4) return;
    // （画面の更新の揺れ（16.4〜17.0 ms）で刻みが 0 回・2 回に割れないよう、1/4 刻みの余裕を持たせて数える。貯めた残りは次へ持ち越す）
    stepAcc += Math.min(Math.max((now - stepT) / 1000, 0), 0.25);
    stepT = Math.max(stepT, now);
    let n = Math.floor(stepAcc / STEP + 0.25);
    if (n < 1 && (cap || !rendered || debug.freeze || creative?.mode || statusPanel.isOpen || fieldEd?.active)) return;
    lastDraw = !iv || now-lastDraw >= 2*iv ? now : lastDraw+iv;
    stepAcc -= n * STEP;
    /** 前に描いたフレームからの間隔（FPS・フレーム時間の計測用） */
    const dtRaw = Math.min(Math.max((now - last) / 1000, 0), 0.25);
    // 重くて遅れたとき：1 フレームで進めるのは 4 回まで（残りは捨てる。15 FPS を下回るほど重いときは、刻みを伸ばさずにゲームの時間をゆっくり進める）
    if (n > 4) {
      n = 4;
      stepAcc = 0;
    }
    last = Math.max(last, now);
    const tf = rendered < 3 ? performance.now() : 0;
    const t0 = performance.now();
    const alpha = clamp(stepAcc/STEP+.25,0,1);
    if (!n) present(0, dtRaw, alpha, 0, true);
    for (let i = 0; i < n && !computer?.open; i++) {
      const draw = i === n-1;
      if (draw) view.beforeStep(camera,crab);
      tick(STEP, draw, dtRaw, alpha);
    }
    const cpu = performance.now() - t0;
    perf.frame(dtRaw * 1000, cpu, drawStats);
    if (n > 0) {
      for (let i = 0; i < 3; i++) simLast[i] = Math.round(SIM_STATS.tier[i] / n);
      SIM_STATS.reset();
    }
    afterFrame(dtRaw, cpu);
    rendered++;
    if (tf) diag(`frame ${rendered} took ${(performance.now() - tf).toFixed(0)}ms programs=${view.renderer.info.programs?.length ?? 0}`);
    // 最初の 60 秒（自動検証の間は 4 分）は 5 秒ごとに記録する
    beatT += dtRaw;
    if (beatT >= 5 && performance.now() - playStart < (selftest.mode ? 240_000 : 60_000)) {
      beatT = 0;
      beat();
    }
  };
  // 置いた直後は全ての小物が同時に接地を探索する。通常プレイでは
  // 初期の落下と支持だけを実際の固定刻みで解く。入力・生活・保存は進めない。
  // 検証場や試作配置は落下開始から観察する。
  if (!labTrial && !trial && !FIELD.local && !FIELD.test && !meshUi) {
    const start = performance.now();
    const settleSteps = 42;
    let nextPaint = start;
    for (let i=0; i<settleSteps; i++) {
      if (performance.now() >= nextPaint) {
        loading.textContent = `接地を確認しています… ${i+1} / ${settleSteps}`;
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        nextPaint = performance.now()+32;
      }
      props.updateMany(STEP,crab,[]);
      flex.step(STEP,crab,[]);
    }
    SIM_STATS.reset();
    diag(`settled props ${(performance.now()-start).toFixed(0)}ms awake=${props.stats.awake}`);
  }
  // モデル生成は同期処理。まとまりごとにブラウザへ制御を戻して進捗を表示する。
  const lodStart = performance.now();
  let nextYield = lodStart;
  for (let i=0; i<lodJobs.length; i++) {
    if (performance.now() >= nextYield) {
      loading.textContent = `遠景を準備しています… ${i+1} / ${lodJobs.length}`;
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      nextYield = performance.now()+10;
    }
    lodJobs[i]();
  }
  lodJobs.length = 0;
  view.attachInstLods(lodInst);
  for (const nc of lineage.npcs.values()) if(!nc.species) view.setBonedLods(nc.mesh, npcLodFor(nc.size, nc.dimensions, !!nc.ctrl.bodyGrowth.paddle));
  diag(`lod meshes ${(performance.now()-lodStart).toFixed(0)}ms (before play)`);
  // 水槽灯の照度格子（発光面からの直射・遮光・一次反射）も遊び始める前に焼き切る。
  // 通常のフレームの分割（1 フレーム約 3 ms）に任せると、最初の数秒は水槽の中が本来の 1/4 ほどの暗さで、焼き終えた瞬間に明るくなる。
  // 置き物の接地を済ませた後なので、焼いた遮光がそのまま使われる。止まらない時のために上限を設ける。
  {
    const lightStart = performance.now();
    let nextPaint = lightStart;
    lighting.refresh();
    while (lighting.tankUpdating && performance.now() - lightStart < 8000) {
      if (performance.now() >= nextPaint) {
        loading.textContent = '水槽の光を準備しています…';
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        nextPaint = performance.now() + 32;
      }
      lighting.refresh();
    }
    diag(`tank light ${(performance.now()-lightStart).toFixed(0)}ms (before play)`);
  }
  loading.textContent = '描画を準備しています…';
  selftest.mode = await selftestP;
  if (selftest.mode) diag(`selftest ${selftest.mode}`);
  skipPrepare = selftest.mode === 'noprepare';
  if (!front) await gpu.start();
  gpu.attach(
    {
      // 控え（同期）を書いてから保存先へ。保存しない設定（?nosave）なら書かずに成功扱い。競合中は書かない（false = 自動の読み込み直しをしない）
      flush: async () => {
        if (noSave) return true;
        if (saver.suspended || store.conflict) return false;
        store.writeJournal(store.stamp(gather()));
        return saver.flush();
      },
    },
    toast,
  );
  // 別タブからの「移動」は生成ログが使う時刻と描画の初期化が済んでから、最初のフレームの前に実行する。
  if (practice && friendPanel) {
    const rod=blocks.find(b=>b.kind==='rod');
    if (practice==='rod' && rod) besideRod(crab,camera,rod,-1);
    const desk=practice==='pedal'||practice==='lift';
    const x=crab.x+(desk ? .65 : practice==='rod' ? -.56 : -.72), z=crab.z-(practice==='lift'?1.15:0);
    if (practice==='pedal') crab.teleport(crab.x,crab.z+.58,crab.y);
    lineage.placeMate({x,y:crab.y+.03,z,heading:crab.heading});
    const n=lineage.mate!;
    n.home[0]=x; n.home[1]=z;
    if (desk) n.practiceFloor=crab.y+.03;
    n.direct('stay');
    if (practice==='sand') {
      n.ctrl.heading=crab.heading=0;
      camera.frameSubject(crab,3,.9);
    }
    board?.setState('min');
    friendPanel.open();
  }
  if (labTrial && !play && !ARCHIVE && !LANDSCAPE_LAB) {
    creatureLab?.start(params);
    const sample = params.has('flex') && fabrics.find(k => k === (params.get('flex') || 'tube'));
    if (sample) flexBoard.spawn(sample);
    if (params.get('flex') === 'plant') visitPlants();
    if (params.has('species')) board?.setState('min');
    if(closeup==='newt' || closeup==='snail'){
      const animal=closeup==='newt'?newts.animals.at(-1):fresh.snails.at(-1);
      if(animal){
        const orbit=camera.adventure;
        const heading='heading' in animal?animal.heading:Math.atan2(animal.f[0],animal.f[2]);
        view.lowLightFloor=1.06;
        settings.dither*=.35;
        settings.colorLevels=Math.max(12,settings.colorLevels);
        orbit.yaw=heading-1.32;
        orbit.pitch=.46;
        orbit.zoom=3;
        const pose={pos:[0,0,0] as [number,number,number],target:[0,0,0] as [number,number,number]};
        followLab=()=>{
          if(('heading' in animal?!newts.animals.includes(animal):!fresh.active(animal)) || camera.mode!=='adventure'){
            if(view.debugPose===pose) view.debugPose=null;
            followLab=undefined;
            return;
          }
          if(view.debugPose && view.debugPose!==pose) return;
          const snail='n' in animal;
          const span=snail?.32*CREATURE_SIZE.snail:.65*animal.size;
          const d=(snail?1.16:.99)*span*(orbit.zoom/3)*Math.max(1,.92*innerHeight/innerWidth);
          const pitch=clamp(orbit.pitch,.08,1.45);
          pose.target[0]=animal.x;pose.target[1]=animal.y;pose.target[2]=animal.z;
          // 垂直面でも殻頂と触角の中間を画面中央にする。
          if(snail) for(let k=0;k<3;k++) pose.target[k]+=(.043*animal.n[k]-.021*animal.f[k])*CREATURE_SIZE.snail;
          pose.pos[0]=pose.target[0]+d*Math.sin(orbit.yaw)*Math.cos(pitch);
          pose.pos[1]=pose.target[1]+d*Math.sin(pitch);
          pose.pos[2]=pose.target[2]+d*Math.cos(orbit.yaw)*Math.cos(pitch);
          view.debugPose=pose;
          view.hideBody=true;
        };
      }
    }
  }
  if (abilityTrial) {
    const resetCamera=() => {
      setView('tps');
      camera.frameSubject(crab, clamp((innerWidth < innerHeight ? 3.6 : 2.35)*effScale(), 1.55, 9.6), .96);
      hud.setOpen(false, false);
      board?.setState('min');
    };
    if(play){
      creatureLab!.start(new URLSearchParams({water:params.get('water') || (play.id==='soldier'?'brackish':'marine')}));
      play.start(world,crab,creatureLab!,resetCamera,view);
      if (params.has('species')) creatureLab!.start(params);
    }else{
      crab.heading=0;
      resetCamera();
      showStone=(await import('./crabLab/PlayControls')).mountPlayControls('sawagani',actions,false,crabMm(),{
        special:ability.toggle,sand:ability.sand,lock:()=>false,resetCamera,lure:kind=>creatureLab!.lure(kind),
      });
    }
    setSamples?.(crab,fractures,fractureView);
    if(!params.has('species') && (play?.id==='fiddler'||play?.id==='swimmer')) creatureLab!.lure(play.id==='fiddler'?'fish':'shrimp');
  }
  if (encounter) {
    board?.setState('min');
    hud.setOpen(false,false);
    setView('tps');
    (await import('./EncounterTrial')).mountEncounter({
      crab,camera,world,enemy,equip,friends,life,params,
      time:t=>{
        playTime=t; lastHomeMinute=-1; updateHomeTime(t);
        const clock=houseClock(t);
        view.nightDim=clock.night;
        lighting.windowGain=clock.windowGain;
        lighting.windowTint=clock.windowTint;
      },
      resetMate:at=>lineage.placeMate(at), lab:labTrial, toast,
    });
  }
  // 最初の描画にはバッファ転送など初回だけの費用がある。最初の1枚まで
  // 準備画面を保ち、その時間を次の刻みの追い付き処理に使わない。
  if (gpu.canRender && !selftest.mode && !computer?.open && !observation?.paused()) {
    const first = performance.now();
    tick(STEP);
    diag(`first draw ${(performance.now()-first).toFixed(0)}ms`);
  }
  document.querySelector('.sea-arrival')?.remove();
  if (STUDIO && fieldEd) {
    input.releaseAll();
    const workspace=await import('./FieldWorkspace');
    if(!FIELD.test)workspace.registerStudioTool((await import('./media/tool')).mediaTool);
    workspace.mountStudio(fieldEd, FIELD.test);
  }
  loading.remove();
  if (returnNote) toast(returnNote);
  hub.release = releaseForPanel;
  hub.beforeLeave = async () => {
    if (room?.member && !confirm('移動すると通信が終了します。移動しますか？')) return false;
    if (noSave) return true;
    if (store.kind !== 'memory' && !store.conflict && await saver.flush()) return true;
    alert('保存できなかったため移動を中止しました。セーブ画面でバックアップをご確認ください。');
    return false;
  };
  if (front && hints) {
    front.options.apply(false);
    front.attach(menu, {
      connected: () => !!room?.member,
      visits: visits?.open,
      friends: friendPanel ? () => friendPanel.open() : undefined,
      invite: room ? () => room?.button.click() : undefined,
      pauseAllowed: () => !computer?.open && !picker.isOpen && !statusPanel.isOpen && !crabPanel.isOpen && !hudLayout?.isEditing
        && !document.querySelector('dialog[open]') && !album?.open && !saveMenu.panel.classList.contains('show') && !audioMenu.panel.classList.contains('show') && help?.state === 'closed',
      release: releaseForPanel,
      backInGame: () => focus.on || !!friendPanel?.isOpen,
      flush: () => store.kind === 'memory' ? Promise.resolve(false) : saver.flush(),
      file: () => saveMenu.exportFile(), savePanel: () => saveMenu.toggle(true),
      more: () => {
        help!.playerControls(front.options.key);
        return help!.root.querySelector('.help-full ul')!.cloneNode(true) as HTMLElement;
      },
      layout: hudLayout ? () => hudLayout.edit(focus.on ? 'focus' : 'normal') : undefined,
      returnHome: returnToStart,
      journal:openGuide, guide: () => hints.guide(), hints: () => hints.on, toggleHints: () => hints.toggle(),
      molt: () => startMolt(), canMolt: () => canGrowMolt() || canRegenMolt(),
    });
  }
  /** 起動から最初のフレームまで（生成 + 保存データの読み込み・復元） */
  const bootMs = performance.now() - t0;
  diag(`boot done ${bootMs.toFixed(0)}ms gpu=${gpu.state}`);
  // 画面の大きさ・安全領域・操作ボタンの位置（iOS の画面の下の帯・ホームインジケーターとボタンの重なりを記録で確かめる）
  function readInsets() {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    const safe = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map((v) => parseFloat(v) || 0);
    probe.remove();
    return safe;
  }
  requestAnimationFrame(() => {
    const safe = readInsets();
    observation?.setInsets(safe);
    const cr = canvas.getBoundingClientRect();
    let low = 0, lowName = '-';
    for (const el of document.querySelectorAll<HTMLElement>('#touch-ui .stick, #touch-ui button')) {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.bottom > low) [low, lowName] = [r.bottom, el.className.split(' ')[0] || el.tagName];
    }
    diag(`layout inner=${window.innerWidth}x${window.innerHeight} canvas=${cr.width.toFixed(0)}x${cr.height.toFixed(0)}@${cr.top.toFixed(0)} safe(t,r,b,l)=${safe.join(',')} lowestControl=${lowName}:${low.toFixed(0)} limit=${(window.innerHeight - safe[2]).toFixed(0)}`);
  });
  // 読み込み時間を初回の物理やフレーム計測へ混ぜない。
  const playStart = performance.now();
  last = stepT = playStart;
  requestAnimationFrame(loop);
  // 自動検証（アプリ版：環境変数 AQUA_SELFTEST、ブラウザ版：?selftest=）。gpu = 起動の 4 秒後にその場で 2.5 秒掘って保存し、
  // 状態を記録する（CI が外から GPU 処理を止め、復旧の後も穴・手持ちの砂が残るかを記録で確かめる）
  if (selftest.mode === 'gpu') {
    stopLifeRecording('GPUの自動テスト');
    setTimeout(() => {
      debug.dig = true;
      debug.digAim = { x: 0, y: -0.55 };
      setTimeout(() => {
        debug.dig = false;
        debug.digAim = null;
        saver.markImportant();
        setTimeout(() => {
          diag('selftest dug');
          beat();
        }, 1500);
      }, 2500);
    }, 4000);
  }
  (window as unknown as Record<string, unknown>).__aqua = Object.assign(debug, { visits, tanks, getAbility:()=>ability, archive, computer, room, machines, machineUI, COMPARE, compareBoard, lineage, switchCrab, openBreed, captureBody, world, crab, rig, camera, view, settings, input, spots, finds, tracker, life, bottomLife, newts, frogs, tenagas, hermits, resetDiscovery, goto, places, sump: SUMP, save: { store, saver, menu: saveMenu, ctx: saveCtx, gather, restore: restoreInfo, loaded }, help, viewport, buddy, toggleBuddy, worms, grab, grabL, eat, algae, eatClaws, knock, plantField, kitPlantView, pushers, plantSet: plants.set, fieldBodies, weeds, plantGrabR, plantGrabL, lifeGrabR, lifeGrabL, fresh, freshGrabR, freshGrabL, props, decor, touchUi, focus, focusTouch, marks, blocks, resetBlocks: () => resetBlocks(props, blocks), setFocus: (on: boolean) => setFocus(on), focusCtls, setView, cycleView, toggleClose, picker, viewToast, moveLatch: () => moveLatch, uiPrefs, audio, audioMenu, pad, buildMs, bootMs, dev, perf, board, hudLayout, RUNTIME, autoQ, applyRender, resetAutoQ, toggleFocusCam, drawStats, effectiveFpsCap, gpu, diagLog, buildPhases: built.ms, plantMs: plants.ms, plantCounts: plants.counts, plantTimes: plants.times, dbgTools, growth, startMolt, sheds, setMolts, molt, fallErode, sandFlow, sandMod: AquaSandMod, stirMod: AquaStirMod, enemy, limbs, corpses, sandBack, death, killActive, killNpc, finishDeath, equip, equipView, air, airView, flex, AIR_TUNE, AIR_STATS, fxLoad, SCALE, SCALE_STATS, SIM, SIM_STATS,
    // 検査用：家の時計（プレイ秒）を読む・合わせる。窓の光と時刻の表示もその場で合わせる
    homeTime: { get: () => playTime, set: (t: number) => { playTime = Math.max(0, t); lastHomeMinute = -1; updateHomeTime(playTime); } } });
}

// 読み込み表示を先に描画させてから重い生成処理に入る
setTimeout(() => {
  boot().catch((e) => {
    const l = document.getElementById('loading');
    document.querySelector<HTMLDialogElement>('.sea-menu[open]')?.close();
    document.body.classList.remove('sea-boot');
    if (l) l.textContent = `初期化に失敗しました：${(e as Error).message}`;
    throw e;
  });
}, 50);

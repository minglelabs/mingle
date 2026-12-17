import { createPalaceShow } from './palaceShow.ts';
// The 3D view: builds the square and the palace once, then every frame moves
// the visitor (joystick, keys or a tap on the ground), eases everybody else
// toward where the server last saw them, follows with the camera and pins the
// name tags and speech bubbles (plain DOM) over the right heads.

import * as THREE from 'three';
import { BUSKING_SCREEN, SCREEN_PX, quadTransform } from './busking.ts';
import { DIVE_RATE, AVATAR_RADIUS, CHAT_RADIUS, NOTE_REACH, RUN_SPEED, TALK_JOIN_RADIUS, WALK_SPEED, type AvatarLook, type Emote, type MoveState, type PhotoView, type PlayerInfo } from '../../shared/protocol.ts';
import { BUSKING, BREAD_STALL, HAECHI_RAMP, GIVING_TOWER, CAROUSEL, BERRIES, BERRY_REACH, HALLS, NOTE_BOARDS, PALACE, ROADWAY, SPAWN, SPOTS, SPOT_BY_ID, WALLS, WALL_THICKNESS, WORLD_BOUNDS, freePointNear, heightAt, inRect, isFree, openMarket, resolveMove, spotAt, findPath, type Rect, type Seat } from '../../shared/map.ts';
import { REACH, ridePose } from '../../shared/carousel.ts';
import { CLEAR_WEATHER, christmasSeason, seoulClock, squareWeather, sunPosition, type Weather } from '../../shared/seoul.ts';
import { AVATAR_NIGHT, Avatar, BlobShadows, lookColor } from './avatar.ts';
import { ARRIVAL_LOOK, BODY_CENTER, DRESS_SEC, FALL_SEC, STAND_UP_SEC, WATCHED_FROM, arrivalFov, arrivalView, createComets, placeArrived, placeArriving, type ArrivalPose, type Comets } from './arrival.ts';
import { createDiveSky, type DiveSky } from './divesky.ts';
import { GROUND_DEPTH, GROUND_WIDTH, paintGround } from './ground.ts';
import { NOTE_BOARD_LABEL_HEIGHT } from './noteboards.ts';
import { addPalaceSigns, buildStaticWorld } from './palace.ts';
import { SPOT_COLORS, SPOT_LABEL_HEIGHT } from './spots.ts';
import { createCity, type City } from './city.ts';
import { createHills, createLanternGlow, createPetals, createTrees, createWater, type Animated } from './scenery.ts';
import { createTraffic, type Traffic } from './traffic.ts';
import { flaggedName } from '../../shared/country.ts';
import { Atmosphere } from './sky.ts';
import { createSquareMotion, type SquareMotion } from './square.ts';
import { createChristmas, type Christmas } from './xmas.ts';
import { createFireworks, type Fireworks, type ShellKind } from './fireworks.ts';
import { createGuards, type Guards } from './guards.ts';
import { createBerries, type Berries } from './giving.ts';
import { createGratitude, type Gratitude } from './gratitude.ts';
import { createPalaceHours, type PalaceHours } from './palaceHours.ts';
import { PALACE_DOOR_Z, palaceIsShut, palaceOpenAt, shutPalace } from '../../shared/map.ts';
import { FrameJudge, guessTier, lowerTier, tierSpec, type DeviceHints, type QualitySetting, type Tier } from './quality.ts';
import { createMaterials, dotTexture } from './textures.ts';
import { photoAspect, PHOTO_WIDTH, partFov, photoFrame, photoPixelRatio, type PhotoTag } from './photo.ts';

/** The camera's lowest place over the visitor (radians above level); a drag further up tilts the view up instead. */
/** Walking after somebody: this far behind them, and a jump after them once they are farther than a walk. */
/** A hop on the spot: how long, how high. */
const HOP_SEC = 0.5;
const HOP_HEIGHT = 1.05;
const FOLLOW_GAP = 2.2;
const FOLLOW_JUMP = 45;
const LOWEST_ORBIT = 0.06;
/** How far up the view can tilt: to the sky over the statues' heads (LOWEST_ORBIT - this, radians). */
const LOOK_UP_MOST = -0.8;

export type Pose = { x: number; z: number; r: number; m: MoveState };

export type Nearby = {
  /** Others close enough to chat with. */
  chat: number;
  /** Others close enough that a voice talk starts. */
  talk: number;
  /** Distance to the closest other person, Infinity when alone. */
  nearest: number;
  /** The place whose guestbook the visitor stands next to, if any. */
  board: string | null;
  /** The gathering spot the visitor is in, if any, and whether they sit there. */
  spot: string | null;
  seated: boolean;
  carousel: 'near' | 'riding' | null;
  /** The giving berry the visitor stands next to, if any. */
  bread:boolean;
  berry: string | null;
};

export type EngineOptions = {
  canvas: HTMLCanvasElement;
  /** Name tags and speech bubbles are appended here; it must cover the canvas. */
  overlay: HTMLElement;
  /**
   * The busking stage's video (YouTube's player, put in by the page): laid over the stage's screen every frame,
   * as if it were the screen itself. Its size is SCREEN_PX; hidden while it is empty or the screen is out of view.
   */
  screen?: HTMLElement;
  onPose?: (pose: Pose) => void;
  onBoard?: (place: string, automatic: boolean) => boolean;
  /** The visitor walked away from the board whose guestbook was opened. */
  onBoardAway?: (place: string) => void;
  onVisitor?:(id:number)=>void;
  /** A key of the walking screen was pressed (space: jump, x: sit). True: it was taken. */
  onShortcut?: (kind: 'jump' | 'sit') => boolean;
  /** The visitor no longer walks after somebody: they moved by themself, or that person is gone. */
  onFollowEnd?: () => void;
  /** Whoever the visitor walks after is suddenly far off (they jumped with the map). */
  onFollowFar?: (id: number) => void;
  onBread?:()=>void;
  /** False: the palace never shuts (QA). */
  palaceHours?: boolean;
  /** The palace is shut and the visitor asked to go in, or was seen out. */
  onPalaceShut?: () => void;
  /** The busking stage's screen was tapped. True: it was taken (the visitor stands in its zone). */
  onScreen?: () => boolean;
  onBerry?:()=>void;
  onNearby?: (nearby: Nearby) => void;
  /** How many people (demo visitors aside) are in each gathering spot, whenever that changes. */
  onSpots?: (counts: Record<string, number>) => void;
  /** Previews: a fixed moment for the sky (else now), fixed weather (else what the server reports), the season. */
  sky?: { at?: number; weather?: Weather; christmas?: boolean };
  /** A car hit the visitor (true: the screen goes dark), and they are back on the sidewalk (false). */
  onHit?: (down: boolean) => void;
  /** A firework burst, this far from the camera (for its sound). */
  onFirework?: (distance: number, kind: ShellKind) => void;
  /** Somebody who came down out of the sky has landed, this far from the camera (`mine`: the visitor themself). */
  onLanding?: (mine: boolean, distance: number) => void;
  /** The visitor's own dive, every frame while they fall (for its sound): seconds in, how much of the picture is cloud, how far round the roll is. Null: it is over. */
  onDive?: (dive: { t: number; cloud: number; twirl: number } | null) => void;
  /** A newcomer's comet starts down: it lands `distance` m from the camera in `seconds`. */
  onIncoming?: (distance: number, seconds: number) => void;
  /** The visitor's pick in the settings (else auto). */
  quality?: QualitySetting;
  /** The tier in use changed (auto stepped down, or the setting changed). */
  onQuality?: (tier: Tier) => void;
  /** The GPU took the page's WebGL away and did not give it back: the page should load again. */
  onContextLost?: () => void;
};

/** The tier auto mode last settled on, so the next visit starts there. */
const TIER_KEY = 'hash-seoul:tier';
const TIER_KEPT_MS = 14 * 24 * 3600_000;

function rememberedTier(): Tier | null {
  try {
    const saved = JSON.parse(localStorage.getItem(TIER_KEY) ?? 'null') as { tier?: string; at?: number } | null;
    if (!saved || typeof saved.at !== 'number' || Date.now() - saved.at > TIER_KEPT_MS) return null;
    return saved.tier === 'high' || saved.tier === 'medium' || saved.tier === 'low' ? saved.tier : null;
  } catch {
    return null;
  }
}

function rememberTier(tier: Tier): void {
  try {
    localStorage.setItem(TIER_KEY, JSON.stringify({ tier, at: Date.now() }));
  } catch {
    // fine without
  }
}

/** How often the sun is looked up again (it moves a quarter of a degree a minute). */
const SKY_EVERY_SEC = 20;

/** How long the screen stays dark after a car hits the visitor, before they are back on the sidewalk. */
export const HIT_DARK_SEC = 1.7;

/** The sidewalk next to where a car hit somebody: the square's edge on the west half of the road, the far sidewalk on the east half. */
function roadside(x: number, z: number): { x: number; z: number; r: number } {
  const west = x < (ROADWAY.x0 + ROADWAY.x1) / 2;
  const along = Math.max(ROADWAY.z0 + 14, Math.min(ROADWAY.z1 - 6, z));
  const spot = freePointNear(west ? ROADWAY.x0 - 3 : ROADWAY.x1 + 3.5, along, 2);
  // Facing the road they were hit on.
  return { x: spot.x, z: spot.z, r: west ? -Math.PI / 2 : Math.PI / 2 };
}

type Actor = {
  id: number;
  avatar: Avatar;
  x: number;
  y: number;
  z: number;
  r: number;
  m: MoveState;
  tx: number;
  tz: number;
  tr: number;
  tm: MoveState;
  tag: HTMLDivElement;
  nameEl: HTMLSpanElement;
  aiEl: HTMLElement;
  /** 🔇 by the name: this person's voice talk is off. */
  quietEl: HTMLSpanElement;
  bubbleEl: HTMLDivElement;
  emoteEl: HTMLDivElement;
  bubbleTimer: number;
  emoteTimer: number;
  visible: boolean;
  /** Half the tag's width in px while a bubble shows (0 = not measured yet). */
  half: number;
  /** A demo visitor: not in talks, so not counted among a spot's people. */
  bot: boolean;
  /** Their jacket's color: the tail of the comet they arrive as. */
  tint: string;
  /** What they wear, and whether they are in the plain clothes everybody falls in instead (until a moment after landing). */
  look: AvatarLook;
  plain: boolean;
  /** Seconds into a hop on the spot (below 0: on the ground). */
  hop: number;
};

/** The comet of the visitor's own dive while the server has not given them an id yet. */
const DIVER = -2;
const WHITE = new THREE.Color('#ffffff');
/** The shaded side of a cloud: darker, and bluer. */
const CLOUD_SHADE = new THREE.Color(0.66, 0.72, 0.84);

/** The floating label of a gathering spot. */
type SpotTag = { id: string; x: number; y: number; z: number; tag: HTMLDivElement; textEl: HTMLSpanElement; countEl: HTMLElement; visible: boolean };

/** The floating label of a place's guestbook. */
type BoardTag = { place: string; x: number; y: number; z: number; tag: HTMLDivElement; textEl: HTMLSpanElement; countEl: HTMLElement; visible: boolean };

type Occluder = Rect & { h: number };

const EMOTE_GLYPH: Record<Emote, string> = { bow: '🙇', heart: '💛', laugh: '😆', cheer: '🎉', thumb: '👍', cry: '😭' };
const TWO_PI = Math.PI * 2;

function angleDelta(from: number, to: number): number {
  let delta = (to - from) % TWO_PI;
  if (delta > Math.PI) delta -= TWO_PI;
  if (delta < -Math.PI) delta += TWO_PI;
  return delta;
}

/** Everything tall enough to come between the camera and the visitor. */
function buildOccluders(): Occluder[] {
  const list: Occluder[] = [];
  for (const spec of HALLS) {
    if (spec.kind === 'open') continue;
    const halfW = spec.w / 2 + 0.6;
    const halfD = spec.d / 2 + 0.6;
    list.push({ x0: spec.x - halfW, x1: spec.x + halfW, z0: spec.z - halfD, z1: spec.z + halfD, h: spec.base + spec.bodyH * spec.tiers + spec.roofH + 1.5 });
  }
  for (const wall of WALLS) {
    const half = WALL_THICKNESS[wall.kind] / 2 + 0.3;
    const h = wall.kind === 'outer' ? 6.6 : 6.8;
    if (wall.x0 === wall.x1) list.push({ x0: wall.x0 - half, x1: wall.x0 + half, z0: Math.min(wall.z0, wall.z1), z1: Math.max(wall.z0, wall.z1), h });
    else list.push({ x0: Math.min(wall.x0, wall.x1), x1: Math.max(wall.x0, wall.x1), z0: wall.z0 - half, z1: wall.z0 + half, h });
  }
  return list;
}

export class Engine {
  readonly mapCanvas: HTMLCanvasElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly overlay: HTMLElement;
  private readonly options: EngineOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(58, 1, 0.3, 2600);
  private readonly animated: Animated[] = [];
  private readonly atmosphere: Atmosphere;
  private readonly city: City;
  private readonly squareMotion: SquareMotion;
  private readonly christmas: Christmas;
  private readonly fireworks: Fireworks;
  /** Newcomers coming down out of the sky (see arrival.ts). */
  private readonly comets: Comets;
  /** The visitor diving before the server has said who and where they are: only an avatar, falling. */
  private diver: Avatar | null = null;
  /** The clouds of the visitor's own dive. */
  private readonly diveSky: DiveSky;
  private readonly cloudTone = new THREE.Color();
  private readonly cloudShade = new THREE.Color();
  /** The lens as the screen's shape asks, and how much wider the dive has it now (degrees). */
  private baseFov = 58;
  private diveFov = 0;
  /** The dive's sound is on (the page was told how it goes): it is told when it is over. */
  private diveHeard = false;
  private readonly traffic: Traffic;
  private knock: { t: number; moved: boolean; side: number } | null = null;
  private immuneUntil = 0;
  private hitCount = 0;
  private readonly guards: Guards;
  private readonly berries: Berries;
  private readonly gratitude: Gratitude;
  private readonly palaceHours: PalaceHours;
  private qualitySetting: QualitySetting;
  private tier: Tier = 'high';
  private readonly deviceHints: DeviceHints;
  private readonly judge = new FrameJudge();
  private lostTimer = 0;
  private readonly lanternGlow: THREE.Points;
  private readonly petals: Animated;
  private weather: Weather = CLEAR_WEATHER;
  private skyAge = Infinity;
  private readonly shadows: BlobShadows;
  private readonly boardTags: BoardTag[] = [];
  private readonly spotTags: SpotTag[] = [];
  /** The seat the visitor is on, or on the way to. */
  private seat: Seat | null = null;
  private mySpot: string | null = null;
  private lastSpotsKey = '';
  private openedBoard: string | null = null;
  /** Whom the visitor walks after, wherever they go; how long until the way there is looked up again; how long they have been out of sight. */
  private following: number | null = null;
  private followTick = 0;
  private followLost = 0;
  private boardInReach: string | null = null;
  private readonly occluders = buildOccluders();
  private readonly actors = new Map<number, Actor>();
  private me: Actor | null = null;
  private readonly marker: THREE.Mesh;
  private readonly talkRing: THREE.Mesh;
  private markerLife = 0;

  // Camera: orbiting the visitor. Below LOWEST_ORBIT the camera stays at eye
  // height and the view tilts up instead: the sky, the statues' heads, the roofs.
  private yaw = 0;
  private pitch = 0.3;
  private distance = 9.5;
  private shownDistance = 9.5;
  private readonly lookAt = new THREE.Vector3();

  // Input.
  private stickX = 0;
  private stickY = 0;
  private readonly keys = new Set<string>();
  private walkTarget: { x: number; z: number; run: boolean } | null = null;
  /** The corners still to come after walkTarget, round whatever is in the way. */
  private walkPath: Array<{ x: number; z: number }> = [];
  private stuckFor = 0;
  private readonly pointers = new Map<number, { x: number; y: number; startX: number; startY: number; startAt: number; moved: number; away?: boolean }>();
  private pinchDistance = 0;
  /** Framing a picture: the view the visitor had before (they get it back), while the camera looks at their face. */
  private photoMode: { yaw: number; pitch: number; distance: number } | null = null;
  /** The picture being framed lies on its side (4:3). */
  private photoWide = false;
  /** When a text field was last let go of (a touch that does that is not a tap on the world). */
  private fieldLeftAt = -Infinity;
  /** The way to turn to while standing still: toward a camera that is about to take a picture. */
  private faceTo: number | null = null;

  private running = false;
  private frame = 0;
  private last = 0;
  private time = 0;
  private lastPoseAt = 0;
  private lastPose: Pose = { x: 0, z: 0, r: 0, m: 0 };
  private rides = new Map<number, { slot: number; x: number; z: number }>();
  private rideClock = 0;
  private clockOffset = 0;
  private lastNearbyAt = 0;
  private lastNearbyKey = '';
  private talkMembers = new Set<number>();
  private partyMembers = new Set<number>();
  private speaking = new Set<number>();
  private pixelRatio: number;
  private readonly resizeObserver: ResizeObserver;
  private readonly coarse: boolean;
  private readonly projected = new THREE.Vector3();
  private screenTransform: string | undefined;
  /** The camera's own up, for a name over somebody who is flat on the air. */
  private readonly tagUp = new THREE.Vector3();
  /** Somebody is falling beside the visitor: the names show (theirs only), though the visitor's buttons do not yet. */
  private tagsTogether = false;
  private readonly raycaster = new THREE.Raycaster();
  private readonly disposers: Array<() => void> = [];
  /** Frames drawn, for the QA harness. */
  frames = 0;

  constructor(options: EngineOptions) {
    this.options = options;
    this.canvas = options.canvas;
    this.overlay = options.overlay;
    this.coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.coarse || (window.devicePixelRatio || 1) < 2.5, powerPreference: 'high-performance', alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // What the browser tells about the device, for the first guess at the drawing tier.
    this.deviceHints = this.readDeviceHints();
    this.qualitySetting = options.quality ?? 'auto';
    this.tier = this.qualitySetting === 'auto' ? (rememberedTier() ?? guessTier(this.deviceHints)) : this.qualitySetting;
    this.pixelRatio = tierSpec(this.tier, window.devicePixelRatio, this.coarse).pixelRatio;
    this.renderer.setPixelRatio(this.pixelRatio);
    // When the GPU takes WebGL away (memory runs short), the next visit starts on the lowest tier; if it does not
    // come back in a few seconds, the page loads again.
    const lost = (event: Event) => {
      event.preventDefault();
      rememberTier('low');
      window.clearTimeout(this.lostTimer);
      this.lostTimer = window.setTimeout(() => this.options.onContextLost?.(), 4000);
    };
    const restored = () => {
      window.clearTimeout(this.lostTimer);
      if (this.qualitySetting === 'auto') this.setTier('low');
    };
    this.canvas.addEventListener('webglcontextlost', lost);
    this.canvas.addEventListener('webglcontextrestored', restored);
    this.disposers.push(() => {
      this.canvas.removeEventListener('webglcontextlost', lost);
      this.canvas.removeEventListener('webglcontextrestored', restored);
      window.clearTimeout(this.lostTimer);
    });
    this.scene.fog = new THREE.Fog('#f6cfae', 150, 1150);

    // Light: the sun where it stands over Seoul now, a sky fill, a little ambient (sky.ts sets all three).
    const hemi = new THREE.HemisphereLight('#dfe6ff', '#d8b08a', 1.35);
    const sun = new THREE.DirectionalLight('#ffd9a8', 1.9);
    const ambient = new THREE.AmbientLight('#fff1e0', 0.35);
    this.scene.add(hemi, sun, ambient);

    const materials = createMaterials(Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));

    // Ground: one painted sheet for the whole map, a plain apron beyond it.
    const maxTexture = this.renderer.capabilities.maxTextureSize;
    const groundWidth = Math.min(this.coarse ? 1536 : 2000, Math.floor((maxTexture * GROUND_WIDTH) / GROUND_DEPTH));
    const painting = paintGround(groundWidth);
    this.mapCanvas = painting.map;
    const groundTexture = new THREE.CanvasTexture(painting.ground);
    groundTexture.colorSpace = THREE.SRGBColorSpace;
    groundTexture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const groundMaterial = new THREE.MeshLambertMaterial({ map: groundTexture });
    // Split both terrain layers around the sunken court, retaining the original map UVs.
    const plane=new THREE.PlaneGeometry(GROUND_WIDTH,GROUND_DEPTH,3,3);
    const xs=[WORLD_BOUNDS.x0,HAECHI_RAMP.x0,HAECHI_RAMP.x1,WORLD_BOUNDS.x1];
    const zs=[WORLD_BOUNDS.z0,HAECHI_RAMP.z0,HAECHI_RAMP.z1,WORLD_BOUNDS.z1];
    for(let i=0;i<16;i++){
      const u=(xs[i%4]-xs[0])/GROUND_WIDTH,v=(zs[Math.floor(i/4)]-zs[0])/GROUND_DEPTH;
      plane.attributes.position.setXYZ(i,(u-.5)*GROUND_WIDTH,(.5-v)*GROUND_DEPTH,0);
      plane.attributes.uv.setXY(i,u,1-v);
    }
    const indices=Array.from(plane.index!.array);
    indices.splice(24,6);
    plane.setIndex(indices);
    const ground = new THREE.Mesh(plane, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((WORLD_BOUNDS.x0 + WORLD_BOUNDS.x1) / 2, 0, (WORLD_BOUNDS.z0 + WORLD_BOUNDS.z1) / 2);
    ground.name = 'ground';
    this.scene.add(ground);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshLambertMaterial({ color: '#a39f95' }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -4.2;
    this.scene.add(apron);

    addPalaceSigns(this.scene);
    const facades=new Map<string,THREE.BufferGeometry>();
    for (const mesh of buildStaticWorld(facades).build(materials)) this.scene.add(mesh);
    const show=createPalaceShow(facades,()=>this.seoulNow());
    this.animated.push(show);
    this.scene.add(show.object);
    this.city = createCity();
    this.lanternGlow = createLanternGlow(heightAt);
    this.scene.add(createHills(), this.city.object, createTrees(), this.lanternGlow);
    this.squareMotion = createSquareMotion(options.sky?.christmas ?? christmasSeason(options.sky?.at ?? Date.now()));
    this.christmas = createChristmas(options.sky?.christmas ?? christmasSeason(options.sky?.at ?? Date.now()));
    // The market's stalls block walking while they stand.
    openMarket(this.christmas.christmas);
    this.petals = createPetals(this.coarse ? 220 : 420);
    this.fireworks = createFireworks(this.coarse, (at, kind) => this.options.onFirework?.(at.distanceTo(this.camera.position), kind));
    this.comets = createComets(this.coarse, { onLand: (id) => this.landed(id), onDone: (id) => this.arrived(id) });
    this.diveSky = createDiveSky(this.coarse);
    this.scene.add(this.comets.object, this.diveSky.object);
    this.guards = createGuards(() => this.seoulNow());
    this.berries = createBerries();
    this.traffic = createTraffic();
    this.gratitude = createGratitude();
    this.palaceHours = createPalaceHours();
    this.scene.add(this.palaceHours.object);
    for (const item of [createWater(materials), this.petals, this.traffic, this.squareMotion, this.christmas, this.fireworks, this.guards, this.berries, this.gratitude]) {
      this.animated.push(item);
      this.scene.add(item.object);
    }
    this.atmosphere = new Atmosphere(this.scene, { hemi, sun, ambient }, groundMaterial, this.coarse);
    this.scene.add(this.atmosphere.object);
    if (options.sky?.weather) this.weather = options.sky.weather;
    this.paintSky();
    this.applyTier();

    // The guestbooks: paper slips on the ropes, and a label floating over each.
    for (const board of NOTE_BOARDS) {
      const tag = document.createElement('div');
      tag.className = 'board-tag';
      tag.dataset.board = board.place;
      tag.setAttribute('role','button');
      tag.tabIndex = 0;
      tag.onclick = event => {
        event.stopPropagation();
        this.selectBoard(board.place, false);
      };
      tag.onkeydown = event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          tag.click();
        }
      };
      const textEl = document.createElement('span');
      const countEl = document.createElement('b');
      countEl.hidden = true;
      tag.append(textEl, countEl);
      tag.style.visibility = 'hidden';
      this.overlay.append(tag);
      this.boardTags.push({ place: board.place, x: board.x, y: heightAt(board.x, board.z) + NOTE_BOARD_LABEL_HEIGHT, z: board.z, tag, textEl, countEl, visible: false });
    }

    // The gathering spots: a label over each, with how many are there.
    for (const spot of SPOTS) {
      const tag = document.createElement('div');
      tag.className = 'spot-tag';
      tag.dataset.spot = spot.id;
      tag.style.setProperty('--spot', SPOT_COLORS[spot.id] ?? '#c9485b');
      const textEl = document.createElement('span');
      const countEl = document.createElement('b');
      countEl.hidden = true;
      tag.append(textEl, countEl);
      tag.style.visibility = 'hidden';
      this.overlay.append(tag);
      this.spotTags.push({ id: spot.id, x: spot.x, y: spot.id==='neuti' ? heightAt(spot.x,spot.z)+2.25 : SPOT_LABEL_HEIGHT, z: spot.z, tag, textEl, countEl, visible: false });
    }

    {
      // The busking stage has its name over it too.
      const tag = document.createElement('div');
      tag.className = 'spot-tag';
      tag.dataset.spot = BUSKING.id;
      tag.style.setProperty('--spot', '#7c3aed');
      const textEl = document.createElement('span');
      const countEl = document.createElement('b');
      countEl.hidden = true;
      tag.append(textEl, countEl);
      tag.style.visibility = 'hidden';
      this.overlay.append(tag);
      this.spotTags.push({ id: BUSKING.id, x: BUSKING_SCREEN.x, y: 9.6, z: BUSKING.stage.z0 + 1, tag, textEl, countEl, visible: false });
    }

    this.shadows = new BlobShadows(80, dotTexture('rgba(40,26,20,0.75)', 'rgba(40,26,20,0)', 64));
    this.scene.add(this.shadows.mesh);

    // Where a tap sends the visitor, and the reach of their voice.
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.5, 32),
      new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    );
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    this.scene.add(this.marker);
    this.talkRing = new THREE.Mesh(
      new THREE.RingGeometry(TALK_JOIN_RADIUS - 0.09, TALK_JOIN_RADIUS, 72),
      new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    );
    this.talkRing.rotation.x = -Math.PI / 2;
    this.talkRing.visible = false;
    this.scene.add(this.talkRing);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas.parentElement ?? this.canvas);
    this.resize();
    this.bindInput();
  }

  // ------------------------------------------------------------ people

  /** Places the visitor's own avatar. */
  setSelf(id: number, name: string, look: AvatarLook, pose: { x: number; z: number; r: number }): void {
    if (this.me) this.dropActor(this.me);
    this.me = this.makeActor(id, name, look, pose.x, pose.z, pose.r, 0, true);
    this.yaw = pose.r;
    this.lastPose = { x: pose.x, z: pose.z, r: pose.r, m: 0 };
    this.walkTarget = null;
    this.clearView();
  }

  /**
   * The visitor asked to come in: they dive out of the sky at once, in the
   * plain clothes, the camera falling with them, while the page connects to the
   * world. Nobody knows yet exactly where they land: the dive heads for the
   * arrival spot and waits inside the clouds until `arrive` says. `look` is
   * what they will wear (their comet's color). False when no dive starts
   * (somebody is standing here already).
   */
  dive(look: AvatarLook): boolean {
    if (this.me || this.diver) return false;
    const diver = new Avatar(ARRIVAL_LOOK);
    diver.fly(true);
    this.scene.add(diver.root);
    this.diver = diver;
    this.comets.launch(DIVER, { x: SPAWN.x, y: heightAt(SPAWN.x, SPAWN.z), z: SPAWN.z }, SPAWN.r, 1, lookColor(look), { chase: true, hold: true });
    return true;
  }

  /** There is no way in after all: the dive that waits in the clouds is over. */
  cancelDive(): void {
    if (!this.diver) return;
    this.diver.dispose();
    this.diver = null;
    this.comets.cancel(DIVER);
  }

  /**
   * The visitor walks in for the first time and the server has placed them
   * (`setSelf`): the dive that was waiting comes down to where they stand, or,
   * with no dive on, one starts now. They are in their own clothes a moment
   * after landing, and can walk once they are up.
   */
  arrive(): void {
    const me = this.me;
    if (!me) return;
    const land = { x: me.x, y: me.y, z: me.z };
    if (this.diver) {
      // The avatar that fell so far makes way for the visitor's own, in the same place and pose.
      this.diver.dispose();
      this.diver = null;
      this.comets.rename(DIVER, me.id);
      this.comets.aim(me.id, land);
      this.comets.release(me.id);
    } else {
      this.comets.launch(me.id, land, this.yaw, me.id % 2 === 0 ? 1 : -1, me.tint, { chase: true });
    }
    this.undress(me);
    me.tag.style.visibility = 'hidden';
    me.visible = false;
  }

  /** Whether somebody (the visitor by default) is still on the way down or getting up from the landing. */
  arriving(id = this.me?.id ?? (this.diver ? DIVER : -1)): boolean {
    return this.comets.pose(id) !== null;
  }

  /** How many seconds into their own dive out of the sky the visitor is, or null when they are not in the air. */
  diveClock(): number | null {
    const dive = this.ownDive();
    return dive && dive.pose.falling ? dive.pose.t : null;
  }

  /** Whether somebody is falling beside the visitor, in the visitor's own dive. */
  fallingBeside(id: number): boolean {
    return this.comets.beside(id);
  }

  /** The visitor's own dive as it is now (also before they have an id), or null. */
  private ownDive(): { pose: ArrivalPose; land: { x: number; y: number; z: number } } | null {
    if (!this.comets.count) return null;
    const id = this.me ? this.me.id : this.diver ? DIVER : null;
    if (id === null || !this.comets.chased(id)) return null;
    const pose = this.comets.pose(id);
    const land = this.comets.at(id);
    return pose && land ? { pose, land } : null;
  }

  private actorOf(id: number): Actor | null {
    return this.me && this.me.id === id ? this.me : (this.actors.get(id) ?? null);
  }

  /** Into the plain clothes for the way down. */
  private undress(actor: Actor): void {
    actor.avatar.setLook(ARRIVAL_LOOK);
    actor.avatar.fly(true);
    actor.plain = true;
  }

  /** Into their own clothes (`puff`: with a puff of sparks, on the ground after the landing). */
  private dress(actor: Actor, puff: boolean): void {
    if (!actor.plain) return;
    actor.plain = false;
    actor.avatar.setLook(actor.look);
    if (puff) this.comets.puff(actor.x, actor.y, actor.z, actor.tint);
  }

  private landed(id: number): void {
    const actor = this.actorOf(id);
    if (!actor) return;
    // On their feet: arms up, a hop.
    actor.avatar.fly(false);
    actor.avatar.play('cheer');
    // Those who came down beside the visitor land in the same moment: one thud for all of them, the visitor's own.
    if (actor !== this.me && this.comets.beside(id)) return;
    this.options.onLanding?.(actor === this.me, this.camera.position.distanceTo(actor.avatar.root.position));
  }

  private arrived(id: number): void {
    const actor = this.actorOf(id);
    if (!actor) return;
    placeArrived(actor.avatar.root, actor.r);
    actor.avatar.fly(false);
    this.dress(actor, false);
  }

  /** Back to the entry screen: nobody to follow, the camera drifts around the square. */
  clearSelf(): void {
    this.cancelDive();
    if (this.me) this.dropActor(this.me);
    this.me = null;
    this.walkTarget = null;
  }

  /** `arriving`: they have just walked in, so they come down out of the sky like the visitor did. */
  addPlayer(info: PlayerInfo, arriving = false): void {
    if (this.me && info.id === this.me.id) return;
    const existing = this.actors.get(info.id);
    if (existing) this.dropActor(existing);
    const actor = this.makeActor(info.id, flaggedName(info.name, info.country), info.look, info.x, info.z, info.r, info.m, false);
    actor.bot = info.kind === 'bot';
    actor.aiEl.hidden = !actor.bot;
    actor.tag.classList.toggle('bot', actor.bot);
    this.actors.set(info.id, actor);
    if (info.quiet) this.setQuiet(info.id, true);
    if (arriving) {
      // Seen from the ground they come in from ahead of where they will stand, over the palace: most people in the
      // square look that way (the newcomer's own dive comes from behind them, so that they see the palace too).
      // While the visitor is in the air themself, the newcomer falls beside them instead: everybody who walks in
      // at the same time comes down together.
      const own = this.ownDive() ? (this.me ? this.me.id : DIVER) : undefined;
      const air = typeof info.air === 'number' && Number.isFinite(info.air) ? (info.air / 1000) * DIVE_RATE : 0;
      this.comets.launch(info.id, { x: actor.x, y: actor.y, z: actor.z }, info.r + Math.PI, info.id % 2 === 0 ? 1 : -1, actor.tint, { from: Math.max(WATCHED_FROM, air), beside: own });
      this.undress(actor);
      this.options.onIncoming?.(Math.hypot(actor.x - this.camera.position.x, actor.y - this.camera.position.y, actor.z - this.camera.position.z), (FALL_SEC - WATCHED_FROM) / DIVE_RATE);
    }
  }

  /** Somebody (the visitor too) turned joining voice talks with whoever is near off: a muted mark by their name. */
  setQuiet(id: number, quiet: boolean): void {
    const actor = this.me && this.me.id === id ? this.me : this.actors.get(id);
    if (!actor) return;
    actor.tag.classList.toggle('quiet', quiet);
    actor.quietEl.hidden = !quiet;
  }

  removePlayer(id: number): void {
    this.rides.delete(id);
    const actor = this.actors.get(id);
    if (!actor) return;
    this.dropActor(actor);
    this.actors.delete(id);
  }

  clearPlayers(): void {
    if (this.me) {
      const ride = this.rides.get(this.me.id);
      if (ride) this.teleport(ride.x, ride.z, this.me.r, true);
    }
    this.rides.clear();
    this.lastNearbyKey = '';
    for (const actor of this.actors.values()) this.dropActor(actor);
    this.actors.clear();
  }

  updateProfile(id: number, name: string, look: AvatarLook): void {
    const actor = this.me && this.me.id === id ? this.me : this.actors.get(id);
    if (!actor) return;
    actor.nameEl.textContent = name;
    actor.look = look;
    actor.tint = lookColor(look);
    // Still on the way down in the plain clothes: the new ones go on after the landing, like the old would have.
    if (!actor.plain) actor.avatar.setLook(look);
  }

  /** A server snapshot: [id, x, z, r, m] for everybody else. */
  applyState(list: Array<[number, number, number, number, MoveState]>): void {
    for (const [id, x, z, r, m] of list) {
      const actor = this.actors.get(id);
      if (!actor) continue;
      actor.tx = x;
      actor.tz = z;
      actor.tr = r;
      actor.tm = m;
    }
  }

  /** A hop on the spot, the visitor's own: false while they sit, ride, lie knocked over or are still in the air. */
  jump(): boolean {
    const me = this.me;
    if (!me || me.hop >= 0 || this.seat || this.knock || this.photoMode || this.rides.has(me.id) || this.arriving()) return false;
    me.hop = 0;
    return true;
  }

  /** Somebody else hops. */
  hop(id: number): void {
    const actor = this.actors.get(id);
    if (actor && actor.hop < 0 && !this.rides.has(id)) actor.hop = 0;
  }

  private hops(dt: number): void {
    const lift = (actor: Actor) => {
      if (actor.hop < 0) return;
      actor.hop += dt;
      if (actor.hop >= HOP_SEC) actor.hop = -1;
      else actor.avatar.root.position.y += Math.sin((Math.PI * actor.hop) / HOP_SEC) * HOP_HEIGHT;
    };
    if (this.me) lift(this.me);
    for (const actor of this.actors.values()) lift(actor);
  }

  /** A speech bubble over somebody's head: the line in the reader's language, and under it, small, its other language. */
  say(id: number, text: string, sub?: string): void {
    const actor = this.me && this.me.id === id ? this.me : this.actors.get(id);
    if (!actor) return;
    const clip = (value: string) => (value.length > 72 ? `${value.slice(0, 70)}…` : value);
    if (sub) {
      const main = document.createElement('span');
      main.className = 'tag-bubble-main';
      main.textContent = clip(text);
      const other = document.createElement('span');
      other.className = 'tag-bubble-sub';
      other.textContent = clip(sub);
      actor.bubbleEl.replaceChildren(main, other);
    } else {
      actor.bubbleEl.textContent = clip(text);
    }
    actor.bubbleEl.hidden = false;
    actor.bubbleEl.style.opacity = '1';
    actor.bubbleTimer = 4.5;
    actor.half = 0;
  }

  emote(id: number, kind: Emote): void {
    const actor = this.me && this.me.id === id ? this.me : this.actors.get(id);
    if (!actor) return;
    actor.avatar.play(kind);
    actor.emoteEl.textContent = EMOTE_GLYPH[kind];
    actor.emoteEl.hidden = false;
    // Restart the float-up animation.
    actor.emoteEl.style.animation = 'none';
    void actor.emoteEl.offsetWidth;
    actor.emoteEl.style.animation = '';
    actor.emoteTimer = 1.6;
  }

  /** The visitor's party (them included): its people's name tags and bubbles take the party colour. */
  setParty(ids: Iterable<number>): void {
    this.partyMembers = new Set(ids);
    if (this.me) this.me.tag.classList.toggle('party', this.partyMembers.has(this.me.id));
    for (const actor of this.actors.values()) actor.tag.classList.toggle('party', this.partyMembers.has(actor.id));
  }

  /** Who is in the visitor's voice talk right now, and who of them is speaking. */
  setTalk(members: Iterable<number>, speaking: Iterable<number>): void {
    this.talkMembers = new Set(members);
    this.speaking = new Set(speaking);
    const apply = (actor: Actor) => {
      actor.tag.classList.toggle('in-talk', this.talkMembers.has(actor.id));
      actor.tag.classList.toggle('speaking', this.speaking.has(actor.id));
      actor.avatar.setTalking(this.speaking.has(actor.id));
    };
    if (this.me) apply(this.me);
    for (const actor of this.actors.values()) apply(actor);
  }

  private makeActor(id: number, name: string, look: AvatarLook, x: number, z: number, r: number, m: MoveState, mine: boolean): Actor {
    const avatar = new Avatar(look);
    const y = heightAt(x, z);
    avatar.root.position.set(x, y, z);
    avatar.root.rotation.y = r;
    this.scene.add(avatar.root);
    const tag = document.createElement('div');
    tag.className = mine ? 'tag me' : 'tag';
    tag.dataset.player = String(id);
    const bubbleEl = document.createElement('div');
    bubbleEl.className = 'tag-bubble';
    bubbleEl.hidden = true;
    const emoteEl = document.createElement('div');
    emoteEl.className = 'tag-emote';
    emoteEl.hidden = true;
    const row = document.createElement('div');
    row.className = 'tag-name';
    const wave = document.createElement('i');
    wave.className = 'tag-wave';
    const nameEl = document.createElement('span');
    nameEl.textContent = name;
    const quietEl = document.createElement('span');
    quietEl.className = 'tag-quiet';
    quietEl.textContent = '🔇';
    quietEl.hidden = true;
    // An AI passer-by says so beside its name.
    const aiEl = document.createElement('b');
    aiEl.className = 'tag-ai';
    aiEl.textContent = 'AI';
    aiEl.hidden = true;
    row.append(wave, nameEl, aiEl, quietEl);
    row.onclick=e=>{
      e.stopPropagation();
      if(!this.photoMode&&this.actors.has(id))this.options.onVisitor?.(id);
    };
    tag.append(emoteEl, bubbleEl, row);
    tag.style.visibility = 'hidden';
    this.overlay.append(tag);
    const actor: Actor = { id, avatar, x, y, z, r, m, tx: x, tz: z, tr: r, tm: m, tag, nameEl, aiEl, quietEl, bubbleEl, emoteEl, bubbleTimer: 0, emoteTimer: 0, visible: false, half: 0, bot: false, tint: lookColor(look), look, plain: false, hop: -1 };
    if (this.talkMembers.has(id)) tag.classList.add('in-talk');
    if (this.partyMembers.has(id)) tag.classList.add('party');
    return actor;
  }

  /** How many notes each place's guestbook holds, and what the labels over the boards say. */
  setNoteBoards(counts: Record<string, number>, label: string): void {
    for (const board of this.boardTags) {
      const count = counts[board.place] ?? 0;
      board.textEl.textContent = label;
      board.countEl.textContent = String(count);
      board.countEl.hidden = count === 0;
    }
  }

  /** What the labels over the gathering spots say. */
  setSpotLabels(label: (id: string) => string): void {
    for (const spot of this.spotTags) spot.textEl.textContent = label(spot.id);
  }

  /**
   * Sits the visitor down on the nearest free seat of the spot they are in.
   * False when they are in no spot or every seat is taken.
   */
  sit(): boolean {
    const me = this.me;
    const spot = me ? SPOT_BY_ID[spotAt(me.x, me.z, this.mySpot) ?? ''] : undefined;
    if (!me || !spot) return false;
    let best: Seat | null = null;
    let bestDistance = Infinity;
    for (const seat of spot.seats) {
      let taken = false;
      for (const actor of this.actors.values()) {
        if (Math.hypot(actor.tx - seat.x, actor.tz - seat.z) < 0.7) {
          taken = true;
          break;
        }
      }
      const distance = Math.hypot(seat.x - me.x, seat.z - me.z);
      if (!taken && distance < bestDistance) {
        best = seat;
        bestDistance = distance;
      }
    }
    if (!best) return false;
    this.endFollow();
    this.seat = best;
    this.walkTarget = null;
    this.marker.visible = false;
    return true;
  }

  stand(): void {
    this.seat = null;
  }

  private dropActor(actor: Actor): void {
    this.comets.cancel(actor.id);
    actor.avatar.dispose();
    actor.tag.remove();
  }

  // ------------------------------------------------------------ control

  /** The on-screen stick: x right, y up, each -1..1. */
  setStick(x: number, y: number): void {
    this.stickX = x;
    this.stickY = y;
  }

  /** `following`: the jump is part of walking after somebody (or not the visitor's own doing), so that goes on. */
  teleport(x: number, z: number, r: number, following = false): void {
    if (!this.me) return;
    if (!following) this.endFollow();
    if (this.arriving()) {
      // Moved before having landed: they simply stand at the new place (and the page shows its buttons, with no thump).
      this.comets.cancel(this.me.id);
      this.arrived(this.me.id);
      this.options.onLanding?.(true, Infinity);
    }
    this.me.x = x;
    this.me.z = z;
    this.me.y = heightAt(x, z);
    this.me.r = r;
    this.yaw = r;
    this.walkTarget = null;
    this.seat = null;
    this.lastPoseAt = 0;
    this.clearView();
  }

  /**
   * Right after landing somewhere new (a jump from the map, a seat, the sidewalk
   * after a car): the camera turns, and if need be looks from higher, to a side
   * from which nothing (a hall, a tree, a stall) stands between it and the
   * visitor, the side closest to where they face first.
   */
  private clearView(): void {
    const me = this.me;
    if (!me) return;
    this.scene.updateMatrixWorld();
    const people = new Set<THREE.Object3D>([me.avatar.root, ...[...this.actors.values()].map((actor) => actor.avatar.root)]);
    const solid = (object: THREE.Object3D): boolean => {
      if (!(object as THREE.Mesh).isMesh || object === this.marker || object === this.talkRing) return false;
      const material = (object as THREE.Mesh).material as THREE.Material | THREE.Material[];
      const first = Array.isArray(material) ? material[0] : material;
      if (first && first.transparent && first.opacity < 0.5) return false;
      for (let node: THREE.Object3D | null = object; node; node = node.parent) {
        if (!node.visible || people.has(node)) return false;
      }
      return true;
    };
    // Only solid meshes are tested: sprites and points cannot be (a sprite's test needs a camera) and do not block a view.
    const meshes: THREE.Object3D[] = [];
    this.scene.traverse((object) => {
      if (solid(object)) meshes.push(object);
    });
    const head = new THREE.Vector3(me.x, me.y + 1.35, me.z);
    const direction = new THREE.Vector3();
    /** How far the camera can be from the head this way before something is in between. */
    const room = (yaw: number, pitch: number): number => {
      const cos = Math.cos(pitch);
      direction.set(Math.sin(yaw) * cos, Math.sin(pitch), Math.cos(yaw) * cos);
      this.raycaster.set(head, direction);
      this.raycaster.near = 0.5;
      this.raycaster.far = this.distance + 0.5;
      const hit = this.raycaster.intersectObjects(meshes, false)[0];
      return hit ? hit.distance : Infinity;
    };
    const turns = [0];
    for (let step = 1; step <= 6; step++) turns.push(step * (Math.PI / 6), -step * (Math.PI / 6));
    let best = { yaw: this.yaw, pitch: this.pitch, room: -1 };
    try {
      // From where the camera stands (looking up does not move it below LOWEST_ORBIT).
      const from = Math.max(this.pitch, LOWEST_ORBIT);
      for (const pitch of [from, Math.max(from, 0.75)]) {
        for (const turn of turns) {
          const yaw = this.yaw + turn;
          const free = room(yaw, pitch);
          if (free > this.distance) {
            this.yaw = yaw;
            this.pitch = pitch;
            return;
          }
          if (free > best.room) best = { yaw, pitch, room: free };
        }
        if (pitch === Math.max(from, 0.75)) break;
      }
    } finally {
      this.raycaster.near = 0;
      this.raycaster.far = Infinity;
    }
    // Walled in on every side: the side with the most room (the camera pulls in from there).
    if (best.room > 0) {
      this.yaw = best.yaw;
      this.pitch = best.pitch;
    }
  }

  walkTo(x: number, z: number): void {
    if (!this.me || this.rides.has(this.me.id)) return;
    this.endFollow();
    this.route(x, z, Math.hypot(x - this.me.x, z - this.me.z) > 11);
    this.marker.position.set(x, heightAt(x, z) + 0.06, z);
    this.marker.visible = true;
    this.markerLife = 1;
  }

  /** Sets the visitor walking to a point, round the stalls, trees and walls between, corner by corner. */
  private route(x: number, z: number, run: boolean): void {
    if (!this.me) return;
    const path = findPath(this.me.x, this.me.z, x, z);
    const first = path.shift()!;
    this.walkPath = path;
    this.walkTarget = { x: first.x, z: first.z, run };
    this.stuckFor = 0;
  }

  /** Walks after somebody wherever they go (null: no longer), until the visitor moves by themself. */
  follow(id: number | null): void {
    if (id !== null && (!this.me || !this.actors.has(id))) return;
    if (this.following !== null && id === null) {
      this.walkTarget = null;
      this.walkPath = [];
    }
    this.following = id;
    this.followTick = 0;
    this.followLost = 0;
    if (id !== null) this.seat = null;
  }

  /** The visitor took over (the stick, a tap, a jump, a seat), or whoever they walked after is gone. */
  private endFollow(): void {
    if (this.following === null) return;
    this.following = null;
    this.options.onFollowEnd?.();
  }

  /** A step of walking after somebody: a few steps behind them, running to catch up, jumping after a jump. */
  private stepFollow(me: Actor, dt: number): void {
    const id = this.following!;
    const actor = this.actors.get(id);
    if (!actor) {
      // Gone for a moment while the connection comes back is not gone.
      this.followLost += dt;
      if (this.followLost > 4) this.endFollow();
      return;
    }
    this.followLost = 0;
    this.followTick -= dt;
    const away = Math.hypot(actor.tx - me.x, actor.tz - me.z);
    if (away > FOLLOW_JUMP) {
      if (this.followTick > 0) return;
      this.followTick = 1;
      this.walkTarget = null;
      this.walkPath = [];
      this.options.onFollowFar?.(id);
      return;
    }
    if (away <= FOLLOW_GAP) {
      this.walkTarget = null;
      this.walkPath = [];
      return;
    }
    // Standing behind them, a small step of theirs does not pull the visitor along; nor does a turn of the carousel.
    if (this.followTick > 0 || (!this.walkTarget && away < FOLLOW_GAP + 0.9) || (this.rides.has(id) && away < 14)) return;
    this.followTick = 0.35;
    const gap = FOLLOW_GAP - 0.4;
    this.route(actor.tx + ((me.x - actor.tx) / away) * gap, actor.tz + ((me.z - actor.tz) / away) * gap, away > 6);
  }

  /** Where the visitor is and everybody the client knows about (map dots, QA). */
  self(): Pose | null {
    return this.me ? { x: this.me.x, z: this.me.z, r: this.me.r, m: this.me.m } : null;
  }

  people(): Array<{ id: number; x: number; z: number; mine: boolean }> {
    const list: Array<{ id: number; x: number; z: number; mine: boolean }> = [];
    if (this.me) list.push({ id: this.me.id, x: this.me.x, z: this.me.z, mine: true });
    for (const actor of this.actors.values()) list.push({ id: actor.id, x: actor.x, z: actor.z, mine: false });
    return list;
  }

  cameraYaw(): number {
    return this.yaw;
  }

  private bindInput(): void {
    const canvas = this.canvas;
    const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement | Window, type: K | string, handler: (event: never) => void, options?: AddEventListenerOptions) => {
      target.addEventListener(type, handler as EventListener, options);
      this.disposers.push(() => target.removeEventListener(type, handler as EventListener, options));
    };

    listen(window, 'focusout', (event: FocusEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) this.fieldLeftAt = performance.now();
    });
    listen(canvas, 'pointerdown', (event: PointerEvent) => {
      canvas.setPointerCapture?.(event.pointerId);
      // A touch on the world while typing only puts the keyboard away: it is not a tap on the ground or on anything there.
      // (The chat bar lets go of its field on the same touch, a moment before this hears of it.)
      const field = document.activeElement;
      const typed = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement;
      if (typed) field.blur();
      const away = typed || performance.now() - this.fieldLeftAt < 120;
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, startAt: performance.now(), moved: 0, away });
      if (this.pointers.size === 2) this.pinchDistance = this.pinchSpan();
    });
    listen(canvas, 'pointermove', (event: PointerEvent) => {
      const pointer = this.pointers.get(event.pointerId);
      if (!pointer) return;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.moved += Math.abs(dx) + Math.abs(dy);
      if (this.pointers.size >= 2) {
        const span = this.pinchSpan();
        if (this.pinchDistance > 0 && span > 0) this.zoomBy(this.pinchDistance / span);
        this.pinchDistance = span;
        return;
      }
      if (pointer.moved < 6) return;
      this.yaw += dx * 0.0039; // A drag to the right looks to the left (the owner asked for it this way round).
      // Up and down the same way round as left and right: the view is held and pulled, so a drag down looks up (the owner).
      this.pitch = Math.max(LOOK_UP_MOST, Math.min(1.3, this.pitch - dy * 0.003));
    });
    const release = (event: PointerEvent) => {
      const pointer = this.pointers.get(event.pointerId);
      this.pointers.delete(event.pointerId);
      this.pinchDistance = 0;
      if (!pointer || event.type === 'pointercancel') return;
      // A short touch that did not travel is a tap: walk there.
      if (this.pointers.size === 0 && !pointer.away && pointer.moved < 10 && performance.now() - pointer.startAt < 400) this.tap(event.clientX, event.clientY);
    };
    listen(canvas, 'pointerup', release);
    listen(canvas, 'pointercancel', release);
    listen(
      canvas,
      'wheel',
      (event: WheelEvent) => {
        event.preventDefault();
        this.zoomBy(Math.exp(event.deltaY * 0.0012));
      },
      { passive: false },
    );
    listen(canvas, 'contextmenu', (event: Event) => event.preventDefault());

    const typing = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      return !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    };
    // Keys by where they are on the keyboard, not what they type: with Korean input on, X types 'ㅌ' and W 'ㅈ',
    // and a key pressed in one input mode and let go in the other would stay held (walking on by itself).
    const keyOf = (event: KeyboardEvent): string => {
      if (/^Key[A-Z]$/.test(event.code)) return event.code.slice(3).toLowerCase();
      if (event.code === 'Space') return ' ';
      return event.key.toLowerCase();
    };
    listen(window, 'keydown', (event: KeyboardEvent) => {
      if (typing(event) || event.metaKey || event.ctrlKey || event.altKey) return;
      const key = keyOf(event);
      if ((key === ' ' || key === 'x') && !event.repeat && this.options.onShortcut?.(key === ' ' ? 'jump' : 'sit')) {
        // The space bar would also press whatever button was touched last.
        event.preventDefault();
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
        return;
      }
      this.keys.add(key);
    });
    listen(window, 'keyup', (event: KeyboardEvent) => {
      // A Mac sends no key-up for the keys let go while ⌘ is down: all of them count as let go with it.
      if (event.key === 'Meta') this.keys.clear();
      this.keys.delete(keyOf(event));
    });
    listen(window, 'blur', () => {
      this.keys.clear();
      this.pointers.clear();
    });
    listen(window, 'visibilitychange', () => {
      if (document.visibilityState !== 'hidden') return;
      this.keys.clear();
      this.pointers.clear();
      this.setStick(0, 0);
    });
  }

  private pinchSpan(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  /** The view's turn when the ride began: drags while riding turn it from there. */
  private coachView: {yaw:number; pitch:number; distance:number} | null = null;
  private rideYaw: number | null = null;

  private zoomBy(factor: number): void {
    this.distance = Math.max(4.6, Math.min(34, this.distance * factor));
  }

  isRider(id:number){return this.rides.has(id)}
  setHearts(total:number){this.christmas.setHearts?.(total)}

  private selectBoard(place: string, automatic: boolean): void {
    if (!this.me || this.photoMode || !this.options.onBoard?.(place, automatic)) return;
    this.openedBoard = place;
    this.walkTarget = null;
    this.keys.clear();
    this.setStick(0,0);
  }

  private tap(clientX: number, clientY: number): void {
    if (!this.me || this.photoMode) return;
    const bounds = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - bounds.left) / bounds.width) * 2 - 1, -((clientY - bounds.top) / bounds.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const ray=this.raycaster.ray;
    const hit=new THREE.Vector3();
    let nearest=85, visitor:number|undefined;
    let paddedVisitor: number | undefined;
    let bestPixels = 22;
    const box=new THREE.Box3();
    for(const actor of this.actors.values()){
      if(actor.bot||!actor.avatar.root.visible)continue;
      const pos=actor.avatar.root.position;
      // Use a minimum 44 CSS pixel touch target even for distant avatars.
      // Exact hits and landmarks win over the padding around a small figure.
      if (actor.visible) {
        const center = this.projected.set(pos.x,pos.y+1,pos.z).project(this.camera);
        const pixels = Math.hypot((center.x-ndc.x)*bounds.width/2, (center.y-ndc.y)*bounds.height/2);
        if (pixels < bestPixels) {
          bestPixels = pixels;
          paddedVisitor = actor.id;
        }
      }
      box.min.set(pos.x-.54,pos.y,pos.z-.54);
      box.max.set(pos.x+.54,pos.y+2.45,pos.z+.54);
      if(ray.intersectBox(box,hit)&&ray.origin.distanceTo(hit)<nearest){
        nearest=ray.origin.distanceTo(hit);visitor=actor.id;
      }
    }
    if(visitor!==undefined)return this.options.onVisitor?.(visitor);
    nearest=60;
    const touches=(x:number,z:number,w:number,d:number,h:number,base=0)=>{
      box.min.set(x-w,base,z-d);box.max.set(x+w,base+h,z+d);
      return ray.intersectBox(box,hit)&&hit.distanceTo(ray.origin)<60;
    };
    let boardHit: string | undefined;
    for (const board of NOTE_BOARDS) {
      const base = heightAt(board.x, board.z);
      box.min.set(board.x-1.4, base, board.z-1.4);
      box.max.set(board.x+1.4, base+NOTE_BOARD_LABEL_HEIGHT, board.z+1.4);
      if (ray.intersectBox(box,hit) && ray.origin.distanceTo(hit)<nearest) {
        nearest=ray.origin.distanceTo(hit);
        boardHit=board.place;
      }
    }
    if (boardHit) return this.selectBoard(boardHit,false);
    {
      // The stage's screen, tapped from before it.
      const screen = BUSKING_SCREEN;
      const along = ray.direction.z < -0.01 ? (screen.z - ray.origin.z) / ray.direction.z : -1;
      if (along > 0 && along < 140) {
        const x = ray.origin.x + ray.direction.x * along;
        const y = ray.origin.y + ray.direction.y * along;
        if (Math.abs(x - screen.x) <= screen.w / 2 + 0.4 && Math.abs(y - screen.y) <= screen.h / 2 + 0.4 && this.options.onScreen?.()) return;
      }
    }
    if(this.christmas.christmas&&touches(BREAD_STALL.x,BREAD_STALL.z,1.85,2,3.5))return this.options.onBread?.();
    const tower=GIVING_TOWER;
    if(BERRIES.some(p=>touches(p.x,p.z,1,1,2.9))||this.christmas.christmas&&(
      touches(tower.x,tower.z,2.35,1.3,9.5,3.35)||[-1,1].some(s=>touches(tower.x+s*2.25,tower.z,1,1.1,3.4))
    ))return this.options.onBerry?.();
    if (paddedVisitor !== undefined) return this.options.onVisitor?.(paddedVisitor);
    const { origin, direction } = ray;
    if (direction.y > -0.02) return; // the sky
    // The ground is flat except for terraces: meet the plane at the visitor's height, then settle on the real one.
    let height = this.me.y;
    let x = 0;
    let z = 0;
    for (let pass = 0; pass < 3; pass++) {
      const t = (height - origin.y) / direction.y;
      if (t <= 0 || t > 400) return;
      x = origin.x + direction.x * t;
      z = origin.z + direction.z * t;
      height = heightAt(x, z);
    }
    x = Math.max(WORLD_BOUNDS.x0 + 1, Math.min(WORLD_BOUNDS.x1 - 1, x));
    z = Math.max(WORLD_BOUNDS.z0 + 1, Math.min(WORLD_BOUNDS.z1 - 1, z));
    if (palaceIsShut() && z < PALACE_DOOR_Z) return this.options.onPalaceShut?.();
    this.walkTo(x, z);
  }

  // ------------------------------------------------------------ loop

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.frame = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
      this.adaptQuality(now - this.last);
      this.last = now;
      this.step(dt, now);
    };
    this.frame = requestAnimationFrame(loop);
  }

  /** Seoul's weather, as the world server last read it (a preview's fixed weather wins). */
  setWeather(weather: Weather): void {
    if (this.options.sky?.weather) return;
    this.weather = weather;
    this.paintSky();
  }

  /** What the sky shows now: for the map sheet's line and the QA harness. */
  /** Seoul's time now; a preview's moment moves on from where it was set. */
  seoulNow(): number {
    const at = this.options.sky?.at;
    return at === undefined ? Date.now() : at + this.time * 1000;
  }

  /** Seoul's weather as the square shows it: a preview's fixed weather as it is, else snow for a white Christmas. */
  private squareWeather(at: number): Weather {
    return this.options.sky?.weather ? this.weather : squareWeather(this.weather, at);
  }

  skyNow(): { at: number; altitude: number; night: number; weather: Weather; christmas: boolean; fireworks: boolean; guards: Guards['state'] } {
    const at = this.options.sky?.at ?? Date.now();
    return { at, altitude: sunPosition(at).altitude, night: this.atmosphere.night, weather: this.squareWeather(at), christmas: this.christmas.christmas, fireworks: this.fireworks.active, guards: { ...this.guards.state } };
  }

  private paintSky(): void {
    this.skyAge = 0;
    const at = this.options.sky?.at ?? Date.now();
    const sun = sunPosition(at);
    const weather = this.squareWeather(at);
    this.atmosphere.set({ altitude: sun.altitude, azimuth: sun.azimuth, weather });
    const night = this.atmosphere.night;
    AVATAR_NIGHT.value = night;
    const hour = seoulClock(at).hour;
    this.city.setNight(night);
    this.squareMotion.setNight(night);
    this.gratitude.setNight(night, hour);
    // The palace keeps hours: shut, its doors stand in the gate and whoever is inside is seen out.
    const shut = this.options.palaceHours !== false && !palaceOpenAt(hour);
    shutPalace(shut);
    if (shut !== this.palaceHours.shut()) this.palaceHours.setShut(shut);

    this.christmas.setNight(night);
    this.berries.setNight(night);
    // Fireworks on dry, clear-enough nights in Seoul's evening (19:00 to 01:00).
    const wet = ['rain', 'storm', 'sleet', 'fog'].includes(weather.kind);
    this.fireworks.setActive(night > 0.6 && (hour >= 19 || hour < 1) && !wet);
    // The first ten minutes of the new year and of Christmas Day in Seoul: a finale (the countdown is on the page, see ui/Meetup.tsx).
    const { month: m, day: d, minute } = seoulClock(at);
    this.fireworks.setFinale(((m === 1 && d === 1) || (m === 12 && d === 25)) && hour === 0 && minute < 10);
    (this.lanternGlow.material as THREE.PointsMaterial).opacity = 0.25 + night * 0.75;
    // Petals drift only in cherry season (and not on the lowest tier).
    const month = seoulClock(at).month;
    this.petals.object.visible = month >= 3 && month <= 5 && this.tier !== 'low';
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.frame);
  }

  /** One frame. Public so the QA harness can drive time itself when the tab is hidden. */
  step(dt: number, now: number): void {
    this.time += dt;
    this.rideClock = Date.now() + this.clockOffset;
    this.christmas.spin?.(this.rideClock);
    this.moveSelf(dt);
    this.watchTraffic(dt);
    this.moveOthers(dt);
    this.hops(dt);
    this.playArrivals(dt);
    this.placeCamera(dt);
    for (const item of this.animated) item.update(this.time, dt, this.camera);
    this.skyAge += dt;
    if (this.skyAge > SKY_EVERY_SEC) this.paintSky();
    if (palaceIsShut() && this.me && this.me.z < PALACE_DOOR_Z && !this.arriving()) {
      this.teleport(0, 24, Math.PI);
      this.options.onPalaceShut?.();
    }
    this.atmosphere.update(this.time, dt, this.camera, this.canvas.height || 1600);
    this.christmas.setViewport(this.canvas.height || 1600);
    this.fireworks.setViewport(this.canvas.height || 1600);
    this.comets.setViewport(this.canvas.height || 1600);
    this.drawHelpers(dt);
    this.renderer.render(this.scene, this.camera);
    this.frames++;
    this.placeTags(dt);
    this.placeScreen();
    this.report(now);
  }

  /**
   * The stage's video on the stage's screen: the player's box is bent onto the four corners of the screen as the
   * camera sees them (a CSS perspective transform), so the video plays up there in the square and nothing comes up
   * before the eyes. Seen from behind or with a corner behind the camera, it is hidden.
   */
  private placeScreen(): void {
    const element = this.options.screen;
    if (!element) return;
    let transform = '';
    if (element.firstElementChild) {
      const s = BUSKING_SCREEN;
      const z = s.z + 0.08;
      const width = this.canvas.clientWidth;
      const height = this.canvas.clientHeight;
      const points: number[] = [];
      if (this.camera.position.z > z + 0.3) {
        for (const [x, y] of [[s.x - s.w / 2, s.y + s.h / 2], [s.x + s.w / 2, s.y + s.h / 2], [s.x + s.w / 2, s.y - s.h / 2], [s.x - s.w / 2, s.y - s.h / 2]]) {
          this.projected.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
          if (this.projected.z > -this.camera.near) break;
          this.projected.applyMatrix4(this.camera.projectionMatrix);
          points.push(((this.projected.x + 1) / 2) * width, ((1 - this.projected.y) / 2) * height);
        }
      }
      if (points.length === 8) transform = quadTransform(points, SCREEN_PX.w, SCREEN_PX.h);
    }
    if (transform === this.screenTransform) return;
    this.screenTransform = transform;
    element.style.transform = transform;
    element.style.visibility = transform ? 'visible' : 'hidden';
  }

  /** Whether the visitor is in a car's way; once hit, down, dark, and up again on the sidewalk. */
  private watchTraffic(dt: number): void {
    const me = this.me;
    if (!me) return;
    const knock = this.knock;
    if (knock) {
      knock.t += dt;
      // Knocked over sideways and tossed a little, then (in the dark) carried to the sidewalk.
      if (!knock.moved) {
        const k = Math.min(1, knock.t / 0.45);
        me.avatar.root.rotation.z = knock.side * k * (Math.PI / 2);
        me.avatar.root.position.y = me.y + Math.sin(k * Math.PI) * 0.9;
      }
      if (!knock.moved && knock.t > HIT_DARK_SEC) {
        knock.moved = true;
        const spot = roadside(me.x, me.z);
        this.teleport(spot.x, spot.z, spot.r, true);
        me.avatar.root.rotation.z = 0;
        me.avatar.root.position.y = me.y;
      }
      if (knock.t > HIT_DARK_SEC + 0.25) {
        this.knock = null;
        this.immuneUntil = this.time + 3;
        this.options.onHit?.(false);
      }
      return;
    }
    if (this.time < this.immuneUntil || !inRect(ROADWAY, me.x, me.z)) return;
    if (!this.traffic.hits(me.x, me.z, AVATAR_RADIUS)) return;
    this.knock = { t: 0, moved: false, side: me.x < 33 ? 1 : -1 };
    this.walkTarget = null;
    this.seat = null;
    this.hitCount++;
    this.options.onHit?.(true);
  }

  /** For the map sheet and QA: the walk light now, and how many times a car has hit the visitor. */
  roadNow(): { walk: boolean; left: number; hits: number; down: boolean } {
    const signal = this.traffic.signal;
    return { walk: signal.walk, left: signal.left, hits: this.hitCount, down: this.knock !== null };
  }

  setRide(id: number, slot: number | null, ts: number, x: number, z: number): void {
    const actor = this.me?.id === id ? this.me : this.actors.get(id);
    if (!actor) return;
    this.clockOffset = ts - Date.now();
    if (actor === this.me) {
      this.walkTarget = null;
      this.walkPath = [];
      this.seat = null;
      this.marker.visible = false;
      this.markerLife = 0;
      this.lastNearbyAt = 0;
      this.lastNearbyKey = '';
    }
    if (slot !== null) this.rides.set(id, { slot, x, z });
    else {
      this.rides.delete(id);
      Object.assign(actor, { x, z, tx: x, tz: z, y: heightAt(x, z), m: 0, tm: 0 });
    }
  }

  private moveRider(actor: Actor, dt: number): boolean {
    const ride = this.rides.get(actor.id);
    if (!ride) return false;
    Object.assign(actor, ridePose(ride.slot, this.rideClock));
    actor.avatar.root.position.set(actor.x, actor.y, actor.z);
    actor.avatar.root.rotation.y = actor.r;
    actor.avatar.update(dt, 3);
    return true;
  }

  private moveSelf(dt: number): void {
    const me = this.me;
    if (!me) return;
    if (this.moveRider(me, dt)) {
      this.endFollow();
      return;
    }
    // While knocked over nobody walks; nor on the way down out of the sky, until they are up from the landing;
    // nor while framing a picture (the drags there turn the camera).
    const arrival = this.comets.count ? this.comets.pose(me.id) : null;
    const frozen = this.knock !== null || (arrival !== null && arrival.t < FALL_SEC + STAND_UP_SEC) || this.photoMode !== null;
    if (frozen) this.walkTarget = null;
    let inputX = frozen ? 0 : this.stickX;
    let inputY = frozen ? 0 : this.stickY;
    if (!frozen) {
      if (this.keys.has('w') || this.keys.has('arrowup')) inputY += 1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) inputY -= 1;
      if (this.keys.has('d') || this.keys.has('arrowright')) inputX += 1;
      if (this.keys.has('a') || this.keys.has('arrowleft')) inputX -= 1;
    }
    const push = Math.min(1, Math.hypot(inputX, inputY));
    if (this.following !== null && !frozen) {
      if (push > 0.14) this.endFollow();
      else this.stepFollow(me, dt);
    }
    // Walking off while looking up: the view comes down again, slowly, to where the visitor is.
    if (this.pitch < LOWEST_ORBIT && this.pointers.size === 0 && (push > 0.14 || this.walkTarget)) {
      this.pitch = Math.min(LOWEST_ORBIT, this.pitch + dt * 0.7);
    }
    let dirX = 0;
    let dirZ = 0;
    let speed = 0;
    if (push > 0.14) {
      // Stick up = away from the camera.
      this.walkTarget = null;
      const forwardX = -Math.sin(this.yaw);
      const forwardZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      dirX = rightX * inputX + forwardX * inputY;
      dirZ = rightZ * inputX + forwardZ * inputY;
      const length = Math.hypot(dirX, dirZ) || 1;
      dirX /= length;
      dirZ /= length;
      const run = push > 0.82 || this.keys.has('shift');
      speed = run ? RUN_SPEED : WALK_SPEED * Math.max(0.55, push / 0.82);
    } else if (this.walkTarget) {
      const dx = this.walkTarget.x - me.x;
      const dz = this.walkTarget.z - me.z;
      const left = Math.hypot(dx, dz);
      const corner = this.walkPath.length > 0;
      if (left < (corner ? 0.6 : 0.3)) {
        const next = this.walkPath.shift();
        this.walkTarget = next ? { ...next, run: this.walkTarget.run } : null;
      } else {
        dirX = dx / left;
        dirZ = dz / left;
        speed = Math.min(this.walkTarget.run && left > 4 ? RUN_SPEED : WALK_SPEED, left / dt);
      }
    }

    if (this.seat && (speed > 0 || this.walkTarget)) this.seat = null;
    if (this.seat) {
      // To the seat, then down, turned the way the seat looks. No walls on a few steps across a deck.
      const seat = this.seat;
      const dx = seat.x - me.x;
      const dz = seat.z - me.z;
      const left = Math.hypot(dx, dz);
      if (left > 0.05) {
        const stepLength = Math.min(left, WALK_SPEED * dt);
        me.x += (dx / left) * stepLength;
        me.z += (dz / left) * stepLength;
        me.r += angleDelta(me.r, Math.atan2(-dx, -dz)) * Math.min(1, dt * 13);
        me.m = 1;
      } else {
        me.x = seat.x;
        me.z = seat.z;
        me.r += angleDelta(me.r, seat.r) * Math.min(1, dt * 10);
        me.m = 3;
      }
      me.y += (heightAt(me.x, me.z) - me.y) * Math.min(1, dt * 14);
      me.avatar.root.position.set(me.x, me.y, me.z);
      me.avatar.root.rotation.y = me.r;
      me.avatar.update(dt, me.m);
      return;
    }

    let moved = 0;
    if (speed > 0) {
      const stepLength = speed * dt;
      const next = resolveMove(me.x, me.z, me.x + dirX * stepLength, me.z + dirZ * stepLength);
      moved = Math.hypot(next.x - me.x, next.z - me.z);
      me.x = next.x;
      me.z = next.z;
      if (this.walkTarget) {
        // Walking into a wall: give up instead of jogging on the spot.
        this.stuckFor = moved < stepLength * 0.25 ? this.stuckFor + dt : 0;
        if (this.stuckFor > 0.45) this.walkTarget = null;
      }
      me.r += angleDelta(me.r, Math.atan2(-dirX, -dirZ)) * Math.min(1, dt * 13);
      this.faceTo = null;
    } else if (this.faceTo !== null) {
      // Somebody is taking a picture: turn to the camera.
      const turn = angleDelta(me.r, this.faceTo);
      me.r += turn * Math.min(1, dt * 9);
      if (Math.abs(turn) < 0.01) this.faceTo = null;
    }
    me.m = moved > 0.0005 ? (speed > WALK_SPEED + 0.6 ? 2 : 1) : 0;
    const ground = heightAt(me.x, me.z);
    me.y += (ground - me.y) * Math.min(1, dt * 14);
    me.avatar.root.position.set(me.x, me.y, me.z);
    me.avatar.root.rotation.y = me.r;
    me.avatar.update(dt, me.m);
  }

  private moveOthers(dt: number): void {
    const ease = 1 - Math.exp(-dt * 11);
    for (const actor of this.actors.values()) {
      if (this.moveRider(actor, dt)) continue;
      const dx = actor.tx - actor.x;
      const dz = actor.tz - actor.z;
      if (dx * dx + dz * dz > 14 * 14) {
        // Too far to have walked: they jumped (map teleport).
        actor.x = actor.tx;
        actor.z = actor.tz;
        actor.r = actor.tr;
      } else {
        actor.x += dx * ease;
        actor.z += dz * ease;
        actor.r += angleDelta(actor.r, actor.tr) * ease;
      }
      // Keep the legs going until they have really arrived.
      const arriving = dx * dx + dz * dz > 0.02;
      actor.m = actor.tm === 3 ? (arriving ? 1 : 3) : actor.tm !== 0 ? actor.tm : arriving ? 1 : 0;
      actor.y += (heightAt(actor.x, actor.z) - actor.y) * Math.min(1, dt * 14);
      actor.avatar.root.position.set(actor.x, actor.y, actor.z);
      actor.avatar.root.rotation.y = actor.r;
      actor.avatar.update(dt, actor.m);
    }
  }

  /** Everybody coming down out of the sky: their avatar is on the comet's path, head first, then squashed by the landing, then in their own clothes. */
  private playArrivals(dt: number): void {
    if (!this.comets.update(dt) || !this.comets.count) return;
    if (this.diver) {
      const pose = this.comets.pose(DIVER);
      const land = this.comets.at(DIVER);
      if (pose && land) placeArriving(this.diver.root, pose, land.x, land.y, land.z, SPAWN.r);
      this.diver.update(dt, 0);
    }
    const place = (actor: Actor) => {
      const pose = this.comets.pose(actor.id);
      if (!pose) return;
      // Beside the visitor's own dive they land when the visitor does, wherever they are by then (their own landing
      // may have been a moment earlier, and they may have walked on).
      if (pose.falling && actor !== this.me && this.comets.beside(actor.id)) this.comets.aim(actor.id, { x: actor.x, y: actor.y, z: actor.z });
      // In the air: toward where the comet comes down. Landed: where they are (they may walk off before the bounce is over).
      const land = pose.falling ? (this.comets.at(actor.id) ?? actor) : actor;
      placeArriving(actor.avatar.root, pose, land.x, land.y, land.z, actor.r);
      if (pose.t >= FALL_SEC + DRESS_SEC) this.dress(actor, true);
    };
    if (this.me) place(this.me);
    for (const actor of this.actors.values()) place(actor);
  }

  private placeCamera(dt: number): void {
    const me = this.me;
    // Before anybody has entered: a slow turn around the statue, as a backdrop for the entry screen.
    if (!me && this.pointers.size === 0) this.yaw += dt * 0.045;
    if (me && this.rides.has(me.id)) {
      // Outside the canopy, going round with the same horse. A drag still looks around (the view turns
      // round the carousel from where it follows, and tilts), and a pinch or the wheel still zooms.
      this.rideYaw ??= this.yaw;
      const angle = me.r + Math.PI / 2 + .36 + (this.yaw - this.rideYaw);
      const d = Math.min(26, Math.max(6.6, this.distance));
      const orbit = Math.max(this.pitch, LOWEST_ORBIT);
      const lookUp = LOWEST_ORBIT - Math.min(this.pitch, LOWEST_ORBIT);
      this.camera.position.set(CAROUSEL.x + Math.sin(angle)*d*Math.cos(orbit), 1.1 + d*Math.sin(orbit), CAROUSEL.z + Math.cos(angle)*d*Math.cos(orbit));
      this.lookAt.set(me.x, me.y + .66 + lookUp * 9, me.z);
      this.camera.lookAt(this.lookAt);
      return;
    }
    this.rideYaw = null;
    const coach = SPOT_BY_ID.sup;
    if(me && !this.photoMode && this.seat && coach.seats.includes(this.seat) && me.m===3){
      // Look down the aisle from the opposite end, below the carriage roof.
      const view=this.coachView ??= {yaw:this.yaw,pitch:this.pitch,distance:this.distance};
      const turn=this.yaw-view.yaw+(this.seat.z>coach.z?Math.PI:0);
      const zoom=Math.min(1,Math.max(.48,this.distance/view.distance));
      const ox=Math.sin(turn), oz=Math.cos(turn);
      const radius=zoom/Math.max(Math.abs(ox)/1.82,Math.abs(oz)/3.87);
      const h=Math.min(3.03,Math.max(1.44,2.7+(this.pitch-view.pitch)*2));
      this.camera.position.set(coach.x+ox*radius,h,coach.z+oz*radius);
      this.lookAt.set(coach.x,1.25,coach.z);
      this.camera.lookAt(this.lookAt);
      return;
    }
    this.coachView=null;
    const focusX = me ? me.x : 0;
    const focusY = me ? me.y : 0;
    // Before entering: on the open square south of the light trail, looking up it to the palace.
    const focusZ = me ? me.z : 290;
    const orbit = Math.max(this.pitch, LOWEST_ORBIT);
    const cosPitch = Math.cos(orbit);
    const dirX = Math.sin(this.yaw) * cosPitch;
    const dirY = Math.sin(orbit);
    const dirZ = Math.cos(this.yaw) * cosPitch;
    const headY = focusY + 1.35;

    // Pull the camera in when a hall or a wall would hide the visitor.
    let allowed = this.distance;
    for (let along = 0.8; along < this.distance; along += 0.45) {
      const x = focusX + dirX * along;
      const y = headY + dirY * along;
      const z = focusZ + dirZ * along;
      let hit = focusY<0 && y<heightAt(x,z)+.35;
      for (const block of this.occluders) {
        if (y < block.h && x > block.x0 && x < block.x1 && z > block.z0 && z < block.z1) {
          hit = true;
          break;
        }
      }
      if (hit) {
        allowed = Math.max(focusY<0 ? .65 : 2.8, along - 0.6);
        break;
      }
    }
    // In fast, out slowly: no popping when passing a doorway.
    this.shownDistance += (allowed - this.shownDistance) * Math.min(1, dt * (allowed < this.shownDistance ? 18 : 3.5));
    const d = this.shownDistance;
    // Squeezed against a wall: rise a little, so the visitor's back does not fill the screen.
    const squeeze = Math.max(0, Math.min(1, (this.distance - d) / Math.max(1, this.distance))) * 1.6;
    const cameraY = Math.max(headY + dirY * d + squeeze, heightAt(focusX + dirX * d, focusZ + dirZ * d) + 0.5);
    this.camera.position.set(focusX + dirX * d, cameraY, focusZ + dirZ * d);
    // Look a little over the head, so the visitor sits in the lower half and the view opens ahead.
    this.lookAt.set(focusX, headY + 0.55 + d * 0.035, focusZ);
    const lookUp = LOWEST_ORBIT - Math.min(this.pitch, LOWEST_ORBIT);
    if (lookUp > 0) {
      // Dragged past the lowest camera: the view tilts up from there, over the visitor's head.
      const position = this.camera.position;
      const ahead = Math.hypot(this.lookAt.x - position.x, this.lookAt.z - position.z) || 1;
      const angle = Math.min(1.4, Math.atan2(this.lookAt.y - position.y, ahead) + lookUp);
      this.lookAt.y = position.y + Math.tan(angle) * ahead;
    }
    // The visitor's own arrival: the camera falls with them, then turns into the usual view.
    const dive = this.ownDive();
    if (dive) arrivalView(dive.pose, dive.land, this.camera.position, this.lookAt, this.time);
    this.camera.lookAt(this.lookAt);
    this.showDive(dive, dt);
  }

  /** The lens and the clouds of the visitor's own dive (and neither when no dive is on). */
  private showDive(dive: { pose: ArrivalPose; land: { x: number; y: number; z: number } } | null, dt: number): void {
    const wider = dive ? arrivalFov(dive.pose) : 0;
    if (Math.abs(wider - this.diveFov) > 0.005) {
      this.diveFov = wider;
      this.camera.fov = this.baseFov + wider;
      this.camera.updateProjectionMatrix();
    }
    if (!dive || !dive.pose.falling) {
      this.diveSky.hide();
      if (this.diveHeard) {
        this.diveHeard = false;
        this.options.onDive?.(null);
      }
      return;
    }
    // Clouds in this hour's light: the sky's own color at the horizon, whitened (less so at night).
    const haze = (this.scene.fog as THREE.Fog).color;
    this.cloudTone.copy(haze).lerp(WHITE, 0.84 - this.atmosphere.night * 0.6);
    this.cloudShade.copy(this.cloudTone).lerp(haze, 0.35).multiply(CLOUD_SHADE);
    this.camera.updateMatrixWorld();
    this.diveSky.show(this.camera, { hx: dive.pose.hx, hy: dive.pose.hy, hz: dive.pose.hz, speed: dive.pose.speed, ground: dive.land.y, tone: this.cloudTone, shade: this.cloudShade }, dt);
    this.diveHeard = true;
    this.options.onDive?.({ t: dive.pose.t, cloud: this.diveSky.white, twirl: dive.pose.twirl });
  }

  private drawHelpers(dt: number): void {
    const spots: Array<{ x: number; y: number; z: number; size: number }> = [];
    // Somebody coming down out of the sky casts a shadow only on the last stretch, growing as they near the ground.
    const falling = this.comets.count > 0;
    const shade = (actor: Actor) => {
      const pose = falling ? this.comets.pose(actor.id) : null;
      const size = pose?.falling ? 1.25 * Math.max(0, 1 - pose.y / 24) : 1.25;
      if (size > 0.05) spots.push({ x: actor.x, y: actor.y, z: actor.z, size });
    };
    if (this.me) shade(this.me);
    for (const actor of this.actors.values()) shade(actor);
    this.shadows.set(spots);

    if (this.markerLife > 0) {
      this.markerLife -= dt * (this.walkTarget ? 0.35 : 2.4);
      const material = this.marker.material as THREE.MeshBasicMaterial;
      material.opacity = Math.max(0, Math.min(0.9, this.markerLife * 1.4));
      const pulse = 1 + Math.sin(this.time * 7) * 0.12;
      this.marker.scale.set(pulse, pulse, 1);
      if (this.markerLife <= 0) this.marker.visible = false;
    }

    // The voice ring shows once somebody is near enough to walk up to.
    const material = this.talkRing.material as THREE.MeshBasicMaterial;
    let wanted = 0;
    if (this.me) {
      let nearest = Infinity;
      for (const actor of this.actors.values()) nearest = Math.min(nearest, Math.hypot(actor.x - this.me.x, actor.z - this.me.z));
      if (this.talkMembers.size > 1) wanted = 0.5;
      else if (nearest < 26) wanted = 0.16 + 0.3 * Math.max(0, 1 - (nearest - TALK_JOIN_RADIUS) / 20);
      this.talkRing.position.set(this.me.x, this.me.y + 0.05, this.me.z);
    }
    material.opacity += (wanted - material.opacity) * Math.min(1, dt * 5);
    this.talkRing.visible = material.opacity > 0.01;
  }

  private placeTags(dt: number): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const falling = this.comets.count > 0;
    // The visitor's own dive with somebody beside them: their names show over them in the air, and no others.
    const own = falling ? this.ownDive() : null;
    const together = !!own && own.pose.falling && this.comets.together(this.me ? this.me.id : DIVER) > 0;
    if (together !== this.tagsTogether) {
      this.tagsTogether = together;
      this.overlay.classList.toggle('together', together);
    }
    if (together) this.tagUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const place = (actor: Actor) => {
      if (actor.bubbleTimer > 0) {
        actor.bubbleTimer -= dt;
        if (actor.bubbleTimer < .6) actor.bubbleEl.style.opacity = String(Math.max(0, actor.bubbleTimer / .6));
        if (actor.bubbleTimer <= 0) {
          actor.bubbleEl.hidden = true;
          actor.half = 0;
        }
      }
      if (actor.emoteTimer > 0) {
        actor.emoteTimer -= dt;
        if (actor.emoteTimer <= 0) actor.emoteEl.hidden = true;
      }
      // No name over an empty spot while its owner is still up in the sky.
      const pose = falling ? this.comets.pose(actor.id) : null;
      const inTheSky = pose?.falling === true;
      const at = together && pose && inTheSky && this.comets.beside(actor.id) ? this.comets.at(actor.id) : null;
      let distance: number;
      if (pose && at) {
        // Beside the visitor in the air: over them as the camera sees them (they lie flat on the air).
        this.projected.set(at.x + pose.x, at.y + pose.y + BODY_CENTER, at.z + pose.z);
        distance = this.camera.position.distanceTo(this.projected);
        this.projected.addScaledVector(this.tagUp, 0.95).project(this.camera);
      } else {
        this.projected.set(actor.x, actor.y + 1.98, actor.z).project(this.camera);
        distance = this.camera.position.distanceTo(actor.avatar.root.position);
      }
      const visible = (at ? true : !inTheSky && !together) && this.projected.z < 1 && this.projected.z > -1 && distance < 85 && Math.abs(this.projected.x) < 1.25 && Math.abs(this.projected.y) < 1.3;
      if (!visible) {
        if (actor.visible) {
          actor.tag.style.visibility = 'hidden';
          actor.visible = false;
        }
        return;
      }
      let x = (this.projected.x * 0.5 + 0.5) * width;
      const y = (-this.projected.y * 0.5 + 0.5) * height;
      const scale = Math.max(0.62, Math.min(1, 13 / distance));
      if (actor.bubbleTimer > 0) {
        // A speech bubble near the edge of the screen slides inward, so its words stay readable.
        // Its width is read once per bubble, not every frame.
        if (actor.half === 0) actor.half = actor.tag.offsetWidth / 2;
        const reach = actor.half * scale + 6;
        if (width > reach * 2) x = Math.max(reach, Math.min(width - reach, x));
      }
      actor.tag.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
      actor.tag.style.opacity = distance > 60 ? String(Math.max(0, 1 - (distance - 60) / 25)) : '1';
      actor.tag.style.zIndex = String(Math.max(1, 1000 - Math.round(distance * 10)));
      if (!actor.visible) {
        actor.tag.style.visibility = 'visible';
        actor.visible = true;
      }
    };
    if (this.me) place(this.me);
    for (const actor of this.actors.values()) place(actor);
    // The gathering spots' labels: seen from far, so one can tell where people sit.
    for (const spot of this.spotTags) {
      const distance = Math.hypot(this.camera.position.x - spot.x, this.camera.position.z - spot.z);
      // Not the one the visitor is in: there the chip on top says it.
      let visible = !together && distance < 130 && spot.id !== this.mySpot;
      if (visible) {
        this.projected.set(spot.x, spot.y, spot.z).project(this.camera);
        visible = this.projected.z < 1 && this.projected.z > -1 && Math.abs(this.projected.x) < 1.2 && Math.abs(this.projected.y) < 1.2;
      }
      if (!visible) {
        if (spot.visible) {
          spot.tag.style.visibility = 'hidden';
          spot.visible = false;
        }
        continue;
      }
      const x = (this.projected.x * 0.5 + 0.5) * width;
      const y = (-this.projected.y * 0.5 + 0.5) * height;
      const scale = Math.max(0.66, Math.min(1, 18 / distance));
      spot.tag.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
      spot.tag.style.opacity = distance > 100 ? String(Math.max(0, 1 - (distance - 100) / 30)) : '1';
      spot.tag.style.zIndex = '0';
      if (!spot.visible) {
        spot.tag.style.visibility = 'visible';
        spot.visible = true;
      }
    }
    // The guestbook labels: only the ones close enough to walk up to.
    for (const board of this.boardTags) {
      const distance = Math.hypot(this.camera.position.x - board.x, this.camera.position.z - board.z);
      let visible = !together && distance < 46;
      if (visible) {
        this.projected.set(board.x, board.y, board.z).project(this.camera);
        visible = this.projected.z < 1 && this.projected.z > -1 && Math.abs(this.projected.x) < 1.2 && Math.abs(this.projected.y) < 1.2;
      }
      if (!visible) {
        if (board.visible) {
          board.tag.style.visibility = 'hidden';
          board.visible = false;
        }
        continue;
      }
      const x = (this.projected.x * 0.5 + 0.5) * width;
      const y = (-this.projected.y * 0.5 + 0.5) * height;
      const scale = Math.max(0.6, Math.min(1, 12 / distance));
      board.tag.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
      board.tag.style.opacity = distance > 34 ? String(Math.max(0, 1 - (distance - 34) / 12)) : '1';
      // Under the people's name tags and speech bubbles.
      board.tag.style.zIndex = '0';
      if (!board.visible) {
        board.tag.style.visibility = 'visible';
        board.visible = true;
      }
    }
  }

  private report(now: number): void {
    const me = this.me;
    if (!me) return;
    if (!this.rides.has(me.id) && now - this.lastPoseAt >= 100) {
      const last = this.lastPose;
      if (Math.abs(me.x - last.x) > 0.01 || Math.abs(me.z - last.z) > 0.01 || Math.abs(angleDelta(me.r, last.r)) > 0.03 || me.m !== last.m) {
        this.lastPose = { x: me.x, z: me.z, r: me.r, m: me.m };
        this.lastPoseAt = now;
        this.options.onPose?.(this.lastPose);
      }
    }
    if (now - this.lastNearbyAt >= 250) {
      this.lastNearbyAt = now;
      let chat = 0;
      let talk = 0;
      let nearest = Infinity;
      const spot = spotAt(me.x, me.z, this.mySpot);
      const counts: Record<string, number> = {};
      if (spot) counts[spot] = 1;
      for (const actor of this.actors.values()) {
        const distance = Math.hypot(actor.x - me.x, actor.z - me.z);
        const theirs = spotAt(actor.x, actor.z);
        if (theirs && !actor.bot) counts[theirs] = (counts[theirs] ?? 0) + 1;
        // A gathering spot is one talk and one chat, from end to end.
        if (distance <= CHAT_RADIUS || (spot !== null && theirs === spot && !actor.bot)) chat++;
        if (distance <= TALK_JOIN_RADIUS) talk++;
        if (distance < nearest) nearest = distance;
      }
      let board: string | null = null;
      for (const entry of NOTE_BOARDS) {
        if (Math.hypot(entry.x - me.x, entry.z - me.z) <= NOTE_REACH) {
          board = entry.place;
          break;
        }
      }
      // Re-arm only after leaving, so closing the sheet never opens it again in place.
      // Walking away from the board it was opened at shuts the guestbook again.
      const leaveBoard = () => {
        if (this.openedBoard) this.options.onBoardAway?.(this.openedBoard);
        this.openedBoard = null;
      };
      if (!board) leaveBoard();
      else {
        const sign = NOTE_BOARDS.find(item => item.place === board)!;
        const distance = Math.hypot(sign.x-me.x,sign.z-me.z);
        if (distance > 7) leaveBoard();
        else if (distance <= 4.5 && this.openedBoard !== board) this.selectBoard(board,true);
      }
      let berry: string | null = null;
      for (const entry of BERRIES) {
        if (Math.hypot(entry.x - me.x, entry.z - me.z) <= BERRY_REACH) {
          berry = entry.id;
          break;
        }
      }
      if (board !== this.boardInReach) {
        this.boardInReach = board;
        for (const entry of this.boardTags) entry.tag.classList.toggle('near', entry.place === board);
      }
      const spotsKey = `${spot ?? ''}|${SPOTS.map((entry) => counts[entry.id] ?? 0).join(',')}`;
      if (spotsKey !== this.lastSpotsKey) {
        this.lastSpotsKey = spotsKey;
        this.mySpot = spot;
        for (const entry of this.spotTags) {
          const count = counts[entry.id] ?? 0;
          entry.countEl.textContent = String(count);
          entry.countEl.hidden = count === 0;
        }
        this.options.onSpots?.(counts);
      }
      const seated = this.seat !== null;
      const carousel = this.rides.has(me.id) ? 'riding' : this.christmas.christmas &&
        Math.hypot(me.x - CAROUSEL.x, me.z - CAROUSEL.z) <= REACH ? 'near' : null;
      const bread=this.christmas.christmas&&Math.hypot(me.x-BREAD_STALL.x,me.z-BREAD_STALL.z)<5.8;
      const key = `${bread}:${carousel}:${chat}:${talk}:${nearest === Infinity ? 'x' : Math.round(nearest / 5)}:${board ?? ''}:${spot ?? ''}:${seated ? 1 : 0}:${berry ?? ''}`;
      if (key !== this.lastNearbyKey) {
        this.lastNearbyKey = key;
        this.options.onNearby?.({ chat, talk, nearest, board, spot, seated, berry, carousel, bread });
      }
    }
  }

  /** How far each other person is from the visitor (voice loudness). */
  distanceTo(id: number): number {
    const actor = this.actors.get(id);
    if (!actor || !this.me) return Infinity;
    const distance = Math.hypot(actor.x - this.me.x, actor.z - this.me.z);
    // Across a gathering spot everybody is heard as if sitting close.
    const spot = spotAt(this.me.x, this.me.z, this.mySpot);
    return spot && spotAt(actor.x, actor.z, spot) === spot ? Math.min(distance, 2.4) : distance;
  }

  /** In auto mode, steps down a tier when the frame rate stays low (see quality.ts). */
  private adaptQuality(frameMs: number): void {
    if (this.qualitySetting !== 'auto' || this.tier === 'low') return;
    if (this.judge.frame(frameMs)) {
      this.setTier(lowerTier(this.tier));
      rememberTier(this.tier);
    }
  }

  private readDeviceHints(): DeviceHints {
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
    let gpu: string | undefined;
    try {
      const gl = this.renderer.getContext();
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '') || undefined;
    } catch {
      gpu = undefined;
    }
    return {
      cores: nav.hardwareConcurrency || undefined,
      memoryGb: nav.deviceMemory,
      saveData: nav.connection?.saveData,
      effectiveType: nav.connection?.effectiveType,
      gpu,
      maxTexture: this.renderer.capabilities.maxTextureSize,
      coarse: this.coarse,
    };
  }

  private setTier(tier: Tier): void {
    if (tier === this.tier) return;
    this.tier = tier;
    this.judge.reset();
    this.applyTier();
    this.options.onQuality?.(tier);
  }

  /** Draws as much as the tier allows: pixels, particles, the extras. */
  private applyTier(): void {
    const spec = tierSpec(this.tier, window.devicePixelRatio, this.coarse);
    if (spec.pixelRatio !== this.pixelRatio) {
      this.pixelRatio = spec.pixelRatio;
      this.renderer.setPixelRatio(this.pixelRatio);
      this.resize();
    }
    this.atmosphere.setShare(spec.particles);
    this.fireworks.setShare(spec.particles);
    this.comets.setShare(spec.particles);
    this.diveSky.setShare(spec.particles);
    this.lanternGlow.visible = spec.extras;
    this.paintSky();
  }

  /** The visitor picked a tier in the settings (or auto again). */
  setQuality(setting: QualitySetting): void {
    this.qualitySetting = setting;
    this.judge.reset();
    if (setting === 'auto') this.setTier(rememberedTier() ?? guessTier(this.deviceHints));
    else this.setTier(setting);
  }

  qualityNow(): { setting: QualitySetting; tier: Tier; pixelRatio: number } {
    return { setting: this.qualitySetting, tier: this.tier, pixelRatio: this.pixelRatio };
  }

  private resize(): void {
    const parent = this.canvas.parentElement;
    const width = Math.max(1, Math.round(parent?.clientWidth ?? window.innerWidth));
    const height = Math.max(1, Math.round(parent?.clientHeight ?? window.innerHeight));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // A tall phone screen needs a wider vertical angle to show the same width of square.
    this.baseFov = width < height ? 66 : 54;
    this.camera.fov = this.baseFov + this.diveFov;
    // On a phone held upright the conversation and the controls cover the lower part of the
    // screen: the picture is shifted up (like a lens shift), so the visitor stands above them.
    // Not while framing a picture: its frame is the middle of the screen.
    if (height > width * 1.25 && !this.photoMode) this.camera.setViewOffset(width, height, 0, Math.round(height * 0.1), width, height);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ a picture
  /**
   * Framing a picture: the view swings round to the visitor's face (as a phone held out does), a little
   * further off and lower, so whoever stands with them and what is behind them fit in. Drags and pinches
   * still turn and zoom it; nobody walks. Off: the view they had comes back.
   */
  setPhotoMode(on: boolean): void {
    if (on === (this.photoMode !== null)) return;
    if (on) {
      this.photoMode = { yaw: this.yaw, pitch: this.pitch, distance: this.distance };
      this.walkTarget = null;
      this.walkPath = [];
      if (this.me) this.yaw = this.me.r + Math.PI;
      this.pitch = 0.13;
      this.distance = this.photoDistance();
    } else {
      const before = this.photoMode!;
      this.photoMode = null;
      this.yaw = before.yaw;
      this.pitch = before.pitch;
      this.distance = before.distance;
    }
    this.resize();
  }

  /** How far the camera stands off for a picture: far enough that whoever stands with the visitor is inside the frame. */
  private photoDistance(): number {
    const me = this.me;
    let distance = 7.5;
    if (!me) return distance;
    const width = this.canvas.clientWidth || 1;
    const height = this.canvas.clientHeight || 1;
    const frame = photoFrame(width, height, this.photoWide);
    // Half the frame's width, as a slope: what fits at a distance, with a margin at its edges.
    const reach = Math.tan((this.camera.fov * Math.PI) / 360) * (frame.height / height) * photoAspect(this.photoWide) * 0.88;
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    for (const actor of this.actors.values()) {
      const dx = actor.x - me.x;
      const dz = actor.z - me.z;
      if (Math.hypot(dx, dz) > TALK_JOIN_RADIUS) continue;
      const aside = Math.abs(dx * rightX + dz * rightZ);
      const nearer = dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw);
      distance = Math.max(distance, nearer + (aside + 0.8) / reach);
    }
    return Math.min(18, distance);
  }

  /** The other side: from the visitor's face to over their shoulder, and back. */
  flipPhoto(): void {
    if (this.photoMode) this.yaw += Math.PI;
  }

  /** The picture's shape: on its side (4:3) or upright (3:4). */
  setPhotoWide(wide: boolean): void {
    this.photoWide = wide;
  }

  /** What the picture's frame (the upright 3:4 in the middle of the screen) shows now, for everybody who is in it. */
  photoView(): PhotoView {
    const frame = photoFrame(this.canvas.clientWidth || 1, this.canvas.clientHeight || 1, this.photoWide);
    const position = this.camera.position;
    const ahead = this.camera.getWorldDirection(new THREE.Vector3());
    const round = (value: number) => Math.round(value * 100) / 100;
    return {
      cam: [round(position.x), round(position.y), round(position.z)],
      look: [round(position.x + ahead.x * 20), round(position.y + ahead.y * 20), round(position.z + ahead.z * 20)],
      fov: round(partFov(this.camera.fov, frame.height / (this.canvas.clientHeight || 1))),
      ...(this.photoWide ? { wide: true } : {}),
    };
  }

  /** Turns the visitor to a camera, if they are standing (somebody near is about to take a picture). */
  faceCamera(x: number, z: number): void {
    const me = this.me;
    if (!me || me.m !== 0 || this.walkTarget || this.seat || this.knock) return;
    if (Math.hypot(x - me.x, z - me.z) < 0.3) return;
    this.faceTo = Math.atan2(-(x - me.x), -(z - me.z));
  }

  /**
   * The picture: the world drawn once from `view`, sharper than the screen for that one frame, then the
   * screen's own view again (in the same turn, so the screen never shows the other one). With it, the
   * names over the heads that are in the frame. null when the 3D view cannot be read back.
   */
  snapshot(view: PhotoView): { picture: HTMLCanvasElement; tags: PhotoTag[] } | null {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width < 2 || height < 2) return null;
    const frame = photoFrame(width, height, view.wide);
    const camera = new THREE.PerspectiveCamera(partFov(view.fov, height / frame.height), width / height, this.camera.near, this.camera.far);
    camera.position.set(view.cam[0], view.cam[1], view.cam[2]);
    camera.lookAt(view.look[0], view.look[1], view.look[2]);
    camera.updateMatrixWorld();
    const ratio = photoPixelRatio(frame.width, this.pixelRatio, this.tier);
    const sharper = ratio > this.pixelRatio + 0.01;
    const picture = document.createElement('canvas');
    picture.width = Math.round(Math.min(PHOTO_WIDTH, frame.width * ratio));
    picture.height = Math.round(picture.width / photoAspect(view.wide));
    const helpers = [this.marker.visible, this.talkRing.visible];
    let drawn = false;
    try {
      if (sharper) {
        this.renderer.setPixelRatio(ratio);
        this.renderer.setSize(width, height, false);
      }
      // No walking marker and no talk ring in a picture.
      this.marker.visible = false;
      this.talkRing.visible = false;
      this.renderer.render(this.scene, camera);
      const context = picture.getContext('2d');
      if (context) {
        const scale = this.canvas.width / width;
        context.drawImage(this.canvas, frame.x * scale, frame.y * scale, frame.width * scale, frame.height * scale, 0, 0, picture.width, picture.height);
        drawn = true;
      }
    } catch (error) {
      console.warn('[seoul] the picture could not be taken', error);
    } finally {
      [this.marker.visible, this.talkRing.visible] = helpers;
      if (sharper) {
        this.renderer.setPixelRatio(this.pixelRatio);
        this.resize();
      }
      this.renderer.render(this.scene, this.camera);
    }
    if (!drawn) return null;

    const tags: PhotoTag[] = [];
    const point = new THREE.Vector3();
    for (const actor of this.me ? [this.me, ...this.actors.values()] : this.actors.values()) {
      // A little higher than on the screen: clear of a hat in mid-hop.
      point.set(actor.x, actor.y + 2.3, actor.z).project(camera);
      const distance = camera.position.distanceTo(actor.avatar.root.position);
      if (point.z >= 1 || point.z <= -1 || distance > 60) continue;
      const x = ((point.x * 0.5 + 0.5) * width - frame.x) / frame.width;
      const y = ((-point.y * 0.5 + 0.5) * height - frame.y) / frame.height;
      if (x < -0.05 || x > 1.05 || y < 0 || y > 1.02) continue;
      tags.push({ name: actor.nameEl.textContent ?? '', x, y, distance });
    }
    return { picture, tags: tags.filter((tag) => tag.name) };
  }

  /** Is this spot open ground? (The map sheet asks before sending the visitor there.) */
  canStand(x: number, z: number): boolean {
    return isFree(x, z) && x > PALACE.x0 - 80;
  }

  dispose(): void {
    this.stop();
    this.resizeObserver.disconnect();
    for (const dispose of this.disposers) dispose();
    if (this.me) this.dropActor(this.me);
    this.clearPlayers();
    for (const board of this.boardTags) board.tag.remove();
    for (const spot of this.spotTags) spot.tag.remove();
    this.renderer.dispose();
  }
}

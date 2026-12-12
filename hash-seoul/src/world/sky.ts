// The sky over the square follows Seoul: the sun stands where it stands now
// over Gwanghwamun (day, a golden dusk, the blue hour, night with stars), and
// the weather the world server reads for Seoul greys it, fogs it, rains or
// snows on it. Everything that depends on the light (the lit windows, the
// lamps, the lanterns' glow) reads `night` from here. No sound, ever.

import * as THREE from 'three';
import { mulberry32 } from '../../shared/map.ts';
import type { Weather } from '../../shared/seoul.ts';

type Palette = { horizon: string; middle: string; high: string; zenith: string; sun: string; sunI: number; hemiSky: string; hemiGround: string; hemiI: number; ambient: string; ambientI: number };

// Keyframes by the sun's altitude in degrees.
const KEYS: Array<[number, Palette]> = [
  [-12, { horizon: '#1d2643', middle: '#131b35', high: '#0b1227', zenith: '#060a18', sun: '#8fa6d6', sunI: 0.36, hemiSky: '#4a5888', hemiGround: '#2a2a33', hemiI: 0.78, ambient: '#9aa6cf', ambientI: 0.36 }],
  [-5, { horizon: '#5f628a', middle: '#3b4576', high: '#25315f', zenith: '#142046', sun: '#9fa9d6', sunI: 0.42, hemiSky: '#6a76aa', hemiGround: '#3a3440', hemiI: 0.8, ambient: '#a0a8d0', ambientI: 0.3 }],
  [2, { horizon: '#f6cfae', middle: '#f0a89c', high: '#8d9fd6', zenith: '#4b6cb0', sun: '#ffd9a8', sunI: 1.7, hemiSky: '#dfe6ff', hemiGround: '#d8b08a', hemiI: 1.25, ambient: '#fff1e0', ambientI: 0.35 }],
  [14, { horizon: '#dbe7ef', middle: '#b2cfea', high: '#7eaee2', zenith: '#4785cf', sun: '#fff4e2', sunI: 2, hemiSky: '#e8f0ff', hemiGround: '#cbb99a', hemiI: 1.35, ambient: '#ffffff', ambientI: 0.36 }],
];

const OVERCAST_DAY = new THREE.Color('#b6bdc6');
const OVERCAST_NIGHT = new THREE.Color('#252a38');

function palette(altitude: number): Record<keyof Palette, THREE.Color | number> {
  let index = 0;
  while (index < KEYS.length - 1 && altitude > KEYS[index + 1][0]) index++;
  const [a0, from] = KEYS[index];
  const [a1, to] = KEYS[Math.min(index + 1, KEYS.length - 1)];
  const t = a1 === a0 ? 0 : Math.min(1, Math.max(0, (altitude - a0) / (a1 - a0)));
  const result: Record<string, THREE.Color | number> = {};
  for (const key of Object.keys(from) as Array<keyof Palette>) {
    const start = from[key];
    const end = to[key];
    result[key] = typeof start === 'number' ? start + ((end as number) - start) * t : new THREE.Color(start).lerp(new THREE.Color(end as string), t);
  }
  return result as Record<keyof Palette, THREE.Color | number>;
}

/** 0 by day, 1 at night; in between at dusk and dawn. */
export function nightness(altitude: number): number {
  return Math.min(1, Math.max(0, (3 - altitude) / 11));
}

/** Where the sun (or, at night, the moonlight) comes from, as a unit vector in the world (x east, z south). */
export function sunVector(altitude: number, azimuth: number, target = new THREE.Vector3()): THREE.Vector3 {
  const rad = Math.PI / 180;
  // Below the horizon the light comes from a moon high in the opposite quarter.
  const up = altitude > -4 ? Math.max(altitude, 6) : 42;
  const around = altitude > -4 ? azimuth : azimuth + 180;
  const horizontal = Math.cos(up * rad);
  return target.set(Math.sin(around * rad) * horizontal, Math.sin(up * rad), -Math.cos(around * rad) * horizontal).normalize();
}

export type SkyState = { altitude: number; azimuth: number; weather: Weather };

export class Atmosphere {
  readonly object = new THREE.Group();
  /** 0 by day, 1 at night (after the weather: a dark storm makes it a little "nighter"). */
  night = 0;
  private readonly skyUniforms;
  private readonly clouds: THREE.Sprite[] = [];
  private readonly cloudMaterial: THREE.SpriteMaterial;
  private readonly stars: THREE.Points;
  private readonly rain: THREE.LineSegments;
  private readonly snow: THREE.Points;
  private readonly rainUniforms;
  private readonly snowUniforms;
  private readonly rainCount: number;
  /** Share of drops and clouds drawn (lower tiers draw fewer). */
  private share = 1;
  private lastState: SkyState | null = null;
  private readonly snowCount: number;
  private kind: Weather['kind'] = 'clear';

  constructor(
    private readonly scene: THREE.Scene,
    private readonly lights: { hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight; ambient: THREE.AmbientLight },
    private readonly ground: THREE.MeshLambertMaterial,
    coarse: boolean,
  ) {
    this.object.name = 'atmosphere';
    this.skyUniforms = {
      horizon: { value: new THREE.Color() },
      middle: { value: new THREE.Color() },
      high: { value: new THREE.Color() },
      zenith: { value: new THREE.Color() },
      sunDirection: { value: new THREE.Vector3(0, 1, 0) },
      sunGlow: { value: 1 },
    };
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(1900, 24, 14),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: this.skyUniforms,
        vertexShader: /* glsl */ `
          varying vec3 vDirection;
          void main() {
            vDirection = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 horizon; uniform vec3 middle; uniform vec3 high; uniform vec3 zenith;
          uniform vec3 sunDirection; uniform float sunGlow;
          varying vec3 vDirection;
          void main() {
            float h = clamp(vDirection.y, -0.2, 1.0);
            vec3 color = mix(horizon, middle, smoothstep(0.0, 0.16, h));
            color = mix(color, high, smoothstep(0.1, 0.42, h));
            color = mix(color, zenith, smoothstep(0.38, 0.95, h));
            float sun = max(dot(normalize(vDirection), sunDirection), 0.0);
            color += vec3(1.0, 0.62, 0.32) * pow(sun, 6.0) * 0.5 * sunGlow;
            color += vec3(1.0, 0.92, 0.75) * pow(sun, 260.0) * 1.4 * sunGlow;
            gl_FragColor = vec4(color, 1.0);
          }
        `,
      }),
    );
    sky.name = 'sky';
    sky.frustumCulled = false;
    sky.renderOrder = -10;

    // Stars, high up; they fade in after dusk.
    const random = mulberry32(2025);
    const starPositions: number[] = [];
    for (let index = 0; index < 900; index++) {
      const theta = random() * Math.PI * 2;
      const y = 0.08 + random() * 0.92;
      const flat = Math.sqrt(1 - y * y);
      starPositions.push(Math.cos(theta) * flat * 1700, y * 1700, Math.sin(theta) * flat * 1700);
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    this.stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: '#e8eeff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.stars.renderOrder = -9;
    this.stars.frustumCulled = false;

    // Long clouds far out; more of them, and greyer, as the sky closes over.
    const element = document.createElement('canvas');
    element.width = 256;
    element.height = 96;
    const context = element.getContext('2d')!;
    for (let index = 0; index < 26; index++) {
      const x = 40 + random() * 176;
      const y = 34 + random() * 30;
      const radius = 16 + random() * 22;
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, 'rgba(255,255,255,0.6)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 256, 96);
    }
    const texture = new THREE.CanvasTexture(element);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.cloudMaterial = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false, opacity: 0.9 });
    for (let index = 0; index < 16; index++) {
      const sprite = new THREE.Sprite(this.cloudMaterial);
      const angle = random() * Math.PI * 2;
      const distance = 1000 + random() * 500;
      sprite.position.set(Math.sin(angle) * distance, 200 + random() * 300, Math.cos(angle) * distance);
      const size = 420 + random() * 420;
      sprite.scale.set(size, size * 0.34, 1);
      sprite.renderOrder = -9;
      this.clouds.push(sprite);
    }

    // Rain: short slanted streaks; snow: soft flakes. Both live in a box that follows the camera.
    this.rainCount = coarse ? 1600 : 2600;
    this.snowCount = coarse ? 1400 : 2200;
    // A box round the camera; small, so what falls is dense where it is seen.
    const box = { x: 44, y: 26, z: 44 };
    const rainSeeds: number[] = [];
    const rainEnds: number[] = [];
    for (let index = 0; index < this.rainCount; index++) {
      const sx = random() * box.x;
      const sy = random() * box.y;
      const sz = random() * box.z;
      rainSeeds.push(sx, sy, sz, sx, sy, sz);
      rainEnds.push(0, 1);
    }
    const rainGeometry = new THREE.BufferGeometry();
    rainGeometry.setAttribute('position', new THREE.Float32BufferAttribute(rainSeeds, 3));
    rainGeometry.setAttribute('end', new THREE.Float32BufferAttribute(rainEnds, 1));
    this.rainUniforms = { time: { value: 0 }, center: { value: new THREE.Vector3() }, box: { value: new THREE.Vector3(box.x, box.y, box.z) }, opacity: { value: 0 }, color: { value: new THREE.Color('#c4cfdc') } };
    this.rain = new THREE.LineSegments(
      rainGeometry,
      new THREE.ShaderMaterial({
        uniforms: this.rainUniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          attribute float end;
          uniform float time; uniform vec3 center; uniform vec3 box;
          varying float vEnd;
          void main() {
            vec3 p = position;
            p.y = mod(p.y - time * 22.0, box.y);
            p.x = mod(p.x - center.x + box.x * 0.5 + time * 1.5, box.x) - box.x * 0.5 + center.x;
            p.z = mod(p.z - center.z + box.z * 0.5, box.z) - box.z * 0.5 + center.z;
            p.y += center.y - box.y * 0.35;
            p += vec3(-0.1, 1.35, 0.0) * end;
            vEnd = end;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float opacity; uniform vec3 color; varying float vEnd;
          void main() { gl_FragColor = vec4(color, opacity * (0.35 + 0.65 * vEnd)); }
        `,
      }),
    );
    this.rain.frustumCulled = false;
    this.rain.visible = false;

    const snowSeeds: number[] = [];
    for (let index = 0; index < this.snowCount; index++) snowSeeds.push(random() * box.x, random() * box.y, random() * box.z);
    const snowGeometry = new THREE.BufferGeometry();
    snowGeometry.setAttribute('position', new THREE.Float32BufferAttribute(snowSeeds, 3));
    this.snowUniforms = { time: { value: 0 }, center: { value: new THREE.Vector3() }, box: { value: new THREE.Vector3(box.x, box.y, box.z) }, opacity: { value: 0 }, scale: { value: 400 } };
    this.snow = new THREE.Points(
      snowGeometry,
      new THREE.ShaderMaterial({
        uniforms: this.snowUniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          uniform float time; uniform vec3 center; uniform vec3 box; uniform float scale;
          void main() {
            vec3 p = position;
            float seed = position.x * 0.37 + position.z * 0.11;
            p.y = mod(p.y - time * 1.3, box.y);
            p.x = mod(p.x - center.x + box.x * 0.5 + sin(time * 0.8 + seed) * 0.9, box.x) - box.x * 0.5 + center.x;
            p.z = mod(p.z - center.z + box.z * 0.5 + cos(time * 0.6 + seed) * 0.9, box.z) - box.z * 0.5 + center.z;
            p.y += center.y - box.y * 0.35;
            vec4 view = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp(scale * 0.075 / -view.z, 1.5, 22.0);
            gl_Position = projectionMatrix * view;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float opacity;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            gl_FragColor = vec4(1.0, 1.0, 1.0, opacity * smoothstep(0.5, 0.15, d));
          }
        `,
      }),
    );
    this.snow.frustumCulled = false;
    this.snow.visible = false;

    this.object.add(sky, this.stars, ...this.clouds, this.rain, this.snow);
  }

  /** Paints the sky, the light and the fog for where the sun is and what the weather does. */
  /** Draws only this share of the rain, snow and clouds (the page's quality tier). */
  setShare(share: number): void {
    this.share = share;
    if (this.lastState) this.set(this.lastState);
  }

  set(state: SkyState): void {
    this.lastState = state;
    const { altitude, azimuth, weather } = state;
    const colors = palette(altitude);
    const cloud = Math.min(1, Math.max(0, weather.cloud));
    const wet = weather.precip > 0;
    const dark = nightness(altitude);
    // How much the sky greys over: some with cloud, more with rain or snow.
    const grey = Math.min(0.9, cloud * 0.72 + (wet ? 0.18 : 0) + (weather.kind === 'fog' ? 0.25 : 0));
    const overcast = OVERCAST_DAY.clone().lerp(OVERCAST_NIGHT, dark);
    if (weather.kind === 'snow') overcast.lerp(new THREE.Color('#d3d8df'), 0.35 * (1 - dark));
    for (const key of ['horizon', 'middle', 'high', 'zenith'] as const) {
      const color = (colors[key] as THREE.Color).clone().lerp(overcast, grey * (key === 'horizon' ? 0.95 : 0.85));
      this.skyUniforms[key].value.copy(color);
    }
    const sun = sunVector(altitude, azimuth);
    this.skyUniforms.sunDirection.value.set(Math.sin((azimuth * Math.PI) / 180), Math.max(-0.2, Math.sin((altitude * Math.PI) / 180)), -Math.cos((azimuth * Math.PI) / 180)).normalize();
    this.skyUniforms.sunGlow.value = altitude > -3 ? (1 - grey) * Math.min(1, (altitude + 3) / 4) : 0;

    // Light: the sun dims under cloud; the sky's fill gets flatter, a little greyer.
    this.lights.sun.color.copy(colors.sun as THREE.Color);
    this.lights.sun.intensity = (colors.sunI as number) * (1 - grey * 0.8);
    this.lights.sun.position.copy(sun).multiplyScalar(100);
    this.lights.hemi.color.copy(colors.hemiSky as THREE.Color).lerp(overcast, grey * 0.4);
    this.lights.hemi.groundColor.copy(colors.hemiGround as THREE.Color);
    this.lights.hemi.intensity = (colors.hemiI as number) * (1 - grey * 0.22);
    this.lights.ambient.color.copy(colors.ambient as THREE.Color);
    this.lights.ambient.intensity = (colors.ambientI as number) + grey * 0.12;

    // Fog: far and clear on a fine day, close in rain and snow, closest in fog.
    const horizon = this.skyUniforms.horizon.value as THREE.Color;
    this.scene.background = horizon.clone();
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(horizon);
    const heavy = weather.precip;
    if (weather.kind === 'fog') [fog.near, fog.far] = [20, 240];
    else if (weather.kind === 'snow') [fog.near, fog.far] = [40 - heavy * 15, 520 - heavy * 200];
    else if (wet) [fog.near, fog.far] = [60 - heavy * 25, 640 - heavy * 260];
    else [fog.near, fog.far] = [150 - cloud * 40, 1150 - cloud * 300];

    // Wet paving is darker.
    this.ground.color.setScalar(wet && weather.kind !== 'snow' ? 0.84 : 1);

    this.cloudMaterial.color.copy(this.skyUniforms.middle.value as THREE.Color).lerp(new THREE.Color(dark > 0.6 ? '#4a5266' : '#ffffff'), 0.55 - grey * 0.2);
    this.cloudMaterial.opacity = 0.55 + cloud * 0.4;
    const shown = Math.round((6 + cloud * 10) * Math.max(0.4, this.share));
    this.clouds.forEach((sprite, index) => (sprite.visible = index < shown));
    (this.stars.material as THREE.PointsMaterial).opacity = Math.max(0, dark - 0.35) * 1.4 * (1 - cloud * 0.95);

    this.kind = weather.kind;
    const rainy = weather.kind === 'rain' || weather.kind === 'storm' || weather.kind === 'sleet';
    this.rain.visible = rainy && heavy > 0;
    this.rain.geometry.setDrawRange(0, Math.round(this.rainCount * (0.25 + 0.75 * heavy) * this.share) * 2);
    this.rainUniforms.opacity.value = 0.5 + heavy * 0.35;
    this.rainUniforms.color.value.set(dark > 0.6 ? '#9fb0c8' : '#d6dee8');
    this.snow.visible = (weather.kind === 'snow' || weather.kind === 'sleet') && heavy > 0;
    this.snow.geometry.setDrawRange(0, Math.round(this.snowCount * (0.3 + 0.7 * heavy) * this.share * (weather.kind === 'sleet' ? 0.4 : 1)));
    this.snowUniforms.opacity.value = 0.85;
    this.night = Math.min(1, dark + (wet || weather.kind === 'fog' ? grey * 0.2 : 0));
  }

  /** `viewportHeight` in drawing-buffer pixels (so points keep their size on any screen). */
  update(time: number, dt: number, camera: THREE.Camera, viewportHeight: number): void {
    for (const sprite of this.clouds) {
      sprite.position.x += (this.kind === 'storm' ? 6 : 2.2) * dt;
      if (sprite.position.x > 1600) sprite.position.x = -1600;
    }
    if (this.rain.visible) {
      this.rainUniforms.time.value = time;
      this.rainUniforms.center.value.copy(camera.position);
    }
    if (this.snow.visible) {
      this.snowUniforms.time.value = time;
      this.snowUniforms.center.value.copy(camera.position);
      this.snowUniforms.scale.value = viewportHeight;
    }
    // The sky dome rides with the camera so it never clips.
    this.object.children[0].position.copy(camera.position);
    this.stars.position.copy(camera.position);
  }
}

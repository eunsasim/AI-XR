import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';
import {EMOTION_ATMOSPHERES, SANCTUARY_THEMES} from '../constants.ts';
import type {
  EmotionStateId,
  SanctuaryThemeId,
  ThemePalette,
  VoiceSessionPhase,
} from '../types.ts';

interface LanternItem {
  group: THREE.Group;
  ember: THREE.Mesh;
  baseX: number;
  baseZ: number;
  riseSpeed: number;
  swayPhase: number;
  swayRadius: number;
  maxHeight: number;
  isPersonal: boolean;
  age: number;
}

interface FireflySeed {
  x: number;
  y: number;
  z: number;
  speed: number;
  phase: number;
  scale: number;
  orbit: number;
}

interface FloatingLotus {
  group: THREE.Group;
  baseY: number;
  phase: number;
  rotSpeed: number;
}

interface SwayTree {
  group: THREE.Group;
  phase: number;
  swayAmp: number;
}

interface SeagullItem {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  orbitCenterX: number;
  orbitCenterZ: number;
  orbitRadiusX: number;
  orbitRadiusZ: number;
  altitude: number;
  speed: number;
  phase: number;
  flapSpeed: number;
}

const _dummy = new THREE.Object3D();
const _targetColor = new THREE.Color();
const _tintColor = new THREE.Color();

function createProceduralWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6b4c37';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 64; i++) {
      const y = (i / 64) * 512;
      ctx.fillStyle =
        i % 2 === 0 ? 'rgba(38, 24, 15, 0.22)' : 'rgba(148, 112, 82, 0.16)';
      ctx.fillRect(0, y, 512, 6 + (i % 3));
    }
    ctx.strokeStyle = 'rgba(24, 14, 9, 0.5)';
    ctx.lineWidth = 3;
    for (let p = 0; p < 8; p++) {
      const py = p * 64;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(512, py);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createProceduralHanjiTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#fff4d6');
    grad.addColorStop(0.55, '#ffd79a');
    grad.addColorStop(1, '#f59e42');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(255, 250, 235, 0.22)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(
        x + (Math.random() - 0.5) * 32,
        y + (Math.random() - 0.5) * 18
      );
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255, 250, 220, 1)');
    grad.addColorStop(0.35, 'rgba(255, 224, 150, 0.55)');
    grad.addColorStop(1, 'rgba(255, 200, 120, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Deterministic heightfield for the Forest/Mountain Valley theme.
 * Creates a calm mountain pond around the wooden deck (r < 5.6m),
 * an open scenic lake channel looking toward -Z, and rolling mossy hills
 * surrounding the valley where trees and boulders sit firmly grounded.
 */
function getForestTerrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);

  // Smooth bank rising from underwater pond bed (-0.65) to forested hills
  const shoreRise = THREE.MathUtils.smoothstep(r, 4.8, 9.2);

  // Open scenic valley lake view straight ahead (-Z) so distant mountains shine through
  let lakeChannelCut = 0;
  if (z < -2.0) {
    const halfWidth = 3.8 + (-z) * 0.22;
    const across = Math.abs(x) / halfWidth;
    lakeChannelCut = 1.0 - THREE.MathUtils.smoothstep(across, 0.55, 1.25);
  }

  // Rolling organic Korean valley hills
  const hillBase =
    Math.max(0, r - 7.5) * 0.24 +
    Math.sin(x * 0.14 + 0.5) * Math.cos(z * 0.14 - 0.3) * 1.45 +
    Math.sin(x * 0.31 - z * 0.27) * 0.55;

  const landHeight = 0.28 + Math.max(0, hillBase);
  const rawHeight = THREE.MathUtils.lerp(-0.68, landHeight, shoreRise);

  // Carve the forward mountain lake channel cleanly below water level (-0.14)
  return THREE.MathUtils.lerp(rawHeight, -0.58, lakeChannelCut * 0.92);
}

/**
 * Full 3D healing XR environment with cleanly separated, grounded worlds:
 * - Mountain & Forest theme (`forest`): sculpted mossy valley terrain, grounded
 *   hinoki pines & broadleaf trees, calm lily pond, layered distant mountains.
 * - Ocean theme (`ocean`): wide-open refreshing sea with analytical 3D Gerstner
 *   waves, Fresnel sky reflections, integrated crest whitecaps, fine sea spray,
 *   and gliding coastal seagulls — with zero forest geometry leaking through.
 */
export class SanctuaryWorld extends xb.Script {
  private envRoot = new THREE.Group();
  private arFriendlyRoot = new THREE.Group();

  // Strictly isolated theme containers
  private forestRoot = new THREE.Group();
  private oceanRoot = new THREE.Group();

  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private emotionAuraLight!: THREE.PointLight;

  private skyMaterial!: THREE.ShaderMaterial;
  private waterMaterial!: THREE.ShaderMaterial;
  private fog!: THREE.FogExp2;

  private fireflyMesh!: THREE.InstancedMesh;
  private fireflyMaterial!: THREE.MeshBasicMaterial;
  private fireflySeeds: FireflySeed[] = [];

  private lanterns: LanternItem[] = [];
  private floatingLotuses: FloatingLotus[] = [];
  private swayTrees: SwayTree[] = [];
  private seagulls: SeagullItem[] = [];

  // Subtle sea-spray mist droplets in Ocean mode
  private seaSprayMesh!: THREE.InstancedMesh;
  private seaSprayMat!: THREE.MeshBasicMaterial;
  private seaSpraySeeds: {
    x: number;
    z: number;
    phase: number;
    speed: number;
  }[] = [];

  private woodTexture!: THREE.CanvasTexture;
  private hanjiTexture!: THREE.CanvasTexture;
  private glowTexture!: THREE.CanvasTexture;
  private envMapTexture: THREE.Texture | null = null;

  private currentTheme: SanctuaryThemeId = 'forest';
  private currentEmotion: EmotionStateId = 'calm';
  private emotionIntensity = 0.0;
  private voicePhase: VoiceSessionPhase = 'idle';
  private fireflyPhaseClock = 0;
  private immersiveMode = true;
  private elapsed = 0;

  private lanternFrameGeo!: THREE.CylinderGeometry;
  private lanternBodyGeo!: THREE.CylinderGeometry;
  private lanternEmberGeo!: THREE.SphereGeometry;
  private lanternFrameMat!: THREE.MeshStandardMaterial;
  private lanternBodyMat!: THREE.MeshStandardMaterial;
  private lanternEmberMat!: THREE.MeshBasicMaterial;

  init(): void {
    this.name = 'SanctuaryWorld';
    this.envRoot.name = 'ImmersiveEnvironment';
    this.arFriendlyRoot.name = 'AmbientHealingElements';
    this.forestRoot.name = 'ForestMountainThemeWorld';
    this.oceanRoot.name = 'OceanThemeWorld';

    this.envRoot.xb = {pointerEvents: 'none'};
    this.arFriendlyRoot.xb = {pointerEvents: 'none'};
    this.forestRoot.xb = {pointerEvents: 'none'};
    this.oceanRoot.xb = {pointerEvents: 'none'};

    this.envRoot.add(this.forestRoot, this.oceanRoot);
    this.add(this.envRoot, this.arFriendlyRoot);

    this.woodTexture = createProceduralWoodTexture();
    this.hanjiTexture = createProceduralHanjiTexture();
    this.glowTexture = createSoftGlowTexture();

    this.setupEnvironmentReflections();
    this.setupLighting();
    this.setupSkyDome();
    this.setupWaterSurface();
    this.setupWoodenDeck();

    // Forest / Mountain Theme exclusive elements
    this.setupForestTerrain();
    this.setupForestMountains();
    this.setupForestTreesAndRocks();
    this.setupForestStoneLanterns();
    this.setupFloatingLotuses();

    // Ocean Theme exclusive elements
    this.setupOceanElements();

    // Shared gentle healing atmosphere
    this.setupLanternResources();
    this.setupInitialWishLanterns();
    this.setupFireflies();

    this.applyThemeImmediate(this.currentTheme);
  }

  private setupEnvironmentReflections(): void {
    const renderer = xb.core.renderer;
    const scene = xb.core.scene;
    if (!renderer || !scene) return;

    if (renderer instanceof THREE.WebGLRenderer) {
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      this.woodTexture.anisotropy = Math.min(8, maxAniso);
      this.hanjiTexture.anisotropy = Math.min(4, maxAniso);

      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        this.envMapTexture = pmrem.fromScene(
          new RoomEnvironment(),
          0.04
        ).texture;
        scene.environment = this.envMapTexture;
        pmrem.dispose();
      } catch (error) {
        console.warn('PMREM environment reflection skipped:', error);
      }
    }

    const palette = SANCTUARY_THEMES[this.currentTheme];
    this.fog = new THREE.FogExp2(palette.fogColor, palette.fogDensity);
    scene.fog = this.fog;
  }

  private setupLighting(): void {
    const palette = SANCTUARY_THEMES[this.currentTheme];

    this.hemiLight = new THREE.HemisphereLight(
      palette.hemiSkyColor,
      palette.hemiGroundColor,
      palette.hemiIntensity
    );
    this.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(
      palette.keyLightColor,
      palette.keyLightIntensity
    );
    this.keyLight.position.set(10, 16, -18);
    this.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xffe8c2, 0.55);
    this.rimLight.position.set(-8, 7, 10);
    this.add(this.rimLight);

    // Subtle emotion-adaptive sanctuary aura light hovering above the deck
    this.emotionAuraLight = new THREE.PointLight(0xfbbf24, 0.0, 12, 1.4);
    this.emotionAuraLight.position.set(0, 2.35, -1.6);
    this.add(this.emotionAuraLight);
  }

  private setupSkyDome(): void {
    const palette = SANCTUARY_THEMES[this.currentTheme];
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: {value: new THREE.Color(palette.skyTop)},
        uHorizonColor: {value: new THREE.Color(palette.skyHorizon)},
        uBottomColor: {value: new THREE.Color(palette.skyBottom)},
        uAuroraColor: {value: new THREE.Color(palette.auroraColor)},
        uTime: {value: 0},
        uOceanBlend: {value: 0.0},
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        uniform vec3 uAuroraColor;
        uniform float uTime;
        uniform float uOceanBlend;
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y;

          // Smooth natural atmospheric Rayleigh-inspired sky gradient
          float upFactor = pow(smoothstep(0.0, 0.72, max(h, 0.0)), 0.75);
          vec3 sky = mix(uHorizonColor, uTopColor, upFactor);
          sky = mix(sky, uBottomColor, smoothstep(0.0, -0.22, min(h, 0.0)));

          // Soft sunlit drifting clouds high above the horizon
          vec2 cloudUv = dir.xz / (max(h, 0.08) + 0.35);
          float c1 = sin(cloudUv.x * 1.4 + uTime * 0.04) * cos(cloudUv.y * 1.1 - uTime * 0.03);
          float c2 = sin(cloudUv.x * 2.8 - uTime * 0.05 + cloudUv.y * 1.9);
          float c3 = cos(cloudUv.x * 4.5 + cloudUv.y * 3.8 + uTime * 0.03);
          float cloudNoise = (c1 * 0.52 + c2 * 0.32 + c3 * 0.16) * 0.5 + 0.5;
          float cloudBand = smoothstep(0.06, 0.24, h) * smoothstep(0.78, 0.26, h);
          float cloudAlpha = cloudBand * smoothstep(0.56, 0.88, cloudNoise) * 0.42;
          sky = mix(sky, vec3(1.0, 0.99, 0.97), cloudAlpha);

          // Warm golden sun on the open horizon
          vec3 sunDir = normalize(mix(vec3(0.24, 0.32, -0.91), vec3(0.16, 0.22, -0.96), uOceanBlend));
          float sunDot = max(dot(dir, sunDir), 0.0);
          sky += vec3(1.0, 0.95, 0.82) * pow(sunDot, 14.0) * 0.34;
          sky += vec3(1.0, 0.98, 0.90) * pow(sunDot, 120.0) * 0.65;
          sky += vec3(1.0, 0.99, 0.94) * smoothstep(0.9982, 0.9994, sunDot) * 0.9;

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(68, 40, 28),
      this.skyMaterial
    );
    skyDome.name = 'SanctuarySkyDome';
    skyDome.xb = {pointerEvents: 'none'};
    this.envRoot.add(skyDome);
  }

  /**
   * Dense opaque water plane (`transparent: false, depthWrite: true`) so it NEVER
   * alpha-sorts over spatial UI cards.
   * - In Forest mode: calm mirror-like emerald mountain pond with gentle ripples.
   * - In Ocean mode: 4-layer analytical Gerstner 3D ocean waves with real computed
   *   surface normals, Fresnel sky reflection, subsurface turquoise crest glow,
   *   sunlight glitter, and organic foam whitecaps seamlessly fading into the sky horizon.
   */
  private setupWaterSurface(): void {
    const palette = SANCTUARY_THEMES[this.currentTheme];
    this.waterMaterial = new THREE.ShaderMaterial({
      transparent: false,
      depthWrite: true,
      uniforms: {
        uTime: {value: 0},
        uDeepColor: {value: new THREE.Color(palette.waterColor)},
        uAccentColor: {value: new THREE.Color(palette.waterAccent)},
        uSkyTop: {value: new THREE.Color(palette.skyTop)},
        uHorizonColor: {value: new THREE.Color(palette.skyHorizon)},
        uOceanBlend: {value: 0.0},
      },
      vertexShader: `
        uniform float uTime;
        uniform float uOceanBlend;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vCrest;
        varying float vWaveHeight;

        // Adds one directional Gerstner-style rolling wave with exact partial derivatives
        void addWave(
          vec2 xz,
          vec2 dir,
          float amp,
          float freq,
          float speed,
          float steep,
          inout vec3 disp,
          inout vec3 dX,
          inout vec3 dZ,
          inout float crestAccum
        ) {
          float ph = dot(dir, xz) * freq + uTime * speed;
          float s = sin(ph);
          float c = cos(ph);
          float q = steep * amp;

          disp.x += dir.x * q * c;
          disp.z += dir.y * q * c;
          disp.y += amp * s;

          float wa = freq * amp;
          dX += vec3(-dir.x * dir.x * steep * wa * s, dir.x * wa * c, -dir.x * dir.y * steep * wa * s);
          dZ += vec3(-dir.x * dir.y * steep * wa * s, dir.y * wa * c, -dir.y * dir.y * steep * wa * s);

          crestAccum += max(0.0, s) * amp;
        }

        void main() {
          vec4 baseWorld = modelMatrix * vec4(position, 1.0);
          vec2 xz = baseWorld.xz;
          float dist = length(xz);

          // Calm collar right around the wooden deck so waves never clip the deck planks
          float deckMask = smoothstep(2.4, 5.2, dist);
          // Gradually dampen far horizon amplitude so horizon line stays crisp & natural
          float horizonDamp = 1.0 - smoothstep(32.0, 56.0, dist);
          float waveWeight = deckMask * horizonDamp;

          vec3 disp = vec3(0.0);
          vec3 dX = vec3(1.0, 0.0, 0.0);
          vec3 dZ = vec3(0.0, 0.0, 1.0);
          float crestAccum = 0.0;

          // Gentle pond ripples (active in Forest mode)
          float pondAmp = (1.0 - uOceanBlend) * waveWeight;
          if (pondAmp > 0.001) {
            addWave(xz, normalize(vec2(0.3, 0.95)), 0.016 * pondAmp, 1.4, -1.1, 0.2, disp, dX, dZ, crestAccum);
            addWave(xz, normalize(vec2(-0.8, 0.6)), 0.012 * pondAmp, 2.1, -0.9, 0.2, disp, dX, dZ, crestAccum);
          }

          // Rich multi-directional rolling ocean waves (rolling from -Z toward +Z user)
          float seaAmp = uOceanBlend * waveWeight;
          if (seaAmp > 0.001) {
            // Primary refreshing swell coming straight from the open sea (-Z -> +Z)
            addWave(xz, normalize(vec2(0.08, -1.0)), 0.24 * seaAmp, 0.62, 1.85, 0.55, disp, dX, dZ, crestAccum);
            // Cross swell from slight right
            addWave(xz, normalize(vec2(-0.26, -0.96)), 0.14 * seaAmp, 0.98, 2.25, 0.48, disp, dX, dZ, crestAccum);
            // Secondary choppy crest wave
            addWave(xz, normalize(vec2(0.34, -0.94)), 0.085 * seaAmp, 1.55, 2.75, 0.42, disp, dX, dZ, crestAccum);
            // Fine surface wavelets
            addWave(xz, normalize(vec2(-0.48, -0.88)), 0.042 * seaAmp, 2.45, 3.2, 0.35, disp, dX, dZ, crestAccum);
          }

          vec3 finalWorld = baseWorld.xyz + disp;
          vWorldPos = finalWorld;
          vNormal = normalize(cross(dZ, dX));
          vWaveHeight = disp.y;
          vCrest = clamp(crestAccum * 2.1, 0.0, 1.0) * uOceanBlend;

          gl_Position = projectionMatrix * viewMatrix * vec4(finalWorld, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uAccentColor;
        uniform vec3 uSkyTop;
        uniform vec3 uHorizonColor;
        uniform float uOceanBlend;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vCrest;
        varying float vWaveHeight;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbmFoam(vec2 p) {
          float v = 0.0;
          v += 0.55 * valueNoise(p);
          v += 0.30 * valueNoise(p * 2.13 + vec2(3.1, 1.7));
          v += 0.15 * valueNoise(p * 4.41 - vec2(1.4, 2.8));
          return v;
        }

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 N = normalize(vNormal);

          // Add subtle micro-ripple normal perturbation for crisp water sparkle
          float ripple1 = sin(vWorldPos.x * 3.8 + uTime * 1.4) * cos(vWorldPos.z * 3.2 - uTime * 1.7);
          float ripple2 = cos(vWorldPos.x * 6.2 - vWorldPos.z * 5.4 + uTime * 2.2);
          float microStrength = mix(0.035, 0.085, uOceanBlend);
          N = normalize(N + vec3(ripple1 * microStrength, 0.0, ripple2 * microStrength));

          vec3 sunDir = normalize(mix(vec3(0.24, 0.32, -0.91), vec3(0.16, 0.22, -0.96), uOceanBlend));

          // Physically inspired Schlick Fresnel
          float ndotv = max(dot(N, V), 0.0);
          float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 4.2);

          // Sky reflection color based on reflected ray
          vec3 R = reflect(-V, N);
          vec3 skyRefl = mix(uHorizonColor, uSkyTop, smoothstep(0.0, 0.55, max(R.y, 0.0)));

          // Deep water body + subsurface turquoise crest glow
          vec3 deepBody = uDeepColor * mix(0.75, 1.05, smoothstep(-0.22, 0.22, vWaveHeight));
          float sss = pow(max(dot(V, -sunDir + N * 0.45), 0.0), 3.0) * (0.35 + vCrest * 0.9);
          vec3 waterBase = mix(deepBody, uAccentColor, clamp(vCrest * 0.48 + sss * 0.42, 0.0, 0.82));

          // Combine refracted water body with Fresnel sky reflection
          vec3 col = mix(waterBase, skyRefl, clamp(fresnel * mix(0.68, 0.82, uOceanBlend), 0.0, 0.9));

          // Crisp sunlit specular sparkle path on the waves
          vec3 H = normalize(sunDir + V);
          float specSharp = pow(max(dot(N, H), 0.0), mix(90.0, 140.0, uOceanBlend));
          float specBroad = pow(max(dot(N, H), 0.0), 22.0);
          col += vec3(1.0, 0.97, 0.88) * (specSharp * 1.15 + specBroad * 0.22);

          // Organic breaking whitecap foam & refreshing surf lines (Ocean mode only)
          if (uOceanBlend > 0.01) {
            vec2 foamUv = vWorldPos.xz * 0.55 + vec2(0.0, -uTime * 0.65);
            float foamNoise = fbmFoam(foamUv);

            // Whitecap foam right on steep elevated wave crests
            float crestFoam = smoothstep(0.56, 0.82, vCrest * 0.85 + foamNoise * 0.52);

            // Rhythmic breaking surf lines approaching the wooden pier
            float dist = length(vWorldPos.xz);
            float surfWave = sin(vWorldPos.z * 0.72 - uTime * 2.1 + foamNoise * 2.6);
            float nearSurfZone = smoothstep(18.0, 4.0, dist) * smoothstep(2.4, 3.8, dist);
            float surfLine = smoothstep(0.76, 0.95, surfWave) * nearSurfZone * smoothstep(0.32, 0.68, foamNoise);

            // Gentle white water collar around the wooden deck rim
            float deckCollar = (1.0 - smoothstep(2.45, 3.15, dist)) * smoothstep(0.38, 0.72, foamNoise);

            float totalFoam = clamp(crestFoam * 0.82 + surfLine * 0.75 + deckCollar * 0.55, 0.0, 0.92);
            vec3 foamColor = mix(vec3(0.86, 0.96, 1.0), vec3(0.99, 1.0, 1.0), foamNoise);
            col = mix(col, foamColor, totalFoam * uOceanBlend);
          }

          // Seamless atmospheric horizon fade directly into exact SkyDome uHorizonColor
          float distFromCenter = length(vWorldPos.xz);
          float fogStart = mix(18.0, 26.0, uOceanBlend);
          float fogEnd = mix(46.0, 58.0, uOceanBlend);
          float horizonFade = smoothstep(fogStart, fogEnd, distFromCenter);
          col = mix(col, uHorizonColor, horizonFade);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(124, 124, 160, 160),
      this.waterMaterial
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.14;
    water.renderOrder = 0;
    water.name = 'SanctuaryWaterSurface';
    water.xb = {pointerEvents: 'none'};
    this.envRoot.add(water);
  }

  private setupWoodenDeck(): void {
    const deckGroup = new THREE.Group();
    deckGroup.name = 'ZenWoodenDeck';

    const woodMat = new THREE.MeshStandardMaterial({
      map: this.woodTexture,
      roughness: 0.76,
      metalness: 0.04,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x3e2a1f,
      roughness: 0.64,
      metalness: 0.1,
    });

    const mainPlatform = new THREE.Mesh(
      new THREE.CylinderGeometry(2.55, 2.65, 0.16, 44),
      woodMat
    );
    mainPlatform.position.y = -0.09;
    deckGroup.add(mainPlatform);

    const outerRim = new THREE.Mesh(
      new THREE.TorusGeometry(2.56, 0.055, 12, 52),
      trimMat
    );
    outerRim.rotation.x = Math.PI / 2;
    outerRim.position.y = -0.01;
    deckGroup.add(outerRim);

    // Forward walkway planks extending over the pond/ocean
    for (let i = 0; i < 4; i++) {
      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(1.18, 0.06, 0.26),
        woodMat
      );
      plank.position.set(0, -0.04, -2.65 - i * 0.32);
      deckGroup.add(plank);
    }

    // Subtle wooden pier support posts under the walkway edges
    const postGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.65, 10);
    const postCoords: [number, number][] = [
      [-0.62, -2.75],
      [0.62, -2.75],
      [-0.62, -3.62],
      [0.62, -3.62],
    ];
    for (const [px, pz] of postCoords) {
      const post = new THREE.Mesh(postGeo, trimMat);
      post.position.set(px, -0.25, pz);
      deckGroup.add(post);
    }

    this.envRoot.add(deckGroup);
  }

  /**
   * Sculpted 3D green mountain-valley terrain & grassy pond banks for Forest theme.
   * Ensures every tree and shoreline rock sits on real solid earth, never floating on water.
   */
  private setupForestTerrain(): void {
    const size = 96;
    const segments = 96;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const colBank = new THREE.Color(0x5d6b52);
    const colMeadow = new THREE.Color(0x4b8749);
    const colForest = new THREE.Color(0x285637);
    const colSlope = new THREE.Color(0x365b48);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getForestTerrainHeight(x, z);
      pos.setY(i, y);

      if (y < 0.05) {
        c.copy(colBank);
      } else if (y < 1.35) {
        const t = THREE.MathUtils.clamp((y - 0.05) / 1.3, 0, 1);
        c.copy(colBank).lerp(colMeadow, t);
      } else if (y < 4.2) {
        const t = THREE.MathUtils.clamp((y - 1.35) / 2.85, 0, 1);
        c.copy(colMeadow).lerp(colForest, t);
      } else {
        const t = THREE.MathUtils.clamp((y - 4.2) / 5.0, 0, 1);
        c.copy(colForest).lerp(colSlope, t);
      }

      // Gentle organic mossy color variation
      const variation = 0.9 + 0.14 * Math.sin(x * 0.45 + z * 0.37);
      colors[i * 3] = c.r * variation;
      colors[i * 3 + 1] = c.g * variation;
      colors[i * 3 + 2] = c.b * variation;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });

    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.name = 'ForestValleyTerrain';
    terrainMesh.xb = {pointerEvents: 'none'};
    this.forestRoot.add(terrainMesh);
  }

  /**
   * Two clean layered atmospheric mountain ridge rings (using 1 height segment so
   * geometry NEVER crumples or self-intersects) strictly inside `forestRoot`.
   */
  private setupForestMountains(): void {
    const createRidgeRing = (
      radius: number,
      baseHeight: number,
      amp1: number,
      amp2: number,
      freq1: number,
      freq2: number,
      phase: number,
      colorHex: number
    ): THREE.Mesh => {
      const geo = new THREE.CylinderGeometry(
        radius,
        radius + 4,
        baseHeight,
        84,
        1,
        true
      );
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const angle = Math.atan2(pos.getZ(i), pos.getX(i));
        if (y > 0) {
          // Soft gentle saddle dip straight ahead (-Z) for a welcoming sunrise valley vista
          const forwardDip =
            Math.exp(-Math.pow(angle + Math.PI / 2, 2) * 3.0) * (amp1 * 0.55);
          const ridge =
            Math.sin(angle * freq1 + phase) * amp1 +
            Math.cos(angle * freq2 - phase * 0.7) * amp2 +
            Math.sin(angle * (freq1 + freq2)) * (amp2 * 0.4);
          pos.setY(i, Math.max(2.2, baseHeight * 0.5 + ridge - forwardDip));
        } else {
          pos.setY(i, -2.5);
        }
      }
      geo.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.96,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.xb = {pointerEvents: 'none'};
      return mesh;
    };

    const nearRidge = createRidgeRing(
      36,
      10,
      3.2,
      1.6,
      5,
      9,
      0.4,
      0x2f5e48
    );
    nearRidge.position.y = 1.6;
    nearRidge.name = 'NearForestMountainRidge';

    const farRidge = createRidgeRing(
      51,
      17,
      5.2,
      2.6,
      4,
      8,
      1.8,
      0x4e7c71
    );
    farRidge.position.y = 3.2;
    farRidge.name = 'FarMistyMountainRidge';

    this.forestRoot.add(nearRidge, farRidge);
  }

  /**
   * Grounded multi-species Korean forest grove (hinoki pines + leafy broadleaf trees)
   * and mossy shoreline boulders seated strictly on `getForestTerrainHeight(x, z)`.
   */
  private setupForestTreesAndRocks(): void {
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x523a28,
      roughness: 0.92,
      metalness: 0.02,
    });
    const birchTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x8f7e6d,
      roughness: 0.88,
      metalness: 0.02,
    });
    const pineMatDark = new THREE.MeshStandardMaterial({
      color: 0x1e523a,
      roughness: 0.82,
      metalness: 0.02,
    });
    const pineMatMid = new THREE.MeshStandardMaterial({
      color: 0x2e6f4e,
      roughness: 0.78,
      metalness: 0.02,
    });
    const leafMat1 = new THREE.MeshStandardMaterial({
      color: 0x458b4e,
      roughness: 0.76,
      metalness: 0.02,
    });
    const leafMat2 = new THREE.MeshStandardMaterial({
      color: 0x67a85b,
      roughness: 0.74,
      metalness: 0.02,
    });

    const crownGeo = new THREE.DodecahedronGeometry(1.0, 1);

    // Deterministic spiral distribution around the valley slopes
    const totalCandidates = 76;
    for (let i = 0; i < totalCandidates; i++) {
      const goldenAngle = i * 2.3999632;
      const radius = 7.4 + Math.sqrt(i / totalCandidates) * 23.0;
      const x = Math.cos(goldenAngle) * radius;
      const z = Math.sin(goldenAngle) * radius;
      const groundY = getForestTerrainHeight(x, z);

      // Only plant trees on solid terrain well above pond water (-0.14)
      if (groundY < 0.16) continue;

      const tree = new THREE.Group();
      const scale = 0.88 + ((i * 29) % 55) / 100;
      const isBroadleaf = i % 3 === 1;

      if (isBroadleaf) {
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.18, 2.4, 8),
          birchTrunkMat
        );
        trunk.position.y = 1.2;
        tree.add(trunk);

        const puffs: [number, number, number, number][] = [
          [0, 3.05, 0, 1.35],
          [0.72, 2.65, 0.42, 0.96],
          [-0.68, 2.7, -0.35, 1.02],
          [0.15, 3.72, -0.25, 0.92],
        ];
        puffs.forEach(([px, py, pz, pr], idx) => {
          const puff = new THREE.Mesh(
            crownGeo,
            idx % 2 === 0 ? leafMat1 : leafMat2
          );
          puff.position.set(px, py, pz);
          puff.scale.set(pr, pr * 0.82, pr);
          tree.add(puff);
        });
      } else {
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.22, 2.2, 8),
          trunkMat
        );
        trunk.position.y = 1.1;
        tree.add(trunk);

        for (let tier = 0; tier < 4; tier++) {
          const coneRadius = 1.48 - tier * 0.28;
          const coneHeight = 1.85 - tier * 0.16;
          const canopy = new THREE.Mesh(
            new THREE.ConeGeometry(coneRadius, coneHeight, 10),
            tier % 2 === 0 ? pineMatDark : pineMatMid
          );
          canopy.position.y = 2.0 + tier * 1.02;
          canopy.rotation.y = tier * 0.65;
          tree.add(canopy);
        }
      }

      tree.scale.setScalar(scale);
      tree.position.set(x, groundY - 0.18, z);
      tree.rotation.y = (i * 1.3) % (Math.PI * 2);
      this.forestRoot.add(tree);

      this.swayTrees.push({
        group: tree,
        phase: i * 0.7,
        swayAmp: 0.012 + (i % 4) * 0.004,
      });
    }

    // Grounded mossy shoreline rocks & low forest shrubs along the pond banks
    const rockGeo = new THREE.DodecahedronGeometry(0.55, 1);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x5c6960,
      roughness: 0.92,
      metalness: 0.03,
    });
    const bushMat = new THREE.MeshStandardMaterial({
      color: 0x356e43,
      roughness: 0.85,
      metalness: 0.02,
    });

    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + 0.15;
      const r = 6.1 + (i % 3) * 0.85;
      const rx = Math.cos(a) * r;
      const rz = Math.sin(a) * r;
      const gy = getForestTerrainHeight(rx, rz);
      if (gy < -0.22) continue; // Keep forward scenic water channel clean!

      const rock = new THREE.Mesh(rockGeo, rockMat);
      const sx = 0.75 + ((i * 17) % 60) / 100;
      const sy = 0.42 + ((i * 13) % 35) / 100;
      const sz = 0.75 + ((i * 23) % 60) / 100;
      rock.scale.set(sx, sy, sz);
      rock.position.set(rx, gy + sy * 0.15, rz);
      rock.rotation.set(0.1 * (i % 3), a, 0.08 * (i % 2));
      this.forestRoot.add(rock);

      if (i % 2 === 0 && gy > 0.02) {
        const bush = new THREE.Mesh(crownGeo, bushMat);
        bush.scale.set(0.65, 0.44, 0.65);
        bush.position.set(rx * 1.08, gy + 0.2, rz * 1.08);
        this.forestRoot.add(bush);
      }
    }
  }

  private setupForestStoneLanterns(): void {
    // Grounded on small stone plinths along the pond flanks, safely away from UI cards
    const leftLantern = this.createKoreanStoneLantern();
    leftLantern.position.set(-4.3, -0.14, -4.9);
    leftLantern.rotation.y = 0.45;

    const rightLantern = this.createKoreanStoneLantern();
    rightLantern.position.set(4.3, -0.14, -4.9);
    rightLantern.rotation.y = -0.45;

    this.forestRoot.add(leftLantern, rightLantern);
  }

  private createKoreanStoneLantern(): THREE.Group {
    const group = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x7b818a,
      roughness: 0.88,
      metalness: 0.04,
    });
    const darkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x52575e,
      roughness: 0.72,
      metalness: 0.08,
    });
    const warmCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffd27d,
    });

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.42, 0.2, 8),
      darkStoneMat
    );
    base.position.y = 0.1;
    group.add(base);

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.14, 0.62, 8),
      stoneMat
    );
    shaft.position.y = 0.5;
    group.add(shaft);

    const tray = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.16, 0.12, 8),
      darkStoneMat
    );
    tray.position.y = 0.87;
    group.add(tray);

    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.24, 6),
      warmCoreMat
    );
    core.position.y = 1.05;
    group.add(core);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const mullion = new THREE.Mesh(
        new THREE.BoxGeometry(0.035, 0.26, 0.035),
        stoneMat
      );
      mullion.position.set(Math.cos(a) * 0.17, 1.05, Math.sin(a) * 0.17);
      group.add(mullion);
    }

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(0.38, 0.24, 8),
      darkStoneMat
    );
    roof.position.y = 1.29;
    group.add(roof);

    const finial = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 12, 10),
      stoneMat
    );
    finial.scale.set(1, 1.35, 1);
    finial.position.y = 1.45;
    group.add(finial);

    return group;
  }

  private setupFloatingLotuses(): void {
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x246b4b,
      roughness: 0.65,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const petalMat = new THREE.MeshStandardMaterial({
      color: 0xfbcfe8,
      emissive: 0x5b2149,
      emissiveIntensity: 0.25,
      roughness: 0.42,
      metalness: 0.04,
    });
    const coreMat = new THREE.MeshBasicMaterial({color: 0xfde68a});

    const padGeo = new THREE.CircleGeometry(0.28, 20, 0.2, Math.PI * 1.86);
    const petalGeo = new THREE.ConeGeometry(0.055, 0.15, 6);
    const coreGeo = new THREE.SphereGeometry(0.042, 10, 8);

    const placements: [number, number][] = [
      [-1.9, -4.2],
      [2.0, -4.6],
      [-3.4, -2.2],
      [3.5, -2.1],
      [-1.0, -5.8],
      [1.4, -6.2],
      [-2.8, 1.7],
      [2.9, 1.8],
    ];

    placements.forEach(([x, z], idx) => {
      const lotus = new THREE.Group();

      const pad = new THREE.Mesh(padGeo, padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.rotation.z = idx * 1.1;
      lotus.add(pad);

      for (let p = 0; p < 8; p++) {
        const angle = (p / 8) * Math.PI * 2;
        const petal = new THREE.Mesh(petalGeo, petalMat);
        petal.position.set(
          Math.cos(angle) * 0.078,
          0.052,
          Math.sin(angle) * 0.078
        );
        petal.rotation.z = -Math.cos(angle) * 0.65;
        petal.rotation.x = Math.sin(angle) * 0.65;
        lotus.add(petal);
      }

      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.y = 0.048;
      lotus.add(core);

      const scale = 0.85 + (idx % 3) * 0.2;
      lotus.scale.setScalar(scale);
      lotus.position.set(x, -0.11, z);
      this.forestRoot.add(lotus);

      this.floatingLotuses.push({
        group: lotus,
        baseY: -0.11,
        phase: idx * 0.9,
        rotSpeed: (idx % 2 === 0 ? 1 : -1) * 0.05,
      });
    });
  }

  /**
   * Ocean-exclusive elements:
   * - Distant scenic coastal islands far off to the left/right edges (wide open central horizon!)
   * - Fine sparkling ocean spray mist droplets rising gently off wave crests
   * - Graceful white seagulls gliding high in the open coastal sky
   */
  private setupOceanElements(): void {
    // 1. Two distant coastal island silhouettes far off to the flanks
    const islandMat = new THREE.MeshStandardMaterial({
      color: 0x4b748f,
      roughness: 0.95,
      metalness: 0.0,
    });
    const createDistantIsland = (
      x: number,
      z: number,
      radiusX: number,
      height: number,
      radiusZ: number
    ) => {
      const geo = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const bump = 1 + 0.16 * Math.sin(vx * 5.0 + vz * 3.0);
        pos.setXYZ(i, vx * radiusX * bump, vy * height * bump, vz * radiusZ * bump);
      }
      geo.computeVertexNormals();
      const island = new THREE.Mesh(geo, islandMat);
      island.position.set(x, -0.35, z);
      this.oceanRoot.add(island);
    };

    createDistantIsland(-34, -40, 12, 3.6, 7.5);
    createDistantIsland(36, -42, 14, 4.1, 8.0);

    // 2. Fine sparkling sea-spray droplets rising subtly off the active wave zone
    const sprayCount = 64;
    const sprayGeo = new THREE.SphereGeometry(0.018, 6, 6);
    this.seaSprayMat = new THREE.MeshBasicMaterial({
      color: 0xf0fbff,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.seaSprayMesh = new THREE.InstancedMesh(
      sprayGeo,
      this.seaSprayMat,
      sprayCount
    );
    this.seaSprayMesh.frustumCulled = false;
    this.seaSprayMesh.xb = {pointerEvents: 'none'};

    for (let i = 0; i < sprayCount; i++) {
      this.seaSpraySeeds.push({
        x: (Math.random() - 0.5) * 16,
        z: -4.8 - Math.random() * 14,
        phase: Math.random() * Math.PI * 2,
        speed: 0.95 + Math.random() * 1.1,
      });
    }
    this.oceanRoot.add(this.seaSprayMesh);

    // 3. Graceful gliding white coastal seagulls high in the sky
    const birdMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      side: THREE.DoubleSide,
    });
    const wingGeo = new THREE.PlaneGeometry(0.42, 0.13);
    wingGeo.rotateX(-Math.PI / 2);
    wingGeo.translate(0.21, 0, 0);

    for (let i = 0; i < 6; i++) {
      const group = new THREE.Group();
      const leftWing = new THREE.Mesh(wingGeo, birdMat);
      leftWing.scale.x = -1;

      const rightWing = new THREE.Mesh(wingGeo, birdMat);

      group.add(leftWing, rightWing);
      this.oceanRoot.add(group);

      this.seagulls.push({
        group,
        leftWing,
        rightWing,
        orbitCenterX: (i % 2 === 0 ? -1 : 1) * (4 + i * 2.2),
        orbitCenterZ: -18 - i * 3.5,
        orbitRadiusX: 8 + (i % 3) * 3.5,
        orbitRadiusZ: 5 + (i % 2) * 3.0,
        altitude: 5.8 + (i % 4) * 1.3,
        speed: 0.16 + (i % 3) * 0.04,
        phase: i * 1.15,
        flapSpeed: 3.4 + (i % 3) * 0.65,
      });
    }
  }

  private setupLanternResources(): void {
    this.lanternFrameGeo = new THREE.CylinderGeometry(0.11, 0.1, 0.02, 8);
    this.lanternBodyGeo = new THREE.CylinderGeometry(
      0.115,
      0.095,
      0.26,
      8,
      1,
      true
    );
    this.lanternEmberGeo = new THREE.SphereGeometry(0.036, 10, 8);

    this.lanternFrameMat = new THREE.MeshStandardMaterial({
      color: 0x4a2f1d,
      roughness: 0.7,
      metalness: 0.1,
    });
    this.lanternBodyMat = new THREE.MeshStandardMaterial({
      map: this.hanjiTexture,
      emissive: 0xffa94d,
      emissiveIntensity: 0.85,
      roughness: 0.8,
      metalness: 0.0,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    this.lanternEmberMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
    });
  }

  private createLanternMesh(): {group: THREE.Group; ember: THREE.Mesh} {
    const group = new THREE.Group();
    group.xb = {pointerEvents: 'none'};

    const bottomRim = new THREE.Mesh(
      this.lanternFrameGeo,
      this.lanternFrameMat
    );
    bottomRim.position.y = 0;

    const topRim = new THREE.Mesh(this.lanternFrameGeo, this.lanternFrameMat);
    topRim.scale.set(1.12, 1, 1.12);
    topRim.position.y = 0.26;

    const body = new THREE.Mesh(this.lanternBodyGeo, this.lanternBodyMat);
    body.position.y = 0.13;

    const ember = new THREE.Mesh(this.lanternEmberGeo, this.lanternEmberMat);
    ember.position.y = 0.08;

    const haloSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: 0xffc06b,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    haloSprite.scale.set(0.58, 0.58, 1);
    haloSprite.position.y = 0.12;

    group.add(bottomRim, topRim, body, ember, haloSprite);
    return {group, ember};
  }

  private setupInitialWishLanterns(): void {
    const ambientCount = 8;
    for (let i = 0; i < ambientCount; i++) {
      const {group, ember} = this.createLanternMesh();
      const angle = (i / ambientCount) * Math.PI * 1.4 - Math.PI * 0.7;
      const dist = 8.0 + (i % 4) * 3.5;
      const baseX = Math.sin(angle) * dist;
      const baseZ = -Math.cos(angle) * dist;
      const startY = 2.6 + (i % 5) * 2.2;

      group.position.set(baseX, startY, baseZ);
      this.arFriendlyRoot.add(group);

      this.lanterns.push({
        group,
        ember,
        baseX,
        baseZ,
        riseSpeed: 0.14 + (i % 3) * 0.04,
        swayPhase: i * 1.3,
        swayRadius: 0.35 + (i % 3) * 0.12,
        maxHeight: 16,
        isPersonal: false,
        age: 0,
      });
    }
  }

  releaseWishLantern(origin?: THREE.Vector3): void {
    const {group, ember} = this.createLanternMesh();
    const startX = origin ? origin.x + (Math.random() - 0.5) * 0.25 : 0;
    const startY = origin ? origin.y + 0.18 : 1.4;
    const startZ = origin ? origin.z : -1.6;

    group.position.set(startX, startY, startZ);
    group.scale.setScalar(0.1);
    this.arFriendlyRoot.add(group);

    this.lanterns.push({
      group,
      ember,
      baseX: startX,
      baseZ: startZ,
      riseSpeed: 0.26,
      swayPhase: Math.random() * Math.PI * 2,
      swayRadius: 0.22,
      maxHeight: 16,
      isPersonal: true,
      age: 0,
    });
  }

  private setupFireflies(): void {
    const count = 90;
    const geo = new THREE.SphereGeometry(0.015, 6, 6);
    this.fireflyMaterial = new THREE.MeshBasicMaterial({
      color: SANCTUARY_THEMES[this.currentTheme].particleColor,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.fireflyMesh = new THREE.InstancedMesh(geo, this.fireflyMaterial, count);
    this.fireflyMesh.frustumCulled = false;
    this.fireflyMesh.name = 'HealingFireflies';
    this.fireflyMesh.xb = {pointerEvents: 'none'};

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 2.4 + Math.random() * 11.0;
      this.fireflySeeds.push({
        x: Math.cos(angle) * dist,
        y: 0.6 + Math.random() * 3.8,
        z: Math.sin(angle) * dist,
        speed: 0.35 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        scale: 0.55 + Math.random() * 0.85,
        orbit: 0.18 + Math.random() * 0.35,
      });
    }

    this.arFriendlyRoot.add(this.fireflyMesh);
  }

  setTheme(themeId: SanctuaryThemeId): void {
    this.currentTheme = themeId;
    this.forestRoot.visible = themeId === 'forest';
    this.oceanRoot.visible = themeId === 'ocean';
  }

  getTheme(): SanctuaryThemeId {
    return this.currentTheme;
  }

  setEmotionState(emotion: EmotionStateId, intensity = 0.65): void {
    this.currentEmotion = emotion;
    this.emotionIntensity = Math.max(0, Math.min(1, intensity));
  }

  setVoicePhase(phase: VoiceSessionPhase): void {
    this.voicePhase = phase;
  }

  setImmersiveMode(immersive: boolean): void {
    this.immersiveMode = immersive;
    this.envRoot.visible = immersive;
    if (xb.core.scene) {
      xb.core.scene.fog = immersive ? this.fog : null;
    }
    if (xb.core.transition) {
      if (immersive) {
        xb.core.transition.toVR({
          color: SANCTUARY_THEMES[this.currentTheme].skyTop,
        });
      } else {
        xb.core.transition.toAR();
      }
    }
  }

  isImmersiveMode(): boolean {
    return this.immersiveMode;
  }

  private applyThemeImmediate(themeId: SanctuaryThemeId): void {
    const p = SANCTUARY_THEMES[themeId];
    const oceanBlend = themeId === 'ocean' ? 1.0 : 0.0;

    this.skyMaterial.uniforms.uTopColor.value.setHex(p.skyTop);
    this.skyMaterial.uniforms.uHorizonColor.value.setHex(p.skyHorizon);
    this.skyMaterial.uniforms.uBottomColor.value.setHex(p.skyBottom);
    this.skyMaterial.uniforms.uAuroraColor.value.setHex(p.auroraColor);
    this.skyMaterial.uniforms.uOceanBlend.value = oceanBlend;

    this.waterMaterial.uniforms.uDeepColor.value.setHex(p.waterColor);
    this.waterMaterial.uniforms.uAccentColor.value.setHex(p.waterAccent);
    this.waterMaterial.uniforms.uSkyTop.value.setHex(p.skyTop);
    this.waterMaterial.uniforms.uHorizonColor.value.setHex(p.skyHorizon);
    this.waterMaterial.uniforms.uOceanBlend.value = oceanBlend;

    this.fog.color.setHex(p.fogColor);
    this.fog.density = p.fogDensity;

    this.keyLight.color.setHex(p.keyLightColor);
    this.keyLight.intensity = p.keyLightIntensity;
    this.hemiLight.color.setHex(p.hemiSkyColor);
    this.hemiLight.groundColor.setHex(p.hemiGroundColor);
    this.hemiLight.intensity = p.hemiIntensity;
    this.fireflyMaterial.color.setHex(p.particleColor);

    this.forestRoot.visible = themeId === 'forest';
    this.oceanRoot.visible = themeId === 'ocean';
  }

  private smoothLerpColor(
    current: THREE.Color,
    targetHex: number,
    alpha: number
  ): void {
    _targetColor.setHex(targetHex);
    current.lerp(_targetColor, alpha);
  }

  private smoothLerpTintedColor(
    current: THREE.Color,
    baseHex: number,
    tintHex: number,
    tintWeight: number,
    alpha: number
  ): void {
    _targetColor.setHex(baseHex);
    if (tintWeight > 0.001) {
      _tintColor.setHex(tintHex);
      _targetColor.lerp(_tintColor, Math.min(0.45, tintWeight));
    }
    current.lerp(_targetColor, alpha);
  }

  update(): void {
    const dt = Math.min(xb.getDeltaTime() || 0.016, 0.1);
    this.elapsed += dt;

    const palette: ThemePalette = SANCTUARY_THEMES[this.currentTheme];
    const mood = EMOTION_ATMOSPHERES[this.currentEmotion];
    const moodWeight = this.currentEmotion === 'calm' ? 0 : this.emotionIntensity;
    const skyTintW = mood.skyTintStrength * moodWeight;
    const lightTintW = mood.lightTintStrength * moodWeight;
    const colorAlpha = 1 - Math.exp(-1.8 * dt);
    const targetOceanBlend = this.currentTheme === 'ocean' ? 1.0 : 0.0;

    // Sky smooth color transitions (with subtle emotion tint on horizon & clouds)
    this.smoothLerpTintedColor(
      this.skyMaterial.uniforms.uTopColor.value,
      palette.skyTop,
      mood.skyTintHex,
      skyTintW * 0.45,
      colorAlpha
    );
    this.smoothLerpTintedColor(
      this.skyMaterial.uniforms.uHorizonColor.value,
      palette.skyHorizon,
      mood.skyTintHex,
      skyTintW,
      colorAlpha
    );
    this.smoothLerpColor(
      this.skyMaterial.uniforms.uBottomColor.value,
      palette.skyBottom,
      colorAlpha
    );
    this.smoothLerpTintedColor(
      this.skyMaterial.uniforms.uAuroraColor.value,
      palette.auroraColor,
      mood.skyTintHex,
      skyTintW * 1.1,
      colorAlpha
    );
    this.skyMaterial.uniforms.uOceanBlend.value = THREE.MathUtils.damp(
      this.skyMaterial.uniforms.uOceanBlend.value,
      targetOceanBlend,
      2.6,
      dt
    );
    this.skyMaterial.uniforms.uTime.value = this.elapsed;

    // Water smooth transitions (exact sky/horizon sync!)
    this.smoothLerpColor(
      this.waterMaterial.uniforms.uDeepColor.value,
      palette.waterColor,
      colorAlpha
    );
    this.smoothLerpTintedColor(
      this.waterMaterial.uniforms.uAccentColor.value,
      palette.waterAccent,
      mood.skyTintHex,
      skyTintW * 0.5,
      colorAlpha
    );
    this.waterMaterial.uniforms.uSkyTop.value.copy(
      this.skyMaterial.uniforms.uTopColor.value
    );
    this.waterMaterial.uniforms.uHorizonColor.value.copy(
      this.skyMaterial.uniforms.uHorizonColor.value
    );
    this.waterMaterial.uniforms.uOceanBlend.value = THREE.MathUtils.damp(
      this.waterMaterial.uniforms.uOceanBlend.value,
      targetOceanBlend,
      2.6,
      dt
    );
    this.waterMaterial.uniforms.uTime.value = this.elapsed;

    this.fog.color.copy(this.skyMaterial.uniforms.uHorizonColor.value);
    this.fog.density = THREE.MathUtils.damp(
      this.fog.density,
      palette.fogDensity,
      2.2,
      dt
    );

    this.smoothLerpTintedColor(
      this.keyLight.color,
      palette.keyLightColor,
      mood.lightTintHex,
      lightTintW,
      colorAlpha
    );
    this.keyLight.intensity = THREE.MathUtils.damp(
      this.keyLight.intensity,
      palette.keyLightIntensity,
      2.2,
      dt
    );
    this.smoothLerpTintedColor(
      this.hemiLight.color,
      palette.hemiSkyColor,
      mood.lightTintHex,
      lightTintW * 0.85,
      colorAlpha
    );
    this.smoothLerpColor(
      this.hemiLight.groundColor,
      palette.hemiGroundColor,
      colorAlpha
    );
    this.hemiLight.intensity = THREE.MathUtils.damp(
      this.hemiLight.intensity,
      palette.hemiIntensity,
      2.2,
      dt
    );
    this.smoothLerpTintedColor(
      this.fireflyMaterial.color,
      palette.particleColor,
      mood.particleHex,
      Math.min(0.85, moodWeight * 0.9),
      colorAlpha
    );

    // Subtle emotion & voice-activity ambient aura light
    this.smoothLerpColor(
      this.emotionAuraLight.color,
      mood.lotusAuraHex,
      colorAlpha
    );
    const voicePulse =
      this.voicePhase === 'listening'
        ? 0.65 + 0.25 * Math.sin(this.elapsed * 3.2)
        : this.voicePhase === 'speaking'
          ? 0.78 + 0.28 * Math.sin(this.elapsed * 2.2)
          : this.voicePhase === 'thinking'
            ? 0.45 + 0.2 * Math.sin(this.elapsed * 4.0)
            : 0;
    const targetAuraIntensity = moodWeight * 1.15 + voicePulse * 0.55;
    this.emotionAuraLight.intensity = THREE.MathUtils.damp(
      this.emotionAuraLight.intensity,
      targetAuraIntensity,
      2.0,
      dt
    );

    // Forest animations: gentle tree wind sway & floating lily pads
    if (this.forestRoot.visible) {
      for (let i = 0; i < this.swayTrees.length; i++) {
        const tree = this.swayTrees[i];
        tree.group.rotation.z =
          Math.sin(this.elapsed * 0.85 + tree.phase) * tree.swayAmp;
      }
      for (const lotus of this.floatingLotuses) {
        lotus.group.position.y =
          lotus.baseY + Math.sin(this.elapsed * 0.9 + lotus.phase) * 0.015;
        lotus.group.rotation.y += lotus.rotSpeed * dt;
      }
    }

    // Ocean animations: fine crest sea spray & gliding seagulls
    if (this.oceanRoot.visible) {
      const oceanBlendVal = this.waterMaterial.uniforms.uOceanBlend.value;
      for (let i = 0; i < this.seaSpraySeeds.length; i++) {
        const sp = this.seaSpraySeeds[i];
        const cycle = (this.elapsed * sp.speed * 0.34 + sp.phase) % 1.0;
        const y = -0.06 + Math.sin(cycle * Math.PI) * 0.42;
        const z = sp.z + cycle * 1.25;
        _dummy.position.set(
          sp.x + Math.sin(this.elapsed * 0.9 + sp.phase) * 0.2,
          y,
          z
        );
        const s = Math.sin(cycle * Math.PI) * 1.05 * oceanBlendVal;
        _dummy.scale.setScalar(Math.max(0.001, s));
        _dummy.updateMatrix();
        this.seaSprayMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.seaSprayMesh.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < this.seagulls.length; i++) {
        const b = this.seagulls[i];
        const t = this.elapsed * b.speed + b.phase;
        const x = b.orbitCenterX + Math.cos(t) * b.orbitRadiusX;
        const z = b.orbitCenterZ + Math.sin(t) * b.orbitRadiusZ;
        const y = b.altitude + Math.sin(t * 2.0) * 0.45;
        const dx = -Math.sin(t) * b.orbitRadiusX;
        const dz = Math.cos(t) * b.orbitRadiusZ;

        b.group.position.set(x, y, z);
        b.group.rotation.y = Math.atan2(dx, dz);

        const flap = Math.sin(this.elapsed * b.flapSpeed + b.phase) * 0.38;
        b.leftWing.rotation.z = -flap;
        b.rightWing.rotation.z = flap;
      }
    }

    // Rising hanji wishing lanterns
    for (let i = this.lanterns.length - 1; i >= 0; i--) {
      const item = this.lanterns[i];
      item.age += dt;
      item.group.position.y += item.riseSpeed * dt;
      item.group.position.x =
        item.baseX +
        Math.sin(this.elapsed * 0.45 + item.swayPhase) * item.swayRadius;
      item.group.position.z =
        item.baseZ +
        Math.cos(this.elapsed * 0.35 + item.swayPhase) * item.swayRadius;
      item.group.rotation.y += 0.12 * dt;

      const flicker =
        0.88 + Math.sin(this.elapsed * 6.5 + item.swayPhase) * 0.12;
      item.ember.scale.setScalar(flicker);

      if (item.isPersonal) {
        const targetScale =
          item.group.position.y > item.maxHeight - 2.5 ? 0.01 : 0.92;
        const nextScale = THREE.MathUtils.damp(
          item.group.scale.x,
          targetScale,
          2.2,
          dt
        );
        item.group.scale.setScalar(nextScale);

        if (item.group.position.y > item.maxHeight) {
          this.arFriendlyRoot.remove(item.group);
          this.lanterns.splice(i, 1);
        }
      } else if (item.group.position.y > item.maxHeight) {
        item.group.position.y = 0.8;
      }
    }

    // Gentle sunlit fireflies / atmospheric motes modulated by emotional pace
    const pace = THREE.MathUtils.lerp(1.0, mood.particleSpeedScale, moodWeight);
    this.fireflyPhaseClock += dt * pace;
    const voiceBoost = this.voicePhase === 'idle' ? 1.0 : 1.18;
    for (let i = 0; i < this.fireflySeeds.length; i++) {
      const s = this.fireflySeeds[i];
      const t = this.fireflyPhaseClock * s.speed + s.phase;
      _dummy.position.set(
        s.x + Math.sin(t) * s.orbit,
        s.y + Math.sin(t * 0.7) * 0.25,
        s.z + Math.cos(t * 0.85) * s.orbit
      );
      const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.1));
      _dummy.scale.setScalar(s.scale * pulse * voiceBoost);
      _dummy.updateMatrix();
      this.fireflyMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.fireflyMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.woodTexture?.dispose();
    this.hanjiTexture?.dispose();
    this.glowTexture?.dispose();
    this.envMapTexture?.dispose();
    this.skyMaterial?.dispose();
    this.waterMaterial?.dispose();
    this.fireflyMaterial?.dispose();
    this.seaSprayMat?.dispose();
    this.lanternFrameGeo?.dispose();
    this.lanternBodyGeo?.dispose();
    this.lanternEmberGeo?.dispose();
    this.lanternFrameMat?.dispose();
    this.lanternBodyMat?.dispose();
    this.lanternEmberMat?.dispose();
  }
}

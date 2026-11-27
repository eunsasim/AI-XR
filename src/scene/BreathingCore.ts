import * as THREE from 'three';
import * as xb from 'xrblocks';
import {
  BREATHING_PATTERNS,
  EMOTION_ATMOSPHERES,
  SANCTUARY_THEMES,
} from '../constants.ts';
import type {
  BreathingPhase,
  BreathingPhaseState,
  BreathingPresetId,
  EmotionStateId,
  SanctuaryThemeId,
  VoiceSessionPhase,
} from '../types.ts';

const _targetColor = new THREE.Color();
const _phaseColor = new THREE.Color();
const _orbCoreColor = new THREE.Color();
const _orbRimColor = new THREE.Color();

const ORB_BASE_Y = 0.25;

interface RipplePulse {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
}

/**
 * Interactive 3D Blooming Crystal Lotus centerpiece with an attached floating
 * spatial breathing guide badge and expanding luminous breath ring.
 * Clicking a breathing rhythm starts an active follow-along lotus breath session
 * with synchronized petals, luminous breath ring, countdown cue right above the
 * lotus, and singing-bowl transitions.
 */
export class BreathingCore extends xb.Script {
  private lotusGroup = new THREE.Group();
  private outerPetals: THREE.Group[] = [];
  private innerPetals: THREE.Group[] = [];
  private coreOrb!: THREE.Mesh;
  private crystalShell!: THREE.Mesh;
  private breathOrbGroup = new THREE.Group();
  private breathOrbMesh!: THREE.Mesh;
  private breathOrbHalo!: THREE.Mesh;
  private breathOrbGeo!: THREE.SphereGeometry;
  private breathOrbHaloGeo!: THREE.SphereGeometry;
  private breathOrbMat!: THREE.ShaderMaterial;
  private breathOrbHaloMat!: THREE.ShaderMaterial;
  private breathGuideRing!: THREE.Mesh;
  private breathGuideRingMat!: THREE.MeshBasicMaterial;
  private warmLight!: THREE.PointLight;

  // Floating 3D breathing guide badge mounted directly above the orb & lotus
  private guideCard!: xb.UICard;
  private guideTitleText!: xb.UIText;
  private guidePhaseText!: xb.UIText;
  private guideSubText!: xb.UIText;
  private lastGuideRendered = '';

  private outerPetalMat!: THREE.MeshPhysicalMaterial;
  private innerPetalMat!: THREE.MeshPhysicalMaterial;
  private coreMat!: THREE.MeshStandardMaterial;
  private shellMat!: THREE.MeshPhysicalMaterial;

  private rippleGeo!: THREE.RingGeometry;
  private ripples: RipplePulse[] = [];

  private presetId: BreathingPresetId = '478';
  private themeId: SanctuaryThemeId = 'forest';
  private emotionId: EmotionStateId = 'calm';
  private emotionIntensity = 0.0;
  private voicePhase: VoiceSessionPhase = 'idle';
  private guidedActive = false;
  private cycleTime = 0;
  private cycleCount = 1;
  private lastPhase: BreathingPhase = 'rest';
  private currentExpansion = 0.25;
  private hoverScale = 1.0;
  private elapsed = 0;

  private onPhaseUpdate?: (state: BreathingPhaseState) => void;
  private onLotusActivated?: (worldPos: THREE.Vector3) => void;
  private onCycleCompleted?: (
    completedCycles: number,
    presetId: BreathingPresetId
  ) => void;
  private readonly _worldPos = new THREE.Vector3();

  constructor(callbacks?: {
    onPhaseUpdate?: (state: BreathingPhaseState) => void;
    onLotusActivated?: (worldPos: THREE.Vector3) => void;
    onCycleCompleted?: (
      completedCycles: number,
      presetId: BreathingPresetId
    ) => void;
  }) {
    super();
    this.onPhaseUpdate = callbacks?.onPhaseUpdate;
    this.onLotusActivated = callbacks?.onLotusActivated;
    this.onCycleCompleted = callbacks?.onCycleCompleted;
  }

  init(): void {
    this.name = 'BreathingCrystalLotus';
    this.position.set(0, 1.38, -1.72);

    this.add(this.lotusGroup);
    this.buildCompositeLotus();
    this.buildBreathingLightOrb();
    this.buildLotusGuideBadge();
    this.buildInteractionHitSphere();
    this.rippleGeo = new THREE.RingGeometry(0.18, 0.215, 48);
  }

  private createSculptedPetalGeometry(
    width: number,
    length: number
  ): THREE.ExtrudeGeometry {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(
      width * 0.65,
      length * 0.25,
      width * 0.55,
      length * 0.75,
      0,
      length
    );
    shape.bezierCurveTo(
      -width * 0.55,
      length * 0.75,
      -width * 0.65,
      length * 0.25,
      0,
      0
    );

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
      curveSegments: 14,
    });

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const x = pos.getX(i);
      const t = y / length;
      const cupZ = Math.sin(t * Math.PI) * 0.042 - x * x * 0.65;
      pos.setZ(i, pos.getZ(i) + cupZ);
    }
    geo.computeVertexNormals();
    return geo;
  }

  private buildCompositeLotus(): void {
    const palette = SANCTUARY_THEMES[this.themeId];

    this.outerPetalMat = new THREE.MeshPhysicalMaterial({
      color: palette.lotusPetalColor,
      emissive: palette.lotusPetalColor,
      emissiveIntensity: 0.24,
      roughness: 0.26,
      metalness: 0.08,
      clearcoat: 0.85,
      clearcoatRoughness: 0.18,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });

    this.innerPetalMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff5f8,
      emissive: palette.lotusCoreColor,
      emissiveIntensity: 0.35,
      roughness: 0.2,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
    });

    this.coreMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: palette.lotusCoreColor,
      emissiveIntensity: 1.6,
      roughness: 0.18,
      metalness: 0.2,
    });

    this.shellMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.08,
      metalness: 0.12,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });

    // Warm golden heart
    this.coreOrb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.085, 3),
      this.coreMat
    );
    this.coreOrb.position.y = 0.04;
    this.lotusGroup.add(this.coreOrb);

    // Crystal aura shell that softly glows with breath
    this.crystalShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 28, 20),
      this.shellMat
    );
    this.crystalShell.position.y = 0.04;
    this.crystalShell.renderOrder = 3;
    this.lotusGroup.add(this.crystalShell);

    // Single, clean front-facing luminous Breath Guide Circle framing the Breathing Orb
    this.breathGuideRingMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.breathGuideRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.006, 16, 96),
      this.breathGuideRingMat
    );
    this.breathGuideRing.position.set(0, ORB_BASE_Y, 0);
    this.breathGuideRing.xb = {pointerEvents: 'none'};
    this.breathGuideRing.add(
      new xb.FaceCamera({mode: 'cylindrical', smoothing: 0.2})
    );
    this.add(this.breathGuideRing);

    // Outer ring of 8 sculpted blooming petals
    const outerGeo = this.createSculptedPetalGeometry(0.15, 0.28);
    for (let i = 0; i < 8; i++) {
      const pivot = new THREE.Group();
      const angle = (i / 8) * Math.PI * 2;
      pivot.rotation.y = angle;

      const petal = new THREE.Mesh(outerGeo, this.outerPetalMat);
      petal.position.set(0, -0.02, 0.055);
      petal.rotation.x = 0.55;
      pivot.add(petal);

      this.lotusGroup.add(pivot);
      this.outerPetals.push(pivot);
    }

    // Inner ring of 8 sculpted golden-tinted petals
    const innerGeo = this.createSculptedPetalGeometry(0.11, 0.21);
    for (let i = 0; i < 8; i++) {
      const pivot = new THREE.Group();
      const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
      pivot.rotation.y = angle;

      const petal = new THREE.Mesh(innerGeo, this.innerPetalMat);
      petal.position.set(0, 0.0, 0.038);
      petal.rotation.x = 0.3;
      pivot.add(petal);

      this.lotusGroup.add(pivot);
      this.innerPetals.push(pivot);
    }

    this.warmLight = new THREE.PointLight(
      palette.lotusCoreColor,
      2.0,
      6.5,
      1.5
    );
    this.warmLight.position.set(0, ORB_BASE_Y, 0);
    this.lotusGroup.add(this.warmLight);
  }

  /**
   * Builds a luminous, softly glowing 3D Breathing Light Orb (빛의 구) floating
   * gracefully above the lotus heart. Smoothly expands on inhale and contracts on
   * exhale with organic surface shimmer and soft volumetric halo falloff.
   */
  private buildBreathingLightOrb(): void {
    this.breathOrbGroup.name = 'BreathingLightOrb';
    this.breathOrbGroup.position.set(0, ORB_BASE_Y, 0);
    this.breathOrbGroup.xb = {pointerEvents: 'none'};

    this.breathOrbGeo = new THREE.SphereGeometry(0.14, 48, 36);
    this.breathOrbMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: {value: 0},
        uExpansion: {value: 0.3},
        uCoreColor: {value: new THREE.Color(0xfffbeb)},
        uRimColor: {value: new THREE.Color(0x7dd3fc)},
        uOpacity: {value: 0.92},
      },
      vertexShader: `
        uniform float uTime;
        uniform float uExpansion;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;

        void main() {
          vLocalPos = position;
          // Gentle organic breathing ripple so the orb feels alive like liquid light
          float wave =
            sin(position.y * 18.0 + uTime * 1.45) *
            cos(position.x * 16.0 - uTime * 1.15) *
            0.0032 * (0.45 + uExpansion * 0.75);
          vec3 displaced = position + normal * wave;

          vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uExpansion;
        uniform vec3 uCoreColor;
        uniform vec3 uRimColor;
        uniform float uOpacity;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;

        void main() {
          float ndotv = clamp(dot(normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 1.9);
          float coreGlow = pow(ndotv, 1.35);

          // Soft internal aurora shimmer sweeping inside the orb
          float shimmer = 0.5 + 0.5 * sin(vLocalPos.y * 14.0 - uTime * 1.8 + vLocalPos.x * 9.0);
          vec3 baseCol = mix(uRimColor, uCoreColor, clamp(coreGlow * 0.82 + 0.16, 0.0, 1.0));
          vec3 finalCol = baseCol + uRimColor * fresnel * (0.65 + uExpansion * 0.45) + uCoreColor * shimmer * 0.12;

          // Smooth translucent silhouette edge so it glows naturally into space
          float alpha = uOpacity * smoothstep(0.02, 0.42, ndotv) * (0.76 + 0.24 * uExpansion) + fresnel * 0.35;
          gl_FragColor = vec4(finalCol, clamp(alpha, 0.0, 0.96));
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    this.breathOrbMesh = new THREE.Mesh(this.breathOrbGeo, this.breathOrbMat);
    this.breathOrbMesh.xb = {pointerEvents: 'none'};
    this.breathOrbMesh.renderOrder = 4;
    this.breathOrbGroup.add(this.breathOrbMesh);

    // Outer dreamy volumetric halo that dissolves smoothly to zero at its silhouette
    this.breathOrbHaloGeo = new THREE.SphereGeometry(0.225, 40, 28);
    this.breathOrbHaloMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: {value: new THREE.Color(0x7dd3fc)},
        uIntensity: {value: 0.5},
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;

        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec3 vNormalView;
        varying vec3 vViewDir;

        void main() {
          float ndotv = clamp(dot(normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
          float halo = pow(ndotv, 2.8) * uIntensity;
          gl_FragColor = vec4(uColor * halo * 1.25, halo);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.breathOrbHalo = new THREE.Mesh(
      this.breathOrbHaloGeo,
      this.breathOrbHaloMat
    );
    this.breathOrbHalo.xb = {pointerEvents: 'none'};
    this.breathOrbHalo.renderOrder = 5;
    this.breathOrbGroup.add(this.breathOrbHalo);

    this.add(this.breathOrbGroup);
  }

  /** Floating spatial breathing guide directly above the lotus so users follow it effortlessly */
  private buildLotusGuideBadge(): void {
    this.guideTitleText = new xb.UIText({
      text: '연꽃 호흡 명상',
      pointerEvents: 'none',
      style: {
        fontSize: 16,
        opacity: 0.85,
        textAlign: 'center',
        color: '#e2e8f0',
      },
    });

    this.guidePhaseText = new xb.UIText({
      text: '호흡 리듬을 눌러 함께 시작하세요',
      pointerEvents: 'none',
      style: {
        fontSize: 26,
        fontWeight: 'bold',
        textAlign: 'center',
        color: '#fde68a',
      },
    });

    this.guideSubText = new xb.UIText({
      text: '빛의 구(Orb)가 커질 때 들이마시고, 작아질 때 천천히 내쉬세요',
      pointerEvents: 'none',
      style: {
        fontSize: 14,
        opacity: 0.85,
        textAlign: 'center',
        color: '#cbd5e1',
      },
    });

    this.guideCard = new xb.UICard({
      size: {width: 0.64, height: 'auto'},
      pointerEvents: 'none',
      style: {
        flexDirection: 'column',
        gap: 6,
        padding: 16,
        borderRadius: 20,
        backgroundColor: '#0b1629',
        borderWidth: 2,
        borderColor: '#fde68a',
      },
      children: [this.guideTitleText, this.guidePhaseText, this.guideSubText],
    });
    this.guideCard.name = 'LotusBreathingGuideBadge';
    this.guideCard.position.set(0, 0.76, 0.04);
    this.guideCard.add(new xb.FaceCamera({mode: 'cylindrical', smoothing: 0.2}));
    this.add(this.guideCard);
  }

  private buildInteractionHitSphere(): void {
    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 16, 12),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      })
    );
    hitSphere.name = 'BreathingLotusTrigger';
    this.add(hitSphere);
  }

  onObjectSelectStart(event: xb.SelectEvent): void {
    this.hoverScale = 1.15;
    this.spawnRipple();
    this.getWorldPosition(this._worldPos);
    this.onLotusActivated?.(this._worldPos);
    event.stopPropagation();
  }

  onObjectSelectEnd(event: xb.SelectEvent): void {
    this.hoverScale = 1.0;
    event.stopPropagation();
  }

  /** Starts/restarts active follow-along breathing right on the lotus */
  startGuidedBreathing(presetId: BreathingPresetId): void {
    this.presetId = presetId;
    this.guidedActive = true;
    this.cycleTime = 0;
    this.cycleCount = 1;
    this.lastPhase = 'rest';
    this.hoverScale = 1.12;
    window.setTimeout(() => {
      this.hoverScale = 1.0;
    }, 260);
  }

  stopGuidedBreathing(): void {
    this.guidedActive = false;
    this.lastGuideRendered = '';
    this.guideTitleText.text = '연꽃 호흡 명상';
    this.guidePhaseText.text = '호흡 리듬을 눌러 함께 시작하세요';
    this.guidePhaseText.style.color = '#fde68a';
    this.guideSubText.text =
      '빛의 구(Orb)가 커질 때 들이마시고, 작아질 때 천천히 내쉬세요';
  }

  isGuidedActive(): boolean {
    return this.guidedActive;
  }

  getPreset(): BreathingPresetId {
    return this.presetId;
  }

  setTheme(themeId: SanctuaryThemeId): void {
    this.themeId = themeId;
  }

  setEmotionState(emotionId: EmotionStateId, intensity = 0.65): void {
    this.emotionId = emotionId;
    this.emotionIntensity = Math.max(0, Math.min(1, intensity));
  }

  setVoicePhase(phase: VoiceSessionPhase): void {
    this.voicePhase = phase;
    if (!this.guidedActive) {
      this.syncVoiceGuideBadge();
    }
  }

  private syncVoiceGuideBadge(): void {
    const mood = EMOTION_ATMOSPHERES[this.emotionId];
    if (this.voicePhase === 'listening') {
      this.guideTitleText.text = `AI 음성 심리 상담 · ${mood.label}`;
      this.guidePhaseText.text = '편하게 말씀해 주세요';
      this.guidePhaseText.style.color = '#67e8f9';
      this.guideSubText.text = '당신의 목소리와 감정을 따뜻하게 귀 기울여 듣고 있습니다';
    } else if (this.voicePhase === 'thinking') {
      this.guideTitleText.text = `AI 음성 심리 상담 · ${mood.label}`;
      this.guidePhaseText.text = '마음을 헤아리는 중...';
      this.guidePhaseText.style.color = '#fde68a';
      this.guideSubText.text = '감정에 맞춰 공간의 빛과 선율을 은은하게 조율하고 있습니다';
    } else if (this.voicePhase === 'speaking') {
      this.guideTitleText.text = `AI 음성 심리 상담 · ${mood.label}`;
      this.guidePhaseText.text = '따뜻한 위로를 전하는 중';
      this.guidePhaseText.style.color = mood.badgeColor;
      this.guideSubText.text = mood.atmosphereNote;
    } else {
      this.guideTitleText.text = '연꽃 호흡 명상';
      this.guidePhaseText.text = '호흡 리듬을 눌러 함께 시작하세요';
      this.guidePhaseText.style.color = '#fde68a';
      this.guideSubText.text =
        '빛의 구(Orb)가 커질 때 들이마시고, 작아질 때 천천히 내쉬세요';
    }
  }

  spawnRipple(): void {
    const mat = new THREE.MeshBasicMaterial({
      color: SANCTUARY_THEMES[this.themeId].lotusCoreColor,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.rippleGeo, mat);
    mesh.xb = {pointerEvents: 'none'};
    mesh.position.set(0, 0.04, 0);
    mesh.rotation.x = Math.PI / 2;
    this.add(mesh);
    this.ripples.push({mesh, material: mat, age: 0});
  }

  private evaluateBreathingState(dt: number): BreathingPhaseState {
    if (!this.guidedActive) {
      // Soft idle breathing wave until the user clicks a rhythm to start following along
      const idleWave = 0.5 + 0.5 * Math.sin(this.elapsed * 0.75);
      this.currentExpansion = THREE.MathUtils.damp(
        this.currentExpansion,
        0.18 + idleWave * 0.32,
        3.0,
        dt
      );
      return {
        phase: 'rest',
        label: '호흡 리듬을 선택해 연꽃과 함께 숨 쉬어보세요',
        shortAction: '대기 중',
        remainingSeconds: 0,
        expansion: this.currentExpansion,
        phaseJustChanged: false,
        isGuidedActive: false,
        cycleCount: 0,
      };
    }

    const p = BREATHING_PATTERNS[this.presetId];
    const total = p.inhale + p.hold + p.exhale + p.rest;
    const prevCycleTime = this.cycleTime;
    this.cycleTime = (this.cycleTime + dt) % total;
    if (this.cycleTime < prevCycleTime) {
      const completed = this.cycleCount;
      this.cycleCount += 1;
      this.onCycleCompleted?.(completed, this.presetId);
    }

    let phase: BreathingPhase;
    let label: string;
    let shortAction: string;
    let remainingSeconds: number;
    let targetExpansion: number;

    if (this.cycleTime < p.inhale) {
      phase = 'inhale';
      label = '코로 천천히 들이마시기';
      shortAction = '들이마시기';
      remainingSeconds = Math.ceil(p.inhale - this.cycleTime);
      const t = this.cycleTime / p.inhale;
      targetExpansion = 0.5 - 0.5 * Math.cos(t * Math.PI);
    } else if (this.cycleTime < p.inhale + p.hold) {
      phase = 'hold';
      label = '가슴 속 고요히 멈추기';
      shortAction = '잠시 멈춤';
      remainingSeconds = Math.ceil(p.inhale + p.hold - this.cycleTime);
      targetExpansion = 1.0;
    } else if (this.cycleTime < p.inhale + p.hold + p.exhale) {
      phase = 'exhale';
      label = '입으로 길게 내쉬기';
      shortAction = '천천히 내쉬기';
      remainingSeconds = Math.ceil(
        p.inhale + p.hold + p.exhale - this.cycleTime
      );
      const t = (this.cycleTime - p.inhale - p.hold) / p.exhale;
      targetExpansion = 0.5 + 0.5 * Math.cos(t * Math.PI);
    } else {
      phase = 'rest';
      label = '잠시 편안히 비우기';
      shortAction = '편안한 휴식';
      remainingSeconds = Math.ceil(total - this.cycleTime);
      targetExpansion = 0.0;
    }

    const phaseJustChanged = phase !== this.lastPhase;
    this.lastPhase = phase;

    this.currentExpansion = THREE.MathUtils.damp(
      this.currentExpansion,
      targetExpansion,
      5.2,
      dt
    );

    return {
      phase,
      label,
      shortAction,
      remainingSeconds: Math.max(1, remainingSeconds),
      expansion: this.currentExpansion,
      phaseJustChanged,
      isGuidedActive: true,
      cycleCount: this.cycleCount,
    };
  }

  private updateLotusGuideText(state: BreathingPhaseState): void {
    if (!state.isGuidedActive) return;

    const pattern = BREATHING_PATTERNS[this.presetId];
    const key = `${this.presetId}|${state.phase}|${state.remainingSeconds}|${state.cycleCount}`;
    if (key === this.lastGuideRendered) return;
    this.lastGuideRendered = key;

    this.guideTitleText.text = `${pattern.label} · 함께 호흡 중 (${state.cycleCount}회차)`;
    this.guidePhaseText.text = `${state.shortAction} · ${state.remainingSeconds}초`;

    if (state.phase === 'inhale') {
      this.guidePhaseText.style.color = '#67e8f9';
      this.guideSubText.text = '빛의 구가 부드럽게 커집니다. 깊고 천천히 들이마세요';
    } else if (state.phase === 'hold') {
      this.guidePhaseText.style.color = '#fde68a';
      this.guideSubText.text = '가득 찬 빛을 가슴에 머금고 고요히 멈춰보세요';
    } else if (state.phase === 'exhale') {
      this.guidePhaseText.style.color = '#f9a8d4';
      this.guideSubText.text = '빛의 구가 작아지듯 어깨의 긴장을 천천히 내쉬세요';
    } else {
      this.guidePhaseText.style.color = '#cbd5e1';
      this.guideSubText.text = '잠시 마음을 비우고 다음 숨결을 준비하세요';
    }
  }

  update(): void {
    const dt = Math.min(xb.getDeltaTime() || 0.016, 0.1);
    this.elapsed += dt;

    const state = this.evaluateBreathingState(dt);
    const exp = state.expansion;

    this.updateLotusGuideText(state);

    // Gentle floating levitation & rotation
    this.lotusGroup.position.y = Math.sin(this.elapsed * 0.85) * 0.04;
    this.lotusGroup.rotation.y += (this.guidedActive ? 0.18 : 0.1) * dt;

    // More pronounced, deeply readable lotus expansion during active guided breathing
    const breathScale = this.guidedActive
      ? 0.76 + exp * 0.56
      : 0.88 + exp * 0.22;
    const finalScale = THREE.MathUtils.damp(
      this.lotusGroup.scale.x,
      breathScale * this.hoverScale,
      5.5,
      dt
    );
    this.lotusGroup.scale.setScalar(finalScale);

    // Bloom outer & inner petals widely on inhale, close gently on exhale
    const outerTilt = this.guidedActive
      ? 0.24 + exp * 0.88
      : 0.4 + exp * 0.4;
    for (let i = 0; i < this.outerPetals.length; i++) {
      const petalMesh = this.outerPetals[i].children[0];
      if (petalMesh) petalMesh.rotation.x = outerTilt;
    }

    const innerTilt = this.guidedActive
      ? 0.1 + exp * 0.62
      : 0.2 + exp * 0.3;
    for (let i = 0; i < this.innerPetals.length; i++) {
      const petalMesh = this.innerPetals[i].children[0];
      if (petalMesh) petalMesh.rotation.x = innerTilt;
    }

    // Core glow, crystal shell & visual breath guide ring
    const mood = EMOTION_ATMOSPHERES[this.emotionId];
    const moodWeight = this.emotionId === 'calm' ? 0 : this.emotionIntensity;
    const voiceShimmer =
      this.voicePhase === 'listening'
        ? 0.08 * Math.sin(this.elapsed * 3.8)
        : this.voicePhase === 'speaking'
          ? 0.1 * Math.sin(this.elapsed * 2.6)
          : 0;

    const coreScale = 0.85 + exp * 0.35 + voiceShimmer * 0.4;
    this.coreOrb.scale.setScalar(coreScale);
    this.crystalShell.scale.setScalar(0.92 + exp * 0.48);
    this.coreMat.emissiveIntensity =
      1.0 + exp * 1.2 + mood.lotusGlowBoost * moodWeight;
    this.warmLight.intensity =
      1.5 + exp * 2.2 + mood.lotusGlowBoost * moodWeight * 0.9;

    // Breathing Light Orb (빛의 구): expands smoothly on inhale, holds luminous fullness,
    // and contracts softly on exhale so users can regulate deep breathing effortlessly.
    const holdMicroPulse =
      this.guidedActive && state.phase === 'hold'
        ? Math.sin(this.elapsed * 2.4) * 0.025
        : 0;
    const targetOrbScale = this.guidedActive
      ? 0.56 + exp * 0.96 + holdMicroPulse
      : 0.72 + exp * 0.44 + voiceShimmer * 0.65;
    const smoothOrbScale = THREE.MathUtils.damp(
      this.breathOrbGroup.scale.x,
      targetOrbScale * this.hoverScale,
      4.6,
      dt
    );
    this.breathOrbGroup.scale.setScalar(smoothOrbScale);
    this.breathOrbGroup.position.y =
      ORB_BASE_Y + this.lotusGroup.position.y * 1.15 + exp * 0.04;

    const targetPhaseHex = this.guidedActive
      ? state.phase === 'inhale'
        ? 0x67e8f9
        : state.phase === 'hold'
          ? 0xfde68a
          : state.phase === 'exhale'
            ? 0xf9a8d4
            : 0xc7d2fe
      : this.voicePhase === 'listening'
        ? 0x67e8f9
        : moodWeight > 0.05
          ? mood.lotusAuraHex
          : SANCTUARY_THEMES[this.themeId].lotusCoreColor;
    _phaseColor.setHex(targetPhaseHex);

    const orbColorAlpha = 1 - Math.exp(-2.8 * dt);
    _orbCoreColor.setHex(
      this.guidedActive && state.phase === 'hold' ? 0xfffef2 : 0xfffdf7
    );
    _orbRimColor.copy(_phaseColor);
    if (moodWeight > 0.05 && this.guidedActive) {
      _targetColor.setHex(mood.lotusAuraHex);
      _orbRimColor.lerp(_targetColor, moodWeight * 0.3);
    }

    this.breathOrbMat.uniforms.uTime.value = this.elapsed;
    this.breathOrbMat.uniforms.uExpansion.value = exp;
    (this.breathOrbMat.uniforms.uCoreColor.value as THREE.Color).lerp(
      _orbCoreColor,
      orbColorAlpha
    );
    (this.breathOrbMat.uniforms.uRimColor.value as THREE.Color).lerp(
      _orbRimColor,
      orbColorAlpha
    );
    this.breathOrbMat.uniforms.uOpacity.value = this.guidedActive
      ? 0.84 + exp * 0.14
      : 0.78 + exp * 0.14;

    (this.breathOrbHaloMat.uniforms.uColor.value as THREE.Color).lerp(
      _orbRimColor,
      orbColorAlpha
    );
    this.breathOrbHaloMat.uniforms.uIntensity.value = this.guidedActive
      ? 0.38 + exp * 0.48
      : 0.34 + exp * 0.28 + Math.abs(voiceShimmer) * 1.4;

    // Single clean breath guide circle softly frames the Light Orb's full-inhale reach
    const targetRingScale = this.guidedActive
      ? 0.82 + exp * 0.28
      : 0.88 + exp * 0.12 + voiceShimmer * 0.5;
    const smoothRingScale = THREE.MathUtils.damp(
      this.breathGuideRing.scale.x,
      targetRingScale,
      4.8,
      dt
    );
    this.breathGuideRing.scale.setScalar(smoothRingScale);
    this.breathGuideRing.position.y = this.breathOrbGroup.position.y;
    this.breathGuideRingMat.opacity = this.guidedActive
      ? 0.24 + exp * 0.32
      : this.voicePhase !== 'idle'
        ? 0.42 + Math.abs(voiceShimmer) * 1.5
        : 0.2;
    this.breathGuideRingMat.color.lerp(_orbRimColor, orbColorAlpha);

    // Crossfade lotus colors with theme + subtle emotion heart aura
    const palette = SANCTUARY_THEMES[this.themeId];
    const colorAlpha = 1 - Math.exp(-2.2 * dt);
    _targetColor.setHex(palette.lotusPetalColor);
    this.outerPetalMat.color.lerp(_targetColor, colorAlpha);
    this.outerPetalMat.emissive.lerp(_targetColor, colorAlpha);

    _targetColor.setHex(palette.lotusCoreColor);
    if (moodWeight > 0.05) {
      _phaseColor.setHex(mood.lotusAuraHex);
      _targetColor.lerp(_phaseColor, moodWeight * 0.65);
    }
    this.coreMat.emissive.lerp(_targetColor, colorAlpha);
    this.innerPetalMat.emissive.lerp(_targetColor, colorAlpha);
    this.warmLight.color.lerp(_orbRimColor, colorAlpha);

    // Update expanding ripple rings
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      const progress = r.age / 2.2;
      if (progress >= 1) {
        this.remove(r.mesh);
        r.material.dispose();
        this.ripples.splice(i, 1);
      } else {
        const s = 1 + progress * 4.4;
        r.mesh.scale.setScalar(s);
        r.material.opacity = (1 - progress) * 0.65;
      }
    }

    this.onPhaseUpdate?.(state);
  }

  dispose(): void {
    this.outerPetalMat?.dispose();
    this.innerPetalMat?.dispose();
    this.coreMat?.dispose();
    this.shellMat?.dispose();
    this.breathOrbGeo?.dispose();
    this.breathOrbMat?.dispose();
    this.breathOrbHaloGeo?.dispose();
    this.breathOrbHaloMat?.dispose();
    this.breathGuideRingMat?.dispose();
    this.rippleGeo?.dispose();
    for (const r of this.ripples) {
      r.material.dispose();
    }
    this.ripples = [];
  }
}

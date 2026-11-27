import type {
  BreathingPattern,
  BreathingPresetId,
  CounselingPersonaId,
  CrisisResource,
  EmotionAtmosphere,
  EmotionStateId,
  SanctuaryThemeId,
  ThemePalette,
} from './types.ts';

export const SANCTUARY_THEMES: Record<SanctuaryThemeId, ThemePalette> = {
  forest: {
    id: 'forest',
    name: '산·숲 테마 (숲 자연소리)',
    shortName: '산·숲 테마',
    skyTop: 0x3b82b6,
    skyHorizon: 0xd6efe0,
    skyBottom: 0x2b5441,
    auroraColor: 0xfff8dc,
    fogColor: 0xd6efe0,
    fogDensity: 0.014,
    waterColor: 0x1d6359,
    waterAccent: 0x86efac,
    keyLightColor: 0xfff7e0,
    keyLightIntensity: 2.2,
    hemiSkyColor: 0xdcfce7,
    hemiGroundColor: 0x2d4f38,
    hemiIntensity: 1.5,
    particleColor: 0xfef08a,
    lotusPetalColor: 0xfbcfe8,
    lotusCoreColor: 0xfbbf24,
    droneFrequencies: [130.81, 196.0, 261.63, 329.63],
  },
  ocean: {
    id: 'ocean',
    name: '바다 테마 (시원한 파도소리)',
    shortName: '바다 테마',
    skyTop: 0x1a65b0,
    skyHorizon: 0xcbe9f7,
    skyBottom: 0x124e78,
    auroraColor: 0xfff7e6,
    fogColor: 0xcbe9f7,
    fogDensity: 0.0085,
    waterColor: 0x074d7a,
    waterAccent: 0x22d3ee,
    keyLightColor: 0xfff5e0,
    keyLightIntensity: 2.45,
    hemiSkyColor: 0xdbf4ff,
    hemiGroundColor: 0x164e63,
    hemiIntensity: 1.55,
    particleColor: 0xe0f2fe,
    lotusPetalColor: 0xfda4af,
    lotusCoreColor: 0xfbbf24,
    droneFrequencies: [146.83, 220.0, 293.66, 369.99],
  },
};

export const EMOTION_ATMOSPHERES: Record<EmotionStateId, EmotionAtmosphere> = {
  calm: {
    id: 'calm',
    label: '평온한 숨결',
    badgeColor: '#99f6e4',
    atmosphereNote: '자연 본연의 고요한 빛과 소리가 편안하게 감싸고 있습니다',
    skyTintHex: 0xdcfce7,
    skyTintStrength: 0.0,
    lightTintHex: 0xfff8e7,
    lightTintStrength: 0.0,
    particleHex: 0xfef08a,
    particleSpeedScale: 1.0,
    lotusAuraHex: 0xfbbf24,
    lotusGlowBoost: 0.0,
    // Cmaj9 open warm harmony
    chordFrequencies: [130.81, 196.0, 246.94, 293.66],
    melodyScaleHz: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25],
    padGain: 0.11,
    filterCutoffHz: 520,
  },
  anxious: {
    id: 'anxious',
    label: '불안·긴장 진정 중',
    badgeColor: '#7dd3fc',
    atmosphereNote: '마음의 맥박을 차분히 낮추는 시원한 하늘빛과 느린 화음으로 조율 중',
    skyTintHex: 0x7dd3fc,
    skyTintStrength: 0.24,
    lightTintHex: 0xbae6fd,
    lightTintStrength: 0.26,
    particleHex: 0x7dd3fc,
    particleSpeedScale: 0.65,
    lotusAuraHex: 0x38bdf8,
    lotusGlowBoost: 0.35,
    // Grounding Fmaj7 / Sus2 calming harmony
    chordFrequencies: [116.54, 174.61, 220.0, 261.63],
    melodyScaleHz: [220.0, 261.63, 293.66, 349.23, 392.0, 440.0],
    padGain: 0.15,
    filterCutoffHz: 380,
  },
  sad: {
    id: 'sad',
    label: '따뜻한 위로의 빛',
    badgeColor: '#fcd34d',
    atmosphereNote: '외로운 마음을 포근히 안아주는 노을빛 온기와 부드러운 선율이 흐릅니다',
    skyTintHex: 0xfdba74,
    skyTintStrength: 0.28,
    lightTintHex: 0xfde68a,
    lightTintStrength: 0.32,
    particleHex: 0xfcd34d,
    particleSpeedScale: 0.72,
    lotusAuraHex: 0xf59e0b,
    lotusGlowBoost: 0.45,
    // Warm embracing Dmaj7 / Am9 solace harmony
    chordFrequencies: [110.0, 164.81, 220.0, 261.63],
    melodyScaleHz: [220.0, 246.94, 261.63, 329.63, 392.0, 440.0],
    padGain: 0.16,
    filterCutoffHz: 420,
  },
  exhausted: {
    id: 'exhausted',
    label: '깊은 휴식과 이완',
    badgeColor: '#d8b4fe',
    atmosphereNote: '지친 어깨의 힘을 내려놓도록 은은한 황혼빛과 낮은 치유 화음이 감쌉니다',
    skyTintHex: 0xc4b5fd,
    skyTintStrength: 0.26,
    lightTintHex: 0xe9d5ff,
    lightTintStrength: 0.28,
    particleHex: 0xe9d5ff,
    particleSpeedScale: 0.52,
    lotusAuraHex: 0xc084fc,
    lotusGlowBoost: 0.32,
    // Deep restorative Gsus2 / Low fifth drone
    chordFrequencies: [98.0, 146.83, 196.0, 220.0],
    melodyScaleHz: [196.0, 220.0, 246.94, 293.66, 329.63, 392.0],
    padGain: 0.16,
    filterCutoffHz: 320,
  },
  hopeful: {
    id: 'hopeful',
    label: '희망의 따스한 빛',
    badgeColor: '#bef264',
    atmosphereNote: '한결 가벼워진 마음에 맞춰 맑은 아침 햇살과 밝은 공명이 피어납니다',
    skyTintHex: 0xfef08a,
    skyTintStrength: 0.22,
    lightTintHex: 0xfffbeb,
    lightTintStrength: 0.28,
    particleHex: 0xfef08a,
    particleSpeedScale: 1.15,
    lotusAuraHex: 0xfde047,
    lotusGlowBoost: 0.55,
    // Luminous uplifting Gmaj9 harmony
    chordFrequencies: [146.83, 220.0, 293.66, 369.99],
    melodyScaleHz: [293.66, 329.63, 369.99, 440.0, 493.88, 587.33],
    padGain: 0.15,
    filterCutoffHz: 680,
  },
  distress: {
    id: 'distress',
    label: '따뜻한 보호와 경청',
    badgeColor: '#fda4af',
    atmosphereNote: '당신 곁을 단단히 지키는 따뜻한 등불빛과 고요한 안정 화음이 함께합니다',
    skyTintHex: 0xfda4af,
    skyTintStrength: 0.25,
    lightTintHex: 0xfed7aa,
    lightTintStrength: 0.34,
    particleHex: 0xfecdd3,
    particleSpeedScale: 0.5,
    lotusAuraHex: 0xfb7185,
    lotusGlowBoost: 0.55,
    // Steady deeply holding warm C-G-C-E low cradle harmony
    chordFrequencies: [103.83, 155.56, 207.65, 261.63],
    melodyScaleHz: [207.65, 233.08, 261.63, 311.13, 349.23, 415.3],
    padGain: 0.17,
    filterCutoffHz: 310,
  },
};

export const BREATHING_PATTERNS: Record<BreathingPresetId, BreathingPattern> = {
  '478': {
    id: '478',
    label: '4-7-8 깊은 진정',
    subtitle: '불안과 긴장을 부드럽게 풀어주는 호흡',
    inhale: 4,
    hold: 7,
    exhale: 8,
    rest: 1,
  },
  box: {
    id: 'box',
    label: '4-4-4 마음 안정',
    subtitle: '복잡한 생각을 차분하게 가라앉히는 균형 호흡',
    inhale: 4,
    hold: 4,
    exhale: 4,
    rest: 4,
  },
  gentle: {
    id: 'gentle',
    label: '편안한 이완 호흡',
    subtitle: '부담 없이 천천히 숨을 고르는 휴식 리듬',
    inhale: 4,
    hold: 2,
    exhale: 6,
    rest: 2,
  },
};

export const PERSONA_LABELS: Record<CounselingPersonaId, string> = {
  general: '일반 치유',
  business: '자영업·직장',
  youth: '청소년·청년',
};

export const QUICK_EMOTION_PROMPTS: Record<CounselingPersonaId, string[]> = {
  general: [
    '오늘 하루가 너무 무겁고 지쳐요',
    '아무도 내 마음을 모르는 것 같아요',
    '잠시 숨 돌리고 위로받고 싶어요',
  ],
  business: [
    '매출과 버틸 일들 때문에 숨이 막혀요',
    '혼자 모든 책임을 짊어지기가 너무 버거워요',
    '오늘 하루도 겨우 버텼는데 너무 외로워요',
  ],
  youth: [
    '앞날이 막막하고 나만 뒤처지는 것 같아요',
    '누구에게도 말 못 할 고민이 너무 무거워요',
    '그냥 아무 생각 없이 조금 쉬고 싶어요',
  ],
};

export const INITIAL_WELCOME_MESSAGES: Record<CounselingPersonaId, string> = {
  general:
    '어서 오세요. 이곳에서는 애쓰지 않아도 괜찮습니다.\n눈앞의 빛나는 연꽃과 함께 천천히 숨을 고르며, 지금 마음에 담아둔 이야기를 편하게 들려주세요.',
  business:
    '오늘도 무거운 자리를 홀로 지켜내시느라 정말 고생 많으셨습니다.\n여기서는 대표님도, 책임도 잠시 내려놓고 그저 지친 한 사람으로 쉬어가셔도 괜찮습니다.',
  youth:
    '여기까지 잘 찾아와 주었어요. 요즘 마음속에 혼자 감당하기 버거운 일들이 많았죠?\n판단하지 않고 끝까지 들을 테니, 지금 드는 감정을 편하게 말해 주세요.',
};

export const VOICE_COUNSELING_GREETING =
  '안녕하세요. 마음쉼터 음성 심리 상담이 시작되었습니다. 지금 마음속에 담아둔 이야기를 천천히, 편하게 말씀해 주세요.';

export const JOURNAL_MOOD_OPTIONS: {
  id: EmotionStateId;
  label: string;
  shortLabel: string;
}[] = [
  {id: 'calm', label: '평온함', shortLabel: '평온'},
  {id: 'hopeful', label: '안도·희망', shortLabel: '안도·희망'},
  {id: 'anxious', label: '불안·긴장', shortLabel: '불안·긴장'},
  {id: 'sad', label: '슬픔·외로움', shortLabel: '슬픔·외로움'},
  {id: 'exhausted', label: '지침·무기력', shortLabel: '지침·피로'},
  {id: 'distress', label: '너무 버거움', shortLabel: '힘듦·버거움'},
];

export const WARM_AFFIRMATIONS: string[] = [
  '지금 이 순간, 숨 쉬고 있는 것만으로도 충분합니다.',
  '당신이 버텨온 모든 밤은 결코 헛되지 않았습니다.',
  '잠시 멈춰 서도 괜찮습니다. 오늘은 쉬어가도 됩니다.',
  '혼자 감당하지 않아도 됩니다. 당신 곁에는 따뜻한 연결이 있습니다.',
  '어두운 밤하늘일수록 작은 등불 하나가 더 환하게 빛납니다.',
];

export const CRISIS_RESOURCES: CrisisResource[] = [
  {
    name: '자살예방 상담전화',
    phone: '109',
    detail: '24시간 무료 · 비밀보장 · 전문 상담원 연결',
  },
  {
    name: '청소년 전화',
    phone: '1388',
    detail: '24시간 무료 · 전화 및 문자(#1388) 상담 가능',
  },
  {
    name: '정신건강 상담전화',
    phone: '1577-0199',
    detail: '24시간 무료 · 전국 정신건강복지센터 연결',
  },
  {
    name: '생명의 전화',
    phone: '1588-9191',
    detail: '365일 24시간 따뜻한 경청과 정서 지원',
  },
];

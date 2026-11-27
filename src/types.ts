export type SanctuaryThemeId = 'forest' | 'ocean';

export type BreathingPresetId = '478' | 'box' | 'gentle';

export type CounselingPersonaId = 'general' | 'business' | 'youth';

export type BreathingPhase = 'inhale' | 'hold' | 'exhale' | 'rest';

export type EmotionStateId =
  | 'calm'
  | 'anxious'
  | 'sad'
  | 'exhausted'
  | 'hopeful'
  | 'distress';

export type VoiceSessionPhase = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface BreathingPhaseState {
  phase: BreathingPhase;
  label: string;
  shortAction: string;
  remainingSeconds: number;
  /** 0 = fully exhaled/rested, 1 = fully expanded/inhaled */
  expansion: number;
  phaseJustChanged: boolean;
  isGuidedActive: boolean;
  cycleCount: number;
}

export interface ChatMessage {
  role: 'user' | 'counselor';
  text: string;
}

export interface CounselResponse {
  reply: string;
  isCrisis: boolean;
  suggestedBreathing: BreathingPresetId;
  warmAffirmation: string;
  spawnLantern: boolean;
  emotion: EmotionStateId;
  emotionIntensity: number;
  emotionSummary: string;
}

export interface JournalEntry {
  id: string;
  createdAt: string;
  mood: EmotionStateId;
  moodLabel: string;
  note: string;
  encouragement: string;
  theme: SanctuaryThemeId;
}

export interface JournalEncouragementResponse {
  encouragement: string;
  warmAffirmation: string;
  isCrisis: boolean;
  spawnLantern: boolean;
}

export interface DailyBreathingPoint {
  dateKey: string;
  dayLabel: string;
  count: number;
  isToday: boolean;
}

export interface BreathingStatsSummary {
  todayCount: number;
  weekTotal: number;
  streakDays: number;
}

export interface EmotionAtmosphere {
  id: EmotionStateId;
  label: string;
  badgeColor: string;
  atmosphereNote: string;
  skyTintHex: number;
  skyTintStrength: number;
  lightTintHex: number;
  lightTintStrength: number;
  particleHex: number;
  particleSpeedScale: number;
  lotusAuraHex: number;
  lotusGlowBoost: number;
  chordFrequencies: number[];
  melodyScaleHz: number[];
  padGain: number;
  filterCutoffHz: number;
}

export interface ThemePalette {
  id: SanctuaryThemeId;
  name: string;
  shortName: string;
  skyTop: number;
  skyHorizon: number;
  skyBottom: number;
  auroraColor: number;
  fogColor: number;
  fogDensity: number;
  waterColor: number;
  waterAccent: number;
  keyLightColor: number;
  keyLightIntensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  particleColor: number;
  lotusPetalColor: number;
  lotusCoreColor: number;
  droneFrequencies: number[];
}

export interface BreathingPattern {
  id: BreathingPresetId;
  label: string;
  subtitle: string;
  inhale: number;
  hold: number;
  exhale: number;
  rest: number;
}

export interface CrisisResource {
  name: string;
  phone: string;
  detail: string;
}

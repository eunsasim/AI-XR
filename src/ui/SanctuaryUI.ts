import * as THREE from 'three';
import * as xb from 'xrblocks';
import {
  BREATHING_PATTERNS,
  CRISIS_RESOURCES,
  EMOTION_ATMOSPHERES,
  INITIAL_WELCOME_MESSAGES,
  JOURNAL_MOOD_OPTIONS,
  PERSONA_LABELS,
  QUICK_EMOTION_PROMPTS,
  WARM_AFFIRMATIONS,
} from '../constants.ts';
import type {
  BreathingPhaseState,
  BreathingPresetId,
  BreathingStatsSummary,
  ChatMessage,
  CounselingPersonaId,
  DailyBreathingPoint,
  EmotionStateId,
  JournalEntry,
  SanctuaryThemeId,
  VoiceSessionPhase,
} from '../types.ts';

export interface SanctuaryUICallbacks {
  onSelectTheme: (theme: SanctuaryThemeId) => void;
  onSelectBreathing: (preset: BreathingPresetId) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => boolean;
  onReleaseLantern: () => void;
  onToggleImmersive: () => boolean;
  onSelectPersona: (persona: CounselingPersonaId) => void;
  onSendMessage: (text: string) => void;
  onToggleVoiceCounselingMode: () => void;
  onToggleVoiceInput: () => void;
  onToggleTts: () => boolean;
  onSaveJournalEntry: (payload: {
    mood: EmotionStateId;
    moodLabel: string;
    note: string;
  }) => void;
  onSpeakJournalEncouragement: (text: string, mood: EmotionStateId) => void;
}

interface KoreanButtonHandle {
  button: xb.UIButton;
  textNode: xb.UIText;
  iconNode?: xb.UIIcon;
  setLabel: (next: string) => void;
  setIcon: (next: string) => void;
  setActive: (active: boolean) => void;
}

const CARD_BG = '#0b1629';
const CARD_BORDER = '#5b8cc4';
const PANEL_DARK_BG = '#07101f';
const BTN_ACTIVE_BG = '#2563eb';
const BTN_ACTIVE_BORDER = '#93c5fd';
const BTN_INACTIVE_BG = '#1a2c47';
const BTN_INACTIVE_BORDER = '#385278';
const BTN_WARM_BG = '#9a4f16';
const BTN_WARM_BORDER = '#fbbf24';
const BTN_VOICE_MODE_BG = '#0f6a64';
const BTN_VOICE_MODE_BORDER = '#5eead4';
const BTN_DIARY_BG = '#3730a3';
const BTN_DIARY_BORDER = '#a5b4fc';
const BTN_CRISIS_BG = '#88243a';
const BTN_CRISIS_BORDER = '#fda4af';
const BTN_QUICK_BG = '#162742';

/**
 * Helper that builds a semantic xb.UIButton using an internal xb.UIText child
 * (and optional xb.UIIcon) instead of UIButton's raw `label` prop so Korean
 * Unicode glyphs always render razor-sharp via XR Blocks' system-font canvas
 * without ever turning into tofu boxes (□□□).
 */
function createKoreanButton(opts: {
  text: string;
  icon?: string;
  fontSize?: number;
  bold?: boolean;
  backgroundColor?: string;
  borderColor?: string;
  paddingY?: number;
  paddingX?: number;
  width?: number | `${number}%` | 'auto';
  flexGrow?: number;
  height?: number;
  onClick: () => void;
}): KoreanButtonHandle {
  const iconSize = (opts.fontSize ?? 15) + 4;
  const iconNode = opts.icon
    ? new xb.UIIcon({
        icon: opts.icon,
        pointerEvents: 'none',
        style: {
          width: iconSize,
          height: iconSize,
          color: '#ffffff',
          flexShrink: 0,
        },
      })
    : undefined;

  const textNode = new xb.UIText({
    text: opts.text,
    pointerEvents: 'none',
    style: {
      fontSize: opts.fontSize ?? 15,
      fontWeight: opts.bold ? 'bold' : 'normal',
      color: '#ffffff',
      textAlign: 'center',
    },
  });

  const children: xb.UIElement[] = iconNode ? [iconNode, textNode] : [textNode];

  const button = new xb.UIButton({
    ariaLabel: opts.text,
    onClick: opts.onClick,
    children,
    style: {
      ...(opts.width !== undefined ? {width: opts.width} : {}),
      ...(opts.flexGrow !== undefined ? {flexGrow: opts.flexGrow} : {}),
      ...(opts.height !== undefined ? {height: opts.height} : {}),
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 8,
      paddingTop: opts.paddingY ?? 10,
      paddingBottom: opts.paddingY ?? 10,
      paddingLeft: opts.paddingX ?? 12,
      paddingRight: opts.paddingX ?? 12,
      borderRadius: 14,
      backgroundColor: opts.backgroundColor ?? BTN_INACTIVE_BG,
      borderWidth: 1.5,
      borderColor: opts.borderColor ?? BTN_INACTIVE_BORDER,
      ':hover': {
        backgroundColor: '#2c4a75',
        borderColor: '#bae6fd',
      },
      ':active': {
        backgroundColor: '#3b82f6',
      },
    },
  });

  return {
    button,
    textNode,
    iconNode,
    setLabel(next: string) {
      textNode.text = next;
      button.ariaLabel = next;
    },
    setIcon(next: string) {
      if (iconNode) iconNode.icon = next;
    },
    setActive(active: boolean) {
      button.style.backgroundColor = active ? BTN_ACTIVE_BG : BTN_INACTIVE_BG;
      button.style.borderColor = active
        ? BTN_ACTIVE_BORDER
        : BTN_INACTIVE_BORDER;
    },
  };
}

/**
 * High-contrast, crisp Korean spatial UI for Maeum Sanctuary XR:
 * - Left UICard: Mountain/Forest & Ocean theme switch, Breathing Rhythm trigger,
 *   Nature Soundscape volume/mute, AR/VR mode, Wishing Lantern & 109 Crisis toggle.
 * - Right UICard: Empathetic Korean Psychological Counseling Room with crisp
 *   scrollable transcript, quick emotional check-in chips, text input & voice mic.
 * - Lower-Center Toggleable UICard: 24/7 Korean Crisis Resources (109, 1388, 1577-0199).
 * - Bottom UIOverlay: Live lotus breathing cue, warm affirmation & XR Exit button.
 */
export class SanctuaryUI extends xb.Script {
  private callbacks: SanctuaryUICallbacks;

  // Left card controls
  private leftCard!: xb.UICard;
  private themeButtons = new Map<SanctuaryThemeId, KoreanButtonHandle>();
  private breathButtons = new Map<BreathingPresetId, KoreanButtonHandle>();
  private breathHintText!: xb.UIText;
  private breathStatsSummaryText!: xb.UIText;
  private breathChartCanvas!: HTMLCanvasElement;
  private breathChartCtx: CanvasRenderingContext2D | null = null;
  private breathChartTexture!: THREE.CanvasTexture;
  private breathChartImage!: xb.UIImage;
  private soundTitleText!: xb.UIText;
  private soundStatusText!: xb.UIText;
  private volumeSlider!: xb.UISlider;
  private muteBtn!: KoreanButtonHandle;
  private immersiveBtn!: KoreanButtonHandle;
  private lanternCountText!: xb.UIText;

  // Right counseling card controls
  private rightCard!: xb.UICard;
  private personaButtons = new Map<CounselingPersonaId, KoreanButtonHandle>();
  private voiceModeBtn!: KoreanButtonHandle;
  private emotionDot!: xb.UIPanel;
  private emotionTitleText!: xb.UIText;
  private emotionNoteText!: xb.UIText;
  private chatScroll!: xb.UIScrollView;
  private chatTranscriptText!: xb.UIText;
  private counselorStatusText!: xb.UIText;
  private quickPromptButtons: KoreanButtonHandle[] = [];
  private textInput!: xb.UITextInput;
  private sendBtn!: KoreanButtonHandle;
  private voiceBtn!: KoreanButtonHandle;
  private ttsBtn!: KoreanButtonHandle;

  // Post-meditation Mind Diary card
  private diaryCard!: xb.UICard;
  private diaryTransition!: xb.VisibilityTransition;
  private diaryVisible = false;
  private diaryMoodButtons = new Map<EmotionStateId, KoreanButtonHandle>();
  private selectedDiaryMood: EmotionStateId = 'calm';
  private diaryInput!: xb.UITextInput;
  private diarySaveBtn!: KoreanButtonHandle;
  private diarySpeakBtn!: KoreanButtonHandle;
  private diaryEncouragementText!: xb.UIText;
  private diaryHistoryScroll!: xb.UIScrollView;
  private diaryHistoryText!: xb.UIText;
  private diaryStatusText!: xb.UIText;
  private latestEncouragement: {text: string; mood: EmotionStateId} | null =
    null;

  // Crisis & warm connection card
  private crisisCard!: xb.UICard;
  private crisisTransition!: xb.VisibilityTransition;
  private crisisVisible = false;

  // Bottom HUD overlay
  private bottomOverlay!: xb.UIOverlay;
  private breathCueText!: xb.UIText;
  private affirmationText!: xb.UIText;

  private activeTheme: SanctuaryThemeId = 'forest';
  private activeBreathing: BreathingPresetId | null = null;
  private activePersona: CounselingPersonaId = 'general';
  private lanternsReleased = 0;
  private lastCueRendered = '';

  constructor(callbacks: SanctuaryUICallbacks) {
    super();
    this.callbacks = callbacks;
  }

  init(): void {
    this.name = 'SanctuaryUI';
    xb.ui.theme = 'grayGlass';

    this.buildLeftMeditationCard();
    this.buildRightCounselingCard();
    this.buildDiaryCard();
    this.buildCrisisSupportCard();
    this.buildBottomOverlay();

    this.syncThemeButtons();
    this.syncBreathingButtons();
    this.syncPersonaButtons();
    this.syncDiaryMoodButtons();
  }

  private createSectionHeader(
    icon: string,
    title: string,
    subtitle: string
  ): xb.UIPanel {
    return new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'column',
        gap: 8,
      },
      children: [
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          },
          children: [
            new xb.UIIcon({
              icon,
              style: {width: 34, height: 34, color: '#fde68a', flexShrink: 0},
            }),
            new xb.UIPanel({
              style: {
                flexGrow: 1,
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 3,
              },
              children: [
                new xb.UIText({
                  text: title,
                  style: {fontSize: 24, fontWeight: 'bold', color: '#ffffff'},
                }),
                new xb.UIText({
                  text: subtitle,
                  style: {fontSize: 14, color: '#cbd5e1'},
                }),
              ],
            }),
          ],
        }),
        new xb.UIPanel({
          pointerEvents: 'none',
          style: {
            width: '100%',
            height: 2,
            backgroundColor: 'rgba(147, 197, 253, 0.32)',
            borderRadius: 1,
          },
        }),
      ],
    });
  }

  private buildLeftMeditationCard(): void {
    // 1. Mountain-Forest & Ocean theme selector
    const themeOptions: {id: SanctuaryThemeId; label: string; icon: string}[] = [
      {id: 'forest', label: '산·숲 테마 (자연소리)', icon: 'forest'},
      {id: 'ocean', label: '바다 테마 (파도소리)', icon: 'waves'},
    ];
    const themeRow = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'row', gap: 10},
      children: themeOptions.map(({id, label, icon}) => {
        const handle = createKoreanButton({
          text: label,
          icon,
          fontSize: 15,
          bold: true,
          flexGrow: 1,
          paddingY: 12,
          onClick: () => {
            this.activeTheme = id;
            this.syncThemeButtons();
            this.callbacks.onSelectTheme(id);
          },
        });
        this.themeButtons.set(id, handle);
        return handle.button;
      }),
    });

    // 2. Breathing rhythm selector (clicking starts active lotus guided breathing)
    this.breathHintText = new xb.UIText({
      text: '리듬을 클릭하면 중앙 빛의 구(Orb)와 연꽃이 커지고 작아지며 호흡을 안내합니다.',
      style: {fontSize: 14, lineHeight: 1.35, color: '#bae6fd'},
    });

    const breathOptions: {id: BreathingPresetId; label: string}[] = [
      {id: '478', label: '4-7-8 진정'},
      {id: 'box', label: '4-4-4 안정'},
      {id: 'gentle', label: '편안 이완'},
    ];
    const breathRow = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'row', gap: 8},
      children: breathOptions.map(({id, label}) => {
        const handle = createKoreanButton({
          text: label,
          fontSize: 15,
          bold: true,
          flexGrow: 1,
          paddingY: 11,
          onClick: () => {
            this.activeBreathing = id;
            this.syncBreathingButtons();
            this.callbacks.onSelectBreathing(id);
          },
        });
        this.breathButtons.set(id, handle);
        return handle.button;
      }),
    });

    // 3. Nature soundscape volume & toggles
    this.soundTitleText = new xb.UIText({
      text: '산·숲 자연소리 (새소리·계곡·산바람)',
      style: {fontSize: 15, fontWeight: 'bold', color: '#f8fafc'},
    });
    this.soundStatusText = new xb.UIText({
      text: '70%',
      style: {fontSize: 16, fontWeight: 'bold', color: '#fde68a'},
    });

    this.volumeSlider = new xb.UISlider({
      ariaLabel: '자연 치유 사운드 볼륨',
      min: 0,
      max: 100,
      step: 5,
      value: 70,
      style: {width: '100%', height: 38},
      onInput: (val) => {
        this.soundStatusText.text = `${Math.round(val)}%`;
        this.callbacks.onVolumeChange(val / 100);
      },
    });

    this.muteBtn = createKoreanButton({
      text: '자연소리 켜짐',
      icon: 'volume_up',
      fontSize: 15,
      flexGrow: 1,
      onClick: () => {
        const muted = this.callbacks.onToggleMute();
        this.muteBtn.setLabel(muted ? '소리 꺼짐' : '자연소리 켜짐');
        this.muteBtn.setIcon(muted ? 'volume_off' : 'volume_up');
      },
    });

    this.immersiveBtn = createKoreanButton({
      text: 'AR 현실 혼합',
      icon: 'view_in_ar',
      fontSize: 15,
      flexGrow: 1,
      onClick: () => {
        const immersive = this.callbacks.onToggleImmersive();
        this.immersiveBtn.setLabel(immersive ? 'AR 현실 혼합' : 'VR 치유 공간');
      },
    });

    // 2.5 Daily Breathing Completion 7-Day Tracking Graph
    this.breathStatsSummaryText = new xb.UIText({
      text: '오늘 0회 · 7일 총 0회',
      pointerEvents: 'none',
      style: {fontSize: 13, fontWeight: 'bold', color: '#7dd3fc'},
    });

    this.breathChartCanvas = document.createElement('canvas');
    this.breathChartCanvas.width = 760;
    this.breathChartCanvas.height = 210;
    this.breathChartCtx = this.breathChartCanvas.getContext('2d');
    this.breathChartTexture = new THREE.CanvasTexture(this.breathChartCanvas);
    this.breathChartTexture.colorSpace = THREE.SRGBColorSpace;
    this.breathChartTexture.minFilter = THREE.LinearFilter;
    this.breathChartTexture.magFilter = THREE.LinearFilter;

    this.breathChartImage = new xb.UIImage({
      src: this.breathChartTexture,
      ariaLabel: '최근 7일 일일 호흡 명상 완료 횟수 그래프',
      pointerEvents: 'none',
      style: {
        width: '100%',
        height: 108,
        objectFit: 'fill',
        borderRadius: 12,
      },
    });

    const breathChartPanel = new xb.UIPanel({
      pointerEvents: 'none',
      style: {
        width: '100%',
        flexDirection: 'column',
        gap: 6,
        padding: 10,
        borderRadius: 16,
        backgroundColor: PANEL_DARK_BG,
        borderWidth: 1.5,
        borderColor: 'rgba(125, 211, 252, 0.34)',
      },
      children: [
        new xb.UIPanel({
          pointerEvents: 'none',
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          children: [
            new xb.UIText({
              text: '일일 호흡 명상 기록 (최근 7일)',
              pointerEvents: 'none',
              style: {fontSize: 14, fontWeight: 'bold', color: '#fde68a'},
            }),
            this.breathStatsSummaryText,
          ],
        }),
        this.breathChartImage,
      ],
    });

    // 4. Wishing lantern worry-release, Mind Diary & 109 crisis connection
    this.lanternCountText = new xb.UIText({
      text: '연꽃을 누르거나 아래 버튼으로 마음의 짐을 소원등에 띄워 보내세요.',
      style: {fontSize: 13, lineHeight: 1.32, color: '#e2e8f0'},
    });

    const lanternBtn = createKoreanButton({
      text: '소원등 띄워 마음 비우기',
      icon: 'local_fire_department',
      fontSize: 15,
      bold: true,
      width: '100%',
      paddingY: 9,
      backgroundColor: BTN_WARM_BG,
      borderColor: BTN_WARM_BORDER,
      onClick: () => this.callbacks.onReleaseLantern(),
    });

    const diaryBtn = createKoreanButton({
      text: '명상 후 마음 일기 쓰기',
      icon: 'edit_note',
      fontSize: 15,
      bold: true,
      width: '100%',
      paddingY: 9,
      backgroundColor: BTN_DIARY_BG,
      borderColor: BTN_DIARY_BORDER,
      onClick: () => this.toggleDiaryCard(),
    });

    const crisisBtn = createKoreanButton({
      text: '24시간 따뜻한 전문 연결 (109)',
      icon: 'favorite',
      fontSize: 14,
      bold: true,
      width: '100%',
      paddingY: 9,
      backgroundColor: BTN_CRISIS_BG,
      borderColor: BTN_CRISIS_BORDER,
      onClick: () => this.toggleCrisisCard(),
    });

    this.leftCard = new xb.UICard({
      size: {width: 0.7, height: 'auto'},
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 9,
        padding: 18,
        backgroundColor: CARD_BG,
        borderWidth: 2,
        borderColor: CARD_BORDER,
        borderRadius: 24,
      },
      children: [
        this.createSectionHeader(
          'spa',
          '치유 공간 · 호흡 명상',
          '산·숲과 바다 자연소리 속에서 빛의 구와 함께 숨 쉬어보세요'
        ),
        new xb.UIText({
          text: '공간 분위기 · 테마',
          style: {fontSize: 15, fontWeight: 'bold', color: '#fde68a'},
        }),
        themeRow,
        new xb.UIText({
          text: '호흡 명상 리듬 (클릭 시 빛의 구 호흡 시작)',
          style: {fontSize: 15, fontWeight: 'bold', color: '#fde68a'},
        }),
        breathRow,
        this.breathHintText,
        breathChartPanel,
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          children: [this.soundTitleText, this.soundStatusText],
        }),
        this.volumeSlider,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 10},
          children: [this.muteBtn.button, this.immersiveBtn.button],
        }),
        this.lanternCountText,
        lanternBtn.button,
        diaryBtn.button,
        crisisBtn.button,
      ],
    });

    this.leftCard.name = 'MeditationControlCard';
    this.leftCard.position.set(-0.82, 1.56, -1.18);
    this.leftCard.rotation.y = 0.34;
    this.add(this.leftCard);
  }

  private buildRightCounselingCard(): void {
    // 1. Audience persona tabs
    const personas: CounselingPersonaId[] = ['general', 'business', 'youth'];
    const personaRow = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'row', gap: 8},
      children: personas.map((id) => {
        const handle = createKoreanButton({
          text: PERSONA_LABELS[id],
          fontSize: 15,
          bold: true,
          flexGrow: 1,
          paddingY: 10,
          onClick: () => {
            this.activePersona = id;
            this.syncPersonaButtons();
            this.refreshQuickPromptButtons();
            this.callbacks.onSelectPersona(id);
          },
        });
        this.personaButtons.set(id, handle);
        return handle.button;
      }),
    });

    // 1.5 Primary AI Voice Psychological Counseling Mode toggle button
    this.voiceModeBtn = createKoreanButton({
      text: 'AI 음성 심리 상담 시작',
      icon: 'graphic_eq',
      fontSize: 16,
      bold: true,
      width: '100%',
      paddingY: 12,
      backgroundColor: BTN_VOICE_MODE_BG,
      borderColor: BTN_VOICE_MODE_BORDER,
      onClick: () => this.callbacks.onToggleVoiceCounselingMode(),
    });

    // 1.6 Subtle live emotion-resonance strip (reflects music & visual adaptation)
    const initialMood = EMOTION_ATMOSPHERES.calm;
    this.emotionDot = new xb.UIPanel({
      pointerEvents: 'none',
      style: {
        width: 11,
        height: 11,
        borderRadius: 6,
        backgroundColor: initialMood.badgeColor,
        flexShrink: 0,
      },
    });
    this.emotionTitleText = new xb.UIText({
      text: `감정 공명 · ${initialMood.label}`,
      pointerEvents: 'none',
      style: {
        fontSize: 14,
        fontWeight: 'bold',
        color: initialMood.badgeColor,
      },
    });
    this.emotionNoteText = new xb.UIText({
      text: '대화 중 감정을 분석해 배경 음악과 빛이 은은하게 변화합니다',
      pointerEvents: 'none',
      style: {
        fontSize: 13,
        color: '#cbd5e1',
      },
    });
    const emotionPanel = new xb.UIPanel({
      pointerEvents: 'none',
      style: {
        width: '100%',
        flexDirection: 'column',
        gap: 3,
        padding: 10,
        borderRadius: 12,
        backgroundColor: '#10203a',
        borderWidth: 1,
        borderColor: 'rgba(147, 197, 253, 0.28)',
      },
      children: [
        new xb.UIPanel({
          pointerEvents: 'none',
          style: {
            width: '100%',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
          },
          children: [this.emotionDot, this.emotionTitleText],
        }),
        this.emotionNoteText,
      ],
    });

    // 2. Scrollable conversation transcript (pre-filled so it's immediately visible!)
    this.chatTranscriptText = new xb.UIText({
      text: `상담 동반자: ${INITIAL_WELCOME_MESSAGES.general}`,
      pointerEvents: 'none',
      style: {
        width: '100%',
        fontSize: 15,
        lineHeight: 1.48,
        whiteSpace: 'pre-line',
        color: '#ffffff',
      },
    });

    this.chatScroll = new xb.UIScrollView({
      ariaLabel: '심리 상담 대화 기록',
      style: {
        width: '100%',
        flexGrow: 1,
        flexBasis: 0,
        minHeight: 148,
        padding: 14,
        borderRadius: 16,
        backgroundColor: PANEL_DARK_BG,
        borderWidth: 1.5,
        borderColor: 'rgba(147, 197, 253, 0.32)',
      },
      children: [this.chatTranscriptText],
    });

    // 3. One-tap Korean quick emotion check-in buttons
    const initialPrompts = QUICK_EMOTION_PROMPTS[this.activePersona];
    this.quickPromptButtons = initialPrompts.map((promptText) => {
      const handle = createKoreanButton({
        text: promptText,
        fontSize: 14,
        width: '100%',
        paddingY: 8,
        backgroundColor: BTN_QUICK_BG,
        borderColor: BTN_INACTIVE_BORDER,
        onClick: () => {
          const msg = handle.textNode.text;
          if (msg) this.callbacks.onSendMessage(msg);
        },
      });
      return handle;
    });

    const quickPromptsPanel = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'column', gap: 6},
      children: this.quickPromptButtons.map((h) => h.button),
    });

    // 4. Spatial text input + send + voice mic + TTS toggle
    this.textInput = new xb.UITextInput({
      ariaLabel: '마음 이야기 입력',
      placeholder: '여기를 눌러 마음을 적어보세요...',
      maxLength: 300,
      style: {
        flexGrow: 1,
        height: 44,
        fontSize: 15,
        borderRadius: 14,
        backgroundColor: PANEL_DARK_BG,
        borderWidth: 1.5,
        borderColor: '#5b8cc4',
        color: '#ffffff',
      },
      onSubmit: (val) => {
        const trimmed = val.trim();
        if (!trimmed) return;
        this.textInput.value = '';
        this.callbacks.onSendMessage(trimmed);
      },
    });

    this.sendBtn = createKoreanButton({
      text: '전달',
      icon: 'send',
      fontSize: 15,
      bold: true,
      height: 44,
      paddingX: 16,
      backgroundColor: BTN_ACTIVE_BG,
      borderColor: BTN_ACTIVE_BORDER,
      onClick: () => {
        const trimmed = this.textInput.value.trim();
        if (!trimmed) return;
        this.textInput.value = '';
        this.callbacks.onSendMessage(trimmed);
      },
    });

    const inputRow = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'row', gap: 8, alignItems: 'center'},
      children: [this.textInput, this.sendBtn.button],
    });

    this.voiceBtn = createKoreanButton({
      text: '음성으로 말하기',
      icon: 'mic',
      fontSize: 14,
      bold: true,
      flexGrow: 1,
      paddingY: 10,
      backgroundColor: BTN_WARM_BG,
      borderColor: BTN_WARM_BORDER,
      onClick: () => this.callbacks.onToggleVoiceInput(),
    });

    this.ttsBtn = createKoreanButton({
      text: '음성 답변 켜짐',
      icon: 'record_voice_over',
      fontSize: 14,
      flexGrow: 1,
      paddingY: 10,
      onClick: () => {
        const enabled = this.callbacks.onToggleTts();
        this.setTtsLabel(enabled);
      },
    });

    const voiceRow = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'row', gap: 10},
      children: [this.voiceBtn.button, this.ttsBtn.button],
    });

    this.counselorStatusText = new xb.UIText({
      text: '편안하게 말씀해 주세요. 모든 이야기는 따뜻하게 경청합니다.',
      style: {fontSize: 13, textAlign: 'center', color: '#cbd5e1'},
    });

    this.rightCard = new xb.UICard({
      size: {width: 0.76, height: 0.92},
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 9,
        padding: 20,
        backgroundColor: CARD_BG,
        borderWidth: 2,
        borderColor: CARD_BORDER,
        borderRadius: 24,
      },
      children: [
        this.createSectionHeader(
          'psychology_alt',
          '마음 심리 상담실',
          '음성 또는 글로 나누면 감정에 맞춰 음악과 빛이 변화합니다'
        ),
        personaRow,
        this.voiceModeBtn.button,
        emotionPanel,
        this.chatScroll,
        quickPromptsPanel,
        inputRow,
        voiceRow,
        this.counselorStatusText,
      ],
    });

    this.rightCard.name = 'CounselingRoomCard';
    this.rightCard.position.set(0.84, 1.54, -1.18);
    this.rightCard.rotation.y = -0.34;
    this.add(this.rightCard);
  }

  private buildDiaryCard(): void {
    const firstRowOptions = JOURNAL_MOOD_OPTIONS.slice(0, 3);
    const secondRowOptions = JOURNAL_MOOD_OPTIONS.slice(3, 6);

    const makeMoodRow = (
      items: {id: EmotionStateId; label: string; shortLabel: string}[]
    ) =>
      new xb.UIPanel({
        style: {width: '100%', flexDirection: 'row', gap: 8},
        children: items.map((opt) => {
          const handle = createKoreanButton({
            text: opt.shortLabel,
            fontSize: 14,
            bold: true,
            flexGrow: 1,
            paddingY: 9,
            onClick: () => {
              this.selectedDiaryMood = opt.id;
              this.syncDiaryMoodButtons();
            },
          });
          this.diaryMoodButtons.set(opt.id, handle);
          return handle.button;
        }),
      });

    this.diaryInput = new xb.UITextInput({
      ariaLabel: '명상 후 마음 일기 입력',
      placeholder: '명상 후 지금 드는 마음을 한두 줄로 짧게 남겨보세요...',
      maxLength: 240,
      style: {
        width: '100%',
        height: 46,
        fontSize: 15,
        borderRadius: 14,
        backgroundColor: PANEL_DARK_BG,
        borderWidth: 1.5,
        borderColor: '#818cf8',
        color: '#ffffff',
      },
      onSubmit: () => this.submitDiaryEntry(),
    });

    this.diarySaveBtn = createKoreanButton({
      text: '오늘의 감정 저장 · AI 응원 받기',
      icon: 'auto_awesome',
      fontSize: 15,
      bold: true,
      width: '100%',
      paddingY: 11,
      backgroundColor: BTN_DIARY_BG,
      borderColor: BTN_DIARY_BORDER,
      onClick: () => this.submitDiaryEntry(),
    });

    this.diaryEncouragementText = new xb.UIText({
      text: '감정을 선택하고 저장하면, 당신의 오늘을 보듬는 AI의 따뜻한 응원 메시지가 이곳에 도착합니다.',
      pointerEvents: 'none',
      style: {
        width: '100%',
        fontSize: 15,
        lineHeight: 1.45,
        whiteSpace: 'pre-line',
        color: '#fef3c7',
      },
    });

    this.diarySpeakBtn = createKoreanButton({
      text: '따뜻한 목소리로 듣기',
      icon: 'volume_up',
      fontSize: 13,
      bold: true,
      paddingY: 7,
      paddingX: 14,
      backgroundColor: BTN_WARM_BG,
      borderColor: BTN_WARM_BORDER,
      onClick: () => {
        if (!this.latestEncouragement) return;
        this.callbacks.onSpeakJournalEncouragement(
          this.latestEncouragement.text,
          this.latestEncouragement.mood
        );
      },
    });
    this.diarySpeakBtn.button.disabled = true;

    const encouragementPanel = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'column',
        gap: 8,
        padding: 13,
        borderRadius: 16,
        backgroundColor: '#1a1f36',
        borderWidth: 1.5,
        borderColor: 'rgba(253, 230, 138, 0.48)',
      },
      children: [
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          children: [
            new xb.UIText({
              text: 'AI의 따뜻한 응원 메시지',
              pointerEvents: 'none',
              style: {fontSize: 14, fontWeight: 'bold', color: '#fde68a'},
            }),
            this.diarySpeakBtn.button,
          ],
        }),
        this.diaryEncouragementText,
      ],
    });

    this.diaryHistoryText = new xb.UIText({
      text: '아직 저장된 마음 일기가 없습니다.\n오늘 명상 후 느낀 작은 감정을 첫 기록으로 남겨보세요.',
      pointerEvents: 'none',
      style: {
        width: '100%',
        fontSize: 14,
        lineHeight: 1.48,
        whiteSpace: 'pre-line',
        color: '#e2e8f0',
      },
    });

    this.diaryHistoryScroll = new xb.UIScrollView({
      ariaLabel: '저장된 마음 일기 목록',
      style: {
        width: '100%',
        flexGrow: 1,
        flexBasis: 0,
        minHeight: 130,
        padding: 13,
        borderRadius: 16,
        backgroundColor: PANEL_DARK_BG,
        borderWidth: 1.5,
        borderColor: 'rgba(165, 180, 252, 0.34)',
      },
      children: [this.diaryHistoryText],
    });

    this.diaryStatusText = new xb.UIText({
      text: '기록은 이 기기에만 안전하게 보관됩니다.',
      style: {fontSize: 13, textAlign: 'center', color: '#cbd5e1'},
    });

    const closeBtn = createKoreanButton({
      text: '닫기 (명상 화면으로 돌아가기)',
      icon: 'close',
      fontSize: 14,
      bold: true,
      width: '100%',
      paddingY: 9,
      onClick: () => this.hideDiaryCard(),
    });

    this.diaryCard = new xb.UICard({
      size: {width: 0.78, height: 0.9},
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 9,
        padding: 20,
        backgroundColor: '#0e1630',
        borderWidth: 2,
        borderColor: '#a5b4fc',
        borderRadius: 24,
      },
      children: [
        this.createSectionHeader(
          'edit_note',
          '명상 후 마음 일기',
          '오늘 느낀 감정을 짧게 저장하면 AI가 따뜻한 응원을 전해드려요'
        ),
        new xb.UIText({
          text: '오늘 명상 후 지금 내 마음은 어떤가요?',
          style: {fontSize: 15, fontWeight: 'bold', color: '#e0e7ff'},
        }),
        makeMoodRow(firstRowOptions),
        makeMoodRow(secondRowOptions),
        this.diaryInput,
        this.diarySaveBtn.button,
        encouragementPanel,
        new xb.UIText({
          text: '나의 마음 기록',
          style: {fontSize: 14, fontWeight: 'bold', color: '#c7d2fe'},
        }),
        this.diaryHistoryScroll,
        this.diaryStatusText,
        closeBtn.button,
      ],
    });

    this.diaryCard.name = 'MindDiaryCard';
    this.diaryCard.position.set(0, 1.48, -1.0);
    this.diaryCard.visible = false;

    this.diaryTransition = new xb.VisibilityTransition({duration: 0.28});
    this.diaryCard.add(this.diaryTransition);
    this.add(this.diaryCard);
  }

  private submitDiaryEntry(): void {
    const moodOption =
      JOURNAL_MOOD_OPTIONS.find((m) => m.id === this.selectedDiaryMood) ??
      JOURNAL_MOOD_OPTIONS[0];
    const note = this.diaryInput.value.trim();
    this.diaryInput.value = '';
    this.callbacks.onSaveJournalEntry({
      mood: moodOption.id,
      moodLabel: moodOption.label,
      note,
    });
  }

  private buildCrisisSupportCard(): void {
    const resourcePanels = CRISIS_RESOURCES.map(
      (res) =>
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: 12,
            borderRadius: 14,
            backgroundColor: '#1b162a',
            borderWidth: 1,
            borderColor: 'rgba(253, 164, 175, 0.35)',
          },
          children: [
            new xb.UIPanel({
              style: {
                flexGrow: 1,
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 2,
              },
              children: [
                new xb.UIText({
                  text: res.name,
                  style: {fontSize: 17, fontWeight: 'bold', color: '#ffffff'},
                }),
                new xb.UIText({
                  text: res.detail,
                  style: {fontSize: 13, color: '#e2e8f0'},
                }),
              ],
            }),
            new xb.UIText({
              text: res.phone,
              style: {fontSize: 22, fontWeight: 'bold', color: '#fde68a'},
            }),
          ],
        })
    );

    const closeBtn = createKoreanButton({
      text: '닫기 (명상 화면으로 돌아가기)',
      icon: 'close',
      fontSize: 15,
      bold: true,
      width: '100%',
      paddingY: 11,
      onClick: () => this.hideCrisisCard(),
    });

    this.crisisCard = new xb.UICard({
      size: {width: 0.7, height: 'auto'},
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 10,
        padding: 22,
        backgroundColor: '#1f1224',
        borderWidth: 2,
        borderColor: '#fda4af',
        borderRadius: 24,
      },
      children: [
        this.createSectionHeader(
          'volunteer_activism',
          '당신은 혼자가 아닙니다',
          '지금 너무 버겁다면 24시간 무료 전문 상담원과 바로 연결해 보세요'
        ),
        ...resourcePanels,
        closeBtn.button,
      ],
    });

    this.crisisCard.name = 'CrisisSupportCard';
    this.crisisCard.position.set(0, 0.96, -1.04);
    this.crisisCard.rotation.x = -0.18;
    this.crisisCard.visible = false;

    this.crisisTransition = new xb.VisibilityTransition({duration: 0.3});
    this.crisisCard.add(this.crisisTransition);
    this.add(this.crisisCard);
  }

  private buildBottomOverlay(): void {
    this.breathCueText = new xb.UIText({
      text: '호흡 명상 리듬을 선택하면 중앙 연꽃이 호흡을 함께 안내합니다',
      pointerEvents: 'none',
      style: {
        fontSize: 20,
        fontWeight: 'bold',
        textAlign: 'center',
        color: '#fde68a',
      },
    });

    this.affirmationText = new xb.UIText({
      text: WARM_AFFIRMATIONS[0],
      pointerEvents: 'none',
      style: {
        fontSize: 16,
        textAlign: 'center',
        color: '#f8fafc',
      },
    });

    this.bottomOverlay = new xb.UIOverlay({
      style: {
        width: 720,
        position: 'absolute',
        left: '50%',
        bottom: 22,
        transform: {translateX: '-50%'},
        flexDirection: 'column',
        gap: 6,
        padding: 14,
        borderRadius: 20,
        backgroundColor: 'rgba(11, 22, 41, 0.92)',
        borderWidth: 1.5,
        borderColor: 'rgba(147, 197, 253, 0.45)',
      },
      children: [
        new xb.UIExitButton(),
        this.breathCueText,
        this.affirmationText,
      ],
    });
    this.bottomOverlay.name = 'SanctuaryBottomOverlay';
    this.add(this.bottomOverlay);
  }

  private syncThemeButtons(): void {
    for (const [id, handle] of this.themeButtons.entries()) {
      handle.setActive(id === this.activeTheme);
    }
    if (this.soundTitleText) {
      this.soundTitleText.text =
        this.activeTheme === 'forest'
          ? '산·숲 자연소리 (새소리·계곡·산바람)'
          : '바다 파도소리 (시원한 파도·바닷바람)';
    }
  }

  private syncBreathingButtons(): void {
    for (const [id, handle] of this.breathButtons.entries()) {
      handle.setActive(id === this.activeBreathing);
    }
    if (this.breathHintText) {
      if (this.activeBreathing) {
        const p = BREATHING_PATTERNS[this.activeBreathing];
        this.breathHintText.text = `진행 중: ${p.label} — 중앙 빛의 구(Orb)가 커지고 작아지는 리듬에 맞춰 숨 쉬어보세요.`;
      } else {
        this.breathHintText.text =
          '리듬을 클릭하면 중앙 빛의 구(Orb)와 연꽃이 커지고 작아지며 호흡을 안내합니다.';
      }
    }
  }

  private syncPersonaButtons(): void {
    for (const [id, handle] of this.personaButtons.entries()) {
      handle.setActive(id === this.activePersona);
    }
  }

  private refreshQuickPromptButtons(): void {
    const prompts = QUICK_EMOTION_PROMPTS[this.activePersona];
    this.quickPromptButtons.forEach((handle, idx) => {
      if (prompts[idx]) handle.setLabel(prompts[idx]);
    });
  }

  setActiveBreathing(preset: BreathingPresetId): void {
    this.activeBreathing = preset;
    this.syncBreathingButtons();
  }

  updateBreathingCue(state: BreathingPhaseState): void {
    let nextText: string;
    if (!state.isGuidedActive || !this.activeBreathing) {
      nextText = '호흡 명상 리듬을 선택하면 중앙 연꽃이 호흡을 함께 안내합니다';
    } else {
      const pattern = BREATHING_PATTERNS[this.activeBreathing];
      nextText = `연꽃 호흡 (${pattern.label}) · ${state.label} (${state.remainingSeconds}초)`;
    }

    if (nextText !== this.lastCueRendered) {
      this.lastCueRendered = nextText;
      this.breathCueText.text = nextText;
    }
  }

  setAffirmation(text: string): void {
    this.affirmationText.text = text;
  }

  incrementLanternCount(): void {
    this.lanternsReleased += 1;
    this.lanternCountText.text = `지금까지 ${this.lanternsReleased}개의 소원등을 하늘로 띄워 보냈습니다. 마음이 조금은 가벼워지길 바랍니다.`;
  }

  renderMessages(messages: ChatMessage[]): void {
    const formatted = messages
      .map((m) =>
        m.role === 'user' ? `나: ${m.text}` : `상담 동반자: ${m.text}`
      )
      .join('\n\n');
    this.chatTranscriptText.text = formatted;
    window.setTimeout(() => {
      const maxTop = this.chatScroll.maxScrollTop;
      this.chatScroll.scrollTo(maxTop > 0 ? maxTop : 0);
    }, 80);
  }

  setCounselorBusy(busy: boolean, statusText?: string): void {
    this.sendBtn.button.disabled = busy;
    this.quickPromptButtons.forEach((h) => (h.button.disabled = busy));
    if (statusText) {
      this.counselorStatusText.text = statusText;
    }
  }

  setTtsLabel(enabled: boolean): void {
    this.ttsBtn.setLabel(enabled ? '음성 답변 켜짐' : '음성 답변 꺼짐');
  }

  setVoiceCounselingMode(
    active: boolean,
    phase: VoiceSessionPhase,
    statusText?: string
  ): void {
    if (active) {
      const phaseLabels: Record<VoiceSessionPhase, string> = {
        idle: 'AI 음성 심리 상담 종료',
        listening: '음성 상담 중 · 듣는 중 (종료)',
        thinking: '음성 상담 중 · 감정 분석 중 (종료)',
        speaking: '음성 상담 중 · 답변 듣는 중 (종료)',
      };
      this.voiceModeBtn.setLabel(phaseLabels[phase]);
      this.voiceModeBtn.setIcon('stop');
      this.voiceModeBtn.button.style.backgroundColor = BTN_CRISIS_BG;
      this.voiceModeBtn.button.style.borderColor = BTN_CRISIS_BORDER;
    } else {
      this.voiceModeBtn.setLabel('AI 음성 심리 상담 시작');
      this.voiceModeBtn.setIcon('graphic_eq');
      this.voiceModeBtn.button.style.backgroundColor = BTN_VOICE_MODE_BG;
      this.voiceModeBtn.button.style.borderColor = BTN_VOICE_MODE_BORDER;
    }
    if (statusText) {
      this.counselorStatusText.text = statusText;
    }
  }

  setEmotionAtmosphere(emotion: EmotionStateId, summary?: string): void {
    const mood = EMOTION_ATMOSPHERES[emotion];
    this.emotionDot.style.backgroundColor = mood.badgeColor;
    this.emotionTitleText.style.color = mood.badgeColor;
    this.emotionTitleText.text = summary
      ? `감정 공명 · ${mood.label} (${summary})`
      : `감정 공명 · ${mood.label}`;
    this.emotionNoteText.text = mood.atmosphereNote;
  }

  setVoiceListening(listening: boolean, statusText?: string): void {
    this.voiceBtn.setLabel(listening ? '듣고 있어요 (중지)' : '음성으로 말하기');
    this.voiceBtn.setIcon(listening ? 'stop' : 'mic');
    this.voiceBtn.button.style.backgroundColor = listening
      ? BTN_CRISIS_BG
      : BTN_WARM_BG;
    this.voiceBtn.button.style.borderColor = listening
      ? BTN_CRISIS_BORDER
      : BTN_WARM_BORDER;
    if (statusText) {
      this.counselorStatusText.text = statusText;
    }
  }

  setCounselorStatus(text: string): void {
    this.counselorStatusText.text = text;
  }

  private syncDiaryMoodButtons(): void {
    for (const [id, handle] of this.diaryMoodButtons.entries()) {
      const selected = id === this.selectedDiaryMood;
      const mood = EMOTION_ATMOSPHERES[id];
      handle.button.style.backgroundColor = selected
        ? BTN_DIARY_BG
        : BTN_INACTIVE_BG;
      handle.button.style.borderColor = selected
        ? mood.badgeColor
        : BTN_INACTIVE_BORDER;
    }
  }

  setDiaryBusy(busy: boolean, statusText?: string): void {
    this.diarySaveBtn.button.disabled = busy;
    this.diarySaveBtn.setLabel(
      busy ? 'AI가 따뜻한 응원을 적고 있어요...' : '오늘의 감정 저장 · AI 응원 받기'
    );
    if (statusText) this.diaryStatusText.text = statusText;
  }

  setDiaryStatus(text: string): void {
    this.diaryStatusText.text = text;
  }

  showDiaryEncouragement(entry: JournalEntry): void {
    this.latestEncouragement = {text: entry.encouragement, mood: entry.mood};
    this.diaryEncouragementText.text = entry.encouragement;
    this.diarySpeakBtn.button.disabled = false;
  }

  renderJournalEntries(entries: JournalEntry[]): void {
    if (entries.length === 0) {
      this.diaryHistoryText.text =
        '아직 저장된 마음 일기가 없습니다.\n오늘 명상 후 느낀 작은 감정을 첫 기록으로 남겨보세요.';
      return;
    }

    const latest = entries[0];
    this.showDiaryEncouragement(latest);

    const formatted = entries
      .map((entry) => {
        const dt = new Date(entry.createdAt);
        const dateStr = Number.isNaN(dt.getTime())
          ? ''
          : `${dt.getMonth() + 1}/${dt.getDate()} ${String(
              dt.getHours()
            ).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        const noteLine = entry.note
          ? `기록: ${entry.note}`
          : '기록: 오늘의 감정을 조용히 남겼습니다.';
        return `[${dateStr} · ${entry.moodLabel}]\n${noteLine}\nAI 응원: ${entry.encouragement}`;
      })
      .join('\n\n────────────────\n\n');

    this.diaryHistoryText.text = formatted;
    window.setTimeout(() => {
      this.diaryHistoryScroll.scrollTo(0);
    }, 60);
  }

  openDiaryCard(): void {
    if (this.crisisVisible) this.hideCrisisCard();
    if (this.diaryVisible) return;
    this.diaryVisible = true;
    this.diaryCard.visible = true;
    this.diaryTransition.show();
  }

  hideDiaryCard(): void {
    if (!this.diaryVisible) return;
    this.diaryVisible = false;
    this.diaryTransition.hide();
  }

  toggleDiaryCard(): void {
    if (this.diaryVisible) this.hideDiaryCard();
    else this.openDiaryCard();
  }

  showCrisisCard(): void {
    if (this.diaryVisible) this.hideDiaryCard();
    if (this.crisisVisible) return;
    this.crisisVisible = true;
    this.crisisCard.visible = true;
    this.crisisTransition.show();
  }

  hideCrisisCard(): void {
    if (!this.crisisVisible) return;
    this.crisisVisible = false;
    this.crisisTransition.hide();
  }

  toggleCrisisCard(): void {
    if (this.crisisVisible) this.hideCrisisCard();
    else this.showCrisisCard();
  }

  updateBreathingChart(
    series: DailyBreathingPoint[],
    summary: BreathingStatsSummary
  ): void {
    const streakLabel =
      summary.streakDays >= 2 ? ` · ${summary.streakDays}일 연속` : '';
    this.breathStatsSummaryText.text = `오늘 ${summary.todayCount}회${streakLabel} · 총 ${summary.weekTotal}회`;

    const ctx = this.breathChartCtx;
    const canvas = this.breathChartCanvas;
    if (!ctx || !canvas) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle dark panel canvas backdrop
    ctx.fillStyle = '#07101f';
    ctx.fillRect(0, 0, w, h);

    const padLeft = 30;
    const padRight = 30;
    const padTop = 40;
    const padBottom = 46;
    const plotW = w - padLeft - padRight;
    const plotH = h - padTop - padBottom;
    const baseY = padTop + plotH;

    const maxCount = Math.max(4, ...series.map((p) => p.count));

    // Soft horizontal reference gridlines (3 levels)
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    for (let i = 1; i <= 2; i++) {
      const y = padTop + (plotH * i) / 3;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(w - padRight, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
    ctx.beginPath();
    ctx.moveTo(padLeft, baseY);
    ctx.lineTo(w - padRight, baseY);
    ctx.stroke();
    ctx.restore();

    const count = Math.max(1, series.length);
    const slotW = plotW / count;
    const barW = Math.min(48, slotW * 0.48);

    // Precompute bar top points for the gentle trend curve overlay
    const topPoints: {x: number; y: number}[] = series.map((pt, idx) => {
      const cx = padLeft + slotW * idx + slotW * 0.5;
      const ratio = pt.count / maxCount;
      const barH = pt.count > 0 ? Math.max(16, ratio * plotH) : 0;
      return {x: cx, y: baseY - barH};
    });

    // Subtle glowing area curve connecting daily peaks
    if (topPoints.length >= 2 && summary.weekTotal > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(topPoints[0].x, baseY);
      ctx.lineTo(topPoints[0].x, topPoints[0].y);
      for (let i = 0; i < topPoints.length - 1; i++) {
        const curr = topPoints[i];
        const next = topPoints[i + 1];
        const midX = (curr.x + next.x) * 0.5;
        ctx.bezierCurveTo(midX, curr.y, midX, next.y, next.x, next.y);
      }
      ctx.lineTo(topPoints[topPoints.length - 1].x, baseY);
      ctx.closePath();
      const areaGrad = ctx.createLinearGradient(0, padTop, 0, baseY);
      areaGrad.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
      areaGrad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
      ctx.fillStyle = areaGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(topPoints[0].x, topPoints[0].y);
      for (let i = 0; i < topPoints.length - 1; i++) {
        const curr = topPoints[i];
        const next = topPoints[i + 1];
        const midX = (curr.x + next.x) * 0.5;
        ctx.bezierCurveTo(midX, curr.y, midX, next.y, next.x, next.y);
      }
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.42)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    // Draw rounded bars, value labels, and Korean day labels
    series.forEach((pt, idx) => {
      const cx = padLeft + slotW * idx + slotW * 0.5;
      const ratio = pt.count / maxCount;
      const barH = pt.count > 0 ? Math.max(16, ratio * plotH) : 7;
      const x = cx - barW * 0.5;
      const y = baseY - barH;
      const radius = Math.min(10, barH * 0.5, barW * 0.4);

      ctx.save();
      if (pt.isToday && pt.count > 0) {
        ctx.shadowColor = 'rgba(253, 230, 138, 0.45)';
        ctx.shadowBlur = 14;
      }

      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.lineTo(x + barW - radius, y);
      ctx.quadraticCurveTo(x + barW, y, x + barW, y + radius);
      ctx.lineTo(x + barW, baseY);
      ctx.closePath();

      if (pt.count === 0) {
        ctx.fillStyle = pt.isToday
          ? 'rgba(253, 230, 138, 0.28)'
          : 'rgba(100, 116, 139, 0.34)';
      } else if (pt.isToday) {
        const g = ctx.createLinearGradient(0, y, 0, baseY);
        g.addColorStop(0, '#fde68a');
        g.addColorStop(0.55, '#5eead4');
        g.addColorStop(1, '#0d9488');
        ctx.fillStyle = g;
      } else {
        const g = ctx.createLinearGradient(0, y, 0, baseY);
        g.addColorStop(0, '#7dd3fc');
        g.addColorStop(1, '#1d4ed8');
        ctx.fillStyle = g;
      }
      ctx.fill();
      ctx.restore();

      // Count number right above the bar
      ctx.font = pt.isToday
        ? '700 22px "Google Sans", "Noto Sans KR", sans-serif'
        : '600 20px "Google Sans", "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle =
        pt.count > 0
          ? pt.isToday
            ? '#fde68a'
            : '#e0f2fe'
          : 'rgba(148, 163, 184, 0.55)';
      ctx.fillText(`${pt.count}`, cx, y - 6);

      // Day label below baseline
      ctx.font = pt.isToday
        ? '700 22px "Google Sans", "Noto Sans KR", sans-serif'
        : '500 20px "Google Sans", "Noto Sans KR", sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillStyle = pt.isToday ? '#fde68a' : '#cbd5e1';
      ctx.fillText(pt.dayLabel, cx, baseY + 12);
    });

    this.breathChartTexture.needsUpdate = true;
  }

  getRootPosition(): THREE.Vector3 {
    return this.leftCard.position;
  }

  dispose(): void {
    this.breathChartTexture?.dispose();
  }
}

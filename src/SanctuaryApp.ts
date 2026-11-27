import * as THREE from 'three';
import * as xb from 'xrblocks';
import {AmbientSoundscape} from './audio/AmbientSoundscape.ts';
import {
  BREATHING_PATTERNS,
  INITIAL_WELCOME_MESSAGES,
  VOICE_COUNSELING_GREETING,
  WARM_AFFIRMATIONS,
} from './constants.ts';
import {BreathingCore} from './scene/BreathingCore.ts';
import {SanctuaryWorld} from './scene/SanctuaryWorld.ts';
import {BreathingStatsService} from './services/BreathingStatsService.ts';
import {CounselingService} from './services/CounselingService.ts';
import {JournalService} from './services/JournalService.ts';
import type {
  BreathingPhaseState,
  BreathingPresetId,
  ChatMessage,
  CounselingPersonaId,
  EmotionStateId,
  JournalEntry,
  SanctuaryThemeId,
  VoiceSessionPhase,
} from './types.ts';
import {SanctuaryUI} from './ui/SanctuaryUI.ts';

/**
 * Root XR Blocks orchestrator script for Maeum Sanctuary XR (마음쉼터 XR).
 * Connects the 3D healing environment, interactive breathing crystal lotus,
 * procedural emotion-adaptive soundscape, AI voice psychological counselor,
 * and spatial UI.
 */
export class SanctuaryApp extends xb.Script {
  private world!: SanctuaryWorld;
  private breathingCore!: BreathingCore;
  private soundscape!: AmbientSoundscape;
  private counselingService!: CounselingService;
  private journalService!: JournalService;
  private breathingStats!: BreathingStatsService;
  private ui!: SanctuaryUI;

  private currentTheme: SanctuaryThemeId = 'forest';
  private currentPersona: CounselingPersonaId = 'general';
  private currentEmotion: EmotionStateId = 'calm';
  private currentBreathing: BreathingPresetId | null = null;
  private messages: ChatMessage[] = [];
  private isCounselingBusy = false;
  private isJournalBusy = false;
  private affirmationIndex = 0;

  // Continuous AI voice-based psychological counseling state
  private voiceCounselingActive = false;
  private voiceSessionPhase: VoiceSessionPhase = 'idle';
  private voiceSessionGen = 0;
  private voiceSilenceRetries = 0;
  private voiceResumeTimer: number | null = null;

  init(): void {
    this.name = 'MaeumSanctuaryApp';

    this.soundscape = new AmbientSoundscape();
    this.counselingService = new CounselingService();
    this.journalService = new JournalService();
    this.breathingStats = new BreathingStatsService();

    this.world = new SanctuaryWorld();
    this.add(this.world);

    this.breathingCore = new BreathingCore({
      onPhaseUpdate: (state) => this.handleBreathingPhase(state),
      onLotusActivated: (worldPos) => this.handleReleaseLantern(worldPos),
      onCycleCompleted: () => this.handleBreathingCycleCompleted(),
    });
    this.add(this.breathingCore);

    this.ui = new SanctuaryUI({
      onSelectTheme: (theme) => this.handleSelectTheme(theme),
      onSelectBreathing: (preset) => this.handleSelectBreathing(preset),
      onVolumeChange: (volume) => this.soundscape.setVolume(volume),
      onToggleMute: () => {
        const nextMuted = !this.soundscape.getMuted();
        this.soundscape.setMuted(nextMuted);
        return nextMuted;
      },
      onReleaseLantern: () => {
        this.breathingCore.spawnRipple();
        const origin = new THREE.Vector3();
        this.breathingCore.getWorldPosition(origin);
        this.handleReleaseLantern(origin);
      },
      onToggleImmersive: () => {
        const nextImmersive = !this.world.isImmersiveMode();
        this.world.setImmersiveMode(nextImmersive);
        return nextImmersive;
      },
      onSelectPersona: (persona) => this.handleSelectPersona(persona),
      onSendMessage: (text) =>
        void this.handleSendCounselingMessage(text, this.voiceCounselingActive),
      onToggleVoiceCounselingMode: () => this.handleToggleVoiceCounselingMode(),
      onToggleVoiceInput: () => this.handleToggleVoiceInput(),
      onToggleTts: () => {
        const next = !this.counselingService.isTtsEnabled();
        this.counselingService.setTtsEnabled(next);
        return next;
      },
      onSaveJournalEntry: (payload) => void this.handleSaveJournalEntry(payload),
      onSpeakJournalEncouragement: (text, mood) =>
        this.handleSpeakJournalEncouragement(text, mood),
    });
    this.add(this.ui);

    // Seed initial empathetic greeting, mind diary entries, and 7-day breathing graph once UI is mounted
    window.setTimeout(() => {
      this.resetConversationForPersona(this.currentPersona);
      this.ui.renderJournalEntries(this.journalService.loadEntries());
      this.ui.updateBreathingChart(
        this.breathingStats.getLast7Days(),
        this.breathingStats.getSummary()
      );
    }, 80);
  }

  onXRSessionStarted(): void {
    this.soundscape.ensureStarted();
  }

  onSimulatorStarted(): void {
    this.soundscape.ensureStarted();
  }

  onSelectStart(): void {
    // Ensure Web Audio unlocks on first user gesture anywhere in XR/desktop
    this.soundscape.ensureStarted();
    this.counselingService.unlockAudio();
  }

  private handleSelectTheme(theme: SanctuaryThemeId): void {
    this.soundscape.ensureStarted();
    this.currentTheme = theme;
    this.world.setTheme(theme);
    this.breathingCore.setTheme(theme);
    this.soundscape.setTheme(theme);
  }

  private handleSelectBreathing(preset: BreathingPresetId): void {
    this.soundscape.ensureStarted();
    this.currentBreathing = preset;
    this.breathingCore.startGuidedBreathing(preset);
    this.ui.setActiveBreathing(preset);
  }

  private handleBreathingPhase(state: BreathingPhaseState): void {
    this.ui?.updateBreathingCue(state);
    if (state.isGuidedActive && state.phaseJustChanged) {
      this.soundscape.playBreathCue(state.phase);
    }
  }

  private handleBreathingCycleCompleted(): void {
    const {series, summary} = this.breathingStats.incrementToday();
    this.ui.updateBreathingChart(series, summary);
    this.soundscape.playLanternChime();
    this.ui.setAffirmation(
      `오늘 ${summary.todayCount}번째 깊은 호흡 명상을 완료했습니다. 마음이 한결 편안해지길 바랍니다.`
    );
  }

  private handleReleaseLantern(origin?: THREE.Vector3): void {
    this.soundscape.ensureStarted();
    this.soundscape.playLanternChime();
    this.world.releaseWishLantern(origin);
    this.ui.incrementLanternCount();

    this.affirmationIndex =
      (this.affirmationIndex + 1) % WARM_AFFIRMATIONS.length;
    this.ui.setAffirmation(WARM_AFFIRMATIONS[this.affirmationIndex]);
  }

  private handleSelectPersona(persona: CounselingPersonaId): void {
    this.currentPersona = persona;
    this.resetConversationForPersona(persona);
  }

  private resetConversationForPersona(persona: CounselingPersonaId): void {
    this.messages = [
      {
        role: 'counselor',
        text: INITIAL_WELCOME_MESSAGES[persona],
      },
    ];
    this.ui.renderMessages(this.messages);
  }

  private updateVoicePhase(phase: VoiceSessionPhase, statusText?: string): void {
    this.voiceSessionPhase = phase;
    this.world.setVoicePhase(phase);
    this.breathingCore.setVoicePhase(phase);
    this.ui.setVoiceCounselingMode(
      this.voiceCounselingActive,
      phase,
      statusText
    );
    const shouldDuck = phase === 'listening' || phase === 'speaking';
    this.soundscape.setVoiceDucking(shouldDuck);
  }

  private clearVoiceResumeTimer(): void {
    if (this.voiceResumeTimer !== null) {
      window.clearTimeout(this.voiceResumeTimer);
      this.voiceResumeTimer = null;
    }
  }

  /** Toggles continuous hands-free AI Voice Psychological Counseling Mode */
  private handleToggleVoiceCounselingMode(): void {
    this.soundscape.ensureStarted();
    this.counselingService.unlockAudio();

    if (this.voiceCounselingActive) {
      this.stopVoiceCounselingMode(
        '음성 심리 상담을 마쳤습니다. 언제든 다시 편하게 불러주세요.'
      );
      return;
    }

    this.voiceCounselingActive = true;
    this.voiceSessionGen += 1;
    const gen = this.voiceSessionGen;
    this.voiceSilenceRetries = 0;

    // Auto-enable spoken AI replies & gentle emotion-adaptive healing music
    this.counselingService.setTtsEnabled(true);
    this.ui.setTtsLabel(true);
    this.soundscape.setCounselingMode(true);
    this.ui.setEmotionAtmosphere(this.currentEmotion);

    this.updateVoicePhase(
      'thinking',
      '따뜻한 상담사 목소리를 준비하고 있습니다...'
    );

    this.counselingService.speak(VOICE_COUNSELING_GREETING, {
      emotion: 'calm',
      onStart: () => {
        if (!this.voiceCounselingActive || this.voiceSessionGen !== gen) return;
        this.updateVoicePhase(
          'speaking',
          'AI 음성 심리 상담이 시작되었습니다. 안내 후 편하게 말씀해 주세요.'
        );
      },
      onEnd: () => {
        if (!this.voiceCounselingActive || this.voiceSessionGen !== gen) return;
        this.scheduleVoiceListen(gen, 350);
      },
      onError: (msg) => {
        if (!this.voiceCounselingActive || this.voiceSessionGen !== gen) return;
        this.ui.setCounselorStatus(`음성 안내 지연: ${msg}`);
      },
    });
  }

  private stopVoiceCounselingMode(statusText?: string): void {
    this.voiceCounselingActive = false;
    this.voiceSessionGen += 1;
    this.clearVoiceResumeTimer();
    this.counselingService.stopListening();
    this.counselingService.stopSpeaking();
    this.soundscape.setCounselingMode(false);
    this.soundscape.setVoiceDucking(false);
    this.ui.setVoiceListening(false);
    this.updateVoicePhase('idle', statusText);
  }

  private scheduleVoiceListen(gen: number, delayMs: number): void {
    this.clearVoiceResumeTimer();
    this.voiceResumeTimer = window.setTimeout(() => {
      if (!this.voiceCounselingActive || this.voiceSessionGen !== gen) return;
      if (this.isCounselingBusy) return;
      this.beginVoiceCounselingListen(gen);
    }, delayMs);
  }

  private beginVoiceCounselingListen(gen: number): void {
    if (!this.counselingService.isVoiceSupported()) {
      this.updateVoicePhase(
        'idle',
        '이 브라우저는 음성 인식을 지원하지 않아 아래 입력창이나 빠른 버튼을 이용해 주세요. 음성 답변과 감정 치유 효과는 계속 작동합니다.'
      );
      return;
    }

    this.updateVoicePhase(
      'listening',
      '마이크가 열려 있습니다. 지금 마음을 편하게 말씀해 주세요...'
    );
    this.ui.setVoiceListening(true);

    let receivedTranscript = false;
    let fatalError = false;

    this.counselingService.startListening({
      onInterim: (interim) => {
        if (this.voiceSessionGen !== gen) return;
        this.ui.setCounselorStatus(`듣고 있어요: "${interim}"`);
      },
      onFinal: (transcript) => {
        if (this.voiceSessionGen !== gen) return;
        receivedTranscript = true;
        this.voiceSilenceRetries = 0;
        this.ui.setVoiceListening(false);
        void this.handleSendCounselingMessage(transcript, true);
      },
      onError: (errMsg, code) => {
        if (this.voiceSessionGen !== gen) return;
        this.ui.setVoiceListening(false);
        if (code === 'not-allowed' || code === 'unsupported' || code === 'start-failed') {
          fatalError = true;
          this.updateVoicePhase(
            'idle',
            `${errMsg} 아래 입력창이나 빠른 버튼으로도 음성 답변 상담을 이어가실 수 있습니다.`
          );
          return;
        }
        if (code === 'no-speech' && this.voiceCounselingActive) {
          this.voiceSilenceRetries += 1;
          if (this.voiceSilenceRetries <= 3) {
            this.ui.setCounselorStatus(
              '편하게 천천히 말씀하셔도 괜찮습니다. 계속 귀 기울이고 있어요...'
            );
            this.scheduleVoiceListen(gen, 700);
          } else {
            fatalError = true;
            this.updateVoicePhase(
              'idle',
              '잠시 숨을 고르고 계신가요? 다시 말씀하시려면 "음성으로 말하기" 버튼을 눌러주세요.'
            );
          }
          return;
        }
        if (errMsg) this.ui.setCounselorStatus(errMsg);
      },
      onEnd: () => {
        if (this.voiceSessionGen !== gen) return;
        this.ui.setVoiceListening(false);
        if (
          this.voiceCounselingActive &&
          !receivedTranscript &&
          !fatalError &&
          !this.isCounselingBusy &&
          this.voiceResumeTimer === null
        ) {
          this.scheduleVoiceListen(gen, 650);
        }
      },
    });
  }

  /** Single-turn microphone push-to-talk (also resumes listening inside voice counseling mode) */
  private handleToggleVoiceInput(): void {
    this.soundscape.ensureStarted();

    if (this.counselingService.isListening()) {
      this.counselingService.stopListening();
      this.soundscape.setVoiceDucking(false);
      this.ui.setVoiceListening(false, '음성 입력을 잠시 멈췄습니다.');
      if (this.voiceCounselingActive) {
        this.updateVoicePhase('idle', '음성 입력을 멈췄습니다. 다시 말씀하시려면 눌러주세요.');
      }
      return;
    }

    if (this.voiceCounselingActive) {
      this.voiceSilenceRetries = 0;
      this.beginVoiceCounselingListen(this.voiceSessionGen);
      return;
    }

    if (!this.counselingService.isVoiceSupported()) {
      this.ui.setCounselorStatus(
        '이 브라우저는 음성 인식을 지원하지 않아 아래 입력창이나 빠른 버튼을 이용해 주세요.'
      );
      return;
    }

    this.soundscape.setVoiceDucking(true);
    this.world.setVoicePhase('listening');
    this.breathingCore.setVoicePhase('listening');
    this.ui.setVoiceListening(true, '지금 편안히 말씀해 주세요...');

    this.counselingService.startListening({
      onInterim: (interim) => {
        this.ui.setCounselorStatus(`듣고 있어요: "${interim}"`);
      },
      onFinal: (transcript) => {
        this.soundscape.setVoiceDucking(false);
        this.ui.setVoiceListening(false, '이야기를 잘 들었습니다.');
        void this.handleSendCounselingMessage(transcript, false);
      },
      onError: (errMsg) => {
        this.soundscape.setVoiceDucking(false);
        this.world.setVoicePhase('idle');
        this.breathingCore.setVoicePhase('idle');
        this.ui.setVoiceListening(false, errMsg);
      },
      onEnd: () => {
        this.soundscape.setVoiceDucking(false);
        if (!this.isCounselingBusy) {
          this.world.setVoicePhase('idle');
          this.breathingCore.setVoicePhase('idle');
        }
        this.ui.setVoiceListening(false);
      },
    });
  }

  private applyAnalyzedEmotion(
    emotion: EmotionStateId,
    intensity: number,
    summary?: string
  ): void {
    this.currentEmotion = emotion;
    this.soundscape.setEmotionState(emotion, intensity);
    this.world.setEmotionState(emotion, intensity);
    this.breathingCore.setEmotionState(emotion, intensity);
    this.ui.setEmotionAtmosphere(emotion, summary);
  }

  private async handleSendCounselingMessage(
    text: string,
    fromVoiceMode = false
  ): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed || this.isCounselingBusy) return;

    this.soundscape.ensureStarted();
    this.counselingService.unlockAudio();
    this.isCounselingBusy = true;
    const gen = this.voiceSessionGen;

    const historySnapshot = [...this.messages];
    this.messages.push({role: 'user', text: trimmed});
    this.ui.renderMessages(this.messages);
    this.ui.setCounselorBusy(
      true,
      '따뜻한 마음으로 감정과 이야기를 헤아리고 있습니다...'
    );

    if (this.voiceCounselingActive) {
      this.updateVoicePhase('thinking');
    } else {
      this.world.setVoicePhase('thinking');
      this.breathingCore.setVoicePhase('thinking');
    }

    try {
      const result = await this.counselingService.sendMessage({
        message: trimmed,
        persona: this.currentPersona,
        theme: this.currentTheme,
        voiceMode: fromVoiceMode || this.voiceCounselingActive,
        history: historySnapshot,
      });

      // Apply analyzed emotional state to background music & 3D healing visuals smoothly!
      this.applyAnalyzedEmotion(
        result.emotion,
        result.emotionIntensity,
        result.emotionSummary
      );

      this.messages.push({role: 'counselor', text: result.reply});
      this.ui.renderMessages(this.messages);
      this.ui.setAffirmation(result.warmAffirmation);

      if (result.suggestedBreathing && !this.voiceCounselingActive) {
        this.breathingCore.startGuidedBreathing(result.suggestedBreathing);
        this.ui.setActiveBreathing(result.suggestedBreathing);
      }

      if (result.spawnLantern) {
        const origin = new THREE.Vector3();
        this.breathingCore.getWorldPosition(origin);
        this.world.releaseWishLantern(origin);
        this.soundscape.playLanternChime();
      }

      if (result.isCrisis) {
        this.ui.showCrisisCard();
        this.ui.setCounselorStatus(
          '혼자 견디지 않으셔도 됩니다. 중앙의 24시간 전문 상담 연결(109)을 확인해 주세요.'
        );
      } else {
        this.ui.setCounselorStatus(
          this.voiceCounselingActive
            ? 'AI 상담사의 따뜻한 답변이 끝나면 이어서 말씀하실 수 있습니다.'
            : '언제든 더 이야기하고 싶을 때 편하게 말씀해 주세요.'
        );
      }

      this.isCounselingBusy = false;
      this.ui.setCounselorBusy(false);

      if (this.voiceCounselingActive && this.voiceSessionGen === gen) {
        this.updateVoicePhase(
          'thinking',
          '따뜻한 목소리로 답변을 준비하고 있어요...'
        );
        this.counselingService.speak(result.reply, {
          emotion: result.emotion,
          onStart: () => {
            if (!this.voiceCounselingActive || this.voiceSessionGen !== gen) {
              return;
            }
            this.updateVoicePhase(
              'speaking',
              'AI 상담사의 따뜻한 답변이 끝나면 이어서 말씀하실 수 있습니다.'
            );
          },
          onEnd: () => {
            if (!this.voiceCounselingActive || this.voiceSessionGen !== gen) {
              return;
            }
            this.scheduleVoiceListen(gen, 450);
          },
          onError: (msg) => {
            if (!this.voiceCounselingActive || this.voiceSessionGen !== gen) {
              return;
            }
            this.ui.setCounselorStatus(`음성 재생 지연: ${msg}`);
          },
        });
      } else if (this.counselingService.isTtsEnabled()) {
        this.counselingService.speak(result.reply, {
          emotion: result.emotion,
          onStart: () => {
            if (this.voiceCounselingActive) return;
            this.soundscape.setVoiceDucking(true);
            this.world.setVoicePhase('speaking');
            this.breathingCore.setVoicePhase('speaking');
          },
          onEnd: () => {
            if (this.voiceCounselingActive) return;
            this.soundscape.setVoiceDucking(false);
            this.world.setVoicePhase('idle');
            this.breathingCore.setVoicePhase('idle');
          },
          onError: (msg) => {
            if (this.voiceCounselingActive) return;
            this.ui.setCounselorStatus(`음성 재생 지연: ${msg}`);
          },
        });
      } else {
        this.soundscape.setVoiceDucking(false);
        this.world.setVoicePhase('idle');
        this.breathingCore.setVoicePhase('idle');
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : '상담 연결이 잠시 지연되고 있습니다.';
      this.messages.push({
        role: 'counselor',
        text: `연결에 잠시 어려움이 있었습니다 (${errorMessage}). 지금 마음이 많이 힘드시다면 24시간 자살예방 상담전화 109로 언제든 바로 연결하실 수 있습니다.`,
      });
      this.ui.renderMessages(this.messages);
      this.ui.setCounselorStatus(errorMessage);
      this.isCounselingBusy = false;
      this.ui.setCounselorBusy(false);

      if (this.voiceCounselingActive && this.voiceSessionGen === gen) {
        this.updateVoicePhase('idle', errorMessage);
      } else {
        this.world.setVoicePhase('idle');
        this.breathingCore.setVoicePhase('idle');
      }
    }
  }

  private async handleSaveJournalEntry(payload: {
    mood: EmotionStateId;
    moodLabel: string;
    note: string;
  }): Promise<void> {
    if (this.isJournalBusy) return;

    this.soundscape.ensureStarted();
    this.counselingService.unlockAudio();
    this.isJournalBusy = true;

    // Immediately tune ambient music and 3D light subtly to support the chosen mood
    this.applyAnalyzedEmotion(payload.mood, 0.72, payload.moodLabel);
    this.ui.setDiaryBusy(
      true,
      '오늘의 마음을 소중히 읽고 따뜻한 응원 메시지를 준비하고 있어요...'
    );

    try {
      const breathingLabel = this.currentBreathing
        ? BREATHING_PATTERNS[this.currentBreathing].label
        : undefined;

      const aiResult = await this.journalService.requestEncouragement({
        mood: payload.mood,
        moodLabel: payload.moodLabel,
        note: payload.note,
        theme: this.currentTheme,
        breathingLabel,
      });

      const entry: JournalEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
        mood: payload.mood,
        moodLabel: payload.moodLabel,
        note: payload.note,
        encouragement: aiResult.encouragement,
        theme: this.currentTheme,
      };

      const updatedEntries = this.journalService.saveEntry(entry);
      this.ui.renderJournalEntries(updatedEntries);
      this.ui.setAffirmation(aiResult.warmAffirmation);

      if (aiResult.spawnLantern) {
        const origin = new THREE.Vector3();
        this.breathingCore.getWorldPosition(origin);
        this.world.releaseWishLantern(origin);
        this.soundscape.playLanternChime();
      }

      if (aiResult.isCrisis) {
        this.ui.setDiaryStatus(
          '마음이 많이 버거우시다면 24시간 무료 상담전화 109로 언제든 연결하실 수 있습니다.'
        );
        this.ui.showCrisisCard();
      } else {
        this.ui.setDiaryStatus(
          '오늘의 마음 일기가 안전하게 저장되었고, 따뜻한 응원이 도착했습니다.'
        );
      }

      if (this.counselingService.isTtsEnabled() && !this.voiceCounselingActive) {
        this.handleSpeakJournalEncouragement(
          aiResult.encouragement,
          payload.mood
        );
      }
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : '마음 일기 응원 메시지를 불러오는 데 잠시 오류가 발생했습니다.';
      this.ui.setDiaryStatus(msg);
    } finally {
      this.isJournalBusy = false;
      this.ui.setDiaryBusy(false);
    }
  }

  private handleSpeakJournalEncouragement(
    text: string,
    mood: EmotionStateId
  ): void {
    this.soundscape.ensureStarted();
    this.counselingService.unlockAudio();

    if (this.voiceCounselingActive) {
      this.stopVoiceCounselingMode();
    }

    this.counselingService.speak(text, {
      emotion: mood,
      onStart: () => {
        this.soundscape.setVoiceDucking(true);
        this.world.setVoicePhase('speaking');
        this.breathingCore.setVoicePhase('speaking');
        this.ui.setDiaryStatus('따뜻한 목소리로 응원 메시지를 읽어드리고 있어요.');
      },
      onEnd: () => {
        if (this.voiceCounselingActive) return;
        this.soundscape.setVoiceDucking(false);
        this.world.setVoicePhase('idle');
        this.breathingCore.setVoicePhase('idle');
      },
      onError: (msg) => {
        this.ui.setDiaryStatus(`음성 재생 지연: ${msg}`);
      },
    });
  }

  dispose(): void {
    this.clearVoiceResumeTimer();
    this.soundscape?.dispose();
    this.counselingService?.dispose();
  }
}

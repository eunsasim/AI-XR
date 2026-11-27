import type {
  ChatMessage,
  CounselingPersonaId,
  CounselResponse,
  EmotionStateId,
  SanctuaryThemeId,
} from '../types.ts';

type SpeechRecognitionConstructor = new () => SpeechRecognition;

/**
 * Handles server-side Gemini psychological counseling requests, Korean Web Speech
 * Recognition (voice input), and warm, human-like Korean Gemini 3.8 TTS voice output.
 */
export class CounselingService {
  private recognition: SpeechRecognition | null = null;
  private listening = false;
  private speaking = false;
  private ttsEnabled = true;

  // Warm Gemini TTS playback state
  private audioCtx: AudioContext | null = null;
  private warmthInput: BiquadFilterNode | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private activeGain: GainNode | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private ttsAbortController: AbortController | null = null;
  private speakGen = 0;

  async sendMessage(params: {
    message: string;
    persona: CounselingPersonaId;
    theme: SanctuaryThemeId;
    voiceMode?: boolean;
    history: ChatMessage[];
  }): Promise<CounselResponse> {
    const response = await fetch('/api/counsel', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(params),
    });

    const data = (await response.json().catch(() => ({}))) as Partial<
      CounselResponse & {error: string}
    >;

    if (!response.ok) {
      throw new Error(
        data.error ||
          '상담 서버와 연결이 원활하지 않습니다. 잠시 후 다시 시도해 주세요.'
      );
    }

    return {
      reply:
        data.reply ??
        '말씀해 주셔서 감사합니다. 잠시 함께 깊게 숨을 고르며 머물러 볼까요.',
      isCrisis: Boolean(data.isCrisis),
      suggestedBreathing: data.suggestedBreathing ?? '478',
      warmAffirmation:
        data.warmAffirmation ??
        '지금 이 순간, 숨 쉬고 있는 것만으로도 충분합니다.',
      spawnLantern: Boolean(data.spawnLantern),
      emotion: data.emotion ?? 'calm',
      emotionIntensity:
        typeof data.emotionIntensity === 'number' ? data.emotionIntensity : 0.6,
      emotionSummary:
        data.emotionSummary ?? '당신의 마음을 따뜻하게 살피고 있어요',
    };
  }

  /**
   * Unlocks Web Audio on user gesture so warm Gemini TTS audio can play seamlessly.
   */
  unlockAudio(): void {
    const ctx = this.ensureAudioGraph();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  /**
   * Builds a gentle, warm vocal EQ chain:
   * - +1.8 dB low-shelf @ 185 Hz for comforting chest warmth
   * - -2.2 dB high-shelf @ 6000 Hz to soften digital sibilance
   */
  private ensureAudioGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext})
          .webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      const warmLow = ctx.createBiquadFilter();
      warmLow.type = 'lowshelf';
      warmLow.frequency.value = 185;
      warmLow.gain.value = 1.8;

      const softHigh = ctx.createBiquadFilter();
      softHigh.type = 'highshelf';
      softHigh.frequency.value = 6000;
      softHigh.gain.value = -2.2;

      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.96;

      warmLow.connect(softHigh);
      softHigh.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.audioCtx = ctx;
      this.warmthInput = warmLow;
    }
    return this.audioCtx;
  }

  isVoiceSupported(): boolean {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
  }

  isListening(): boolean {
    return this.listening;
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  startListening(callbacks: {
    onInterim: (text: string) => void;
    onFinal: (text: string) => void;
    onError: (message: string, code?: string) => void;
    onEnd: () => void;
  }): void {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      callbacks.onError(
        '이 브라우저는 음성 인식을 지원하지 않습니다.',
        'unsupported'
      );
      return;
    }

    this.stopListening();
    this.stopSpeaking();

    const recognition = new SpeechRec();
    recognition.lang = 'ko-KR';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    let finalTranscript = '';

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          finalTranscript += transcript;
        } else {
          interim += transcript;
        }
      }
      if (interim) callbacks.onInterim(interim);
      if (finalTranscript.trim()) {
        callbacks.onFinal(finalTranscript.trim());
        finalTranscript = '';
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      this.listening = false;
      const errMap: Record<string, string> = {
        'not-allowed': '마이크 권한을 허용해 주세요.',
        'no-speech':
          '목소리가 잠시 들리지 않았습니다. 편하게 다시 말씀해 주세요.',
        network: '음성 인식 네트워크 연결을 확인해 주세요.',
        aborted: '',
      };
      const msg =
        event.error in errMap
          ? errMap[event.error]
          : '음성 인식 중 잠시 멈췄습니다.';
      callbacks.onError(msg, event.error);
    };

    recognition.onend = () => {
      this.listening = false;
      this.recognition = null;
      callbacks.onEnd();
    };

    try {
      this.recognition = recognition;
      this.listening = true;
      recognition.start();
    } catch {
      this.listening = false;
      this.recognition = null;
      callbacks.onError('마이크를 시작할 수 없습니다.', 'start-failed');
    }
  }

  stopListening(): void {
    if (!this.recognition) return;
    try {
      this.recognition.stop();
    } catch {
      // Ignore already stopped recognition.
    }
    this.recognition = null;
    this.listening = false;
  }

  setTtsEnabled(enabled: boolean): void {
    this.ttsEnabled = enabled;
    if (!enabled) this.stopSpeaking();
  }

  isTtsEnabled(): boolean {
    return this.ttsEnabled;
  }

  /**
   * Speaks counselor replies using warm, natural, emotion-styled Gemini 3.8 TTS (/api/tts).
   */
  speak(
    text: string,
    options?: {
      emotion?: EmotionStateId;
      onStart?: () => void;
      onEnd?: () => void;
      onError?: (message: string) => void;
    }
  ): void {
    const cleanText = text.trim();
    if (!this.ttsEnabled || !cleanText) {
      options?.onEnd?.();
      return;
    }

    this.stopSpeaking();
    const gen = ++this.speakGen;
    const controller = new AbortController();
    this.ttsAbortController = controller;
    this.speaking = true;

    void this.fetchAndPlayWarmVoice(
      cleanText,
      options?.emotion ?? 'calm',
      gen,
      controller.signal,
      options
    );
  }

  private async fetchAndPlayWarmVoice(
    text: string,
    emotion: EmotionStateId,
    gen: number,
    signal: AbortSignal,
    options?: {
      onStart?: () => void;
      onEnd?: () => void;
      onError?: (message: string) => void;
    }
  ): Promise<void> {
    let finished = false;
    const finishOnce = () => {
      if (finished) return;
      finished = true;
      if (this.speakGen === gen) {
        this.speaking = false;
        this.ttsAbortController = null;
        options?.onEnd?.();
      }
    };

    try {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({text, emotion}),
        signal,
      });

      if (this.speakGen !== gen) return;

      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(
          errData.error || '따뜻한 음성 합성에 잠시 지연이 생겼습니다.'
        );
      }

      const mimeType = response.headers.get('content-type') || 'audio/wav';
      const arrayBuffer = await response.arrayBuffer();
      if (this.speakGen !== gen) return;

      const playedViaWebAudio = await this.playViaWebAudio(
        arrayBuffer.slice(0),
        gen,
        () => {
          if (this.speakGen === gen) options?.onStart?.();
        },
        finishOnce
      );

      if (!playedViaWebAudio && this.speakGen === gen) {
        await this.playViaHtmlAudio(
          arrayBuffer,
          mimeType,
          gen,
          () => {
            if (this.speakGen === gen) options?.onStart?.();
          },
          finishOnce
        );
      }
    } catch (error) {
      if (signal.aborted || this.speakGen !== gen) return;
      const msg =
        error instanceof Error
          ? error.message
          : '음성 재생 중 잠시 오류가 발생했습니다.';
      console.warn('Gemini TTS playback error:', error);
      options?.onError?.(msg);
      finishOnce();
    }
  }

  private async playViaWebAudio(
    arrayBuffer: ArrayBuffer,
    gen: number,
    onStart: () => void,
    onEnd: () => void
  ): Promise<boolean> {
    const ctx = this.ensureAudioGraph();
    if (!ctx || !this.warmthInput) return false;

    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      if (this.speakGen !== gen) return true;

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;

      const gain = ctx.createGain();
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(1.0, now + 0.035);

      const duration = audioBuffer.duration;
      if (duration > 0.12) {
        gain.gain.setValueAtTime(1.0, now + duration - 0.06);
        gain.gain.linearRampToValueAtTime(0.001, now + duration);
      }

      source.connect(gain);
      gain.connect(this.warmthInput);

      this.activeSource = source;
      this.activeGain = gain;

      source.onended = () => {
        if (this.activeSource === source) {
          this.activeSource = null;
          this.activeGain = null;
        }
        onEnd();
      };

      onStart();
      source.start(now);
      return true;
    } catch (error) {
      console.warn('Web Audio decode fallback to HTMLAudio:', error);
      return false;
    }
  }

  private async playViaHtmlAudio(
    arrayBuffer: ArrayBuffer,
    mimeType: string,
    gen: number,
    onStart: () => void,
    onEnd: () => void
  ): Promise<void> {
    const blob = new Blob([arrayBuffer], {type: mimeType});
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.volume = 0.95;

    this.activeHtmlAudio = audio;
    this.activeObjectUrl = url;

    const cleanup = () => {
      if (this.activeHtmlAudio === audio) {
        this.activeHtmlAudio = null;
      }
      if (this.activeObjectUrl === url) {
        URL.revokeObjectURL(url);
        this.activeObjectUrl = null;
      }
    };

    audio.onended = () => {
      cleanup();
      onEnd();
    };
    audio.onerror = () => {
      cleanup();
      onEnd();
    };

    if (this.speakGen !== gen) {
      cleanup();
      return;
    }

    onStart();
    await audio.play();
  }

  stopSpeaking(): void {
    this.speakGen += 1;
    this.speaking = false;

    if (this.ttsAbortController) {
      this.ttsAbortController.abort();
      this.ttsAbortController = null;
    }

    if (this.activeSource && this.audioCtx) {
      const source = this.activeSource;
      const gain = this.activeGain;
      this.activeSource = null;
      this.activeGain = null;
      source.onended = null;
      try {
        const now = this.audioCtx.currentTime;
        if (gain) {
          gain.gain.cancelScheduledValues(now);
          gain.gain.setTargetAtTime(0.0001, now, 0.02);
        }
        source.stop(now + 0.06);
      } catch {
        // Ignore already stopped buffer source.
      }
    }

    if (this.activeHtmlAudio) {
      const audio = this.activeHtmlAudio;
      this.activeHtmlAudio = null;
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
      } catch {
        // Ignore pause errors.
      }
    }

    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
  }

  dispose(): void {
    this.stopListening();
    this.stopSpeaking();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.warmthInput = null;
    }
  }
}

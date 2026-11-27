import express from 'express';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {GoogleGenAI, ThinkingLevel, Type} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MODEL_NAME = 'gemini-4-hydrogen';
const FALLBACK_MODEL_NAME = 'gemini-3.1-flash-lite';
const TTS_MODEL_NAME = 'gemini-3.8-flash-lite-tts';
const TTS_VOICE_NAME = 'Kore';

interface HistoryEntry {
  role: 'user' | 'counselor';
  text: string;
}

interface CounselRequestBody {
  message?: string;
  persona?: 'general' | 'business' | 'youth';
  theme?: 'forest' | 'ocean';
  voiceMode?: boolean;
  history?: HistoryEntry[];
}

interface TtsRequestBody {
  text?: string;
  emotion?: EmotionStateId;
}

interface JournalRequestBody {
  mood?: EmotionStateId;
  moodLabel?: string;
  note?: string;
  theme?: 'forest' | 'ocean';
  breathingLabel?: string;
}

type EmotionStateId =
  | 'calm'
  | 'anxious'
  | 'sad'
  | 'exhausted'
  | 'hopeful'
  | 'distress';

const VALID_EMOTIONS: readonly EmotionStateId[] = [
  'calm',
  'anxious',
  'sad',
  'exhausted',
  'hopeful',
  'distress',
];

const EMOTION_VOICE_STYLES: Record<EmotionStateId, string> = {
  calm: 'Warm, gentle, deeply soothing Korean psychological counselor speaking softly and unhurriedly with a peaceful, reassuring, human breath and comforting cadence.',
  anxious:
    'Deeply grounding, slow, steady, and warm Korean psychological counselor speaking softly with unhurried pauses to gently ease tension and bring calm.',
  sad: 'Tender, deeply empathetic, warm Korean psychological counselor speaking softly and affectionately like a quiet, comforting presence beside a loved one.',
  exhausted:
    'Soft, unhurried, restorative, and warm Korean psychological counselor speaking gently without any pressure, inviting quiet rest and peace of mind.',
  hopeful:
    'Warm, gentle, sincerely encouraging Korean psychological counselor speaking with soft kindness, peaceful warmth, and quiet reassurance.',
  distress:
    'Calm, deeply steady, profoundly compassionate and protective Korean psychological counselor speaking slowly, warmly, and reassuringly with gentle presence.',
};

const MAX_TTS_CACHE_SIZE = 16;
const ttsCache = new Map<string, {buffer: Buffer; mimeType: string}>();

function getPersonaInstruction(persona: string): string {
  switch (persona) {
    case 'business':
      return [
        '내담자는 현재 자영업 또는 직장 생활 속에서 경제적 압박, 매출·임대료 부담, 외로운 책임감, 번아웃으로 지쳐 있을 수 있습니다.',
        '혼자 모든 것을 짊어지고 버텨온 시간의 무게를 깊이 인정하고, "당신이 부족해서가 아니라 지금 상황이 너무 버거운 것"이라는 따뜻한 관점으로 공감해 주세요.',
        '훈계하거나 섣부른 경영 조언·해결책을 늘어놓지 말고, 먼저 마음을 내려놓고 숨을 고를 수 있도록 곁을 지켜주세요.',
      ].join(' ');
    case 'youth':
      return [
        '내담자는 청소년 또는 청년으로, 학업·취업·진로 압박, 대인관계의 외로움, 비교와 자기비난으로 지쳐 있을 수 있습니다.',
        '어른의 설교나 평가가 아니라, 있는 그대로의 감정을 존중하고 진심으로 귀 기울이는 다정하고 신뢰할 수 있는 상담자 톤(부드러운 존댓말)으로 이야기해 주세요.',
        '완벽하지 않아도, 잠시 멈춰 서도 괜찮다는 안도감을 전해주세요.',
      ].join(' ');
    default:
      return [
        '내담자는 일상 속 깊은 피로, 외로움, 불안 또는 삶의 무게로 지쳐 이 XR 치유 공간에 들어왔습니다.',
        '판단이나 훈계 없이 따뜻한 경청과 정서적 타당화(validation)를 최우선으로 하며, 지금 이 순간 안전하게 숨 쉴 수 있도록 부드럽게 안내해 주세요.',
      ].join(' ');
  }
}

function buildSystemInstruction(
  persona: string,
  theme: string,
  voiceMode: boolean
): string {
  const themeDesc =
    theme === 'ocean'
      ? '시원한 파도 소리와 탁 트인 수평선이 펼쳐진 치유의 바다 쉼터'
      : '산새 소리와 계곡 바람이 감싸는 따스한 산속 숲 치유 공간';

  return [
    '당신은 "마음쉼터 XR" 공간의 따뜻하고 전문적인 한국어 심리 상담 동반자입니다.',
    `현재 내담자는 "${themeDesc}" XR 치유 공간 안에서 호흡 연꽃을 바라보며 당신과 대화하고 있습니다.`,
    voiceMode
      ? '현재 "음성 기반 실시간 심리 상담 모드"입니다. 귀로 들었을 때 숨결이 편안해지도록 다정하고 자연스러운 구어체 존댓말(2~3문장, 약 90~170자)로 이야기하고, 특수문자나 이모티콘은 사용하지 마세요.'
      : 'XR 공간에서 읽기 편하고 음성으로 들었을 때 편안하도록 3~4문장(약 120~220자) 내외의 자연스럽고 따뜻한 한국어 존댓말로 답하세요.',
    getPersonaInstruction(persona),
    '대화 및 감정 분석 원칙:',
    '1. 섣부른 조언, 잔소리, 공허한 긍정("다 잘 될 거예요", "힘내세요")을 피하고, 내담자의 감정을 구체적이고 진심 어리게 반영해 주세요.',
    '2. 내담자의 말 속에 담긴 핵심 정서를 섬세하게 분석해 emotion(calm/anxious/sad/exhausted/hopeful/distress), emotionIntensity(0.2~1.0), emotionSummary(18자 이내의 따뜻한 한국어 감정 요약)로 반환하세요. 이 분석값에 따라 XR 공간의 배경 음악 화음과 조명이 은은하게 치유 방향으로 조율됩니다.',
    '3. 만약 내담자가 자살, 자해, 삶을 끝내고 싶다는 생각, 극심한 절망감을 표현하면 반드시 isCrisis를 true로, emotion을 "distress"로 설정하세요. 놀라거나 다그치지 말고, "지금 얼마나 고통스러우신지 느껴집니다. 혼자 이 밤을 견디지 않으셔도 됩니다"라는 깊은 공감과 함께 대한민국 24시간 무료 상담전화 109(자살예방 상담전화) 또는 1388(청소년전화)로 연결될 수 있음을 차분하고 따뜻하게 안내하세요.',
    '4. 내담자가 마음의 짐을 털어놓았을 때, XR 공간의 소원등을 띄우거나 호흡을 맞추도록 부드럽게 초대할 수 있습니다.',
  ].join('\n');
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  required: [
    'reply',
    'isCrisis',
    'suggestedBreathing',
    'warmAffirmation',
    'spawnLantern',
    'emotion',
    'emotionIntensity',
    'emotionSummary',
  ],
  properties: {
    reply: {
      type: Type.STRING,
      description: '따뜻하고 공감적인 한국어 심리 상담 답변.',
    },
    isCrisis: {
      type: Type.BOOLEAN,
      description:
        '내담자의 메시지에 자살, 자해, 극단적 절망, 즉각적 위기 신호가 감지되면 true.',
    },
    suggestedBreathing: {
      type: Type.STRING,
      description:
        '추천 호흡 패턴: "478" (깊은 진정), "box" (마음 안정), 또는 "gentle" (편안한 이완).',
    },
    warmAffirmation: {
      type: Type.STRING,
      description:
        'XR 공간 하단에 띄울 짧고 따뜻한 한 줄 위로 문장 (25자 이내).',
    },
    spawnLantern: {
      type: Type.BOOLEAN,
      description:
        '내담자의 마음을 위로하며 하늘로 한지 소원등을 하나 띄워 보내면 좋을 때 true.',
    },
    emotion: {
      type: Type.STRING,
      description:
        '내담자의 주된 감정 상태: "calm"(평온), "anxious"(불안/초조/긴장), "sad"(우울/외로움/슬픔), "exhausted"(지침/번아웃/무기력), "hopeful"(안도/희망/고마움), "distress"(극심한 고통/위기).',
    },
    emotionIntensity: {
      type: Type.NUMBER,
      description: '감정의 깊이 (0.2에서 1.0 사이의 실수).',
    },
    emotionSummary: {
      type: Type.STRING,
      description:
        '감정 상태를 따뜻하게 표현한 짧은 한국어 문구 (18자 이내, 예: "불안하고 긴장된 마음", "깊은 외로움과 피로").',
    },
  },
};

const JOURNAL_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  required: ['encouragement', 'warmAffirmation', 'isCrisis', 'spawnLantern'],
  properties: {
    encouragement: {
      type: Type.STRING,
      description:
        '명상 후 마음 일기를 기록한 내담자에게 전하는 따뜻하고 진심 어린 한국어 응원 메시지 (2~3문장, 90~170자, 이모티콘/특수문자 없이 다정한 존댓말).',
    },
    warmAffirmation: {
      type: Type.STRING,
      description: '하단에 띄울 짧고 따뜻한 한 줄 응원 문구 (24자 이내).',
    },
    isCrisis: {
      type: Type.BOOLEAN,
      description:
        '일기 내용에 자살, 자해, 극단적 절망 신호가 감지되면 true.',
    },
    spawnLantern: {
      type: Type.BOOLEAN,
      description:
        '내담자의 마음을 응원하며 하늘로 한지 소원등을 띄워주면 좋을 때 true.',
    },
  },
};

function createGeminiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? {apiVersion} : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('overloaded') ||
    msg.includes('ECONNRESET')
  );
}

async function withTransientRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 2
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isTransientError(error) || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 500));
    }
  }
  throw lastError;
}

async function generateJsonWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
  }
) {
  const callModel = (model: string) =>
    ai.models.generateContent({
      model,
      contents: params.contents as Parameters<
        typeof ai.models.generateContent
      >[0]['contents'],
      config: {
        systemInstruction: params.systemInstruction,
        thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema,
      },
    });

  try {
    return await withTransientRetry(() => callModel(MODEL_NAME), 2);
  } catch (error) {
    if (!isTransientError(error)) throw error;
    console.warn(
      `[${MODEL_NAME}] temporarily unavailable (503), falling back to ${FALLBACK_MODEL_NAME}`
    );
    return await withTransientRetry(() => callModel(FALLBACK_MODEL_NAME), 2);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '1mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  app.post('/api/counsel', async (req, res) => {
    try {
      const body = (req.body ?? {}) as CounselRequestBody;
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!message) {
        res.status(400).json({error: '전달할 마음 이야기를 입력해 주세요.'});
        return;
      }

      const persona = body.persona ?? 'general';
      const theme = body.theme ?? 'forest';
      const voiceMode = Boolean(body.voiceMode);
      const history = Array.isArray(body.history) ? body.history.slice(-8) : [];

      const ai = createGeminiClient();
      const contents = [
        ...history
          .filter(
            (entry) =>
              entry &&
              typeof entry.text === 'string' &&
              entry.text.trim().length > 0
          )
          .map((entry) => ({
            role: entry.role === 'counselor' ? 'model' : 'user',
            parts: [{text: entry.text.slice(0, 600)}],
          })),
        {
          role: 'user',
          parts: [{text: message.slice(0, 800)}],
        },
      ];

      const response = await generateJsonWithFallback(ai, {
        contents,
        systemInstruction: buildSystemInstruction(persona, theme, voiceMode),
        responseSchema: RESPONSE_SCHEMA,
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('상담 응답을 생성하지 못했습니다.');
      }

      const parsed = JSON.parse(rawText) as {
        reply?: string;
        isCrisis?: boolean;
        suggestedBreathing?: string;
        warmAffirmation?: string;
        spawnLantern?: boolean;
        emotion?: string;
        emotionIntensity?: number;
        emotionSummary?: string;
      };

      const isCrisis = Boolean(parsed.isCrisis);
      const breathing =
        parsed.suggestedBreathing === '478' ||
        parsed.suggestedBreathing === 'box' ||
        parsed.suggestedBreathing === 'gentle'
          ? parsed.suggestedBreathing
          : '478';

      const parsedEmotion = VALID_EMOTIONS.includes(
        parsed.emotion as EmotionStateId
      )
        ? (parsed.emotion as EmotionStateId)
        : 'calm';
      const emotion: EmotionStateId = isCrisis ? 'distress' : parsedEmotion;

      const rawIntensity =
        typeof parsed.emotionIntensity === 'number' &&
        Number.isFinite(parsed.emotionIntensity)
          ? parsed.emotionIntensity
          : 0.65;
      const emotionIntensity = Math.max(
        0.2,
        Math.min(1.0, isCrisis ? Math.max(rawIntensity, 0.85) : rawIntensity)
      );

      res.json({
        reply:
          typeof parsed.reply === 'string' && parsed.reply.trim()
            ? parsed.reply.trim()
            : '이야기를 나눠주셔서 감사합니다. 잠시 함께 깊게 숨을 쉬어볼까요.',
        isCrisis,
        suggestedBreathing: breathing,
        warmAffirmation:
          typeof parsed.warmAffirmation === 'string' &&
          parsed.warmAffirmation.trim()
            ? parsed.warmAffirmation.trim()
            : '지금 이 순간, 숨 쉬고 있는 것만으로도 충분합니다.',
        spawnLantern: Boolean(parsed.spawnLantern),
        emotion,
        emotionIntensity,
        emotionSummary:
          typeof parsed.emotionSummary === 'string' &&
          parsed.emotionSummary.trim()
            ? parsed.emotionSummary.trim().slice(0, 32)
            : '당신의 마음을 따뜻하게 살피고 있어요',
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : '심리 상담 서버 처리 중 오류가 발생했습니다.';
      console.error('[/api/counsel] error:', error);
      res.status(500).json({error: message});
    }
  });

  app.post('/api/tts', async (req, res) => {
    try {
      const body = (req.body ?? {}) as TtsRequestBody;
      const rawText = typeof body.text === 'string' ? body.text.trim() : '';
      if (!rawText) {
        res.status(400).json({error: '음성으로 변환할 문장이 비어 있습니다.'});
        return;
      }

      const text = rawText.slice(0, 600);
      const emotion: EmotionStateId = VALID_EMOTIONS.includes(
        body.emotion as EmotionStateId
      )
        ? (body.emotion as EmotionStateId)
        : 'calm';

      const cacheKey = `${emotion}::${text}`;
      const cached = ttsCache.get(cacheKey);
      if (cached) {
        res.setHeader('Content-Type', cached.mimeType);
        res.setHeader('Cache-Control', 'no-store');
        res.send(cached.buffer);
        return;
      }

      const ai = createGeminiClient('v1beta');
      const response = await withTransientRetry(() =>
        ai.models.generateContent({
          model: TTS_MODEL_NAME,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text,
                  speechMetadata: {
                    style: EMOTION_VOICE_STYLES[emotion],
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {voiceName: TTS_VOICE_NAME},
              },
            },
          },
        })
      );

      const part = response.candidates?.[0]?.content?.parts?.[0];
      const base64Audio = part?.inlineData?.data;
      const mimeType = part?.inlineData?.mimeType || 'audio/wav';

      if (!base64Audio) {
        throw new Error('따뜻한 음성 오디오를 생성하지 못했습니다.');
      }

      const wavBuffer = Buffer.from(base64Audio, 'base64');
      if (ttsCache.size >= MAX_TTS_CACHE_SIZE) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
      }
      ttsCache.set(cacheKey, {buffer: wavBuffer, mimeType});

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Cache-Control', 'no-store');
      res.send(wavBuffer);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : '음성 합성 서버 처리 중 오류가 발생했습니다.';
      console.error('[/api/tts] error:', error);
      res.status(500).json({error: message});
    }
  });

  app.post('/api/journal/encourage', async (req, res) => {
    try {
      const body = (req.body ?? {}) as JournalRequestBody;
      const mood: EmotionStateId = VALID_EMOTIONS.includes(
        body.mood as EmotionStateId
      )
        ? (body.mood as EmotionStateId)
        : 'calm';
      const moodLabel =
        typeof body.moodLabel === 'string' && body.moodLabel.trim()
          ? body.moodLabel.trim().slice(0, 30)
          : mood;
      const note =
        typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
      const themeDesc =
        body.theme === 'ocean' ? '바다 치유 쉼터' : '산·숲 치유 쉼터';
      const breathingInfo =
        typeof body.breathingLabel === 'string' && body.breathingLabel.trim()
          ? `방금 "${body.breathingLabel.trim()}" 호흡 명상을 함께 했습니다.`
          : '방금 조용히 마음을 가다듬는 시간을 보냈습니다.';

      const userPrompt = [
        `공간: ${themeDesc}`,
        breathingInfo,
        `오늘 선택한 감정: ${moodLabel} (${mood})`,
        note
          ? `사용자가 남긴 짧은 마음 일기: "${note}"`
          : '사용자가 별도의 글 없이 오늘의 감정만 조용히 기록했습니다.',
      ].join('\n');

      const systemInstruction = [
        '당신은 "마음쉼터 XR"의 다정하고 온화한 한국어 심리 상담 동반자입니다.',
        '사용자가 명상 후 자신의 마음 상태를 짧게 기록(마음 일기)했습니다. 이 기록을 소중히 읽고 마음이 평안해지는 따뜻한 응원 메시지를 전해주세요.',
        '작성 원칙:',
        '1. 공허한 상투어("무조건 잘 될 거예요") 대신, 사용자가 선택한 감정과 적은 내용을 진심으로 헤아려 구체적으로 공감하고 따뜻하게 다독여 주세요.',
        '2. 눈으로 읽어도, 따뜻한 목소리로 들어도 포근하도록 2~3문장(약 90~170자)의 자연스러운 구어체 존댓말로 작성하고 이모티콘이나 특수기호는 쓰지 마세요.',
        '3. 만약 일기 내용에 자살, 자해, 삶을 포기하고 싶다는 극심한 고통이 담겼다면 isCrisis를 true로 설정하고, 따뜻한 공감과 함께 24시간 자살예방 상담전화 109로 언제든 연결될 수 있음을 차분히 안내하세요.',
      ].join('\n');

      const ai = createGeminiClient();
      const response = await generateJsonWithFallback(ai, {
        contents: [{role: 'user', parts: [{text: userPrompt}]}],
        systemInstruction,
        responseSchema: JOURNAL_RESPONSE_SCHEMA,
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('응원 메시지를 생성하지 못했습니다.');
      }

      const parsed = JSON.parse(rawText) as {
        encouragement?: string;
        warmAffirmation?: string;
        isCrisis?: boolean;
        spawnLantern?: boolean;
      };

      res.json({
        encouragement:
          typeof parsed.encouragement === 'string' &&
          parsed.encouragement.trim()
            ? parsed.encouragement.trim()
            : '오늘 느낀 감정을 솔직하게 들여다보고 기록해 주셔서 고맙습니다. 잠시 멈춰 숨을 고른 이 시간이 당신의 마음에 작은 온기가 되기를 바랍니다.',
        warmAffirmation:
          typeof parsed.warmAffirmation === 'string' &&
          parsed.warmAffirmation.trim()
            ? parsed.warmAffirmation.trim().slice(0, 36)
            : '오늘의 마음을 기록한 당신을 진심으로 응원합니다.',
        isCrisis: Boolean(parsed.isCrisis),
        spawnLantern:
          typeof parsed.spawnLantern === 'boolean' ? parsed.spawnLantern : true,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : '마음 일기 응원 메시지 생성 중 오류가 발생했습니다.';
      console.error('[/api/journal/encourage] error:', error);
      res.status(500).json({error: message});
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Maeum Sanctuary XR server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();

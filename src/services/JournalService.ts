import type {
  EmotionStateId,
  JournalEncouragementResponse,
  JournalEntry,
  SanctuaryThemeId,
} from '../types.ts';

const STORAGE_KEY = 'maeum_sanctuary_mind_diary_v1';
const MAX_SAVED_ENTRIES = 30;

/**
 * Manages post-meditation mind diary persistence (device-local storage for privacy)
 * and server-side Gemini warm encouragement generation.
 */
export class JournalService {
  loadEntries(): JournalEntry[] {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is JournalEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as JournalEntry).id === 'string' &&
          typeof (item as JournalEntry).mood === 'string' &&
          typeof (item as JournalEntry).encouragement === 'string'
      );
    } catch {
      return [];
    }
  }

  saveEntry(entry: JournalEntry): JournalEntry[] {
    const existing = this.loadEntries();
    const updated = [entry, ...existing].slice(0, MAX_SAVED_ENTRIES);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch (error) {
      console.warn('Could not persist mind diary to localStorage:', error);
    }
    return updated;
  }

  async requestEncouragement(params: {
    mood: EmotionStateId;
    moodLabel: string;
    note: string;
    theme: SanctuaryThemeId;
    breathingLabel?: string;
  }): Promise<JournalEncouragementResponse> {
    const response = await fetch('/api/journal/encourage', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(params),
    });

    const data = (await response.json().catch(() => ({}))) as Partial<
      JournalEncouragementResponse & {error: string}
    >;

    if (!response.ok) {
      throw new Error(
        data.error ||
          '응원 메시지를 생성하는 데 잠시 지연이 생겼습니다. 잠시 후 다시 시도해 주세요.'
      );
    }

    return {
      encouragement:
        data.encouragement ??
        '오늘의 마음을 솔직하게 마주하고 기록해 주셔서 고맙습니다. 지금 이 숨결 그대로 충분히 잘 해내고 계세요.',
      warmAffirmation:
        data.warmAffirmation ??
        '오늘의 마음을 기록한 것만으로도 큰 용기입니다.',
      isCrisis: Boolean(data.isCrisis),
      spawnLantern: Boolean(data.spawnLantern),
    };
  }
}

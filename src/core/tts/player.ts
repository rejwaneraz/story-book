/**
 * Platform-independent read-along player. It speaks one small chunk at a time,
 * so pause/resume works the same on every engine.
 */
import type { TextToSpeechAdapter, TtsVoice } from '../../platform/adapters/types';
import type { AudioPrefs, Book, BookContent } from '../../models';
import { chapterAt, chunkText, progressOf, splitByScript } from '../../utils/text';
import type { LibraryRepository } from '../database/repository';

export type PlayerNotice = null | 'unsupported' | 'no-bn-voice' | 'no-en-voice' | 'error' | 'finished';

export interface PlayerState {
  book: Book | null;
  content: BookContent | null;
  status: 'idle' | 'playing' | 'paused';
  paragraph: number;
  char: number;
  notice: PlayerNotice;
  sleep: { until: number } | 'chapter' | null;
}

const idle: PlayerState = { book: null, content: null, status: 'idle', paragraph: 0, char: 0, notice: null, sleep: null };

interface Unit {
  lang: 'bn' | 'en';
  text: string;
  offset: number;
}

export function speechUnits(paragraph: string): Unit[] {
  let offset = 0;
  const units: Unit[] = [];
  for (const chunk of chunkText(paragraph, 180)) {
    for (const run of splitByScript(chunk)) {
      units.push({ ...run, offset });
      offset += run.text.length;
    }
  }
  return units;
}

export function pickVoice(voices: TtsVoice[], lang: 'bn' | 'en', preferred: string, allowOnline: boolean): TtsVoice | undefined {
  const usable = voices.filter((v) => v.lang.toLowerCase().startsWith(lang) && (allowOnline || v.local));
  return usable.find((v) => v.id === preferred) ?? usable.find((v) => v.local) ?? usable[0];
}

export class Player {
  private state: PlayerState = idle;
  private listeners = new Set<() => void>();
  private repo: LibraryRepository | null = null;
  private prefs!: AudioPrefs;
  private units: Unit[] = [];
  private unit = 0;
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private tts: TextToSpeechAdapter) {}

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  getState = () => this.state;
  get source() {
    return this.repo;
  }
  private set(patch: Partial<PlayerState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  async load(repo: LibraryRepository, bookId: string, from?: number) {
    const same = this.repo === repo && this.state.book?.id === bookId;
    // A paused player re-syncs with wherever the reader has got to since.
    if (same && from === undefined && this.state.status === 'playing') return;
    if (!same) this.stop();
    const [book, content, prefs] = await Promise.all([repo.getBook(bookId), repo.getContent(bookId), repo.getPrefs()]);
    if (!book || !content) return;
    this.repo = repo;
    this.prefs = prefs.audio;
    const paragraph = Math.min(from ?? book.lastReadPosition.paragraph, content.paragraphs.length - 1);
    const char = from === undefined ? book.lastReadPosition.char : 0;
    const wasPlaying = same && this.state.status === 'playing';
    this.generation++;
    this.tts.cancel();
    this.set({ book, content, paragraph, char, status: wasPlaying ? 'playing' : 'paused', notice: null });
    this.prepare(char);
    if (wasPlaying) this.speak();
  }

  setPrefs(prefs: AudioPrefs) {
    this.prefs = prefs;
    if (this.state.status === 'playing') this.restart();
  }

  private prepare(char: number) {
    this.units = speechUnits(this.state.content!.paragraphs[this.state.paragraph] ?? '');
    let i = 0;
    while (i + 1 < this.units.length && this.units[i + 1].offset <= char) i++;
    this.unit = i;
  }

  play() {
    if (!this.state.content) return;
    if (!this.tts.isSupported()) return this.set({ notice: 'unsupported' });
    this.set({ status: 'playing', notice: null });
    this.repo?.updateBook(this.state.book!.id, { lastPlayedAt: Date.now() }).catch(() => {});
    this.persist(true);
    this.speak();
  }

  private restart() {
    this.generation++;
    this.tts.cancel();
    this.speak();
  }

  private speak() {
    const unit = this.units[this.unit];
    if (!unit) return this.advance();
    const generation = ++this.generation;
    const voices = this.tts.getVoices();
    const voice = pickVoice(voices, unit.lang, unit.lang === 'bn' ? this.prefs.voiceBn : this.prefs.voiceEn, this.prefs.allowOnlineVoices);
    // An empty list can mean "not reported"; a populated list without the
    // language means it is not installed. Restricted mode never guesses.
    if (!voice && (voices.length > 0 || !this.prefs.allowOnlineVoices)) {
      this.set({ status: 'paused', notice: unit.lang === 'bn' ? 'no-bn-voice' : 'no-en-voice' });
      return;
    }
    this.set({ char: unit.offset });
    this.tts.speak(unit.text, {
      lang: unit.lang === 'bn' ? 'bn-BD' : 'en-US',
      voiceId: voice?.id,
      rate: this.prefs.rate,
      pitch: this.prefs.pitch,
      onEnd: () => {
        if (generation !== this.generation) return;
        this.unit++;
        this.speak();
      },
      onError: () => {
        // With no voices reported at all, a failure means none is installed.
        if (generation === this.generation) this.set({ status: 'paused', notice: voices.length ? 'error' : unit.lang === 'bn' ? 'no-bn-voice' : 'no-en-voice' });
      },
    });
  }

  private advance() {
    const { content, paragraph, sleep } = this.state;
    if (!content) return;
    const next = paragraph + 1;
    if (next >= content.paragraphs.length) {
      this.set({ status: 'paused', notice: 'finished', char: content.paragraphs[paragraph].length });
      this.persist(false);
      return;
    }
    const endOfChapter = sleep === 'chapter' && chapterAt(content.chapters, next) !== chapterAt(content.chapters, paragraph);
    this.moveTo(next, false);
    if (endOfChapter) {
      this.set({ sleep: null });
      this.pause();
    } else this.speak();
  }

  private moveTo(paragraph: number, speak = true) {
    this.generation++;
    this.set({ paragraph, char: 0, notice: null });
    this.prepare(0);
    this.persist(false);
    if (speak && this.state.status === 'playing') {
      this.tts.cancel();
      this.speak();
    }
  }

  seek(paragraph: number) {
    const max = (this.state.content?.paragraphs.length ?? 1) - 1;
    this.moveTo(Math.max(0, Math.min(max, paragraph)));
  }
  next() {
    this.seek(this.state.paragraph + 1);
  }
  previous() {
    this.seek(this.state.paragraph - 1);
  }

  /** Approximate: speech engines expose no time axis, so this moves by characters. */
  skip(seconds: number) {
    const { content } = this.state;
    if (!content) return;
    let { paragraph, char } = this.state;
    char += Math.round(seconds * 14 * this.prefs.rate);
    while (char < 0 && paragraph > 0) char += content.paragraphs[--paragraph].length;
    while (paragraph < content.paragraphs.length - 1 && char >= content.paragraphs[paragraph].length) char -= content.paragraphs[paragraph++].length;
    char = Math.max(0, Math.min(char, content.paragraphs[paragraph].length - 1));
    this.generation++;
    this.set({ paragraph, notice: null });
    this.prepare(char);
    this.set({ char: this.units[this.unit]?.offset ?? 0 });
    this.persist(false);
    if (this.state.status === 'playing') this.restart();
  }

  pause() {
    this.generation++;
    this.tts.cancel();
    if (this.state.book) {
      this.set({ status: 'paused' });
      this.persist(false);
    }
  }
  toggle() {
    if (this.state.status === 'playing') this.pause();
    else this.play();
  }

  setSleep(value: number | 'chapter' | null) {
    clearTimeout(this.timer);
    if (typeof value === 'number') {
      this.timer = setTimeout(() => {
        this.pause();
        this.set({ sleep: null });
      }, value * 60_000);
      this.set({ sleep: { until: Date.now() + value * 60_000 } });
    } else this.set({ sleep: value });
  }

  private persist(log: boolean) {
    const { book, content, paragraph, char } = this.state;
    if (!book || !content || !this.repo) return;
    const readingProgress = progressOf(content.paragraphs, paragraph, char);
    this.repo.updateBook(book.id, { lastReadPosition: { paragraph, char }, readingProgress }).catch(() => {});
    if (log) this.repo.addHistory({ bookId: book.id, title: book.title, action: 'listen', progress: readingProgress, at: Date.now() }).catch(() => {});
  }

  /** Stops speech and forgets the loaded text. */
  stop() {
    this.generation++;
    this.tts.cancel();
    clearTimeout(this.timer);
    this.repo = null;
    this.units = [];
    this.set(idle);
  }
}

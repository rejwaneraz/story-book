import { BookOpen, Pause, Play, RotateCcw, RotateCw, SkipBack, SkipForward, SlidersHorizontal, Timer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp, usePlayer, useRepo } from '../../app/context';
import { BookCover } from '../../components/books/books';
import { Button, IconButton, Screen, Sheet } from '../../components/common/ui';
import type { LibraryPrefs } from '../../models';
import { cn } from '../../utils/cn';
import { chapterAt, progressOf } from '../../utils/text';
import { SPEEDS, VoiceSettings } from './AudioSettings';

export default function PlayerScreen({ id }: { id: string }) {
  const { t, go, back, player } = useApp();
  const repo = useRepo();
  const state = usePlayer();
  const [prefs, setPrefs] = useState<LibraryPrefs>();
  const [voices, setVoices] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    player.load(repo, id);
    repo.getPrefs().then(setPrefs, () => {});
    const timer = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(timer);
  }, [repo, id]);

  const { book, content, status, paragraph, char, notice, sleep } = state;
  if (!book || !content || book.id !== id || !prefs) return <Screen back>{null}</Screen>;

  const update = (audio: LibraryPrefs['audio']) => {
    setPrefs({ ...prefs, audio });
    player.setPrefs(audio);
    repo.getPrefs().then((p) => repo.savePrefs({ ...p, audio }));
  };
  const chapter = content.chapters[chapterAt(content.chapters, paragraph)];
  const progress = progressOf(content.paragraphs, paragraph, char);
  const notices = {
    unsupported: t('This browser cannot read aloud.', 'এই ব্রাউজার পড়ে শোনাতে পারে না।'),
    'no-bn-voice': t('Bangla voice unavailable. Install one in your device’s speech settings, or check voice settings.', 'বাংলা ভয়েস নেই। ডিভাইসের স্পিচ সেটিংসে ইনস্টল করুন অথবা ভয়েস সেটিংস দেখুন।'),
    'no-en-voice': t('English voice unavailable. Check voice settings.', 'ইংরেজি ভয়েস নেই। ভয়েস সেটিংস দেখুন।'),
    error: t('The voice stopped unexpectedly. Try another voice.', 'ভয়েস হঠাৎ থেমে গেছে। অন্য ভয়েস চেষ্টা করুন।'),
    finished: t('You reached the end.', 'গল্প শেষ।'),
  };

  return (
    <Screen
      back
      title=""
      action={
        <>
          <IconButton label={t('Read along', 'সাথে পড়ুন')} onClick={() => go({ name: 'reader', id, paragraph })}>
            <BookOpen size={20} />
          </IconButton>
          <IconButton label={t('Voice settings', 'ভয়েস সেটিংস')} onClick={() => setVoices(true)}>
            <SlidersHorizontal size={20} />
          </IconButton>
        </>
      }
    >
      <div className="mx-auto max-w-md text-center">
        <div className="relative mx-auto w-40 sm:w-48">
          <div className="absolute -inset-8 rounded-full bg-gold/15 blur-3xl" />
          <BookCover book={book} className="relative" />
        </div>
        <h1 className="mt-6 line-clamp-2 font-display text-2xl">{book.title}</h1>
        <p className="mt-1 truncate text-sm text-muted">{chapter.title}</p>
        <p className="mt-5 line-clamp-3 min-h-[4.5rem] font-display leading-6 text-ink/80" dir="auto">
          {content.paragraphs[paragraph].slice(Math.max(0, char - 10))}
        </p>
        {notice && (
          <p role="status" className="mt-3 rounded-xl bg-elevated px-4 py-3 text-sm">
            {notices[notice]}
          </p>
        )}

        <input type="range" className="mt-6 w-full" min={0} max={content.paragraphs.length - 1} value={paragraph} onChange={(e) => player.seek(Number(e.target.value))} aria-label={t('Position', 'অবস্থান')} />
        <div className="flex justify-between text-xs text-muted">
          <span>
            {t('Paragraph', 'অনুচ্ছেদ')} {paragraph + 1} / {content.paragraphs.length}
          </span>
          <span>{Math.round(progress * 100)}%</span>
        </div>

        <div className="mt-5 flex items-center justify-center gap-1 sm:gap-3">
          <IconButton label={t('Previous paragraph', 'আগের অনুচ্ছেদ')} onClick={() => player.previous()}>
            <SkipBack />
          </IconButton>
          <IconButton label={t('Back about 10 seconds', 'প্রায় ১০ সেকেন্ড পেছনে')} onClick={() => player.skip(-10)}>
            <RotateCcw />
          </IconButton>
          <button aria-label={status === 'playing' ? t('Pause', 'থামান') : t('Play', 'চালান')} onClick={() => player.toggle()} className="mx-2 grid size-18 place-items-center rounded-full bg-gold text-ongold shadow-lg shadow-gold/20">
            {status === 'playing' ? <Pause size={30} className="fill-current" /> : <Play size={30} className="ml-1 fill-current" />}
          </button>
          <IconButton label={t('Forward about 10 seconds', 'প্রায় ১০ সেকেন্ড সামনে')} onClick={() => player.skip(10)}>
            <RotateCw />
          </IconButton>
          <IconButton label={t('Next paragraph', 'পরের অনুচ্ছেদ')} onClick={() => player.next()}>
            <SkipForward />
          </IconButton>
        </div>
        <Button
          variant="ghost"
          className="mt-2"
          onClick={() => {
            player.stop();
            back();
          }}
        >
          {t('Stop', 'বন্ধ করুন')}
        </Button>

        <div className="mt-4 flex justify-between border-t border-line pt-4" role="group" aria-label={t('Playback speed', 'গতি')}>
          {SPEEDS.map((s) => (
            <button key={s} aria-pressed={prefs.audio.rate === s} onClick={() => update({ ...prefs.audio, rate: s })} className={cn('min-h-9 rounded-full px-2 text-xs', prefs.audio.rate === s ? 'bg-gold font-semibold text-ongold' : 'text-muted')}>
              {s}×
            </button>
          ))}
        </div>
        <label className="mt-4 flex items-center gap-3 text-sm">
          <Timer size={18} className="text-accent" />
          <span>{t('Sleep timer', 'স্লিপ টাইমার')}</span>
          <select
            className="field ml-auto !w-auto"
            value={sleep === null ? '' : sleep === 'chapter' ? 'chapter' : 'on'}
            onChange={(e) => player.setSleep(e.target.value === '' ? null : e.target.value === 'chapter' ? 'chapter' : Number(e.target.value))}
          >
            <option value="">{t('Off', 'বন্ধ')}</option>
            {sleep && typeof sleep === 'object' && (
              <option value="on">
                {Math.max(1, Math.ceil((sleep.until - Date.now()) / 60_000))} {t('min left', 'মিনিট বাকি')}
              </option>
            )}
            {[5, 10, 15, 30, 45, 60].map((m) => (
              <option key={m} value={m}>
                {m} {t('minutes', 'মিনিট')}
              </option>
            ))}
            <option value="chapter">{t('End of chapter', 'অধ্যায় শেষে')}</option>
          </select>
        </label>
        <p className="mt-5 text-xs text-muted">
          {t('±10s is approximate. In a browser, audio may pause when the screen is off.', '±১০ সেকেন্ড আনুমানিক। ব্রাউজারে স্ক্রিন বন্ধ হলে অডিও থেমে যেতে পারে।')}
        </p>
      </div>
      <Sheet open={voices} onClose={() => setVoices(false)} title={t('Voice settings', 'ভয়েস সেটিংস')}>
        <VoiceSettings value={prefs.audio} onChange={update} isPrivate={repo.kind === 'vault'} />
      </Sheet>
    </Screen>
  );
}

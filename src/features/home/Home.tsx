import { BookOpen, Plus, Search, Settings, Sparkles } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useApp, useBooks, useRepo } from '../../app/context';
import { BookCover, Progress, Shelf } from '../../components/books/books';
import { Logo } from '../../components/common/Logo';
import { Button, IconButton, Screen } from '../../components/common/ui';
import { loadSamples } from '../library/samples';

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-9">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="font-display text-lg">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function Home() {
  const app = useApp();
  const repo = useRepo();
  const books = useBooks();
  const [busy, setBusy] = useState(false);
  const { t, go, prefs } = app;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? t('Good morning', 'সুপ্রভাত') : hour < 17 ? t('Good afternoon', 'শুভ অপরাহ্ন') : t('Good evening', 'শুভ সন্ধ্যা');

  const by = (key: 'lastOpenedAt' | 'createdAt' | 'lastPlayedAt') => [...(books ?? [])].filter((b) => b[key]).sort((a, b) => b[key] - a[key]);
  const current = by('lastOpenedAt').find((b) => b.readingProgress < 0.995);
  const favourites = books?.filter((b) => b.favourite) ?? [];
  const played = by('lastPlayedAt').slice(0, 12);

  return (
    <Screen wide>
      <header className="flex min-h-20 items-center justify-between gap-2">
        <Logo
          mode={prefs.gesture === 'logo-hold' ? 'hold' : prefs.gesture === 'logo-taps' ? 'taps' : 'off'}
          onTrigger={() => go({ name: 'unlock' })}
        />
        <div className="flex">
          <IconButton label={t('Search books', 'বই খুঁজুন')} onClick={() => go({ name: 'library', search: true })}>
            <Search size={20} />
          </IconButton>
          <IconButton label={t('Settings', 'সেটিংস')} onClick={() => app.tab({ name: 'settings' })} className="md:hidden">
            <Settings size={20} />
          </IconButton>
        </div>
      </header>

      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{greeting}</p>
          <p className="mt-1 font-display text-2xl md:text-3xl">{t('Your stories are waiting.', 'আপনার গল্পেরা অপেক্ষায়।')}</p>
        </div>
        <Button variant="gold" onClick={() => go({ name: 'import' })}>
          <Plus size={17} /> {t('Import Book', 'বই যোগ করুন')}
        </Button>
      </div>

      {books?.length === 0 && (
        <div className="mt-12 border-y border-line py-12 text-center">
          <BookOpen className="mx-auto text-accent" />
          <p className="mx-auto mt-4 max-w-sm text-sm leading-relaxed text-muted">
            {t('Your library is empty. Import a book, or try a few short sample stories in Bangla and English.', 'লাইব্রেরি ফাঁকা। একটি বই যোগ করুন, অথবা বাংলা ও ইংরেজি নমুনা গল্প দিয়ে শুরু করুন।')}
          </p>
          <Button
            className="mt-5"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await loadSamples(repo).catch(() => app.toast(t('Could not add samples.', 'নমুনা যোগ করা যায়নি।')));
              setBusy(false);
            }}
          >
            <Sparkles size={16} /> {t('Add sample stories', 'নমুনা গল্প যোগ করুন')}
          </Button>
        </div>
      )}

      {current && (
        <Section title={t('Continue Reading', 'পড়া চালিয়ে যান')}>
          <button className="flex w-full max-w-xl items-center gap-5 rounded-2xl bg-surface p-4 text-left" onClick={() => go({ name: 'reader', id: current.id })}>
            <BookCover book={current} className="w-20 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-xl">{current.title}</div>
              <div className="truncate text-sm text-muted">{current.author || current.format.toUpperCase()}</div>
              <Progress value={current.readingProgress} className="mt-5" />
              <div className="mt-2 text-xs text-accent">{Math.round(current.readingProgress * 100)}%</div>
            </div>
          </button>
        </Section>
      )}

      {!!books?.length && (
        <>
          <Section title={t('Recently Added', 'সদ্য যোগ করা')}>
            <Shelf books={by('createdAt').slice(0, 12)} />
          </Section>
          {favourites.length > 0 && (
            <Section title={t('Favourite Stories', 'প্রিয় গল্প')} action={<Button variant="ghost" onClick={() => go({ name: 'library', filter: 'favourites' })}>{t('See all', 'সব দেখুন')}</Button>}>
              <Shelf books={favourites.slice(0, 12)} />
            </Section>
          )}
          {played.length > 0 && (
            <Section title={t('Recently Played', 'সদ্য শোনা')}>
              <Shelf books={played} />
            </Section>
          )}
          <Section title={t('Your Library', 'আপনার লাইব্রেরি')}>
            <button className="flex w-full items-center justify-between border-y border-line py-5 text-left" onClick={() => app.tab({ name: 'library' })}>
              <span className="text-sm text-muted">
                {books.length} {t('books', 'টি বই')} · {books.reduce((n, b) => n + b.wordCount, 0).toLocaleString(prefs.uiLang === 'bn' ? 'bn-BD' : 'en-US')} {t('words', 'শব্দ')}
              </span>
              <span className="text-sm text-accent">{t('Browse', 'দেখুন')} →</span>
            </button>
          </Section>
        </>
      )}
    </Screen>
  );
}

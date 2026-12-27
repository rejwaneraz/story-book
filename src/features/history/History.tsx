import { Bookmark, BookOpen, Clock3, Headphones } from 'lucide-react';
import { useState } from 'react';
import { useApp, useRepo, useRepoData } from '../../app/context';
import { Button, Empty, Screen, Segmented } from '../../components/common/ui';

export default function History() {
  const { t, go, prefs } = useApp();
  const repo = useRepo();
  const [tab, setTab] = useState<'history' | 'marks'>('history');
  const history = useRepoData((r) => r.getHistory());
  const marks = useRepoData(async (r) => {
    const books = await r.listBooks();
    const all = await Promise.all(books.map(async (b) => (await r.getMarks(b.id)).map((m) => ({ ...m, book: b.title }))));
    return all.flat().sort((a, b) => b.createdAt - a.createdAt);
  });
  const locale = prefs.uiLang === 'bn' ? 'bn-BD' : undefined;

  return (
    <Screen title={t('History', 'ইতিহাস')} action={tab === 'history' && !!history?.length && <Button variant="ghost" onClick={() => repo.clearHistory()}>{t('Clear', 'মুছুন')}</Button>}>
      <div className="mt-2">
        <Segmented<'history' | 'marks'> value={tab} onChange={setTab} options={[['history', t('Reading history', 'পড়ার ইতিহাস')], ['marks', t('Bookmarks', 'বুকমার্ক')]]} />
      </div>
      {tab === 'history' &&
        (history?.length === 0 ? (
          <Empty icon={<Clock3 />} title={t('No history yet', 'এখনও কিছু নেই')} />
        ) : (
          history?.map((h) => (
            <button key={h.id} className="flex w-full items-center gap-4 border-b border-line py-4 text-left" onClick={() => go({ name: 'details', id: h.bookId })}>
              {h.action === 'read' ? <BookOpen size={18} className="text-accent" /> : <Headphones size={18} className="text-accent" />}
              <div className="min-w-0 flex-1">
                <div className="truncate">{h.title}</div>
                <div className="text-xs text-muted">
                  {h.action === 'read' ? t('Read', 'পড়া') : t('Listened', 'শোনা')} · {new Date(h.at).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
                </div>
              </div>
            </button>
          ))
        ))}
      {tab === 'marks' &&
        (marks?.length === 0 ? (
          <Empty icon={<Bookmark />} title={t('No bookmarks yet', 'কোনো বুকমার্ক নেই')} />
        ) : (
          marks?.map((m) => (
            <button key={m.id} className="block w-full border-b border-line py-4 text-left" onClick={() => go({ name: 'reader', id: m.bookId, paragraph: m.paragraph })}>
              <div className="line-clamp-2 font-display">{m.text}</div>
              <div className="mt-1 text-xs text-muted">
                {m.book} · {m.type === 'bookmark' ? t('Bookmark', 'বুকমার্ক') : t('Highlight', 'হাইলাইট')}
              </div>
            </button>
          ))
        ))}
    </Screen>
  );
}

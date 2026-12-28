import { Grid2X2, Heart, Library as LibraryIcon, List, Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useKept } from '../../app/kept';
import { useApp, useBooks } from '../../app/context';
import { BookCollection } from '../../components/books/books';
import { Button, Empty, IconButton, Screen } from '../../components/common/ui';
import type { Book } from '../../models';

type Sort = 'recent' | 'added' | 'title' | 'author' | 'progress';

export default function Library({ favouritesOnly, focusSearch }: { favouritesOnly?: boolean; focusSearch?: boolean }) {
  const { t, go, prefs, setPrefs } = useApp();
  const books = useBooks();
  const [input, setInput] = useKept(`q${favouritesOnly}`, '');
  const [query, setQuery] = useState(() => input.normalize('NFC').trim().toLowerCase());
  const [sort, setSort] = useKept<Sort>(`s${favouritesOnly}`, 'added');
  const [filter, setFilter] = useKept(`f${favouritesOnly}`, 'all');

  useEffect(() => {
    const id = setTimeout(() => setQuery(input.normalize('NFC').trim().toLowerCase()), 200);
    return () => clearTimeout(id);
  }, [input]);

  const categories = [...new Set(books?.map((b) => b.category).filter(Boolean))];
  const shown = useMemo(() => {
    const match = (b: Book) =>
      (!favouritesOnly || b.favourite) &&
      (!query || `${b.title}\n${b.author}\n${b.category}`.toLowerCase().includes(query)) &&
      (filter === 'all' ||
        (filter === 'fav' && b.favourite) ||
        (filter === 'reading' && b.readingProgress > 0 && b.readingProgress < 0.995) ||
        (filter === 'unread' && b.readingProgress === 0) ||
        (filter === 'finished' && b.readingProgress >= 0.995) ||
        filter === `lang:${b.language}` ||
        filter === `cat:${b.category}`);
    const order: Record<Sort, (a: Book, b: Book) => number> = {
      recent: (a, b) => b.lastOpenedAt - a.lastOpenedAt,
      added: (a, b) => b.createdAt - a.createdAt,
      title: (a, b) => a.title.localeCompare(b.title, 'bn'),
      author: (a, b) => a.author.localeCompare(b.author, 'bn'),
      progress: (a, b) => b.readingProgress - a.readingProgress,
    };
    return (books ?? []).filter(match).sort(order[sort]);
  }, [books, query, sort, filter, favouritesOnly]);

  return (
    <Screen
      wide
      title={favouritesOnly ? t('Favourites', 'প্রিয়') : t('Library', 'লাইব্রেরি')}
      action={
        <>
          <IconButton label={t('Toggle grid or list', 'গ্রিড বা তালিকা')} onClick={() => setPrefs({ libraryView: prefs.libraryView === 'grid' ? 'list' : 'grid' })}>
            {prefs.libraryView === 'grid' ? <List size={20} /> : <Grid2X2 size={20} />}
          </IconButton>
          <Button variant="gold" onClick={() => go({ name: 'import' })}>
            <Plus size={16} /> {t('Import', 'যোগ')}
          </Button>
        </>
      }
    >
      <div className="mt-2 flex flex-wrap gap-2">
        <label className="relative min-w-52 flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input autoFocus={focusSearch} className="field !pl-10" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('Search title, author, category', 'শিরোনাম, লেখক, বিভাগ খুঁজুন')} aria-label={t('Search books', 'বই খুঁজুন')} />
        </label>
        <select className="field !w-auto flex-1 sm:flex-none" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t('Filter', 'ফিল্টার')}>
          <option value="all">{t('All books', 'সব বই')}</option>
          <option value="reading">{t('Reading', 'পড়ছি')}</option>
          <option value="unread">{t('Unread', 'পড়া হয়নি')}</option>
          <option value="finished">{t('Finished', 'শেষ')}</option>
          <option value="fav">{t('Favourites', 'প্রিয়')}</option>
          <option value="lang:bn">বাংলা</option>
          <option value="lang:en">English</option>
          <option value="lang:mixed">{t('Mixed', 'মিশ্র')}</option>
          {categories.map((c) => (
            <option key={c} value={`cat:${c}`}>
              {c}
            </option>
          ))}
        </select>
        <select className="field !w-auto flex-1 sm:flex-none" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t('Sort', 'সাজান')}>
          <option value="added">{t('Recently added', 'সদ্য যোগ')}</option>
          <option value="recent">{t('Recently read', 'সদ্য পড়া')}</option>
          <option value="title">{t('Title', 'শিরোনাম')}</option>
          <option value="author">{t('Author', 'লেখক')}</option>
          <option value="progress">{t('Progress', 'অগ্রগতি')}</option>
        </select>
      </div>
      <div className="mt-6">
        {books && shown.length === 0 ? (
          <Empty
            icon={favouritesOnly ? <Heart /> : <LibraryIcon />}
            title={books.length ? t('Nothing matches', 'কিছু পাওয়া যায়নি') : t('No books yet', 'এখনও কোনো বই নেই')}
            text={books.length ? undefined : t('Import a TXT, PDF, DOCX, EPUB, RTF or HTML file.', 'TXT, PDF, DOCX, EPUB, RTF বা HTML ফাইল যোগ করুন।')}
          />
        ) : (
          <BookCollection key={`${query}|${filter}|${sort}`} books={shown} view={prefs.libraryView} />
        )}
      </div>
    </Screen>
  );
}

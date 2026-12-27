import { motion } from 'framer-motion';
import { BookOpen, Download, Headphones, Heart, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useApp, useRepo, useRepoData } from '../../app/context';
import { BookCover, Progress } from '../../components/books/books';
import { Button, Screen, Sheet } from '../../components/common/ui';
import { bookToText, safeName } from '../../core/backup/backupService';
import { fileStorage } from '../../platform/web';

export default function Details({ id }: { id: string }) {
  const { t, go, back, player, prefs } = useApp();
  const repo = useRepo();
  const book = useRepoData((r) => r.getBook(id).then((b) => b ?? null), id);
  const [editing, setEditing] = useState<{ title: string; author: string; category: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  if (!book) return <Screen back title={book === null ? t('Book not found', 'বই পাওয়া যায়নি') : ''}>{null}</Screen>;

  const minutes = Math.max(1, Math.round(book.wordCount / 190));
  const n = (v: number) => v.toLocaleString(prefs.uiLang === 'bn' ? 'bn-BD' : 'en-US');
  const facts: [string, string][] = [
    [t('Format', 'ফরম্যাট'), book.format.toUpperCase()],
    [t('Words', 'শব্দ'), n(book.wordCount)],
    [t('Reading time', 'পড়ার সময়'), `${n(minutes)} ${t('min', 'মিনিট')}`],
    [t('Chapters', 'অধ্যায়'), n(book.chapterCount)],
  ];

  return (
    <Screen back>
      <div className="flex flex-col items-center text-center">
        <motion.div initial={{ rotateY: -18, opacity: 0 }} animate={{ rotateY: 0, opacity: 1 }} transition={{ duration: 0.5 }} className="w-40" style={{ perspective: 800 }}>
          <BookCover book={book} />
        </motion.div>
        <h1 className="mt-6 font-display text-2xl">{book.title}</h1>
        <p className="mt-1 text-sm text-muted">{book.author || t('Unknown author', 'অজানা লেখক')}</p>
        {book.category && <p className="mt-1 text-xs text-accent">{book.category}</p>}
        <Progress value={book.readingProgress} className="mt-5 max-w-48" />
        <p className="mt-2 text-xs text-muted">{Math.round(book.readingProgress * 100)}%</p>
        <div className="mt-6 flex gap-3">
          <Button variant="gold" className="px-8" onClick={() => go({ name: 'reader', id })}>
            <BookOpen size={17} /> {t('Read', 'পড়ুন')}
          </Button>
          <Button className="px-8" onClick={() => go({ name: 'player', id })}>
            <Headphones size={17} /> {t('Listen', 'শুনুন')}
          </Button>
        </div>
      </div>
      <dl className="mt-9 grid grid-cols-2 gap-y-5 border-y border-line py-5 text-center sm:grid-cols-4">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="mt-1">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button variant="ghost" aria-pressed={book.favourite} onClick={() => repo.updateBook(id, { favourite: !book.favourite })}>
          <Heart size={16} className={book.favourite ? 'fill-gold' : ''} /> {book.favourite ? t('Favourited', 'প্রিয়তে আছে') : t('Favourite', 'প্রিয়')}
        </Button>
        <Button variant="ghost" onClick={() => setEditing({ title: book.title, author: book.author, category: book.category })}>
          <Pencil size={16} /> {t('Edit details', 'তথ্য সম্পাদনা')}
        </Button>
        {repo.kind === 'public' && (
          <Button
            variant="ghost"
            onClick={async () => {
              const content = await repo.getContent(id);
              if (content) fileStorage.saveFile(`${safeName(book.title)}.txt`, new Blob([bookToText(content)], { type: 'text/plain;charset=utf-8' }));
            }}
          >
            <Download size={16} /> {t('Export TXT', 'TXT রপ্তানি')}
          </Button>
        )}
        <Button variant="ghost" className="!text-danger" onClick={() => setConfirm(true)}>
          <Trash2 size={16} /> {t('Delete', 'মুছুন')}
        </Button>
      </div>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={t('Edit details', 'তথ্য সম্পাদনা')}>
        {editing && (
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              await repo.updateBook(id, { title: editing.title.trim() || book.title, author: editing.author.trim(), category: editing.category.trim(), updatedAt: Date.now() });
              setEditing(null);
            }}
          >
            {(['title', 'author', 'category'] as const).map((key) => (
              <label key={key} className="block text-sm">
                {{ title: t('Title', 'শিরোনাম'), author: t('Author', 'লেখক'), category: t('Category', 'বিভাগ') }[key]}
                <input className="field mt-1" value={editing[key]} onChange={(e) => setEditing({ ...editing, [key]: e.target.value })} />
              </label>
            ))}
            <Button variant="gold" type="submit" className="w-full">
              {t('Save', 'সেভ')}
            </Button>
          </form>
        )}
      </Sheet>
      <Sheet open={confirm} onClose={() => setConfirm(false)} title={t('Delete this book?', 'বইটি মুছবেন?')}>
        <p className="text-sm text-muted">{t('The text, bookmarks, highlights and progress will be permanently removed.', 'লেখা, বুকমার্ক, হাইলাইট ও অগ্রগতি স্থায়ীভাবে মুছে যাবে।')}</p>
        <Button
          variant="danger"
          className="mt-5 w-full"
          onClick={async () => {
            if (player.getState().book?.id === id) player.stop();
            await repo.deleteBook(id);
            back();
          }}
        >
          {t('Delete from library', 'লাইব্রেরি থেকে মুছুন')}
        </Button>
      </Sheet>
    </Screen>
  );
}

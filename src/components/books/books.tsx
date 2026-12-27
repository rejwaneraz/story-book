import { Heart } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../app/context';
import type { Book } from '../../models';
import { cn } from '../../utils/cn';

const palettes = [
  ['#2b2f3a', '#161920'],
  ['#3a2a28', '#1d1413'],
  ['#1f3335', '#0f1b1d'],
  ['#34293d', '#1a1420'],
  ['#38321f', '#1c1910'],
  ['#233126', '#111a14'],
];

export function BookCover({ book, className }: { book: Book; className?: string }) {
  const hash = Array.from(book.title).reduce((a, c) => (a * 31 + c.codePointAt(0)!) >>> 0, 7);
  const [from, to] = palettes[hash % palettes.length];
  const base = cn('relative aspect-[2/3] w-full overflow-hidden rounded-r-lg rounded-l-sm shadow-lg shadow-black/30', className);
  if (book.coverReference) return <img src={book.coverReference} alt="" className={cn(base, 'object-cover')} />;
  return (
    <div className={cn(base, '@container')} style={{ background: `linear-gradient(155deg, ${from}, ${to})` }} aria-hidden>
      <span className="absolute inset-y-0 left-[7%] w-px bg-white/10" />
      <div className="absolute inset-[9%] flex flex-col items-center justify-center border border-[#d6b477]/35 px-[6%] text-center">
        <span className="line-clamp-4 font-display text-[13cqw] leading-snug text-[#e8cca0]">{book.title}</span>
        <span className="mt-[8%] h-px w-1/4 bg-[#d6b477]/60" />
        {book.author && <span className="mt-[8%] line-clamp-2 text-[8cqw] text-[#f5f1e8]/60">{book.author}</span>}
      </div>
    </div>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn('h-0.5 w-full overflow-hidden rounded-full bg-line', className)} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full bg-gold" style={{ width: `${value * 100}%` }} />
    </div>
  );
}

export function Shelf({ books }: { books: Book[] }) {
  const { go } = useApp();
  return (
    <div className="no-scrollbar -mx-5 flex gap-4 overflow-x-auto px-5 pb-2 md:mx-0 md:px-0">
      {books.map((b) => (
        <button key={b.id} className="w-28 shrink-0 text-left md:w-32" onClick={() => go({ name: 'details', id: b.id })}>
          <BookCover book={b} />
          <div className="mt-2 truncate text-sm">{b.title}</div>
          <div className="truncate text-xs text-muted">{b.author || `${Math.round(b.readingProgress * 100)}%`}</div>
        </button>
      ))}
    </div>
  );
}

const PAGE = 36;

/** Renders large libraries incrementally as the user approaches the end. */
export function BookCollection({ books, view }: { books: Book[]; view: 'grid' | 'list' }) {
  const { go } = useApp();
  const [count, setCount] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sentinel.current) return;
    const observer = new IntersectionObserver(([e]) => e.isIntersecting && setCount((c) => c + PAGE), { rootMargin: '600px' });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [count, books.length]);
  return (
    <>
      <div className={view === 'grid' ? 'grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-6' : 'divide-y divide-line'}>
        {books.slice(0, count).map((b) =>
          view === 'grid' ? (
            <button key={b.id} className="min-w-0 text-left" onClick={() => go({ name: 'details', id: b.id })}>
              <BookCover book={b} />
              <div className="mt-2 flex items-center gap-1">
                <span className="min-w-0 flex-1 truncate text-sm">{b.title}</span>
                {b.favourite && <Heart size={12} className="shrink-0 fill-gold text-gold" />}
              </div>
              <div className="truncate text-xs text-muted">{b.author || '—'}</div>
              <Progress value={b.readingProgress} className="mt-1.5" />
            </button>
          ) : (
            <button key={b.id} className="flex w-full items-center gap-4 py-3 text-left" onClick={() => go({ name: 'details', id: b.id })}>
              <BookCover book={b} className="w-12 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate">{b.title}</div>
                <div className="truncate text-xs text-muted">{[b.author, b.format.toUpperCase(), `${Math.round(b.readingProgress * 100)}%`].filter(Boolean).join(' · ')}</div>
                <Progress value={b.readingProgress} className="mt-2 max-w-52" />
              </div>
              {b.favourite && <Heart size={14} className="fill-gold text-gold" />}
            </button>
          ),
        )}
      </div>
      {count < books.length && <div ref={sentinel} className="h-8" />}
    </>
  );
}

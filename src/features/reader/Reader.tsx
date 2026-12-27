import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Bookmark, ChevronLeft, ChevronRight, Copy, Headphones, Highlighter, ListTree, Pause, Play, Search, Share2, Trash2, Type } from 'lucide-react';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApp, usePlayer, useRepo, useRepoData } from '../../app/context';
import { Button, IconButton, Sheet } from '../../components/common/ui';
import type { Book, BookContent, LibraryPrefs, Mark, ReadPosition } from '../../models';
import { cn } from '../../utils/cn';
import { chapterAt, newId } from '../../utils/text';
import { ReaderSettings, fontStacks } from './ReaderSettings';

export default function Reader({ id, paragraph }: { id: string; paragraph?: number }) {
  const repo = useRepo();
  const [data, setData] = useState<{ book: Book; content: BookContent; prefs: LibraryPrefs } | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all([repo.getBook(id), repo.getContent(id), repo.getPrefs()]).then(
      ([book, content, prefs]) => alive && book && content && setData({ book, content, prefs }),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [repo, id]);
  if (!data) return <div className="h-full" />;
  return <ReaderView {...data} start={paragraph === undefined ? data.book.lastReadPosition : { paragraph, char: 0 }} />;
}

const Paragraph = memo(function Paragraph({ text, index, marks, active, heading }: { text: string; index: number; marks: Mark[]; active: boolean; heading: boolean }) {
  const ranges = marks.filter((m) => m.type === 'highlight').sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const m of ranges) {
    if (m.end <= at) continue;
    const start = Math.max(at, m.start);
    parts.push(text.slice(at, start), <mark key={m.id} data-mark={m.id}>{text.slice(start, m.end)}</mark>);
    at = m.end;
  }
  parts.push(text.slice(at));
  return (
    <p data-p={index} dir="auto" className={cn('rounded-md transition-colors', active && 'bg-gold/20 shadow-[0_0_0_6px_rgb(214_180_119/0.2)]', heading && 'pt-6 text-center text-[1.2em] font-semibold')}>
      {parts}
    </p>
  );
});

const noMarks: Mark[] = [];

interface Selected {
  ranges: { paragraph: number; start: number; end: number }[];
  text: string;
}

function ReaderView({ book, content, prefs: initialPrefs, start }: { book: Book; content: BookContent; prefs: LibraryPrefs; start: ReadPosition }) {
  const app = useApp();
  const { t, player } = app;
  const repo = useRepo();
  const speech = usePlayer();
  const marks = useRepoData((r) => r.getMarks(book.id), book.id) ?? noMarks;
  const { paragraphs, chapters } = content;

  const [prefs, setPrefs] = useState(initialPrefs);
  const reader = prefs.reader;
  const [position, setPosition] = useState<ReadPosition>(() => ({ paragraph: Math.min(start.paragraph, paragraphs.length - 1), char: start.char }));
  const live = useRef(position);
  const [controls, setControls] = useState(true);
  const [panel, setPanel] = useState<'settings' | 'chapters' | 'search' | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [tapped, setTapped] = useState<Mark | null>(null);
  const [query, setQuery] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);

  const prefix = useMemo(() => {
    const sums = [0];
    for (const p of paragraphs) sums.push(sums[sums.length - 1] + p.length);
    return sums;
  }, [paragraphs]);
  const headings = useMemo(() => new Set(chapters.filter((c) => paragraphs[c.paragraph] === c.title).map((c) => c.paragraph)), [chapters, paragraphs]);

  // Pages are groups of paragraphs sized to the current font; chapters start new pages.
  const pages = useMemo(() => {
    const budget = (1100 * 19 * 19) / (reader.fontSize * reader.fontSize);
    const starts = [0];
    let used = 0;
    const chapterStarts = new Set(chapters.map((c) => c.paragraph));
    paragraphs.forEach((p, i) => {
      if (i && (used + p.length > budget || chapterStarts.has(i))) {
        starts.push(i);
        used = 0;
      }
      used += p.length;
    });
    return starts;
  }, [paragraphs, chapters, reader.fontSize]);
  const page = chapterAt(pages.map((p) => ({ title: '', paragraph: p })), position.paragraph);
  const paged = reader.mode === 'paged';
  const visible: [number, number] = paged ? [pages[page], pages[page + 1] ?? paragraphs.length] : [0, paragraphs.length];

  const atEnd = useRef(false);
  const save = useCallback(() => {
    const at = live.current;
    // The scroller is already detached during unmount, so keep the last answer.
    const box = scroller.current;
    if (box) atEnd.current = box.scrollTop + box.clientHeight >= box.scrollHeight - 4 && !!box.querySelector(`[data-p="${paragraphs.length - 1}"]`);
    const readingProgress = atEnd.current ? 1 : (prefix[at.paragraph] + at.char) / (prefix[paragraphs.length] || 1);
    return repo.updateBook(book.id, { lastReadPosition: at, readingProgress, lastOpenedAt: Date.now() }).then(() => readingProgress).catch(() => readingProgress);
  }, [repo, book.id, prefix, paragraphs.length]);

  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const moveTo = useCallback(
    (next: ReadPosition) => {
      live.current = next;
      setPosition(next);
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(save, 500);
    },
    [save],
  );

  useEffect(() => {
    save().then((progress) => repo.addHistory({ bookId: book.id, title: book.title, action: 'read', progress, at: Date.now() }).catch(() => {}));
    const flush = () => void save();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
      clearTimeout(saveTimer.current);
      save();
    };
  }, [save]);

  const scrollToPosition = useCallback((at: ReadPosition) => {
    const box = scroller.current;
    const el = box?.querySelector<HTMLElement>(`[data-p="${at.paragraph}"]`);
    if (!box || !el) return;
    if (at.paragraph === 0 && at.char === 0) {
      box.scrollTop = 0;
      return;
    }
    const delta = el.getBoundingClientRect().top - box.getBoundingClientRect().top - 72;
    box.scrollTop += delta + (el.offsetHeight * at.char) / (paragraphs[at.paragraph].length || 1);
  }, [paragraphs]);

  // Restore on open and after layout changes. Runs twice because lazily painted
  // paragraphs only report real heights after the first jump.
  const restoring = useRef(true);
  useLayoutEffect(() => {
    restoring.current = true;
    scrollToPosition(live.current);
    const a = setTimeout(() => scrollToPosition(live.current), 60);
    const b = setTimeout(() => (restoring.current = false), 250);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [reader.fontSize, reader.lineHeight, reader.fontFamily, reader.width, reader.mode, reader.paragraphSpacing, scrollToPosition]);

  const ticking = useRef(false);
  const lastTop = useRef(0);
  const onScroll = () => {
    if (ticking.current || restoring.current) return;
    ticking.current = true;
    setTimeout(() => {
      ticking.current = false;
      const box = scroller.current;
      const root = textRef.current;
      if (!box || !root) return;
      if (Math.abs(box.scrollTop - lastTop.current) > 40) {
        if (box.scrollTop > lastTop.current) setControls(false);
        lastTop.current = box.scrollTop;
      }
      const items = root.children;
      const line = box.getBoundingClientRect().top + 72;
      let low = 0;
      let high = items.length - 1;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (items[mid].getBoundingClientRect().bottom <= line + 2) low = mid + 1;
        else high = mid;
      }
      const el = items[low] as HTMLElement | undefined;
      if (!el) return;
      const index = Number(el.dataset.p);
      const rect = el.getBoundingClientRect();
      const fraction = Math.max(0, Math.min(0.99, (line - rect.top) / (rect.height || 1)));
      moveTo({ paragraph: index, char: Math.floor(fraction * paragraphs[index].length) });
    }, 150);
  };

  const jump = (target: number) => {
    const next = { paragraph: Math.max(0, Math.min(paragraphs.length - 1, target)), char: 0 };
    moveTo(next);
    setPanel(null);
    requestAnimationFrame(() => {
      scrollToPosition(next);
      setTimeout(() => scrollToPosition(next), 60);
    });
  };
  const turn = (delta: number) => {
    const next = pages[page + delta];
    if (next === undefined) return;
    moveTo({ paragraph: next, char: 0 });
    if (scroller.current) scroller.current.scrollTop = 0;
  };
  useEffect(() => {
    if (!paged) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') turn(1);
      if (e.key === 'ArrowLeft') turn(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // Read-along: follow the spoken paragraph.
  const listening = speech.book?.id === book.id && player.source === repo;
  const active = listening && speech.status === 'playing' ? speech.paragraph : -1;
  useEffect(() => {
    if (active < 0) return;
    if (paged) moveTo({ paragraph: active, char: 0 });
    else scroller.current?.querySelector(`[data-p="${active}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [active]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const read = () => {
      const selection = window.getSelection();
      const root = textRef.current;
      if (!selection || selection.isCollapsed || !root || !selection.rangeCount || !root.contains(selection.anchorNode)) return setSelected(null);
      const range = selection.getRangeAt(0);
      const ranges: Selected['ranges'] = [];
      for (const el of Array.from(root.children) as HTMLElement[]) {
        if (!range.intersectsNode(el)) continue;
        const offset = (node: Node, at: number) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          r.setEnd(node, at);
          return r.toString().length;
        };
        const from = el.contains(range.startContainer) ? offset(range.startContainer, range.startOffset) : 0;
        const to = el.contains(range.endContainer) ? offset(range.endContainer, range.endOffset) : el.textContent!.length;
        if (to > from) ranges.push({ paragraph: Number(el.dataset.p), start: from, end: to });
      }
      setSelected(ranges.length ? { ranges, text: selection.toString() } : null);
    };
    const onChange = () => {
      clearTimeout(timer);
      timer = setTimeout(read, 250);
    };
    document.addEventListener('selectionchange', onChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', onChange);
    };
  }, []);

  const byParagraph = useMemo(() => {
    const map = new Map<number, Mark[]>();
    for (const m of marks) map.set(m.paragraph, [...(map.get(m.paragraph) ?? []), m]);
    return map;
  }, [marks]);
  const bookmarks = marks.filter((m) => m.type === 'bookmark').sort((a, b) => a.paragraph - b.paragraph);
  const here = bookmarks.find((m) => m.paragraph === position.paragraph);

  const addBookmark = (at = position.paragraph) =>
    repo.addMark({ id: newId(), bookId: book.id, type: 'bookmark', paragraph: at, start: 0, end: 0, text: paragraphs[at].slice(0, 120), createdAt: Date.now() });
  const clearSelection = () => {
    window.getSelection()?.removeAllRanges();
    setSelected(null);
  };
  const highlight = async () => {
    for (const r of selected!.ranges)
      await repo.addMark({ id: newId(), bookId: book.id, type: 'highlight', ...r, text: paragraphs[r.paragraph].slice(r.start, r.end), createdAt: Date.now() });
    clearSelection();
  };
  const copy = async () => {
    const ok = await navigator.clipboard?.writeText(selected!.text).then(() => true, () => false);
    app.toast(ok ? t('Copied', 'কপি হয়েছে') : t('Copy is not available here', 'এখানে কপি করা যাচ্ছে না'));
    clearSelection();
  };
  const share = async () => {
    if (!navigator.share) return copy();
    await navigator.share({ text: selected!.text }).catch(() => {});
    clearSelection();
  };

  const results = useMemo(() => {
    const q = query.normalize('NFC').trim().toLowerCase();
    if (!q) return [];
    const found: { i: number; snippet: string }[] = [];
    for (let i = 0; i < paragraphs.length && found.length < 100; i++) {
      const at = paragraphs[i].toLowerCase().indexOf(q);
      if (at >= 0) found.push({ i, snippet: `${at > 30 ? '…' : ''}${paragraphs[i].slice(Math.max(0, at - 30), at + q.length + 60)}` });
    }
    return found;
  }, [query, paragraphs]);

  const progress = (prefix[position.paragraph] + position.char) / (prefix[paragraphs.length] || 1);
  const chapter = chapters[chapterAt(chapters, position.paragraph)];
  const listen = () => {
    if (active >= 0) return player.pause();
    player.load(repo, book.id, live.current.paragraph).then(() => player.play());
  };
  const touch = useRef(0);

  return (
    <motion.div className={`theme-${reader.theme} reader-surface relative h-full`} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35 }}>
      <div
        ref={scroller}
        onScroll={onScroll}
        className="h-full overflow-y-auto overflow-x-hidden"
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          const dx = e.changedTouches[0].clientX - touch.current;
          if (paged && Math.abs(dx) > 70 && !window.getSelection()?.toString()) turn(dx < 0 ? 1 : -1);
        }}
        onClick={(e) => {
          if (window.getSelection()?.toString()) return;
          const mark = (e.target as HTMLElement).closest('mark')?.getAttribute('data-mark');
          if (mark) setTapped(marks.find((m) => m.id === mark) ?? null);
          else setControls((c) => !c);
        }}
      >
        <div
          ref={textRef}
          data-testid="reader-text"
          className={cn('reader-text mx-auto px-6 pb-40 pt-24 md:px-10', paragraphs.length > 300 && !paged && 'lazy-paint')}
          style={{ maxWidth: reader.width, fontSize: reader.fontSize, lineHeight: reader.lineHeight, fontFamily: fontStacks[reader.fontFamily], textAlign: reader.align, display: 'flex', flexDirection: 'column', gap: `${reader.paragraphSpacing}em` }}
        >
          {paragraphs.slice(visible[0], visible[1]).map((text, i) => {
            const index = visible[0] + i;
            return <Paragraph key={index} index={index} text={text} marks={byParagraph.get(index) ?? noMarks} active={index === active} heading={headings.has(index)} />;
          })}
        </div>
      </div>

      <AnimatePresence>
        {controls && (
          <motion.header initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="reader-surface safe-top absolute inset-x-0 top-0 flex items-center gap-0.5 border-b border-current/10 px-2 py-2">
            <IconButton label={t('Back', 'পেছনে')} onClick={app.back}>
              <ArrowLeft size={20} />
            </IconButton>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">{book.title}</div>
              <div className="truncate text-xs opacity-60">{chapter.title}</div>
            </div>
            <IconButton label={t('Search in book', 'বইয়ে খুঁজুন')} onClick={() => setPanel('search')}>
              <Search size={19} />
            </IconButton>
            <IconButton label={t('Chapters and bookmarks', 'অধ্যায় ও বুকমার্ক')} onClick={() => setPanel('chapters')}>
              <ListTree size={19} />
            </IconButton>
            <IconButton label={t('Reading settings', 'পড়ার সেটিংস')} onClick={() => setPanel('settings')}>
              <Type size={19} />
            </IconButton>
          </motion.header>
        )}
        {controls && !selected && (
          <motion.footer initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} className="reader-surface safe-bottom absolute inset-x-0 bottom-0 border-t border-current/10 px-4 py-2">
            <div className="mx-auto max-w-xl">
              <input type="range" className="w-full" min={0} max={paragraphs.length - 1} value={position.paragraph} onChange={(e) => jump(Number(e.target.value))} aria-label={t('Reading progress', 'পড়ার অগ্রগতি')} />
              <div className="flex items-center justify-between">
                <IconButton label={here ? t('Remove bookmark', 'বুকমার্ক সরান') : t('Bookmark', 'বুকমার্ক')} onClick={() => (here ? repo.removeMark(book.id, here.id) : addBookmark())}>
                  <Bookmark size={19} className={here ? 'fill-gold text-gold' : ''} />
                </IconButton>
                <div className="flex items-center gap-1 text-xs opacity-80">
                  {paged && (
                    <IconButton label={t('Previous page', 'আগের পৃষ্ঠা')} disabled={page === 0} onClick={() => turn(-1)}>
                      <ChevronLeft />
                    </IconButton>
                  )}
                  <span data-testid="reader-progress">
                    {paged ? `${page + 1} / ${pages.length} · ` : ''}
                    {Math.round(progress * 100)}%
                  </span>
                  {paged && (
                    <IconButton label={t('Next page', 'পরের পৃষ্ঠা')} disabled={page >= pages.length - 1} onClick={() => turn(1)}>
                      <ChevronRight />
                    </IconButton>
                  )}
                </div>
                <div className="flex">
                  <IconButton label={active >= 0 ? t('Pause', 'থামান') : t('Read aloud', 'পড়ে শোনান')} onClick={listen}>
                    {active >= 0 ? <Pause size={19} /> : <Play size={19} />}
                  </IconButton>
                  <IconButton label={t('Audio player', 'অডিও প্লেয়ার')} onClick={() => app.go({ name: 'player', id: book.id })}>
                    <Headphones size={19} />
                  </IconButton>
                </div>
              </div>
              {listening && speech.notice && speech.notice !== 'finished' && (
                <button className="w-full pb-1 text-center text-xs text-gold" onClick={() => app.go({ name: 'player', id: book.id })}>
                  {speech.notice === 'no-bn-voice' ? t('No Bangla voice available — see audio player', 'বাংলা ভয়েস নেই — অডিও প্লেয়ার দেখুন') : t('Speech is unavailable — see audio player', 'ভয়েস চালু হচ্ছে না — অডিও প্লেয়ার দেখুন')}
                </button>
              )}
            </div>
          </motion.footer>
        )}
      </AnimatePresence>

      {selected && (
        <div className="safe-bottom absolute inset-x-0 bottom-0 flex justify-center p-3" onMouseDown={(e) => e.preventDefault()}>
          <div className="flex flex-wrap justify-center gap-1 rounded-3xl bg-elevated p-1 text-ink shadow-2xl">
            <Button variant="ghost" className="!px-3" onClick={highlight}>
              <Highlighter size={15} /> {t('Highlight', 'হাইলাইট')}
            </Button>
            <Button variant="ghost" className="!px-3" onClick={copy}>
              <Copy size={15} /> {t('Copy', 'কপি')}
            </Button>
            <Button variant="ghost" className="!px-3" onClick={share}>
              <Share2 size={15} /> {t('Share', 'শেয়ার')}
            </Button>
            <Button
              variant="ghost"
              className="!px-3"
              onClick={() => {
                addBookmark(selected.ranges[0].paragraph);
                clearSelection();
              }}
            >
              <Bookmark size={15} /> {t('Bookmark', 'বুকমার্ক')}
            </Button>
          </div>
        </div>
      )}

      <Sheet open={!!tapped} onClose={() => setTapped(null)} title={t('Highlight', 'হাইলাইট')}>
        <p className="font-display leading-loose">{tapped?.text}</p>
        <Button
          variant="danger"
          className="mt-4 w-full"
          onClick={() => {
            repo.removeMark(book.id, tapped!.id);
            setTapped(null);
          }}
        >
          <Trash2 size={15} /> {t('Remove highlight', 'হাইলাইট সরান')}
        </Button>
      </Sheet>

      <Sheet open={panel === 'settings'} onClose={() => setPanel(null)} title={t('Reading settings', 'পড়ার সেটিংস')}>
        <ReaderSettings
          value={reader}
          onChange={(next) => {
            const updated = { ...prefs, reader: next };
            setPrefs(updated);
            repo.getPrefs().then((p) => repo.savePrefs({ ...p, reader: next }));
          }}
        />
      </Sheet>

      <Sheet open={panel === 'chapters'} onClose={() => setPanel(null)} title={t('Chapters', 'অধ্যায়')}>
        {chapters.map((c) => (
          <button key={c.paragraph} onClick={() => jump(c.paragraph)} className={cn('block w-full border-b border-line py-3 text-left text-sm', c === chapter && 'text-accent')}>
            {c.title}
          </button>
        ))}
        {marks.length > 0 && <h3 className="mt-6 font-display">{t('Bookmarks & highlights', 'বুকমার্ক ও হাইলাইট')}</h3>}
        {[...marks]
          .sort((a, b) => a.paragraph - b.paragraph)
          .map((m) => (
            <div key={m.id} className="flex items-center border-b border-line">
              <button className="min-w-0 flex-1 py-3 text-left" onClick={() => jump(m.paragraph)}>
                <span className="line-clamp-2 text-sm">{m.text}</span>
                <span className="text-xs text-muted">{m.type === 'bookmark' ? t('Bookmark', 'বুকমার্ক') : t('Highlight', 'হাইলাইট')}</span>
              </button>
              <IconButton label={t('Delete', 'মুছুন')} onClick={() => repo.removeMark(book.id, m.id)}>
                <Trash2 size={15} />
              </IconButton>
            </div>
          ))}
      </Sheet>

      <Sheet open={panel === 'search'} onClose={() => setPanel(null)} title={t('Search in book', 'বইয়ে খুঁজুন')}>
        <input autoFocus className="field" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Word or phrase', 'শব্দ বা বাক্যাংশ')} />
        {query.trim() && results.length === 0 && <p className="mt-4 text-sm text-muted">{t('No matches', 'পাওয়া যায়নি')}</p>}
        {results.map((r) => (
          <button key={r.i} onClick={() => jump(r.i)} className="block w-full border-b border-line py-3 text-left text-sm leading-relaxed">
            {r.snippet}
          </button>
        ))}
      </Sheet>
    </motion.div>
  );
}

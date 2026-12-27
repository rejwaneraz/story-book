import { motion } from 'framer-motion';
import { CircleAlert, CircleCheck, FileUp, LockKeyhole } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useApp, useRepo } from '../../app/context';
import { errorMessage } from '../../app/messages';
import { Button, Screen } from '../../components/common/ui';
import { ACCEPT, extensionOf, importBook } from '../../core/extraction/importService';
import { filePicker } from '../../platform/web';

interface Job {
  file: File;
  progress: number;
  stage: 'read' | 'process' | 'save';
  status: 'working' | 'done' | 'failed';
  message?: string;
  bookId?: string;
}

const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Imports into whichever library this screen was opened from. There is no
 * destination control: the repository comes from the surrounding app shell.
 */
export default function ImportScreen() {
  const { t, go, prefs, session } = useApp();
  const repo = useRepo();
  const [job, setJob] = useState<Job | null>(null);
  const [dragging, setDragging] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const run = async (file: File) => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setJob({ file, progress: 0, stage: 'read', status: 'working' });
    try {
      navigator.storage?.persist?.().catch(() => {});
      const book = await importBook(file, repo, {
        maxMB: prefs.maxImportMB,
        detectChapters: prefs.detectChapters,
        signal: abort.signal,
        onProgress: (progress, stage) => controller.current === abort && setJob((j) => j && { ...j, progress, stage }),
      });
      if (controller.current === abort) setJob((j) => j && { ...j, progress: 1, status: 'done', bookId: book.id });
    } catch (error) {
      if (controller.current === abort) setJob((j) => j && { ...j, status: 'failed', message: errorMessage(error, prefs.uiLang) });
    }
  };

  const choose = async () => {
    const file = await filePicker.pickFile(ACCEPT);
    if (file) run(file);
  };

  const stages = { read: t('Extracting text', 'লেখা বের করা হচ্ছে'), process: t('Detecting chapters', 'অধ্যায় শনাক্ত করা হচ্ছে'), save: session ? t('Encrypting and saving', 'এনক্রিপ্ট করে সেভ হচ্ছে') : t('Saving', 'সেভ হচ্ছে') };

  return (
    <Screen back title={t('Import Book', 'বই যোগ করুন')}>
      {session && (
        <p className="mt-2 flex items-center gap-2 text-sm text-accent">
          <LockKeyhole size={15} /> {t('This book will be encrypted and kept in your Vault only.', 'বইটি এনক্রিপ্ট হয়ে শুধু ভল্টে থাকবে।')}
        </p>
      )}
      <div
        className={`mt-4 rounded-3xl border border-dashed px-6 py-12 text-center transition ${dragging ? 'border-gold bg-gold/10' : 'border-gold/40'}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file && job?.status !== 'working') run(file);
        }}
      >
        <FileUp className="mx-auto text-accent" size={30} />
        <p className="mt-4 font-display text-xl">{t('Choose a story to add', 'একটি গল্প বেছে নিন')}</p>
        <p className="mt-1 text-sm text-muted">TXT · PDF · DOCX · EPUB · RTF · HTML</p>
        <Button variant="gold" className="mt-6" onClick={choose} disabled={job?.status === 'working'}>
          {t('Choose file', 'ফাইল বাছাই')}
        </Button>
        <p className="mt-3 text-xs text-muted">
          {t('Up to', 'সর্বোচ্চ')} {prefs.maxImportMB} MB
        </p>
      </div>

      {job && (
        <motion.div key={job.file.name} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-6 rounded-2xl bg-surface p-5" aria-live="polite">
          <div className="flex items-start gap-3">
            {job.status === 'done' && <CircleCheck className="shrink-0 text-accent" />}
            {job.status === 'failed' && <CircleAlert className="shrink-0 text-danger" />}
            <div className="min-w-0">
              <div className="truncate">{job.file.name}</div>
              <div className="text-xs text-muted">
                {extensionOf(job.file.name).toUpperCase()} · {size(job.file.size)}
              </div>
            </div>
          </div>
          {job.status === 'working' && (
            <>
              <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-elevated">
                <motion.div className="h-full bg-gold" animate={{ width: `${job.progress * 100}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between text-sm text-muted">
                <span>
                  {stages[job.stage]}… {Math.round(job.progress * 100)}%
                </span>
                <Button variant="ghost" onClick={() => controller.current?.abort()} disabled={job.stage === 'save'}>
                  {t('Cancel', 'বাতিল')}
                </Button>
              </div>
            </>
          )}
          {job.status === 'done' && (
            <div className="mt-3">
              <p className="text-sm">{t('Imported. You can now delete the original file if you wish.', 'যোগ হয়েছে। চাইলে মূল ফাইলটি মুছে ফেলতে পারেন।')}</p>
              <Button variant="gold" className="mt-3" onClick={() => go({ name: 'details', id: job.bookId! })}>
                {t('Open book', 'বই খুলুন')}
              </Button>
            </div>
          )}
          {job.status === 'failed' && (
            <div className="mt-3">
              <p className="whitespace-pre-line text-sm text-danger" role="alert">
                {job.message}
              </p>
              <Button className="mt-3" onClick={() => run(job.file)}>
                {t('Retry', 'আবার চেষ্টা')}
              </Button>
            </div>
          )}
        </motion.div>
      )}

      <p className="mt-8 text-xs leading-relaxed text-muted">
        {t(
          'Only the text is kept (plus an EPUB cover thumbnail). The original file is not stored, so layout, images and embedded media are not preserved. PDFs that use legacy non-Unicode Bangla fonts may extract incorrectly.',
          'শুধু লেখা রাখা হয় (এবং EPUB কভারের ছোট ছবি)। মূল ফাইল সংরক্ষণ করা হয় না, তাই বিন্যাস, ছবি ও মিডিয়া থাকবে না। পুরোনো নন-ইউনিকোড বাংলা ফন্টের PDF ভুল আসতে পারে।',
        )}
      </p>
    </Screen>
  );
}

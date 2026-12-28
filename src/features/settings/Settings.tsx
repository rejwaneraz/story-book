/** Settings for the public library. Deliberately contains nothing about other areas. */
import { type ReactNode, useEffect, useState } from 'react';
import { useApp, useRepo } from '../../app/context';
import { errorMessage } from '../../app/messages';
import { useSecretGesture } from '../../components/common/Logo';
import { Button, Row, Screen, Segmented, Sheet, Toggle } from '../../components/common/ui';
import { exportPublicBackup, exportTextZip, importPublicBackup } from '../../core/backup/backupService';
import type { LibraryPrefs } from '../../models';
import { backupAdapter } from '../../platform/web';
import { VoiceSettings } from '../audio/AudioSettings';
import { ReaderSettings } from '../reader/ReaderSettings';

export function Section({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="group border-b border-line" open={open}>
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between font-display text-lg">
        {title}
        <span className="text-accent transition group-open:rotate-180">▾</span>
      </summary>
      <div className="pb-5">{children}</div>
    </details>
  );
}

/** Reading and audio preferences of the active library only. */
export function LibraryPreferenceSections() {
  const { t, player } = useApp();
  const repo = useRepo();
  const [prefs, setPrefs] = useState<LibraryPrefs>();
  useEffect(() => void repo.getPrefs().then(setPrefs, () => {}), [repo]);
  const save = (next: LibraryPrefs) => {
    setPrefs(next);
    repo.savePrefs(next);
    if (player.source === repo) player.setPrefs(next.audio);
  };
  if (!prefs) return null;
  return (
    <>
      <Section title={t('Reading Preferences', 'পড়ার পছন্দ')}>
        <ReaderSettings value={prefs.reader} onChange={(reader) => save({ ...prefs, reader })} />
      </Section>
      <Section title={t('Audio Preferences', 'অডিও পছন্দ')}>
        <VoiceSettings value={prefs.audio} onChange={(audio) => save({ ...prefs, audio })} isPrivate={repo.kind === 'vault'} />
      </Section>
    </>
  );
}

export default function Settings() {
  const { t, prefs, setPrefs, publicRepo, toast, player, go } = useApp();
  const [usage, setUsage] = useState('');
  const [persisted, setPersisted] = useState(false);
  const [wipe, setWipe] = useState(false);
  const versionGesture = useSecretGesture(prefs.gesture === 'version-taps' ? 'taps' : 'off', () => go({ name: 'unlock' }));

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setUsage(`${((e.usage ?? 0) / 1048576).toFixed(1)} MB / ${((e.quota ?? 0) / 1073741824).toFixed(1)} GB`));
    navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  const attempt = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (error) {
      toast(errorMessage(error, prefs.uiLang));
    }
  };
  const stamp = () => new Date().toISOString().slice(0, 10);

  return (
    <Screen title={t('Settings', 'সেটিংস')}>
      <Section title={t('Appearance', 'চেহারা')} open>
        <Row label={t('Theme', 'থিম')}>
          <Segmented value={prefs.appearance} onChange={(appearance) => setPrefs({ appearance })} options={[['dark', t('Graphite', 'গ্রাফাইট')], ['light', t('Cream', 'ক্রিম')]]} />
        </Row>
        <Row label={t('App language', 'অ্যাপের ভাষা')}>
          <Segmented value={prefs.uiLang} onChange={(uiLang) => setPrefs({ uiLang })} options={[['en', 'English'], ['bn', 'বাংলা']]} />
        </Row>
      </Section>
      <LibraryPreferenceSections />
      <Section title={t('Import Settings', 'ইমপোর্ট সেটিংস')}>
        <Row label={t('Largest file size', 'সর্বোচ্চ ফাইল আকার')}>
          <Segmented value={prefs.maxImportMB} onChange={(maxImportMB) => setPrefs({ maxImportMB })} options={[[20, '20 MB'], [50, '50 MB'], [150, '150 MB']]} />
        </Row>
        <Row label={t('Detect chapters', 'অধ্যায় শনাক্ত করুন')}>
          <Toggle label="chapters" on={prefs.detectChapters} onChange={(detectChapters) => setPrefs({ detectChapters })} />
        </Row>
      </Section>
      <Section title={t('Security', 'নিরাপত্তা')}>
        <p className="text-sm leading-relaxed text-muted">
          {t('Your books stay in this browser. StoryNest has no account, server, analytics or tracking. Anyone who can use this device and browser can open this library.', 'আপনার বই এই ব্রাউজারেই থাকে। StoryNest-এ কোনো অ্যাকাউন্ট, সার্ভার বা ট্র্যাকিং নেই। যিনি এই ডিভাইস ও ব্রাউজার ব্যবহার করতে পারেন, তিনি লাইব্রেরি খুলতে পারবেন।')}
        </p>
        <Row label={t('Protect from automatic cleanup', 'স্বয়ংক্রিয় মুছে ফেলা থেকে রক্ষা')} hint={persisted ? t('The browser has granted persistent storage.', 'স্থায়ী স্টোরেজ অনুমোদিত।') : t('Ask the browser not to evict data when space is low.', 'জায়গা কমলেও ডেটা না মুছতে ব্রাউজারকে অনুরোধ করুন।')}>
          <Button
            disabled={persisted}
            onClick={async () => {
              const ok = !!(await navigator.storage?.persist?.());
              setPersisted(ok);
              if (!ok) toast(t('The browser declined for now.', 'ব্রাউজার আপাতত অনুমতি দেয়নি।'));
            }}
          >
            {persisted ? t('Protected', 'সুরক্ষিত') : t('Request', 'অনুরোধ')}
          </Button>
        </Row>
      </Section>
      <Section title={t('Storage', 'স্টোরেজ')}>
        <Row label={t('Used by this site', 'ব্যবহৃত জায়গা')}>
          <span className="text-sm text-muted">{usage || '—'}</span>
        </Row>
        <Button variant="danger" onClick={() => setWipe(true)}>
          {t('Delete all library books', 'লাইব্রেরির সব বই মুছুন')}
        </Button>
      </Section>
      <Section title={t('Backup', 'ব্যাকআপ')}>
        <p className="mb-4 text-sm leading-relaxed text-muted">
          {t('Clearing browser data, using incognito mode or uninstalling the browser deletes your books. Keep a backup. Library backups are not encrypted.', 'ব্রাউজার ডেটা মুছলে বা আনইনস্টল করলে বই হারিয়ে যাবে। ব্যাকআপ রাখুন। লাইব্রেরি ব্যাকআপ এনক্রিপ্ট করা নয়।')}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="gold" onClick={() => attempt(async () => backupAdapter.write(`storynest-library-${stamp()}.json`, await exportPublicBackup(publicRepo)))}>
            {t('Export backup', 'ব্যাকআপ রপ্তানি')}
          </Button>
          <Button onClick={() => attempt(async () => backupAdapter.write(`storynest-books-${stamp()}.zip`, await exportTextZip(publicRepo)))}>{t('All books as TXT', 'সব বই TXT')}</Button>
          <Button
            onClick={() =>
              attempt(async () => {
                const file = await backupAdapter.read();
                if (!file) return;
                const count = await importPublicBackup(publicRepo, await file.text());
                toast(`${count} ${t('books restored', 'টি বই ফিরে এসেছে')}`);
              })
            }
          >
            {t('Import backup', 'ব্যাকআপ ইমপোর্ট')}
          </Button>
        </div>
      </Section>
      <Section title={t('About', 'সম্পর্কে')}>
        <p className="font-display">Your Stories. Your World. Your Privacy.</p>
        <p {...versionGesture.bind} className="mt-2 select-none text-sm text-muted">
          StoryNest 1.0.0 · {t('Web edition', 'ওয়েব সংস্করণ')}
        </p>
      </Section>

      <Sheet open={wipe} onClose={() => setWipe(false)} title={t('Delete all library books?', 'সব বই মুছবেন?')}>
        <p className="text-sm text-muted">{t('Books, bookmarks, history and progress in the library will be permanently deleted. Export a backup first if you may need them.', 'বই, বুকমার্ক, ইতিহাস ও অগ্রগতি স্থায়ীভাবে মুছে যাবে। প্রয়োজন হলে আগে ব্যাকআপ নিন।')}</p>
        <Button
          variant="danger"
          className="mt-5 w-full"
          onClick={() =>
            attempt(async () => {
              player.stop();
              await publicRepo.wipeLibrary();
              setWipe(false);
              toast(t('Library deleted', 'লাইব্রেরি মুছে ফেলা হয়েছে'));
            })
          }
        >
          {t('Delete permanently', 'স্থায়ীভাবে মুছুন')}
        </Button>
      </Sheet>
    </Screen>
  );
}

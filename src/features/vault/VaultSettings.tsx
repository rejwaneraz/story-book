import { useEffect, useState } from 'react';
import { useApp } from '../../app/context';
import { errorMessage } from '../../app/messages';
import { Button, Row, Screen, Segmented, Sheet, Toggle } from '../../components/common/ui';
import { exportSealedBackup, importSealedBackup } from '../../core/backup/backupService';
import type { AccessGesture, LibraryPrefs } from '../../models';
import { backupAdapter, biometric } from '../../platform/web';
import { LibraryPreferenceSections, Section } from '../settings/Settings';

type Dialog = 'pin' | 'bio' | 'export' | 'import' | 'destroy' | null;

export default function VaultSettings() {
  const app = useApp();
  const { t, vault, prefs, setPrefs, toast } = app;
  const repo = app.session!;
  const [library, setLibrary] = useState<LibraryPrefs>();
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioOn, setBioOn] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    repo.getPrefs().then(setLibrary, () => {});
    biometric.isAvailable().then(setBioAvailable);
    vault.biometricEnabled().then(setBioOn);
  }, []);

  const open = (d: Dialog) => {
    setA('');
    setB('');
    setError('');
    setDialog(d);
  };
  const savePatch = async (patch: Partial<LibraryPrefs>) => {
    const next = { ...(await repo.getPrefs()), ...patch };
    setLibrary(next);
    await repo.savePrefs(next);
  };
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      if (dialog === 'pin') {
        await vault.changePin(a, b);
        toast(t('PIN changed', 'পিন বদলানো হয়েছে'));
      } else if (dialog === 'bio') {
        await vault.enableBiometric(a);
        setBioOn(true);
      } else if (dialog === 'export') {
        await backupAdapter.write(`storynest-sealed-${new Date().toISOString().slice(0, 10)}.json`, await exportSealedBackup(repo, { vault, password: a }));
      } else if (dialog === 'import') {
        const file = await backupAdapter.read();
        if (!file) return setBusy(false);
        const count = await importSealedBackup(repo, vault, await file.text(), a);
        toast(`${count} ${t('books restored', 'টি বই ফিরে এসেছে')}`);
      } else if (dialog === 'destroy') {
        await vault.unlock(a); // re-authenticate before erasing
        await vault.destroy();
        setPrefs({ gesture: 'logo-hold' });
        app.lockSession();
        return;
      }
      setDialog(null);
    } catch (e) {
      setError(errorMessage(e, prefs.uiLang));
    }
    setBusy(false);
  };

  const titles = {
    pin: t('Change PIN', 'পিন বদলান'),
    bio: t('Enable biometrics', 'বায়োমেট্রিক চালু'),
    export: t('Encrypted backup', 'এনক্রিপ্টেড ব্যাকআপ'),
    import: t('Restore backup', 'ব্যাকআপ ফেরান'),
    destroy: t('Erase Vault', 'ভল্ট মুছে ফেলুন'),
  };
  const needsPin = dialog === 'pin' || dialog === 'bio' || dialog === 'destroy';

  return (
    <Screen title={t('Vault Settings', 'ভল্ট সেটিংস')}>
      <Section title={t('Security', 'নিরাপত্তা')} open>
        {library && (
          <>
            <Row label={t('Auto-lock after inactivity', 'নিষ্ক্রিয় থাকলে লক')}>
              <Segmented value={library.autoLockMinutes} onChange={(autoLockMinutes) => savePatch({ autoLockMinutes })} options={[[1, '1 min'], [3, '3 min'], [10, '10 min']]} />
            </Row>
            <Row label={t('Lock when app is hidden', 'অ্যাপ আড়াল হলে লক')} hint={t('Locks as soon as you switch tab or app.', 'ট্যাব বা অ্যাপ বদলালেই লক হবে।')}>
              <Toggle label="lock on hide" on={library.lockOnHide} onChange={(lockOnHide) => savePatch({ lockOnHide })} />
            </Row>
          </>
        )}
        <Row label={t('PIN', 'পিন')}>
          <Button onClick={() => open('pin')}>{t('Change', 'বদলান')}</Button>
        </Row>
        <Row label={t('Biometric unlock', 'বায়োমেট্রিক আনলক')} hint={bioAvailable ? t('Needs a device and browser with WebAuthn PRF support.', 'WebAuthn PRF সমর্থিত ডিভাইস ও ব্রাউজার লাগবে।') : t('Not available on this device or browser.', 'এই ডিভাইস বা ব্রাউজারে নেই।')}>
          {bioOn ? (
            <Button
              onClick={async () => {
                await vault.disableBiometric();
                setBioOn(false);
              }}
            >
              {t('Turn off', 'বন্ধ করুন')}
            </Button>
          ) : (
            <Button disabled={!bioAvailable} onClick={() => open('bio')}>
              {t('Enable', 'চালু')}
            </Button>
          )}
        </Row>
        <div className="py-3">
          <div className="text-sm">{t('Secret gesture', 'গোপন জেসচার')}</div>
          <div className="mb-2 mt-0.5 text-xs text-muted">{t('Choosing “version” disables the logo gesture. Remember your choice.', '“ভার্সন” বেছে নিলে লোগো জেসচার বন্ধ হবে। পছন্দটি মনে রাখুন।')}</div>
          <select className="field" aria-label="gesture" value={prefs.gesture} onChange={(e) => setPrefs({ gesture: e.target.value as AccessGesture })}>
            <option value="logo-hold">{t('Hold the logo for 3 seconds', 'লোগো ৩ সেকেন্ড চেপে রাখুন')}</option>
            <option value="logo-taps">{t('Tap the logo 7 times', 'লোগোতে ৭ বার ট্যাপ')}</option>
            <option value="version-taps">{t('Tap the version in Settings → About 7 times', 'সেটিংস → সম্পর্কে ভার্সনে ৭ বার ট্যাপ')}</option>
          </select>
        </div>
      </Section>
      <LibraryPreferenceSections />
      <Section title={t('Backup', 'ব্যাকআপ')}>
        <p className="mb-3 text-sm text-muted">{t('Backups stay encrypted and open only with your recovery password.', 'ব্যাকআপ এনক্রিপ্টেড থাকে এবং শুধু রিকভারি পাসওয়ার্ডে খোলে।')}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="gold" onClick={() => open('export')}>
            {t('Export', 'রপ্তানি')}
          </Button>
          <Button onClick={() => open('import')}>{t('Restore', 'ফেরান')}</Button>
        </div>
      </Section>
      <Section title={t('Storage', 'স্টোরেজ')}>
        <p className="mb-3 text-sm text-muted">{t('Clearing browser data destroys the Vault. Export a backup first.', 'ব্রাউজার ডেটা মুছলে ভল্ট হারিয়ে যাবে। আগে ব্যাকআপ নিন।')}</p>
        <Button variant="danger" onClick={() => open('destroy')}>
          {t('Erase Vault', 'ভল্ট মুছুন')}
        </Button>
      </Section>

      <Sheet open={!!dialog} onClose={() => !busy && setDialog(null)} title={dialog ? titles[dialog] : ''}>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {dialog === 'destroy' && <p className="text-sm text-danger">{t('All private books are permanently deleted. This cannot be undone.', 'সব প্রাইভেট বই স্থায়ীভাবে মুছে যাবে। ফেরানো যাবে না।')}</p>}
          <input type="password" className="field" value={a} onChange={(e) => setA(e.target.value)} autoComplete="off" inputMode={needsPin ? 'numeric' : 'text'} placeholder={needsPin ? t('Current PIN', 'বর্তমান পিন') : t('Recovery password', 'রিকভারি পাসওয়ার্ড')} aria-label={needsPin ? 'current PIN' : 'recovery password'} />
          {dialog === 'pin' && <input type="password" className="field" value={b} onChange={(e) => setB(e.target.value)} autoComplete="off" inputMode="numeric" maxLength={6} placeholder={t('New 6-digit PIN', 'নতুন ৬ সংখ্যার পিন')} aria-label="new PIN" />}
          <p role="alert" className="whitespace-pre-line text-sm text-danger">
            {error}
          </p>
          <Button variant={dialog === 'destroy' ? 'danger' : 'gold'} type="submit" className="w-full" disabled={busy || !a}>
            {busy ? t('Working…', 'চলছে…') : t('Confirm', 'নিশ্চিত করুন')}
          </Button>
        </form>
      </Sheet>
    </Screen>
  );
}

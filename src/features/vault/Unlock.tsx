import { Delete, Fingerprint } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { useApp } from '../../app/context';
import { errorMessage } from '../../app/messages';
import { Button, Screen } from '../../components/common/ui';
import { importSealedBackup } from '../../core/backup/backupService';
import { isStrongPassword } from '../../core/security/vaultService';
import { backupAdapter } from '../../platform/web';
import { cn } from '../../utils/cn';

function PinPad({ onComplete, disabled }: { onComplete(pin: string): void; disabled: boolean }) {
  const [pin, setPin] = useState('');
  const press = (key: string) => {
    if (disabled) return;
    if (key === 'del') return setPin((p) => p.slice(0, -1));
    const next = (pin + key).slice(0, 6);
    setPin(next);
    if (next.length === 6) {
      setPin('');
      onComplete(next);
    }
  };
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      if (e.key === 'Backspace') press('del');
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });
  return (
    <div>
      <div className="flex justify-center gap-4 py-6" aria-label={`${pin.length} of 6 digits`}>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={cn('size-3 rounded-full border border-gold', i < pin.length && 'bg-gold')} />
        ))}
      </div>
      <div className="mx-auto grid max-w-64 grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) =>
          k ? (
            <button key={k} type="button" disabled={disabled} onClick={() => press(k)} aria-label={k === 'del' ? 'Delete digit' : k} className="mx-auto grid size-16 place-items-center rounded-full bg-surface text-xl active:bg-gold/30">
              {k === 'del' ? <Delete size={20} /> : k}
            </button>
          ) : (
            <span key="gap" />
          ),
        )}
      </div>
    </div>
  );
}

type Mode = 'loading' | 'enter' | 'new-pin' | 'confirm-pin' | 'password' | 'recover' | 'restore';

export default function Unlock() {
  const { t, vault, enterSession, prefs, toast } = useApp();
  const [mode, setMode] = useState<Mode>('loading');
  const [pin, setPin] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [newPin, setNewPin] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [bio, setBio] = useState(false);

  useEffect(() => {
    if (!globalThis.crypto?.subtle) {
      setError(t('A secure (HTTPS or localhost) connection is required.', 'নিরাপদ (HTTPS বা localhost) সংযোগ দরকার।'));
      return;
    }
    (async () => {
      const exists = await vault.exists();
      setMode(exists ? 'enter' : 'new-pin');
      if (exists) setBio(await vault.biometricEnabled());
    })().catch((e) => setError(errorMessage(e, prefs.uiLang)));
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e: any) {
      setError(errorMessage(e, prefs.uiLang) + (e?.waitSeconds ? ` (${e.waitSeconds}s)` : ''));
    }
    setBusy(false);
  };
  const go = (next: Mode) => {
    setError('');
    setPassword('');
    setPassword2('');
    setNewPin('');
    setMode(next);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'recover') return run(async () => enterSession(await vault.recover(password, newPin)));
    if (!isStrongPassword(password)) return setError(errorMessage({ code: 'weak-password' }, prefs.uiLang));
    if (mode === 'password') {
      if (password !== password2) return setError(t('The passwords do not match.', 'পাসওয়ার্ড মেলেনি।'));
      return run(async () => enterSession(await vault.create(pin, password)));
    }
    if (!file) return setError(t('Choose a backup file.', 'ব্যাকআপ ফাইল বাছাই করুন।'));
    run(async () => {
      const source = await file.text();
      const repo = await vault.create(newPin, password);
      try {
        const count = await importSealedBackup(repo, vault, source, password);
        toast(`${count} ${t('books restored', 'টি বই ফিরে এসেছে')}`);
      } catch (error) {
        await vault.destroy(); // a failed restore leaves nothing half-created
        throw error;
      }
      enterSession(repo);
    });
  };

  const titles: Record<Mode, string> = {
    loading: '',
    enter: t('Enter PIN', 'পিন দিন'),
    'new-pin': t('Create a 6-digit PIN', '৬ সংখ্যার পিন তৈরি করুন'),
    'confirm-pin': t('Confirm your PIN', 'পিন আবার দিন'),
    password: t('Recovery password', 'রিকভারি পাসওয়ার্ড'),
    recover: t('Reset your PIN', 'পিন রিসেট'),
    restore: t('Restore backup', 'ব্যাকআপ ফেরান'),
  };
  const passwordField = (value: string, set: (v: string) => void, label: string) => (
    <input type="password" className="field" value={value} onChange={(e) => set(e.target.value)} placeholder={label} aria-label={label} autoComplete="off" />
  );

  return (
    <Screen back>
      <div className="mx-auto max-w-sm text-center">
        <h1 className="mt-4 font-display text-2xl">{titles[mode]}</h1>
        {mode === 'new-pin' && (
          <p className="mt-3 text-sm leading-relaxed text-muted">
            {t('Private books are encrypted with AES-256. This browser version has no hardware-backed key storage, and a copied browser profile could be attacked by guessing the PIN.', 'প্রাইভেট বই AES-256 দিয়ে এনক্রিপ্ট হয়। ব্রাউজার সংস্করণে হার্ডওয়্যার-সুরক্ষিত কী নেই; ব্রাউজার প্রোফাইল কপি হলে পিন অনুমান করে আক্রমণ সম্ভব।')}
          </p>
        )}
        <p role="alert" className="mt-3 min-h-10 whitespace-pre-line text-sm text-danger">
          {error}
        </p>
        {busy && <p className="text-sm text-muted" role="status">{t('Securing…', 'যাচাই হচ্ছে…')}</p>}

        {mode === 'enter' && (
          <>
            <PinPad disabled={busy} onComplete={(p) => run(async () => enterSession(await vault.unlock(p)))} />
            <div className="mt-5 flex flex-col items-center gap-1">
              {bio && (
                <Button onClick={() => run(async () => enterSession(await vault.unlockBiometric()))} disabled={busy}>
                  <Fingerprint size={18} /> {t('Use biometrics', 'বায়োমেট্রিক')}
                </Button>
              )}
              <Button variant="ghost" onClick={() => go('recover')}>
                {t('Forgot PIN?', 'পিন ভুলে গেছেন?')}
              </Button>
            </div>
          </>
        )}
        {mode === 'new-pin' && (
          <>
            <PinPad
              key="new"
              disabled={busy}
              onComplete={(p) => {
                setPin(p);
                go('confirm-pin');
              }}
            />
            <Button variant="ghost" className="mt-4" onClick={() => go('restore')}>
              {t('Restore from encrypted backup', 'এনক্রিপ্টেড ব্যাকআপ থেকে ফেরান')}
            </Button>
          </>
        )}
        {mode === 'confirm-pin' && (
          <PinPad
            key="confirm"
            disabled={busy}
            onComplete={(p) => {
              if (p === pin) go('password');
              else {
                go('new-pin');
                setError(t('The PINs did not match. Start again.', 'পিন মেলেনি। আবার শুরু করুন।'));
              }
            }}
          />
        )}
        {(mode === 'password' || mode === 'recover' || mode === 'restore') && (
          <form className="space-y-3 text-left" onSubmit={submit}>
            {mode === 'password' && <p className="text-sm leading-relaxed text-muted">{t('At least 10 characters. It is the only way back if you forget the PIN. Nobody can reset it for you.', 'অন্তত ১০টি অক্ষর। পিন ভুলে গেলে এটিই একমাত্র উপায়। কেউ এটি রিসেট করতে পারবে না।')}</p>}
            {mode === 'restore' && <p className="text-sm leading-relaxed text-muted">{t('Enter the recovery password of the backup. It stays your recovery password.', 'ব্যাকআপের রিকভারি পাসওয়ার্ড দিন। এটিই আপনার রিকভারি পাসওয়ার্ড থাকবে।')}</p>}
            {mode === 'restore' && (
              <Button
                className="w-full"
                onClick={async () => setFile(await backupAdapter.read())}
              >
                {file ? file.name : t('Choose backup file', 'ব্যাকআপ ফাইল')}
              </Button>
            )}
            {passwordField(password, setPassword, t('Recovery password', 'রিকভারি পাসওয়ার্ড'))}
            {mode === 'password' && passwordField(password2, setPassword2, t('Repeat password', 'পাসওয়ার্ড আবার'))}
            {mode !== 'password' && (
              <input type="password" inputMode="numeric" maxLength={6} className="field" value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} placeholder={t('New 6-digit PIN', 'নতুন ৬ সংখ্যার পিন')} aria-label={t('New 6-digit PIN', 'নতুন পিন')} autoComplete="off" />
            )}
            <Button variant="gold" type="submit" className="w-full" disabled={busy}>
              {t('Continue', 'এগিয়ে যান')}
            </Button>
            {mode !== 'password' && (
              <Button variant="ghost" className="w-full" onClick={() => go(mode === 'recover' ? 'enter' : 'new-pin')}>
                {t('Cancel', 'বাতিল')}
              </Button>
            )}
          </form>
        )}
      </div>
    </Screen>
  );
}

import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Lock } from 'lucide-react';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppContext, type AppServices, type Route } from './app/context';
import { Screens, useStack } from './app/router';
import { player, publicRepo, vault } from './app/services';
import { LogoMark } from './components/common/Logo';
import { Button } from './components/common/ui';
import { MiniPlayer, Nav } from './components/navigation/Nav';
import type { VaultRepository } from './core/security/vaultRepository';
import { type AppPrefs, defaultAppPrefs } from './models';

function Splash() {
  return (
    <motion.div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-bg" exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
      <motion.div initial={{ opacity: 0, scale: 0.85, rotateX: 40 }} animate={{ opacity: 1, scale: 1, rotateX: 0 }} transition={{ duration: 0.7 }}>
        <LogoMark size={96} />
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="mt-5 text-center">
        <div className="font-display text-3xl tracking-wide">StoryNest</div>
        <div className="mt-2 text-sm text-muted">Your Stories. Your World. Your Privacy.</div>
      </motion.div>
    </motion.div>
  );
}

export default function App() {
  const { route, depth, go, back, reset } = useStack();
  const [prefs, setPrefsState] = useState<AppPrefs>(defaultAppPrefs);
  const [ready, setReady] = useState(false);
  const [splash, setSplash] = useState(true);
  const [dbError, setDbError] = useState(false);
  const [message, setMessage] = useState('');
  const [session, setSession] = useState<VaultRepository | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    publicRepo.getAppPrefs().then(
      (p) => {
        setPrefsState(p);
        setReady(true);
      },
      () => setDbError(true),
    );
    const timer = setTimeout(() => setSplash(false), 1300);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.appearance = prefs.appearance;
    document.documentElement.lang = prefs.uiLang;
  }, [prefs.appearance, prefs.uiLang]);

  const setPrefs = useCallback((patch: Partial<AppPrefs>) => {
    setPrefsState((current) => {
      const next = { ...current, ...patch };
      publicRepo.saveAppPrefs(next).catch(() => {});
      return next;
    });
  }, []);
  const toast = useCallback((text: string) => {
    setMessage(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setMessage(''), 4000);
  }, []);

  const enterSession = useCallback(
    (repo: VaultRepository) => {
      player.stop(); // nothing from the library carries into the private area
      setSession(repo);
      reset({ name: 'library' });
    },
    [reset],
  );
  const lockSession = useCallback(() => {
    player.stop();
    vault.lock();
    setSession(null);
    setMessage('');
    window.getSelection()?.removeAllRanges();
    reset({ name: 'home' });
  }, [reset]);

  // Auto-lock: inactivity, and optionally as soon as the app is hidden.
  useEffect(() => {
    if (!session) return;
    let last = Date.now();
    let limit = 3 * 60_000;
    let onHide = false;
    const refresh = () =>
      session.getPrefs().then(
        (p) => {
          limit = p.autoLockMinutes * 60_000;
          onHide = p.lockOnHide;
        },
        () => {},
      );
    refresh();
    const check = () => {
      if (player.getState().status === 'playing') last = Date.now();
      if (Date.now() - last >= limit) lockSession();
      else refresh();
    };
    const activity = () => {
      if (Date.now() - last >= limit && player.getState().status !== 'playing') lockSession();
      else last = Date.now();
    };
    const visibility = () => {
      if (document.hidden && onHide) lockSession();
      else check();
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchmove'];
    events.forEach((e) => window.addEventListener(e, activity, true));
    document.addEventListener('visibilitychange', visibility);
    const timer = setInterval(check, 5000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, activity, true));
      document.removeEventListener('visibilitychange', visibility);
      clearInterval(timer);
    };
  }, [session, lockSession]);

  const services = useMemo<AppServices>(
    () => ({
      publicRepo,
      vault,
      player,
      prefs,
      setPrefs,
      t: (en, bn) => (prefs.uiLang === 'bn' ? bn : en),
      toast,
      route,
      go,
      back,
      tab: (r: Route) => reset(r),
      session,
      enterSession,
      lockSession,
    }),
    [prefs, route, session, setPrefs, toast, go, back, reset, enterSession, lockSession],
  );

  if (dbError)
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <p>
          Storage is unavailable. Allow site data or leave incognito mode, then reload.
          <br />
          স্টোরেজ পাওয়া যাচ্ছে না। সাইট ডেটা অনুমতি দিয়ে পুনরায় লোড করুন।
        </p>
      </div>
    );

  const immersive = route.name === 'reader' || route.name === 'unlock';

  return (
    <MotionConfig reducedMotion="user">
      <AppContext.Provider value={services}>
        <AnimatePresence>{splash && <Splash />}</AnimatePresence>
        {ready && (
          <div className="flex h-full" key={session ? 'private' : 'public'}>
            {!immersive && <Nav placement="side" />}
            <div className="flex min-w-0 flex-1 flex-col">
              {session && !immersive && (
                <div className="safe-top flex items-center justify-between border-b border-gold/25 bg-surface py-1 pl-5 pr-2 md:hidden">
                  <span className="text-sm text-accent">{services.t('Private Vault', 'প্রাইভেট ভল্ট')}</span>
                  <Button variant="ghost" onClick={lockSession}>
                    <Lock size={15} /> {services.t('Lock', 'লক')}
                  </Button>
                </div>
              )}
              <main className="min-h-0 flex-1">
                <motion.div key={`${route.name}:${'id' in route ? route.id : ''}:${depth}`} className="h-full" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.22 }}>
                  <Suspense fallback={null}>
                    <Screens />
                  </Suspense>
                </motion.div>
              </main>
              {!immersive && route.name !== 'player' && <MiniPlayer />}
              {!immersive && route.name !== 'player' && <Nav placement="bottom" />}
            </div>
          </div>
        )}
        {message && (
          <div role="status" className="pointer-events-none fixed inset-x-0 bottom-28 z-50 flex justify-center px-4">
            <div className="max-w-sm whitespace-pre-line rounded-2xl border border-line bg-elevated px-5 py-3 text-center text-sm shadow-xl">{message}</div>
          </div>
        )}
      </AppContext.Provider>
    </MotionConfig>
  );
}

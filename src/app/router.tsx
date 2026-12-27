import { lazy, useCallback, useEffect, useRef, useState } from 'react';
import Home from '../features/home/Home';
import Library from '../features/library/Library';
import { type Route, useApp } from './context';

const Details = lazy(() => import('../features/library/Details'));
const ImportScreen = lazy(() => import('../features/import/ImportScreen'));
const Reader = lazy(() => import('../features/reader/Reader'));
const PlayerScreen = lazy(() => import('../features/audio/PlayerScreen'));
const History = lazy(() => import('../features/history/History'));
const Settings = lazy(() => import('../features/settings/Settings'));
const VaultSettings = lazy(() => import('../features/vault/VaultSettings'));
const Unlock = lazy(() => import('../features/vault/Unlock'));

/**
 * In-memory navigation. Nothing about the current screen or book is written to
 * the URL or browser history, only the stack depth for the Back button.
 */
export function useStack() {
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  const depthRef = useRef(1);
  depthRef.current = stack.length;
  useEffect(() => {
    const pop = (e: PopStateEvent) => setStack((s) => s.slice(0, Math.max(1, Math.min(s.length - 1, (e.state?.depth ?? 0) + 1))));
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  const go = useCallback((route: Route) => {
    history.pushState({ depth: depthRef.current }, '');
    setStack((s) => [...s, route]);
  }, []);
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const reset = useCallback((route: Route) => setStack([route]), []);
  return { route: stack[stack.length - 1], depth: stack.length, go, back, reset };
}

export function Screens() {
  const { route, session } = useApp();
  switch (route.name) {
    case 'home':
      return session ? <Library /> : <Home />;
    case 'library':
      return <Library favouritesOnly={route.filter === 'favourites'} focusSearch={route.search} />;
    case 'favourites':
      return <Library favouritesOnly />;
    case 'history':
      return <History />;
    case 'settings':
      return session ? <VaultSettings /> : <Settings />;
    case 'import':
      return <ImportScreen />;
    case 'details':
      return <Details key={route.id} id={route.id} />;
    case 'reader':
      return <Reader key={`${route.id}:${route.paragraph}`} id={route.id} paragraph={route.paragraph} />;
    case 'player':
      return <PlayerScreen key={route.id} id={route.id} />;
    case 'unlock':
      return <Unlock />;
  }
}

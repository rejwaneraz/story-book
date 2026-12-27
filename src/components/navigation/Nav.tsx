import { Clock3, Heart, Home, Library, Lock, Pause, Play, Settings, X } from 'lucide-react';
import { useApp, usePlayer, type Route } from '../../app/context';
import { cn } from '../../utils/cn';
import { LogoMark } from '../common/Logo';
import { IconButton } from '../common/ui';

function useTabs(): [Route['name'], string, typeof Home][] {
  const { t, session } = useApp();
  const shared: [Route['name'], string, typeof Home][] = [
    ['history', t('History', 'ইতিহাস'), Clock3],
    ['settings', t('Settings', 'সেটিংস'), Settings],
  ];
  return session
    ? [['library', t('Library', 'লাইব্রেরি'), Library], ['favourites', t('Favourites', 'প্রিয়'), Heart], ...shared]
    : [['home', t('Home', 'হোম'), Home], ['library', t('Library', 'লাইব্রেরি'), Library], ...shared];
}

export function Nav({ placement }: { placement: 'side' | 'bottom' }) {
  const { route, tab, session, lockSession, t } = useApp();
  const tabs = useTabs();
  const side = placement === 'side';
  return (
    <nav className={cn('shrink-0 border-line bg-surface', side ? 'hidden w-52 flex-col border-r p-3 md:flex' : 'safe-bottom flex border-t md:hidden')} aria-label={t('Main', 'প্রধান')}>
      {side && (
        <div className="flex items-center gap-2 px-3 py-4 font-display text-lg">
          <LogoMark size={26} /> {session ? t('Vault', 'ভল্ট') : 'StoryNest'}
        </div>
      )}
      {tabs.map(([name, label, Icon]) => (
        <button
          key={name}
          aria-current={route.name === name ? 'page' : undefined}
          onClick={() => tab({ name } as Route)}
          className={cn('flex items-center transition', side ? 'gap-3 rounded-xl px-3 py-3 text-sm' : 'flex-1 flex-col gap-1 py-2.5 text-[11px]', route.name === name ? cn('text-accent', side && 'bg-elevated') : 'text-muted')}
        >
          <Icon size={side ? 18 : 20} />
          {label}
        </button>
      ))}
      {session && side && (
        <button onClick={lockSession} className="mt-auto flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-accent">
          <Lock size={18} /> {t('Lock Vault', 'ভল্ট লক')}
        </button>
      )}
    </nav>
  );
}

export function MiniPlayer() {
  const { player, go, t } = useApp();
  const { book, status } = usePlayer();
  if (!book) return null;
  return (
    <div className="flex items-center gap-2 border-t border-line bg-elevated px-3 py-1">
      <button className="min-w-0 flex-1 text-left" onClick={() => go({ name: 'player', id: book.id })}>
        <div className="truncate text-sm">{book.title}</div>
        <div className="text-xs text-muted">{status === 'playing' ? t('Now playing', 'এখন চলছে') : t('Paused', 'থেমে আছে')}</div>
      </button>
      <IconButton label={status === 'playing' ? t('Pause', 'থামান') : t('Play', 'চালান')} onClick={() => player.toggle()}>
        {status === 'playing' ? <Pause size={18} /> : <Play size={18} />}
      </IconButton>
      <IconButton label={t('Close player', 'প্লেয়ার বন্ধ')} onClick={() => player.stop()}>
        <X size={18} />
      </IconButton>
    </div>
  );
}

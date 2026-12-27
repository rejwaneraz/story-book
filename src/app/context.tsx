import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { PublicRepository } from '../core/database/publicRepository';
import type { LibraryRepository } from '../core/database/repository';
import type { VaultService } from '../core/security/vaultService';
import type { VaultRepository } from '../core/security/vaultRepository';
import type { Player } from '../core/tts/player';
import type { AppPrefs, Book } from '../models';

export type Route =
  | { name: 'home' }
  | { name: 'library'; filter?: 'favourites'; search?: boolean }
  | { name: 'favourites' }
  | { name: 'history' }
  | { name: 'settings' }
  | { name: 'import' }
  | { name: 'details'; id: string }
  | { name: 'reader'; id: string; paragraph?: number }
  | { name: 'player'; id: string }
  | { name: 'unlock' };

export interface AppServices {
  publicRepo: PublicRepository;
  vault: VaultService;
  player: Player;
  prefs: AppPrefs;
  setPrefs(patch: Partial<AppPrefs>): void;
  t(en: string, bn: string): string;
  toast(message: string): void;
  route: Route;
  go(route: Route): void;
  back(): void;
  tab(route: Route): void;
  /** Present only while inside an unlocked session. */
  session: VaultRepository | null;
  enterSession(repo: VaultRepository): void;
  lockSession(): void;
}

export const AppContext = createContext<AppServices>(null!);
export const useApp = () => useContext(AppContext);

/** The single library the current screens operate on. */
export const useRepo = (): LibraryRepository => {
  const { session, publicRepo } = useApp();
  return session ?? publicRepo;
};

/** Loads from a repository and reloads whenever it changes. */
export function useRepoData<T>(load: (repo: LibraryRepository) => Promise<T>, key = ''): T | undefined {
  const repo = useRepo();
  const [state, setState] = useState<{ repo: LibraryRepository; key: string; value: T }>();
  useEffect(() => {
    let alive = true;
    const run = () =>
      load(repo).then(
        (value) => alive && setState({ repo, key, value }),
        () => {},
      );
    run();
    const off = repo.subscribe(run);
    return () => {
      alive = false;
      off();
    };
  }, [repo, key]);
  return state && state.repo === repo && state.key === key ? state.value : undefined;
}

export const useBooks = (): Book[] | undefined => useRepoData((r) => r.listBooks());

export function usePlayer() {
  const { player } = useApp();
  return useSyncExternalStore(player.subscribe, player.getState);
}

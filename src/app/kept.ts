import { useState } from 'react';
/** Screen state that survives Back. Memory only, never persisted. */
export const kept = new Map<string, any>();
export const here = () => `${history.state?.depth ?? 0}:`;
export function useKept<T>(name: string, initial: T) {
  const [key] = useState(() => here() + name);
  const [value, set] = useState<T>(() => kept.get(key) ?? initial);
  return [value, (v: T) => (kept.set(key, v), set(v))] as const;
}

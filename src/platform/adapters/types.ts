/**
 * Platform contracts. Core and UI code depend only on these; each platform
 * (web today, Capacitor/Android later) supplies implementations.
 */
export type Row = { id: string } & Record<string, any>;

export interface DatabaseAdapter {
  get<T>(store: string, id: string): Promise<T | undefined>;
  put<T extends Row>(store: string, value: T): Promise<void>;
  delete(store: string, id: string): Promise<void>;
  all<T>(store: string): Promise<T[]>;
  where<T>(store: string, field: string, value: string): Promise<T[]>;
  clear(store: string): Promise<void>;
  /** Atomic write across stores. Do not await non-database work inside `fn`. */
  transaction(stores: string[], fn: () => Promise<void>): Promise<void>;
}

export interface FileStorageAdapter {
  /** Saves or shares a generated file (browser download / Android share sheet). */
  saveFile(name: string, data: Blob): Promise<void>;
}

export interface FilePickerAdapter {
  pickFile(accept: string): Promise<File | null>;
}

/** Holds a device-bound secret that cannot be read back as bytes. */
export interface SecureStorageAdapter {
  readonly hardwareBacked: boolean;
  createDeviceKey(id: string): Promise<CryptoKey>;
  getDeviceKey(id: string): Promise<CryptoKey | null>;
  removeDeviceKey(id: string): Promise<void>;
}

export interface BiometricAdapter {
  isAvailable(): Promise<boolean>;
  /** Registers a credential and returns a secret only that credential can reproduce. */
  enroll(salt: Uint8Array): Promise<{ credentialId: Uint8Array; secret: Uint8Array }>;
  authenticate(credentialId: Uint8Array, salt: Uint8Array): Promise<Uint8Array>;
}

export interface TtsVoice {
  id: string;
  name: string;
  lang: string;
  local: boolean;
}

export interface SpeakOptions {
  lang: string;
  voiceId?: string;
  rate: number;
  pitch: number;
  onEnd: () => void;
  onError: (reason: string) => void;
}

export interface TextToSpeechAdapter {
  isSupported(): boolean;
  getVoices(): TtsVoice[];
  onVoicesChanged(listener: () => void): () => void;
  speak(text: string, options: SpeakOptions): void;
  cancel(): void;
}

export interface BackupAdapter {
  write(name: string, data: Blob): Promise<void>;
  read(): Promise<File | null>;
}

/** Android-only: foreground media service. No web implementation beyond a no-op. */
export interface BackgroundPlaybackAdapter {
  start(title: string, chapter: string): Promise<void>;
  stop(): Promise<void>;
}

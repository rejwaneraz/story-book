import Dexie from 'dexie';
import type {
  BackupAdapter,
  BiometricAdapter,
  FilePickerAdapter,
  FileStorageAdapter,
  SecureStorageAdapter,
  TextToSpeechAdapter,
  SpeakOptions,
} from '../adapters/types';

export const fileStorage: FileStorageAdapter = {
  async saveFile(name, data) {
    const sn = (window as any).SN;
    if (sn) {
      const reader = new FileReader();
      reader.onload = () => sn.save(name, String(reader.result).split(',')[1]);
      return reader.readAsDataURL(data);
    }
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  },
};

export const filePicker: FilePickerAdapter = {
  pickFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.onchange = () => resolve(input.files?.[0] ?? null);
      input.oncancel = () => resolve(null);
      input.click();
    });
  },
};

export const backupAdapter: BackupAdapter = {
  write: (name, data) => fileStorage.saveFile(name, data),
  read: () => filePicker.pickFile('.json,application/json'),
};

/**
 * Browser substitute for a keystore: a non-extractable HMAC key kept in
 * IndexedDB. It stops scripts from reading the key bytes but is NOT hardware
 * backed; anyone able to copy the browser profile gets it too.
 */
function keyDb() {
  const db = new Dexie('storynest-keys');
  db.version(1).stores({ keys: 'id' });
  return db;
}

export const secureStorage: SecureStorageAdapter = {
  hardwareBacked: false,
  async createDeviceKey(id) {
    const key = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']);
    const db = keyDb();
    await db.table('keys').put({ id, key });
    db.close();
    return key;
  },
  async getDeviceKey(id) {
    const db = keyDb();
    const row = await db.table('keys').get(id);
    db.close();
    return row?.key ?? null;
  },
  async removeDeviceKey(id) {
    const db = keyDb();
    await db.table('keys').delete(id);
    db.close();
  },
};

const buf = (u: Uint8Array) => u as unknown as BufferSource;
const noPrf = () => new Error('biometric-unsupported');

/** WebAuthn with the PRF extension: the authenticator itself derives the secret. */
export const biometric: BiometricAdapter = {
  async isAvailable() {
    try {
      return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
    } catch {
      return false;
    }
  },
  async enroll(salt) {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: buf(crypto.getRandomValues(new Uint8Array(32))),
        rp: { name: 'StoryNest' },
        user: { id: buf(crypto.getRandomValues(new Uint8Array(16))), name: 'StoryNest reader', displayName: 'StoryNest reader' },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
        extensions: { prf: { eval: { first: buf(salt) } } } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
    if (!cred) throw noPrf();
    const ext = cred.getClientExtensionResults() as any;
    if (!ext.prf?.enabled && !ext.prf?.results) throw noPrf();
    const credentialId = new Uint8Array(cred.rawId);
    const secret = ext.prf.results?.first
      ? new Uint8Array(ext.prf.results.first)
      : await biometric.authenticate(credentialId, salt);
    return { credentialId, secret };
  },
  async authenticate(credentialId, salt) {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: buf(crypto.getRandomValues(new Uint8Array(32))),
        allowCredentials: [{ type: 'public-key', id: buf(credentialId) }],
        userVerification: 'required',
        extensions: { prf: { eval: { first: buf(salt) } } } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
    const first = (assertion?.getClientExtensionResults() as any)?.prf?.results?.first;
    if (!first) throw noPrf();
    return new Uint8Array(first);
  },
};

const synth = () => (typeof window !== 'undefined' ? window.speechSynthesis : undefined);
// Keep a reference: some browsers garbage-collect utterances and drop `onend`.
let active: SpeechSynthesisUtterance | null = null;

export const webTts: TextToSpeechAdapter = {
  isSupported: () => !!synth() && typeof SpeechSynthesisUtterance !== 'undefined',
  getVoices: () =>
    (synth()?.getVoices() ?? []).map((v) => ({ id: v.voiceURI, name: v.name, lang: v.lang, local: v.localService })),
  onVoicesChanged(listener) {
    synth()?.addEventListener('voiceschanged', listener);
    return () => synth()?.removeEventListener('voiceschanged', listener);
  },
  speak(text, o) {
    const s = synth()!;
    const u = new SpeechSynthesisUtterance(text);
    const voice = s.getVoices().find((v) => v.voiceURI === o.voiceId);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? o.lang;
    u.rate = o.rate;
    u.pitch = o.pitch;
    u.onend = () => {
      if (active === u) o.onEnd();
    };
    u.onerror = (e) => {
      if (active === u && e.error !== 'interrupted' && e.error !== 'canceled') o.onError(e.error);
    };
    active = u;
    s.speak(u);
  },
  cancel() {
    active = null;
    synth()?.cancel();
  },
};

// Android WebView has no speech synthesis, so use the native engine there.
const sn = typeof window !== 'undefined' ? (window as any).SN : undefined;
if (sn) {
  let id = 0;
  let current: SpeakOptions | null = null;
  (window as any).snTts = (done: string, ok: boolean) => {
    if (done !== String(id) || !current) return;
    if (ok) current.onEnd();
    else current.onError('synthesis-failed');
  };
  Object.assign(webTts, {
    isSupported: () => true,
    getVoices: () => [
      { id: 'bn-BD', name: 'বাংলা', lang: 'bn-BD', local: true },
      { id: 'en-US', name: 'English', lang: 'en-US', local: true },
    ],
    onVoicesChanged: () => () => {},
    speak(text: string, o: SpeakOptions) {
      current = o;
      sn.speak(String(++id), text, o.lang, o.rate, o.pitch);
    },
    cancel() {
      current = null;
      sn.stop();
    },
  } satisfies TextToSpeechAdapter);
}

/** Composition root: the only place that binds core logic to a platform. */
import { createPublicDb, createVaultDb } from '../core/database/dexie';
import { PublicRepository } from '../core/database/publicRepository';
import { VaultService } from '../core/security/vaultService';
import { Player } from '../core/tts/player';
import { biometric, secureStorage, webTts } from '../platform/web';

export const publicRepo = new PublicRepository(createPublicDb());
export const vault = new VaultService({ db: createVaultDb(), secure: secureStorage, biometric });
export const player = new Player(webTts);

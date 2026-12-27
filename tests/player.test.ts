import { describe, expect, it } from 'vitest';
import { importBook } from '../src/core/extraction/importService';
import { Player } from '../src/core/tts/player';
import type { SpeakOptions, TextToSpeechAdapter, TtsVoice } from '../src/platform/adapters/types';
import { setup, txt } from './helpers';

function fakeTts(voices: TtsVoice[]) {
  const spoken: { text: string; options: SpeakOptions }[] = [];
  const tts: TextToSpeechAdapter = { isSupported: () => true, getVoices: () => voices, onVoicesChanged: () => () => {}, speak: (text, options) => void spoken.push({ text, options }), cancel: () => {} };
  return { tts, spoken };
}
const bn: TtsVoice = { id: 'bn', name: 'Bangla', lang: 'bn-BD', local: true };
const load = async (voices: TtsVoice[]) => {
  const { publicRepo } = setup();
  const book = await importBook(txt('a.txt', 'প্রথম অনুচ্ছেদ।\n\nদ্বিতীয় অনুচ্ছেদ।'), publicRepo);
  const { tts, spoken } = fakeTts(voices);
  const player = new Player(tts);
  await player.load(publicRepo, book.id);
  return { player, spoken, publicRepo, book };
};

describe('read-along player', () => {
  it('advances paragraph by paragraph and saves the position', async () => {
    const { player, spoken, publicRepo, book } = await load([bn]);
    player.play();
    spoken[0].options.onEnd();
    expect(player.getState().paragraph).toBe(1);
    expect(spoken).toHaveLength(2);
    player.pause();
    spoken[1].options.onEnd(); // a late event from cancelled speech is ignored
    expect(player.getState()).toMatchObject({ status: 'paused', paragraph: 1 });
    await new Promise((r) => setTimeout(r, 50));
    expect((await publicRepo.getBook(book.id))!.lastReadPosition.paragraph).toBe(1);
  });
  it('reports a missing Bengali voice instead of using another language', async () => {
    const { player, spoken } = await load([{ id: 'en', name: 'English', lang: 'en-US', local: true }]);
    player.play();
    expect(spoken).toHaveLength(0);
    expect(player.getState()).toMatchObject({ status: 'paused', notice: 'no-bn-voice' });
  });
});

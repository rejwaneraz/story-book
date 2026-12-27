import { importBook } from '../../core/extraction/importService';
import type { LibraryRepository } from '../../core/database/repository';
import rain from '../../assets/samples/বৃষ্টির চিঠি.txt?raw';
import lamp from '../../assets/samples/নদীর ওপারের আলো.txt?raw';
import clock from '../../assets/samples/The Clockmaker of Lantern Street.txt?raw';

export const samples: [string, string][] = [
  ['বৃষ্টির চিঠি.txt', rain],
  ['নদীর ওপারের আলো.txt', lamp],
  ['The Clockmaker of Lantern Street.txt', clock],
];

/** Samples go through the same import pipeline as user files. */
export async function loadSamples(repo: LibraryRepository) {
  for (const [name, text] of samples) await importBook(new File([text], name, { type: 'text/plain' }), repo);
}

import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';

// Keep Node's File/Blob/crypto; borrow only the DOM parsing pieces from jsdom.
const { window } = new JSDOM('');
Object.assign(globalThis, { window, document: window.document, DOMParser: window.DOMParser });

/** User-facing errors in both languages. Internal details are never shown. */
const messages: Record<string, [string, string]> = {
  unsupported: ['This file type is not supported.', 'এই ধরনের ফাইল সমর্থিত নয়।'],
  'legacy-doc': ['Old .doc files cannot be read reliably. Save it as DOCX and try again.', 'পুরোনো .doc ফাইল নির্ভরযোগ্যভাবে পড়া যায় না। DOCX হিসেবে সেভ করে আবার চেষ্টা করুন।'],
  'too-large': ['The file is larger than the import limit.', 'ফাইলটি ইমপোর্টের সীমার চেয়ে বড়।'],
  empty: ['No readable text was found in this file.', 'এই ফাইলে পড়ার মতো কোনো লেখা পাওয়া যায়নি।'],
  'corrupted-pdf': ['This PDF is damaged or cannot be opened.', 'PDF ফাইলটি নষ্ট বা খোলা যাচ্ছে না।'],
  encrypted: ['This file is password or DRM protected.', 'ফাইলটি পাসওয়ার্ড বা DRM দ্বারা সুরক্ষিত।'],
  'ocr-required': ['This looks like a scanned PDF. It needs OCR, which is not available in this version.', 'এটি স্ক্যান করা PDF বলে মনে হচ্ছে। এর জন্য OCR দরকার, যা এই সংস্করণে নেই।'],
  'invalid-docx': ['This is not a valid DOCX file.', 'এটি সঠিক DOCX ফাইল নয়।'],
  'invalid-epub': ['This is not a valid EPUB file.', 'এটি সঠিক EPUB ফাইল নয়।'],
  'invalid-rtf': ['This is not a valid RTF file.', 'এটি সঠিক RTF ফাইল নয়।'],
  quota: ['Device storage is full. Free some space and try again.', 'স্টোরেজ পূর্ণ। জায়গা খালি করে আবার চেষ্টা করুন।'],
  database: ['The library could not be saved. Storage may be unavailable.', 'লাইব্রেরি সেভ করা যায়নি। স্টোরেজ পাওয়া যাচ্ছে না।'],
  cancelled: ['Import cancelled.', 'ইমপোর্ট বাতিল হয়েছে।'],
  'bad-pin': ['Incorrect PIN.', 'ভুল পিন।'],
  'bad-recovery': ['Incorrect recovery password.', 'রিকভারি পাসওয়ার্ড সঠিক নয়।'],
  'locked-out': ['Too many attempts. Please wait.', 'অনেকবার ভুল হয়েছে। অপেক্ষা করুন।'],
  'weak-pin': ['The PIN must be exactly 6 digits.', 'পিন অবশ্যই ৬ সংখ্যার হতে হবে।'],
  'weak-password': ['Use at least 10 characters for the recovery password.', 'রিকভারি পাসওয়ার্ডে অন্তত ১০টি অক্ষর দিন।'],
  'biometric-failed': ['Biometric unlock failed or is not supported by this device.', 'বায়োমেট্রিক আনলক ব্যর্থ বা এই ডিভাইসে সমর্থিত নয়।'],
  'device-key-missing': ['The device key was cleared. Use your recovery password.', 'ডিভাইস কী মুছে গেছে। রিকভারি পাসওয়ার্ড ব্যবহার করুন।'],
  'invalid-backup': ['This backup file is not valid. Nothing was changed beyond completed items.', 'ব্যাকআপ ফাইলটি সঠিক নয়।'],
  'argon2-unavailable': ['Secure key derivation is unavailable in this browser.', 'এই ব্রাউজারে নিরাপদ কী তৈরি করা যাচ্ছে না।'],
};

export function errorMessage(error: unknown, lang: 'en' | 'bn'): string {
  const code = (error as { code?: string })?.code ?? '';
  const [en, bn] = messages[code] ?? ['Something went wrong. Please try again.', 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।'];
  return lang === 'bn' ? `${bn}\n${en}` : `${en}\n${bn}`;
}

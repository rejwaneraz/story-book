import { useEffect, useState } from 'react';
import { useApp } from '../../app/context';
import { Button, Range, Row, Toggle } from '../../components/common/ui';
import { pickVoice } from '../../core/tts/player';
import type { AudioPrefs } from '../../models';
import { webTts } from '../../platform/web';

export function useVoices() {
  const [voices, setVoices] = useState(webTts.getVoices);
  useEffect(() => {
    const update = () => setVoices(webTts.getVoices());
    const off = webTts.onVoicesChanged(update);
    const retry = setTimeout(update, 600);
    return () => {
      off();
      clearTimeout(retry);
    };
  }, []);
  return voices;
}

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function VoiceSettings({ value, onChange, isPrivate }: { value: AudioPrefs; onChange(v: AudioPrefs): void; isPrivate: boolean }) {
  const { t, toast, player } = useApp();
  const voices = useVoices();
  const usable = voices.filter((v) => value.allowOnlineVoices || v.local);

  if (!webTts.isSupported()) return <p className="py-3 text-sm text-danger">{t('This browser has no speech synthesis.', 'এই ব্রাউজারে ভয়েস সুবিধা নেই।')}</p>;

  const test = (lang: 'bn' | 'en') => {
    player.pause();
    webTts.cancel();
    const voice = pickVoice(voices, lang, lang === 'bn' ? value.voiceBn : value.voiceEn, value.allowOnlineVoices);
    if (!voice && (voices.length || !value.allowOnlineVoices)) return toast(lang === 'bn' ? t('No Bangla voice is available.', 'বাংলা ভয়েস পাওয়া যায়নি।') : t('No English voice is available.', 'ইংরেজি ভয়েস পাওয়া যায়নি।'));
    webTts.speak(lang === 'bn' ? 'নমস্কার, আপনার গল্প শোনাতে আমি প্রস্তুত।' : 'Hello, I am ready to read your story.', {
      lang: lang === 'bn' ? 'bn-BD' : 'en-US',
      voiceId: voice?.id,
      rate: value.rate,
      pitch: value.pitch,
      onEnd: () => {},
      onError: () => toast(t('The voice could not play.', 'ভয়েস চালানো যায়নি।')),
    });
  };

  return (
    <div>
      {(['bn', 'en'] as const).map((lang) => {
        const list = usable.filter((v) => v.lang.toLowerCase().startsWith(lang));
        const key = lang === 'bn' ? 'voiceBn' : 'voiceEn';
        return (
          <div key={lang} className="py-2">
            <div className="mb-1 text-sm">{lang === 'bn' ? t('Bangla voice', 'বাংলা ভয়েস') : t('English voice', 'ইংরেজি ভয়েস')}</div>
            <div className="flex gap-2">
              <select className="field flex-1" value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value })} aria-label={`${lang} voice`}>
                <option value="">{list.length ? t('Automatic', 'স্বয়ংক্রিয়') : t('Not installed', 'ইনস্টল নেই')}</option>
                {list.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.lang}){v.local ? '' : ` · ${t('online', 'অনলাইন')}`}
                  </option>
                ))}
              </select>
              <Button onClick={() => test(lang)}>{t('Test', 'পরীক্ষা')}</Button>
            </div>
            {lang === 'bn' && !list.length && (
              <p className="mt-2 text-xs leading-relaxed text-muted">
                {t('No Bangla voice was found. Install Bangla speech data in your device’s text-to-speech settings, then restart the browser. Chrome on Android and Microsoft Edge commonly provide one.', 'বাংলা ভয়েস পাওয়া যায়নি। ডিভাইসের টেক্সট-টু-স্পিচ সেটিংস থেকে বাংলা ভয়েস ডেটা ইনস্টল করে ব্রাউজার আবার চালু করুন।')}
              </p>
            )}
          </div>
        );
      })}
      <Range label={t('Speed', 'গতি')} value={value.rate} min={0.5} max={2} step={0.25} suffix="×" onChange={(rate) => onChange({ ...value, rate })} />
      <Range label={t('Pitch', 'স্বরের তীক্ষ্ণতা')} value={value.pitch} min={0.5} max={1.5} step={0.1} onChange={(pitch) => onChange({ ...value, pitch })} />
      {isPrivate && (
        <Row label={t('Allow online voices', 'অনলাইন ভয়েস অনুমতি')} hint={t('Online voices may send the text being read to a company server. Off keeps it on this device.', 'অনলাইন ভয়েস পড়া লেখাটি কোম্পানির সার্ভারে পাঠাতে পারে। বন্ধ রাখলে লেখা ডিভাইসেই থাকে।')}>
          <Toggle label="online voices" on={value.allowOnlineVoices} onChange={(allowOnlineVoices) => onChange({ ...value, allowOnlineVoices })} />
        </Row>
      )}
    </div>
  );
}

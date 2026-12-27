import { useApp } from '../../app/context';
import { Range, Row, Segmented } from '../../components/common/ui';
import type { ReaderPrefs } from '../../models';
import { cn } from '../../utils/cn';

export const fontStacks: Record<ReaderPrefs['fontFamily'], string> = {
  serif: 'var(--font-display)',
  sans: 'var(--font-sans)',
  system: 'system-ui, "SN Sans Bengali", sans-serif',
};

const themes: [ReaderPrefs['theme'], string][] = [
  ['midnight', 'Midnight'],
  ['graphite', 'Graphite'],
  ['warm', 'Warm Paper'],
  ['white', 'Pure White'],
  ['sepia', 'Sepia'],
];

export function ReaderSettings({ value, onChange }: { value: ReaderPrefs; onChange(v: ReaderPrefs): void }) {
  const { t } = useApp();
  const set = (patch: Partial<ReaderPrefs>) => onChange({ ...value, ...patch });
  return (
    <div>
      <div className="grid grid-cols-5 gap-2 py-2">
        {themes.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={value.theme === id} onClick={() => set({ theme: id })} className="text-center text-[11px] text-muted">
            <span className={cn(`theme-${id} reader-surface mx-auto grid size-11 place-items-center rounded-full border font-display text-base`, value.theme === id ? 'border-gold ring-2 ring-gold' : 'border-line')}>অ</span>
            <span className="mt-1 block">{name}</span>
          </button>
        ))}
      </div>
      <Row label={t('Layout', 'বিন্যাস')}>
        <Segmented value={value.mode} onChange={(mode) => set({ mode })} options={[['scroll', t('Scroll', 'স্ক্রল')], ['paged', t('Pages', 'পৃষ্ঠা')]]} />
      </Row>
      <Row label={t('Font', 'ফন্ট')}>
        <Segmented value={value.fontFamily} onChange={(fontFamily) => set({ fontFamily })} options={[['serif', 'Serif'], ['sans', 'Sans'], ['system', 'System']]} />
      </Row>
      <Row label={t('Alignment', 'সারিবদ্ধতা')}>
        <Segmented value={value.align} onChange={(align) => set({ align })} options={[['left', t('Start', 'বাম')], ['justify', t('Justify', 'সমান')]]} />
      </Row>
      <Range label={t('Font size', 'অক্ষরের আকার')} value={value.fontSize} min={14} max={34} step={1} suffix=" px" onChange={(fontSize) => set({ fontSize })} />
      <Range label={t('Line height', 'লাইনের উচ্চতা')} value={value.lineHeight} min={1.5} max={2.6} step={0.1} onChange={(lineHeight) => set({ lineHeight })} />
      <Range label={t('Paragraph spacing', 'অনুচ্ছেদের ফাঁক')} value={value.paragraphSpacing} min={0.4} max={2.4} step={0.1} suffix=" em" onChange={(paragraphSpacing) => set({ paragraphSpacing })} />
      <Range label={t('Reading width', 'পাতার প্রস্থ')} value={value.width} min={480} max={960} step={20} suffix=" px" onChange={(width) => set({ width })} />
    </div>
  );
}

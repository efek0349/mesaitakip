import React from 'react';
import { estimateGrossFromNet } from '../utils/overtimeTaxUtils';

interface Props {
  formData: any;
  onChange: (field: any, value: any) => void;
  win95?: boolean;
}

/** Ayarlar > Maaş: fazla mesai vergi kesintisi anahtarı, oranlar ve dilimler (iki tema ortak). */
export const OvertimeTaxSettings: React.FC<Props> = ({ formData, onChange, win95 }) => {
  const official: boolean = formData.useOfficialRates ?? true;
  const box = win95
    ? { border: '2px groove #fff', padding: 6, fontSize: '0.5625rem' }
    : undefined;
  const boxClass = win95 ? '' : 'rounded-2xl border border-gray-100 dark:border-gray-800 p-3 text-[0.625rem] text-gray-700 dark:text-gray-200';
  const inputClass = win95
    ? 'w-full bg-white text-black border border-gray-600 px-1 py-0.5 disabled:opacity-50'
    : 'w-full p-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg font-bold disabled:opacity-50';

  const field = (name: string, label: string, disabled = false, placeholder?: string) => (
    <label key={name} className="block">
      <span className="opacity-70">{label}</span>
      <input type="text" inputMode="decimal" className={inputClass} disabled={disabled}
        placeholder={placeholder} value={formData[name] ?? ''} onChange={(e) => onChange(name, e.target.value)} />
    </label>
  );
  const estimate = estimateGrossFromNet(Number(formData.monthlyGrossSalary), formData);

  return (
    <div className={boxClass} style={box}>
      <label className="flex items-center justify-between gap-2 font-bold cursor-pointer">
        Fazla mesailerden vergi kesintisi
        <input type="checkbox" className="w-4 h-4" checked={!!formData.deductOvertimeTax}
          onChange={(e) => onChange('deductOvertimeTax', e.target.checked)} />
      </label>

      {formData.deductOvertimeTax && (
        <div className="mt-2 space-y-2">
          <label className="block">
            <span className="opacity-70">Hesap yöntemi</span>
            <select className={inputClass} value={(formData.overtimeTaxFromNet ?? true) ? 'net' : 'gross'}
              onChange={(e) => onChange('overtimeTaxFromNet', e.target.value === 'net')}>
              <option value="net">Net mesai sabit, brüt karşılığını göster</option>
              <option value="gross">Brüt Maaş üzerinden kesinti yap</option>
            </select>
          </label>
          {field('overtimeGrossSalary', 'Brüt maaş (boşsa netten tahmin edilir)', false,
            estimate ? estimate.toLocaleString('tr-TR', { maximumFractionDigits: 0 }) : '')}
          <div className="grid grid-cols-3 gap-2">
            {field('sgkEmployeeRate', 'SGK %')}
            {field('unemploymentRate', 'İşsizlik %')}
            {field('stampTaxRate', 'Damga %')}
          </div>
          <details>
            <summary className="cursor-pointer font-bold">Gelir vergisi dilimleri</summary>
            <div className="mt-2 space-y-2">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={official} onChange={(e) => onChange('useOfficialRates', e.target.checked)} />
                Otomatik güncelle (elle değiştirmek için kapatın)
              </label>
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="grid grid-cols-2 gap-2">
                  {field(`taxBracket${n}Limit`, `${n}. dilim üst sınırı ₺`, official)}
                  {field(`taxBracket${n}Rate`, `${n}. dilim %`, official)}
                </div>
              ))}
              {field('taxBracket5Rate', '5. dilim % (sınırsız)', official)}
            </div>
          </details>
        </div>
      )}
    </div>
  );
};

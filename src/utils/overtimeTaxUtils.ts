import { SalarySettings } from '../types/overtime';
import {
  calculateCumulativeTax, calculateGrossToNet, getDeductionRates,
  getIncomeTaxBrackets, getMinimumWageGross,
} from './incomeTaxUtils';

/** Net maaştan brüt tahmini (Ocak ayı, kümülatif matrah 0 kabulüyle). */
export const estimateGrossFromNet = (net: number, s: Partial<SalarySettings>): number => {
  if (!(net > 0)) return 0;
  const options = { brackets: getIncomeTaxBrackets(s), minimumWageGross: getMinimumWageGross(s), rates: getDeductionRates(s) };
  let low = net, high = net * 3;
  for (let i = 0; i < 50; i++) {
    const mid = (low + high) / 2;
    if (calculateGrossToNet(mid, 0, options).netSalary < net) low = mid; else high = mid;
  }
  return Math.round(high * 100) / 100;
};

/**
 * Net maaş üzerinden hesaplanmış mesai tutarını, kesintiler açıksa ele geçen tutara çevirir:
 * önce brüte ölçeklenir, sonra SGK + işsizlik, gelir vergisi ve damga vergisi düşülür.
 * Kümülatif matrah yaklaşıktır: yalnızca maaş (bu ay dahil) sayılır, önceki ayların mesaisi sayılmaz.
 * Asgari ücret istisnasını maaşın kullandığı kabul edilir.
 */
export const getOvertimeDeductions = (
  overtimeNetBased: number, monthNetSalary: number, month: number, s: SalarySettings
) => {
  if (!s.deductOvertimeTax || !(overtimeNetBased > 0) || !(monthNetSalary > 0)) return null;

  const manual = Number(s.overtimeGrossSalary);
  const currentNet = Number(s.monthlyGrossSalary); // alan adı eski; değer NET maaştır
  const gross = manual > 0 && currentNet > 0
    ? manual * (monthNetSalary / currentNet)
    : estimateGrossFromNet(monthNetSalary, s);
  const r = getDeductionRates(s);
  const ceiling = getMinimumWageGross(s) * 9; // SGK prime esas kazanç tavanı
  const salaryTaxBase = gross - Math.min(gross, ceiling) * (r.sgk + r.unemployment);
  const prior = salaryTaxBase * (month + 1);
  const brackets = getIncomeTaxBrackets(s);

  const calculate = (overtimeGross: number) => {
    const premium = (Math.min(gross + overtimeGross, ceiling) - Math.min(gross, ceiling)) * (r.sgk + r.unemployment);
    const incomeTax = calculateCumulativeTax(prior + overtimeGross - premium, brackets) - calculateCumulativeTax(prior, brackets);
    const stampTax = overtimeGross * r.stamp;
    const total = premium + incomeTax + stampTax;
    const share = r.sgk + r.unemployment > 0 ? r.sgk / (r.sgk + r.unemployment) : 0;
    return {
      gross: overtimeGross, sgk: premium * share, unemployment: premium * (1 - share),
      incomeTax, stampTax, total, net: Math.max(0, overtimeGross - total),
    };
  };

  // Net sabit (varsayılan): ele geçen tutar değişmez, bordrodaki brüt karşılığı bulunur.
  if (s.overtimeTaxFromNet ?? true) {
    let low = overtimeNetBased, high = overtimeNetBased * 4;
    for (let i = 0; i < 50; i++) {
      const mid = (low + high) / 2;
      if (calculate(mid).net < overtimeNetBased) low = mid; else high = mid;
    }
    return { ...calculate(high), net: overtimeNetBased };
  }

  // Brütten kesinti: mesai brüt maaştan hesaplanır, kesintiler ele geçeni azaltır.
  return calculate(overtimeNetBased * (gross / monthNetSalary));
};

/** Mesaiden ele geçen tutar; kesinti kapalıysa tutar değişmez. */
export const applyOvertimeDeductions = (
  overtimeNetBased: number, monthNetSalary: number, month: number, s: SalarySettings
): number => getOvertimeDeductions(overtimeNetBased, monthNetSalary, month, s)?.net ?? overtimeNetBased;

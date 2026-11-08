/** Maaş haczi bilgi penceresinin metni (Tailwind ve Win95 temaları ortak kullanır). */
export interface AttachmentHelpSection {
  title: string;
  body: string;
}

export const ATTACHMENT_HELP_TITLE = 'Maaş Haczi Nasıl Çalışır?';

export const ATTACHMENT_HELP_INTRO =
  'Maaş haczi AY BAZLI tutulur. Ayarlar\'ı hangi ayda açıp kaydediyorsan değişiklik o aydan itibaren geçerli olur; daha eski aylar o güne kadarki değerleriyle hesaplanmaya devam eder.';

export const ATTACHMENT_HELP_SECTIONS: AttachmentHelpSection[] = [
  {
    title: 'Haczi bir aydan itibaren kaldırmak',
    body: 'Takvimde haczin bittiği aya git → Ayarlar → Maaş Haczi\'ni kapat → Kaydet. O ay ve sonrası hacizsiz hesaplanır, önceki aylar hacizli kalır.',
  },
  {
    title: 'Sadece tek bir ayda kaldırmak',
    body: 'O aya git, haczi kapatıp kaydet. Sonra bir sonraki aya geç, haczi tekrar aç, oranı yaz ve kaydet. Böylece yalnızca o ay hacizsiz olur.',
  },
  {
    title: 'Haczi ileri aylara uygulamak',
    body: 'Haczin başladığı aya git → Maaş Haczi\'ni aç → oranı yaz → Kaydet. Sonraki aylar da bu oranı kullanır; ta ki başka bir ayda yeniden değiştirene kadar.',
  },
  {
    title: 'Geçmiş bir ayın haczini değiştirmek / silmek',
    body: 'O aya git, haczi kapat (veya oranı değiştir) ve kaydet. Değişiklik o aydan, ilerideki bir sonraki değişiklik kaydına kadar geçerli olur. Haciz sonraki aylarda sürecekse o aya gidip tekrar açman gerekir.',
  },
  {
    title: 'Hangi ayı düzenlediğimi nasıl anlarım?',
    body: 'Ayarlar ekranı, takvimde seçili olan ayın haciz durumunu gösterir. Aylık özetteki "HACİZ" satırı da her ayı kendi değeriyle hesaplar.',
  },
  {
    title: 'Hesap nasıl yapılır?',
    body: 'Haciz, maaş + mesai + (varsa) yol/yemek toplamından TES kesintisi düşüldükten sonra oranla hesaplanır. Avans, haciz hesaplandıktan sonra ele geçen tutardan düşülür.',
  },
];

/** Ayarlar ekranındaki bilgi (i) pencerelerinin metinleri (Tailwind ve Win95 temaları ortak kullanır). */
export interface HelpSection {
  title: string;
  body: string;
}

export interface HelpContent {
  title: string;
  intro?: string;
  sections: HelpSection[];
}

const ATTACHMENT_HELP_TITLE = 'Maaş Haczi Nasıl Çalışır?';

const ATTACHMENT_HELP_INTRO =
  'Maaş haczi AY BAZLI tutulur. Ayarlar\'ı hangi ayda açıp kaydediyorsan değişiklik o aydan itibaren geçerli olur; daha eski aylar o güne kadarki değerleriyle hesaplanmaya devam eder.';

const ATTACHMENT_HELP_SECTIONS: HelpSection[] = [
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

export const ATTACHMENT_HELP: HelpContent = {
  title: ATTACHMENT_HELP_TITLE,
  intro: ATTACHMENT_HELP_INTRO,
  sections: ATTACHMENT_HELP_SECTIONS,
};

export const ADVANCE_HELP: HelpContent = {
  title: 'Avans Nasıl Çalışır?',
  sections: [
    {
      title: 'Ana ekranda nasıl görünür?',
      body: 'Avanslar ana ekrandaki Net Kazanç kartında "Avans" olarak düşülür. Haciz hesaplandıktan sonra ele geçen tutardan kesilir.',
    },
    {
      title: 'Taksitli avans',
      body: 'Taksit sayısını 2–48 arası yazabilirsin. Boş bırakırsan avans taksitsiz, tek seferde o ayın maaşından kesilir. Taksitli avansta tutar her ay eşit parçalara bölünerek maaştan kesilir.',
    },
    {
      title: 'Avansı silmek',
      body: 'Taksitli bir avansı silersen tüm taksitleri birlikte kaldırılır.',
    },
    {
      title: 'Başka nereden eklenir?',
      body: 'Avansı mesai ekleme ekranından da ekleyebilirsin.',
    },
    {
      title: 'Kaydetmeyi unutma',
      body: 'Buradaki değişiklikler Kaydet düğmesine bastığında kalıcı olur.',
    },
  ],
};

export const getWorkEndReminderHelp = (isWeb: boolean): HelpContent => ({
  title: 'Mesai Bitiş Hatırlatıcısı',
  sections: [
    {
      title: 'Bitiş saati nasıl hesaplanır?',
      body: 'Vardiya bitiş saati, Genel sekmesindeki vardiya başlangıç saatlerine ve Maaş sekmesindeki günlük çalışma saatine göre otomatik hesaplanır.',
    },
    {
      title: 'Tatil ve izin günleri',
      body: 'Resmi/dini tatiller ve "izin" olarak işaretlediğin günler her zaman otomatik atlanır, o günler hatırlatma gelmez.',
    },
    {
      title: 'Kaç dakika önce?',
      body: 'Vardiyanın bitişinden kaç dakika önce bildirim gelsin (1–60 dakika arası).',
    },
    ...(isWeb
      ? [
          {
            title: 'Bildirim izni',
            body: 'Bildirim izni henüz verilmemişse (örn. bu ayar başka bir cihazdan geldiyse) bildirim gelmez. Kutucuğu kapatıp tekrar işaretleyerek izin iste.',
          },
          {
            title: 'Tarayıcıda kullanırken',
            body: 'Hatırlatmanın çalışması için sekme veya uygulamanın açık kalması gerekir; tamamen kapatılırsa bildirim gelmez.',
          },
        ]
      : []),
  ],
});

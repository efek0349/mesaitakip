// Win95 (React95) global stilleri — BİLEREK ayrı bir modülde.
//
// main.tsx'te DEĞİL, yalnızca Win95 arayüzünü çizen lazy chunk'lar (Win95App /
// Win95Splash) tarafından import edilir. Böylece varsayılan görünüm (Windows 11
// veya Klasik) kullanan kişiler bu CSS'i hiç indirmez; ana CSS paketi küçülür.
//
// Katman/öncelik notu: bu dosyalar `@layer react95*` içinde tanımlanır (derlenmiş
// çıktının başında `@layer react95;` görünür). Bizim win95-overrides.css kuralları
// KATMANSIZ (unlayered) olduğu için, yükleme sırası ne olursa olsun bu katmanlı
// kuralları her zaman yener — sıralama bağımlılığı yoktur.
import '@react95/core/GlobalStyle';
import '@react95/core/themes/win95.css';

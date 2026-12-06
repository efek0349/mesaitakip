import { useState, useEffect, useCallback } from 'react';
import { Holiday } from '../types/overtime';
import { storage } from '../utils/storageUtils';
import { sanitizeHolidayList } from '../utils/feedValidation';
import { FALLBACK_RELIGIOUS_HOLIDAYS } from '../utils/holidayUtils';
import { EventEmitter } from '../utils/EventEmitter';

const DINI_URL = 'https://mesaitakip.github.io/dini.json';
const CACHE_KEY = 'dini_holidays_cache';
const CACHE_TIME_KEY = 'dini_holidays_cache_time';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün — bayramlar sık değişmez

interface DiniJsonData {
  version: number;
  updated: string;
  holidays: Holiday[];
}

interface UseDiniHolidaysReturn {
  holidays: Holiday[];
  loading: boolean;
  error: string | null;
  lastUpdated: Date | null;
  refresh: () => void;
}

// Global state for sharing across hook instances
let sharedHolidays: Holiday[] = FALLBACK_RELIGIOUS_HOLIDAYS;
let sharedLoading = false;
let sharedError: string | null = null;
let sharedLastUpdated: Date | null = null;
let isInitialized = false;
let fetchPromise: Promise<void> | null = null;

const diniEmitter = new EventEmitter();


const fetchDiniData = async (forceRefresh = false) => {
  if (fetchPromise && !forceRefresh) return fetchPromise;
  
  fetchPromise = (async () => {
    sharedLoading = true;
    sharedError = null;
    diniEmitter.emit();

    // Cache kontrolü
    if (!forceRefresh) {
      try {
        const cached = await storage.get(CACHE_KEY);
        const cachedTime = await storage.get(CACHE_TIME_KEY);
        if (cached && cachedTime) {
          const age = Date.now() - parseInt(cachedTime);
          if (age < CACHE_TTL_MS) {
            const parsed: DiniJsonData = JSON.parse(cached);
            const valid = sanitizeHolidayList(parsed.holidays);
            if (valid.length > 0) {
              sharedHolidays = valid;
              sharedLastUpdated = new Date(parseInt(cachedTime));
              sharedLoading = false;
              diniEmitter.emit();
              return;
            }
          }
        }
      } catch {
        // Cache okunamazsa devam et, fetch yap
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const res = await fetch(`${DINI_URL}?t=${Date.now()}`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data: DiniJsonData = await res.json();

      if (!Array.isArray(data.holidays)) {
        throw new Error('Geçersiz veri formatı');
      }

      const valid = sanitizeHolidayList(data.holidays);
      if (valid.length === 0) throw new Error('Geçerli tatil verisi bulunamadı');

      await storage.set(CACHE_KEY, JSON.stringify({ ...data, holidays: valid }));
      await storage.set(CACHE_TIME_KEY, String(Date.now()));

      sharedHolidays = valid;
      sharedLastUpdated = new Date();
    } catch (err) {
      clearTimeout(timeout);

      try {
        const cached = await storage.get(CACHE_KEY);
        if (cached) {
          const parsed: DiniJsonData = JSON.parse(cached);
          const valid = sanitizeHolidayList(parsed.holidays);
          if (valid.length > 0) {
            sharedHolidays = valid;
            const cachedTime = await storage.get(CACHE_TIME_KEY);
            if (cachedTime) sharedLastUpdated = new Date(parseInt(cachedTime));
            sharedLoading = false;
            diniEmitter.emit();
            return;
          }
        }
      } catch {
        // Fallback
      }

      sharedError = 'Dini bayram verileri güncellenemedi. Yerleşik veriler kullanılıyor.';
    } finally {
      sharedLoading = false;
      fetchPromise = null;
      isInitialized = true;
      diniEmitter.emit();
    }
  })();

  return fetchPromise;
};

export const useDiniHolidays = (): UseDiniHolidaysReturn => {
  const [state, setState] = useState({
    holidays: sharedHolidays,
    loading: sharedLoading,
    error: sharedError,
    lastUpdated: sharedLastUpdated
  });

  useEffect(() => {
    const unsubscribe = diniEmitter.subscribe(() => {
      setState({
        holidays: sharedHolidays,
        loading: sharedLoading,
        error: sharedError,
        lastUpdated: sharedLastUpdated
      });
    });

    if (!isInitialized && !sharedLoading) {
      fetchDiniData();
    }

    return unsubscribe;
  }, []);

  const refresh = useCallback(() => {
    fetchDiniData(true);
  }, []);

  return {
    ...state,
    refresh
  };
};

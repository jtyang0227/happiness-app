import React, { createContext, useContext, useState, useCallback } from 'react';
import { TRANSLATIONS, SUPPORTED_LANGS } from '../i18n';

// 언어 선택(EN 등)은 2026-12-04 사용자 결정으로 숨겼다 — 한국어로 고정. 번역 파일과 changeLang은 다시 켤 때를 위해 남긴다.
function detectLang() {
  return 'ko';
}

export const LanguageContext = createContext(null);

export function LanguageProvider({ children }: { children?: React.ReactNode }) {
  const [lang, setLang] = useState(detectLang);

  const changeLang = useCallback((code) => {
    if (!SUPPORTED_LANGS.includes(code)) return;
    setLang(code);
    localStorage.setItem('app_lang', code);
    document.documentElement.setAttribute('lang', code);
  }, []);

  const t = useCallback((key, vars) => {
    let text = TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.ko[key] ?? key;
    if (vars) {
      Object.entries(vars).forEach(([k, v]) => {
        text = text.replace(`{${k}}`, String(v));
      });
    }
    return text;
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, changeLang, t, SUPPORTED_LANGS }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLang() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLang must be used inside LanguageProvider');
  return ctx;
}

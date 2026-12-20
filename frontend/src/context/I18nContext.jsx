import { createContext, useContext, useEffect, useState } from 'react';

// Navigation is translated. To localise more of the UI, add keys here and wrap the text in t().
// English strings double as keys, so a missing translation falls back to English.
const dictionaries = {
  en: {},
  gu: {
    'Complaints': 'ફરિયાદો', 'Map': 'નકશો', 'Notifications': 'સૂચનાઓ', 'Saved drafts': 'સાચવેલા ડ્રાફ્ટ',
    'My assignments': 'મારાં કામો', 'Complaint queue': 'ફરિયાદ કતાર', 'Flagged content': 'રિપોર્ટ થયેલી સામગ્રી',
    'Analytics': 'વિશ્લેષણ', 'Public dashboard': 'જાહેર ડેશબોર્ડ', 'My account': 'મારું ખાતું',
    'Users and roles': 'વપરાશકર્તાઓ અને ભૂમિકાઓ', 'System configuration': 'સિસ્ટમ સેટિંગ્સ', 'Audit log': 'ઓડિટ લોગ',
    'Log out': 'લૉગ આઉટ', 'Menu': 'મેનુ',
  },
  hi: {
    'Complaints': 'शिकायतें', 'Map': 'नक्शा', 'Notifications': 'सूचनाएँ', 'Saved drafts': 'सहेजे गए ड्राफ़्ट',
    'My assignments': 'मेरे काम', 'Complaint queue': 'शिकायत कतार', 'Flagged content': 'रिपोर्ट की गई सामग्री',
    'Analytics': 'विश्लेषण', 'Public dashboard': 'सार्वजनिक डैशबोर्ड', 'My account': 'मेरा खाता',
    'Users and roles': 'उपयोगकर्ता और भूमिकाएँ', 'System configuration': 'सिस्टम सेटिंग्स', 'Audit log': 'ऑडिट लॉग',
    'Log out': 'लॉग आउट', 'Menu': 'मेन्यू',
  },
};
export const LANGUAGES = { en: 'English', gu: 'ગુજરાતી', hi: 'हिन्दी' };

const I18nContext = createContext({ lang: 'en', setLang: () => {}, t: (s) => s });
export const useI18n = () => useContext(I18nContext);

export function I18nProvider({ children }) {
  const [lang, setLang] = useState(() => {
    try {
      const saved = localStorage.getItem('civicloop-lang');
      return saved in LANGUAGES ? saved : 'en';
    } catch { return 'en'; }
  });
  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem('civicloop-lang', lang); } catch { /* ignore */ }
  }, [lang]);
  const t = (s) => dictionaries[lang][s] ?? s;
  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
}

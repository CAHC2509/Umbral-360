import type { Locale } from '@umbral/schema';
import { useTranslation } from 'react-i18next';

export function useLocale(): { locale: Locale; setLocale: (locale: Locale) => void } {
  const { i18n } = useTranslation();
  return {
    locale: i18n.language === 'en' ? 'en' : 'es',
    setLocale: (locale) => {
      void i18n.changeLanguage(locale);
    },
  };
}

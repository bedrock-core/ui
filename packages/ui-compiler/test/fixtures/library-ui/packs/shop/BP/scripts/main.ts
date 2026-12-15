import { i18n } from 'field-menu/texts';

export const title = i18n.raw($ => $.menu.title);
export const titleFor = (locale: string) => i18n.forLocale(locale).t($ => $.menu.title);

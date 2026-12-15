import { createI18n } from '@bedrock-core/i18n';
import en_US from './en_US.ts';
import es_ES from './es_ES.ts';

export const i18n = createI18n({ en_US, es_ES }, { namespace: 'field', asDefault: false });

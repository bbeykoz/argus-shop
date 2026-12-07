import { join } from 'node:path';
import { LOCALES } from '@argus/types';
import { NAMESPACES } from '../messages.js';
import { checkTranslations, formatIssues } from './check.js';

const dir = process.argv[2] ?? join(import.meta.dirname, '..', '..', 'locales');
const issues = checkTranslations({ dir, locales: LOCALES, namespaces: NAMESPACES });

if (issues.length > 0) {
  console.error(`i18n:check başarısız — ${issues.length} sorun:\n${formatIssues(issues)}`);
  process.exit(1);
}
console.log(`i18n:check geçti — ${LOCALES.join(', ')} × ${NAMESPACES.join(', ')}`);

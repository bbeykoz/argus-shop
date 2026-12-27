import type { QuestionPage } from '../lib/questions';
import { api } from './api';

/** İlanın soruları (giydirme e3); okunamazsa null. Yeni soru hemen görünsün diye önbelleksiz. */
export async function loadQuestions(
  listingId: string,
  cursor: string | undefined,
): Promise<QuestionPage | null> {
  const query = cursor ? `?${new URLSearchParams({ cursor }).toString()}` : '';
  const result = await api<QuestionPage>(`/v1/listings/${listingId}/questions${query}`, {
    auth: false,
  });
  return result.ok && result.data.enabled ? result.data : null;
}

import type { Market } from '@argus/types';
import type { QuestionQueue } from '../lib/questions';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Şikâyet edilen sorular (MODERATOR, giydirme e3). */
export function loadQuestionQueue(market: Market, page: number): Promise<ApiResult<QuestionQueue>> {
  return api<QuestionQueue>(adminPath(market, `/questions?page=${page}`));
}

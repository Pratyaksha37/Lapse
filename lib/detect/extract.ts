import type { ExtractedTerms } from '@/lib/types';
import type { Adapter } from './adapters';

/** Field extraction. */
export function extractTerms(
  _doc: Document,
  _text: string,
  _adapter: Adapter | undefined,
  _now: Date,
): ExtractedTerms {
  return {};
}

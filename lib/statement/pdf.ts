// Reads text from a statement PDF with pdf.js, entirely on the device.
// The PDF and its password never leave this page and are not stored.
import type { TextItem } from './types';

export class PdfPasswordError extends Error {
  constructor(public readonly incorrect: boolean) {
    super(incorrect ? 'Incorrect password' : 'Password required');
    this.name = 'PdfPasswordError';
  }
}

/** The subset of pdf.js this module needs, so browser and Node builds both fit. */
export interface PdfJs {
  getDocument(src: Record<string, unknown>): { promise: Promise<PdfDoc>; destroy(): Promise<void> };
}
interface PdfDoc {
  numPages: number;
  getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }>;
}

const MAX_PAGES = 60;

export async function extractItems(pdfjs: PdfJs, data: ArrayBuffer | Uint8Array, password?: string): Promise<(TextItem & { page: number })[]> {
  let doc: PdfDoc;
  const task = pdfjs.getDocument({
    data: data instanceof Uint8Array ? data : new Uint8Array(data),
    password,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  });
  try {
    doc = await task.promise;
  } catch (e) {
    void task.destroy();
    const err = e as { name?: string; code?: number };
    if (err?.name === 'PasswordException') throw new PdfPasswordError(err.code === 2);
    throw e;
  }
  const items: (TextItem & { page: number })[] = [];
  try {
    for (let p = 1; p <= Math.min(doc.numPages, MAX_PAGES); p++) {
      const content = await (await doc.getPage(p)).getTextContent();
      for (const raw of content.items) {
        const it = raw as { str?: string; transform?: number[]; width?: number };
        if (!it.str || !it.transform) continue;
        items.push({ str: it.str, x: it.transform[4]!, y: it.transform[5]!, width: it.width ?? 0, page: p });
      }
    }
  } finally {
    await task.destroy();
  }
  return items;
}

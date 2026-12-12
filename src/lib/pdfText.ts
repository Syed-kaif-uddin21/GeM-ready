/*
 * Text layer of a PDF, one string per page, with line breaks where the text moves to a new line.
 * Runs in the browser with pdfjs-dist; tests pass in the Node build of pdfjs instead.
 */

import "./mapUpsert.ts";

// Minimal shape of the pdfjs objects used here (keeps this file free of runtime imports).
interface TextItemLike {
  str?: string;
  transform?: number[];
  hasEOL?: boolean;
}
interface PageLike {
  getTextContent(): Promise<{ items: TextItemLike[] }>;
}
export interface PdfDocLike {
  numPages: number;
  getPage(n: number): Promise<PageLike>;
}

export async function pageTexts(
  doc: PdfDocLike,
  onProgress?: (done: number, total: number) => void
): Promise<string[]> {
  const out: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    let text = "";
    let lastY: number | null = null;
    for (const item of content.items) {
      if (typeof item.str !== "string") continue;
      const y = item.transform ? item.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && !text.endsWith("\n")) {
        text += "\n";
      } else if (text && !text.endsWith("\n") && !text.endsWith(" ") && item.str && !item.str.startsWith(" ")) {
        text += " ";
      }
      text += item.str;
      if (item.hasEOL) text += "\n";
      if (y !== null) lastY = y;
    }
    out.push(text);
    onProgress?.(n, doc.numPages);
  }
  return out;
}

/** Browser only: loads pdfjs on demand and returns the page texts of the given PDF bytes. */
export async function readPdfPages(
  bytes: Uint8Array,
  onProgress?: (done: number, total: number) => void
): Promise<string[]> {
  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.compat.mjs";
  const task = pdfjsLib.getDocument({ data: bytes.slice() });
  try {
    const doc = await task.promise;
    return await pageTexts(doc as unknown as PdfDocLike, onProgress);
  } finally {
    void task.destroy();
  }
}

export function looksLikePdf(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
}

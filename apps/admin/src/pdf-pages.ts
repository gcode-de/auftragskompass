import { getDocument, PDFWorker, PdfWorkerThread } from './pdf-library.js';

// The memory for drawn pages is small on a phone.
export const maxPages = 30;
const pixelWidth = 1400;

/** Draws the pages one below the other; returns how many the file has. */
export async function drawPdf(
  data: Uint8Array,
  target: HTMLElement,
  signal: AbortSignal,
): Promise<number> {
  const port = new PdfWorkerThread(),
    worker = PDFWorker.create({ port }),
    task = getDocument({ data, worker, disableFontFace: true });
  try {
    const pdf = await task.promise;
    for (
      let number = 1;
      number <= Math.min(pdf.numPages, maxPages) && !signal.aborted;
      number++
    ) {
      const page = await pdf.getPage(number),
        viewport = page.getViewport({
          scale: pixelWidth / page.getViewport({ scale: 1 }).width,
        }),
        canvas = document.createElement('canvas'),
        text = document.createElement('p'),
        content = await page.getTextContent();
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `Seite ${number} von ${pdf.numPages}`);
      // The picture carries no words, so a screen reader gets them beside it.
      text.className = 'sr-only';
      text.textContent = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ');
      await page.render({ canvas, viewport }).promise;
      if (!signal.aborted) target.append(canvas, text);
    }
    return pdf.numPages;
  } finally {
    await task.destroy();
    worker.destroy();
    port.terminate();
  }
}

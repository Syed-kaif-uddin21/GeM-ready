/*
 * Client-side OCR extraction for uploaded certificate/license photos (PNG, JPG, WEBP)
 * and scanned PDFs without embedded text, powered by tesseract.js.
 */

export async function recognizeImageText(
  imageInput: Blob | File | Uint8Array,
  onProgress?: (pct: number) => void
): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const blob =
    imageInput instanceof Blob
      ? imageInput
      : new Blob([new Uint8Array(imageInput)], { type: "image/png" });

  const worker = await createWorker("eng", undefined, {
    logger: (m) => {
      if (m.status === "recognizing text" && typeof m.progress === "number") {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const {
      data: { text },
    } = await worker.recognize(blob);
    return (text ?? "").trim();
  } finally {
    await worker.terminate();
  }
}

/*
 * Local preview only: attach the repo's made-up sample PDFs (public/samples/vault, each marked
 * "sample for demo") to the made-up demo Vault records, saved in this browser, so a packet built
 * in the preview has real pages instead of placeholders.
 */
import type { VaultDocument } from "./types";
import { newFileId, putFile } from "./storage";

const SAMPLE_DIR = "/samples/vault/";

/** Returns the records with a sample file attached to each one that has none and has a sample. */
export async function withDemoFiles(docs: VaultDocument[]): Promise<VaultDocument[]> {
  const out: VaultDocument[] = [];
  for (const doc of docs) {
    if (doc.file_id || !doc.file_name) {
      out.push(doc);
      continue;
    }
    try {
      const res = await fetch(SAMPLE_DIR + encodeURIComponent(doc.file_name), { cache: "force-cache" });
      if (!res.ok) throw new Error("no sample");
      const bytes = new Uint8Array(await res.arrayBuffer());
      const fileId = newFileId(doc.doc_type);
      await putFile(fileId, { name: doc.file_name, mime: "application/pdf", bytes });
      out.push({ ...doc, file_id: fileId, mime: "application/pdf", file_size_kb: Math.max(1, Math.round(bytes.length / 1024)) });
    } catch {
      out.push(doc);
    }
  }
  return out;
}

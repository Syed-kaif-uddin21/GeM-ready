/*
 * Browser storage: records in localStorage, uploaded files in IndexedDB.
 * When the app's database is on (see lib/sync.ts), records are also saved there; files stay here.
 */
import type { CompanyProfile, TenderSpec, VaultDocument } from "./types";
import type { PaymentOrder } from "./paymentGuard";

const STATE_KEY = "gem-ready:state:v1";
const DB_NAME = "gem-ready-files";
const STORE = "files";

export interface SavedState {
  company: CompanyProfile;
  vaultDocs: VaultDocument[];
  uploadedTenders: TenderSpec[];
  generatedTenderIds: Record<string, boolean>;
  unlockedTenderIds?: Record<string, boolean>;
  proUnlocked?: boolean;
  selectedTenderId?: string;
  /** Orders saved by the payment screen (removed 8 Dec 2026), kept unchanged so none are lost. */
  orders?: PaymentOrder[];
  /** ISO time of the last change, so the newer of browser and database wins on load. */
  savedAt?: string;
}

export function loadState(): SavedState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STATE_KEY);
    return raw ? (JSON.parse(raw) as SavedState) : null;
  } catch {
    return null;
  }
}

export function saveState(state: SavedState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or blocked (private mode): the app keeps working for this session.
  }
}

export function clearState(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STATE_KEY);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = run(t.objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export interface StoredFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

export function newFileId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function putFile(id: string, file: StoredFile): Promise<void> {
  await tx("readwrite", (s) => s.put({ name: file.name, mime: file.mime, bytes: file.bytes }, id));
}

export async function getFile(id: string): Promise<StoredFile | null> {
  try {
    const v = await tx<StoredFile | undefined>("readonly", (s) => s.get(id) as IDBRequest<StoredFile | undefined>);
    return v ?? null;
  } catch {
    return null;
  }
}

export async function clearFiles(): Promise<void> {
  await tx("readwrite", (s) => s.clear());
}

/** Opens a stored file in a new browser tab. */
export async function openStoredFile(id: string): Promise<boolean> {
  const f = await getFile(id);
  if (!f) return false;
  const url = URL.createObjectURL(new Blob([new Uint8Array(f.bytes)], { type: f.mime || "application/octet-stream" }));
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** Triggers a download of in-memory content. */
export function downloadBlob(content: BlobPart, fileName: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** A calendar file with one all-day event and a reminder the day before. */
export function icsEvent(opts: { date: string; title: string; description: string }): string {
  const d = opts.date.replace(/-/g, "");
  const end = new Date(Date.UTC(+opts.date.slice(0, 4), +opts.date.slice(5, 7) - 1, +opts.date.slice(8, 10) + 1))
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, "");
  const esc = (t: string) => t.replace(/\\/g, "\\\\").replace(/[,;]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GeM-Ready//Vault reminder//EN",
    "BEGIN:VEVENT",
    `UID:${d}-${Math.random().toString(36).slice(2)}@gem-ready`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${d}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${esc(opts.title)}`,
    `DESCRIPTION:${esc(opts.description)}`,
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(opts.title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

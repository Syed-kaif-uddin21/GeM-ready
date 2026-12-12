// Adds Map/WeakMap getOrInsert and getOrInsertComputed where the browser lacks them (pdfjs-dist 6 needs them).
for (const C of [Map, WeakMap]) {
  const p = C.prototype;
  if (!p.getOrInsert) Object.defineProperty(p, "getOrInsert", { configurable: true, writable: true, value(k, v) { if (this.has(k)) return this.get(k); this.set(k, v); return v; } });
  if (!p.getOrInsertComputed) Object.defineProperty(p, "getOrInsertComputed", { configurable: true, writable: true, value(k, f) { if (this.has(k)) return this.get(k); const v = f(k); this.set(k, v); return v; } });
}

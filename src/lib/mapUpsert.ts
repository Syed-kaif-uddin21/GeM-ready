/*
 * pdfjs-dist 6 calls Map.prototype.getOrInsertComputed, a new JavaScript method that older browsers
 * (and Electron/Playwright builds of Chromium) lack, so pages failed to draw there. This adds it when missing.
 */
type Upsert = {
  getOrInsert?: (key: unknown, value: unknown) => unknown;
  getOrInsertComputed?: (key: unknown, fn: (key: unknown) => unknown) => unknown;
};
for (const C of [Map, WeakMap] as unknown as { prototype: Upsert & { has(k: unknown): boolean; get(k: unknown): unknown; set(k: unknown, v: unknown): unknown } }[]) {
  const proto = C.prototype;
  if (!proto.getOrInsert) {
    Object.defineProperty(proto, "getOrInsert", {
      configurable: true,
      writable: true,
      value(this: typeof proto, key: unknown, value: unknown) {
        if (this.has(key)) return this.get(key);
        this.set(key, value);
        return value;
      },
    });
  }
  if (!proto.getOrInsertComputed) {
    Object.defineProperty(proto, "getOrInsertComputed", {
      configurable: true,
      writable: true,
      value(this: typeof proto, key: unknown, fn: (key: unknown) => unknown) {
        if (this.has(key)) return this.get(key);
        const value = fn(key);
        this.set(key, value);
        return value;
      },
    });
  }
}
export {};

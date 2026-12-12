// The pdf.js worker, with the Map method fallback loaded first (imports run in order).
import "./pdf-map-upsert.mjs";
export * from "./pdf.worker.min.mjs";

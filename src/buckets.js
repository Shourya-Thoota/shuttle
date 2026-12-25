// Page-hiding entries are split into 256 small storage records, so a page reads
// only the records for its own hostname. The build and the extension share this.
/** A 32-bit fingerprint of one hostname or one filter line. */
export function mark(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++)
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}
/** Sorted fingerprints. A list of 60,000 names takes 240 KB and answers at once. */
export const marks = (texts) => Uint32Array.from(new Set(Array.from(texts, mark))).sort();
export function hasMark(sorted, hash) {
  let low = 0, high = sorted.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (sorted[mid] === hash) return true;
    if (sorted[mid] < hash) low = mid + 1;
    else high = mid - 1;
  }
  return false;
}
export function bucketOf(host) {
  const hash = mark(host);
  return (hash ^ (hash >>> 8) ^ (hash >>> 16) ^ (hash >>> 24)) & 255;
}
export const bucketKey = (host, prefix = "hide:") => prefix + bucketOf(host).toString(16).padStart(2, "0");

/** Every listed name that can apply to a host, including "brand.*" entries. */
export function hostKeys(host) {
  const labels = host.split("."), out = [];
  for (let i = 0; i < labels.length; i++) {
    if (labels.length - i > 1) out.push(labels.slice(i).join("."));
    // "brand.*" covers brand.com and brand.co.uk, so allow one or two last labels.
    for (const end of [labels.length - 1, labels.length - 2])
      if (end > i) out.push(labels.slice(i, end).join(".") + ".*");
  }
  return out;
}

// A small bit table answers "is this name surely not listed?" without creating any
// string or object. The build fills it with the same hash that pages use.
export const seed = (kind) => Math.imul(0x811c9dc5 ^ kind.charCodeAt(0), 0x01000193);
export const step = (hash, code) => Math.imul(hash ^ code, 0x01000193);
export const slotOf = (hash) => (hash ^ (hash >>> 15)) & 0x1ffff;
export const tokenSlot = (token) => {
  let hash = seed(token);
  for (let i = 1; i < token.length; i++) hash = step(hash, token.charCodeAt(i));
  return slotOf(hash);
};
/** Six bits for each printable character, so the table needs no decoding. */
export function bitTable(tokens) {
  const cells = new Uint8Array(Math.ceil(0x20000 / 6));
  for (const token of tokens) {
    const slot = tokenSlot(token);
    cells[Math.floor(slot / 6)] |= 1 << slot % 6;
  }
  return Array.from(cells, (cell) => String.fromCharCode(48 + cell)).join("");
}
export const inTable = (table, slot) => ((table.charCodeAt((slot / 6) | 0) - 48) >> slot % 6) & 1;

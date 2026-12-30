export const utf8 = new TextEncoder();

export async function sha256(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, "0")).join("");
}

export function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Freeze the parsed snapshot so its contents cannot diverge from the byte hashes.
export function freezeTree(value, depth = 0) {
  if (depth > 64) throw new RangeError("JSON nesting exceeds 64 levels.");
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freezeTree(child, depth + 1);
    Object.freeze(value);
  }
  return value;
}

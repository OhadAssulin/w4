// Read a string field out of incomplete JSON (a tool input still being
// generated), so a reply can be shown while the model writes it.

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", '"': '"', "\\": "\\", "/": "/" };

/** Value of `"key": "…` decoded so far, or null if the key hasn't started. */
export function partialJsonString(json: string, key: string): string | null {
  const m = new RegExp(`"${key}"\\s*:\\s*"`).exec(json);
  if (!m) return null;
  let i = m.index + m[0].length;
  let out = "";
  while (i < json.length) {
    const ch = json[i]!;
    if (ch === '"') return out;
    if (ch === "\\") {
      if (i + 1 >= json.length) break;
      const next = json[i + 1]!;
      if (next === "u") {
        if (i + 6 > json.length) break;
        out += String.fromCharCode(parseInt(json.slice(i + 2, i + 6), 16));
        i += 6;
        continue;
      }
      out += ESCAPES[next] ?? next;
      i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

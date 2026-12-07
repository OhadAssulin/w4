// Strong passwords for sign-up forms: 20 characters by default, from sets
// without look-alikes (no l/I/O/0/1), at least one of each kind, uniformly
// random (rejection sampling over crypto.getRandomValues). Honours a field's
// maxlength / minlength, and its pattern when one is given (trying without
// symbols, then letters and digits only, if the pattern refuses them).

const LOWER = "abcdefghijkmnopqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const SYMBOLS = "-_.!@#$%*?";

export interface PasswordRules {
  length?: number;
  minLength?: number;
  maxLength?: number;
  /** An HTML pattern attribute (the whole value must match). */
  pattern?: string;
}

function randomIndex(n: number): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0]! < limit) return buf[0]! % n;
  }
}

function make(length: number, sets: string[]): string {
  const all = sets.join("");
  // One from each set, the rest from all of them, then shuffled.
  const chars = sets.map((s) => s[randomIndex(s.length)]!);
  while (chars.length < length) chars.push(all[randomIndex(all.length)]!);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.slice(0, length).join("");
}

function patternTest(pattern: string | undefined): ((s: string) => boolean) | null {
  if (!pattern) return null;
  try {
    const re = new RegExp(`^(?:${pattern})$`, "v");
    return (s) => re.test(s);
  } catch {
    return null;
  }
}

export function strongPassword(rules: PasswordRules = {}): string {
  const max = rules.maxLength && rules.maxLength > 0 ? rules.maxLength : 100;
  const length = Math.max(Math.min(rules.length ?? 20, max), Math.min(rules.minLength ?? 0, max), Math.min(4, max));
  const fits = patternTest(rules.pattern);
  const choices = [[LOWER, UPPER, DIGITS, SYMBOLS], [LOWER, UPPER, DIGITS], [LOWER, DIGITS], [DIGITS]];
  for (const sets of choices) {
    for (let tries = 0; tries < 20; tries++) {
      const pw = make(Math.max(length, sets.length), sets).slice(0, max);
      if (!fits || fits(pw)) return pw;
    }
  }
  return make(length, choices[0]!);
}

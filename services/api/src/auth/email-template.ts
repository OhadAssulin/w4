// The sign-in email: a 6-digit code and a one-tap magic link, in W4's
// calm, warm style, named and coloured by the server's brand (docs/branding.md).
// Table layout + inline styles for email-client support.
import { brandInitials } from "@w4/events";

const C = {
  bg: "#f7f5f2",
  card: "#ffffff",
  ink: "#25222c",
  inkStrong: "#292630",
  muted: "#534b5d",
  line: "#e7e3e9",
  accent: "#6b5590",
  accentSoft: "#ece7f3",
  dark: "#17131f",
} as const;

const FONT = `'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;

/** What the email shows of the brand. */
export interface EmailBrand {
  name: string;
  /** "#rrggbb", or null for W4's purple. */
  accent: string | null;
  /** An https PNG/JPEG for the header tile (mail clients don't show data: or SVG images). */
  iconUrl: string | null;
}

export const W4_EMAIL_BRAND: EmailBrand = { name: "W4", accent: null, iconUrl: null };

/** `hex` mixed toward white: t = 0 is `hex`, 1 is white. */
function tint(hex: string, t: number): string {
  const full = hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join("")}` : hex;
  const channel = (i: number) => {
    const v = parseInt(full.slice(i, i + 2), 16);
    return Math.round(v + (255 - v) * t).toString(16).padStart(2, "0");
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

const palette = (brand: EmailBrand) =>
  brand.accent ? { ...C, accent: brand.accent, accentSoft: tint(brand.accent, 0.88), dark: brand.accent } : C;

/** The brand's square: its icon, or its initials. */
function tile(brand: EmailBrand, size: number, radius: number): string {
  const colors = palette(brand);
  if (brand.iconUrl) {
    return `<img src="${escapeHtml(brand.iconUrl)}" width="${size}" height="${size}" alt="" style="display:block;width:${size}px;height:${size}px;border-radius:${radius}px;border:0;">`;
  }
  return `<div style="width:${size}px;height:${size}px;line-height:${size}px;background:${colors.dark};border-radius:${radius}px;text-align:center;font-family:${FONT};font-size:${Math.round(size * 0.39)}px;font-weight:700;color:#ffffff;letter-spacing:0.5px;">${escapeHtml(brandInitials(brand.name))}</div>`;
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export interface SignInEmailInput {
  code: string;
  /** https link that opens w4://auth?code=… */
  magicLink: string;
  /** The raw deep link, for the plain-text part. */
  deepLink: string;
  expiresMinutes: number;
}

export function renderSignInEmail(
  input: SignInEmailInput,
  brand: EmailBrand = W4_EMAIL_BRAND,
): { subject: string; html: string; text: string } {
  const C = palette(brand);
  const name = escapeHtml(brand.name);
  const code = escapeHtml(input.code);
  const link = escapeHtml(input.magicLink);
  const minutes = input.expiresMinutes;
  const subject = `${input.code} is your ${brand.name} sign-in code`;

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:${C.bg};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg};">Your code is ${code}. It expires in ${minutes} minutes.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.bg};">
  <tr><td align="center" style="padding:48px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
      <tr><td style="padding:0 4px 24px 4px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="width:36px;height:36px;vertical-align:middle;">${tile(brand, 36, 10)}</td>
          <td style="padding-left:12px;font-family:${FONT};font-size:17px;font-weight:600;color:${C.inkStrong};">${name}</td>
        </tr></table>
      </td></tr>
      <tr><td style="background:${C.card};border:1px solid ${C.line};border-radius:12px;padding:36px 32px;">
        <p style="margin:0 0 6px 0;font-family:${FONT};font-size:11px;font-weight:600;letter-spacing:1.6px;text-transform:uppercase;color:${C.accent};">Sign in</p>
        <h1 style="margin:0 0 12px 0;font-family:${FONT};font-size:24px;line-height:1.3;font-weight:600;color:${C.inkStrong};">Here's your code</h1>
        <p style="margin:0 0 24px 0;font-family:${FONT};font-size:15px;line-height:1.6;color:${C.muted};">Enter it in ${name} to finish signing in.</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td align="center" style="background:${C.accentSoft};border-radius:12px;padding:20px 12px;font-family:${FONT};font-size:34px;line-height:1;font-weight:600;letter-spacing:10px;color:${C.ink};font-variant-numeric:tabular-nums;">${code}</td>
        </tr></table>
        <p style="margin:28px 0 14px 0;font-family:${FONT};font-size:15px;line-height:1.6;color:${C.muted};">Or, on the device where ${name} is installed:</p>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="background:${C.accent};border-radius:10px;">
            <a href="${link}" style="display:inline-block;padding:12px 22px;font-family:${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">Open ${name} and sign in</a>
          </td>
        </tr></table>
        <p style="margin:28px 0 0 0;padding-top:20px;border-top:1px solid ${C.line};font-family:${FONT};font-size:13px;line-height:1.6;color:${C.muted};">The code and link expire in ${minutes} minutes and work once. If you didn't ask to sign in, you can ignore this email. Nobody can get in without the code.</p>
      </td></tr>
      <tr><td style="padding:20px 4px 0 4px;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.muted};">${name} · Conversations with people and agents, end-to-end encrypted.</td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

  const text = [
    `Your ${brand.name} sign-in code: ${input.code}`,
    "",
    `Enter it in ${brand.name} to finish signing in, or open this link on the device where ${brand.name} is installed:`,
    input.deepLink,
    "",
    `The code and link expire in ${minutes} minutes and work once.`,
    "If you didn't ask to sign in, you can ignore this email.",
  ].join("\n");

  return { subject, html, text };
}

/** Landing page for the https magic link: hands off to the desktop app. */
export function renderMagicLinkPage(deepLink: string, brand: EmailBrand = W4_EMAIL_BRAND): string {
  const C = palette(brand);
  const name = escapeHtml(brand.name);
  const link = escapeHtml(deepLink);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0;url=${link}"><title>Opening ${name}…</title></head>
<body style="margin:0;background:${C.bg};font-family:${FONT};color:${C.ink};">
<main style="max-width:420px;margin:96px auto;padding:0 24px;text-align:center;">
<div style="display:inline-block;">${tile(brand, 44, 12)}</div>
<h1 style="font-size:22px;font-weight:600;margin:20px 0 8px;">Opening ${name}…</h1>
<p style="color:${C.muted};font-size:15px;line-height:1.6;margin:0 0 24px;">If nothing happens, make sure ${name} is installed, or enter the 6-digit code from the email instead.</p>
<a href="${link}" style="display:inline-block;background:${C.accent};color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;font-size:15px;">Open ${name}</a>
</main></body></html>`;
}

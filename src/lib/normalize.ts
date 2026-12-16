/**
 * Identity normalisation used by CRM duplicate prevention.
 * The same company can arrive with a different spelling, a tracking-laden URL
 * or a phone number formatted for its country, so every signal is reduced to a
 * canonical form before comparison.
 */

export function normalizeName(input: string) {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u064B-\u0652]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\b(clinic|clinics|dental|center|centre|company|co|llc|ltd|inc|est|establishment|مؤسسة|شركة|مركز|عيادة|عيادات)\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function normalizeDomain(input: string | null | undefined) {
  if (!input) return null;
  let value = input.trim().toLowerCase();
  if (!value) return null;
  value = value.replace(/^https?:\/\//, "").replace(/^www\./, "");
  value = value.split("/")[0].split("?")[0].split("#")[0];
  value = value.replace(/:\d+$/, "");
  if (!value.includes(".")) return null;
  // Social/profile URLs are not the company's own domain.
  if (/^(instagram|facebook|fb|wa\.me|whatsapp|linkedin|x|twitter|tiktok|youtube|google)\./.test(value))
    return null;
  return value;
}

export function normalizePhone(input: string | null | undefined) {
  if (!input) return null;
  let digits = input.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  digits = digits.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length < 7) return null;
  // Local numbers without a country code keep their last 9 digits so that
  // "0501234567" and "+966501234567" still collide.
  if (digits.length <= 9) return digits.slice(-9);
  return digits.slice(-12);
}

export function normalizeEmail(input: string | null | undefined) {
  if (!input) return null;
  const value = input.trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) ? value : null;
}

export function normalizeSocial(platform: string, url: string) {
  const handle = url
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/^(instagram|facebook|linkedin|x|twitter|tiktok)\.com\//, "")
    .replace(/^(wa\.me\/|api\.whatsapp\.com\/send\?phone=)/, "")
    .replace(/[/?#].*$/, "")
    .replace(/^@/, "");
  return handle ? `${platform}:${handle}` : null;
}

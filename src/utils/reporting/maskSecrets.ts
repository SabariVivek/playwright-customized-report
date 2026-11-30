/**
 * Masks secrets in captured API calls before they are attached to a test, so nothing sensitive
 * reaches test-results/ or the dashboard in the first place.
 *
 * Two layers: values under a sensitive key name (`password`, `authorization`, `set-cookie`, ...)
 * are replaced outright, and strings are scanned for values that are secrets whatever their key
 * (bearer tokens, JWTs, API keys, card numbers that pass the Luhn check).
 */

const MASK = "****";

/** A key is sensitive when its lower-cased name contains any of these. */
const SENSITIVE_KEYS = [
  "password",
  "passwd",
  "pwd",
  "secret",
  "token",
  "apikey",
  "api_key",
  "api-key",
  "authorization",
  "auth",
  "cookie",
  "session",
  "credential",
  "private",
  "ssn",
  "cvv",
  "card",
];

/** Extra key names to mask on top of the defaults, e.g. ["accountNumber", "routingNumber"]. */
const EXTRA_SENSITIVE_KEYS: string[] = [];

const ALL_KEYS = [...SENSITIVE_KEYS, ...EXTRA_SENSITIVE_KEYS].map((k) => k.toLowerCase());

const isSensitiveKey = (key: string): boolean => {
  const lower = key.toLowerCase();
  return ALL_KEYS.some((k) => lower.includes(k));
};

/** Values that are secrets on their own. */
const VALUE_PATTERNS: RegExp[] = [
  /\b(?:Bearer|Basic|Digest|Token)\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, // JWT
  /\b(?:sk|pk|rk)[-_](?:live|test)?[-_]?[A-Za-z0-9]{12,}\b/g, // sk_/pk_/rk_-style secret keys
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /\bAIza[0-9A-Za-z_-]{30,}\b/g, // Google API key
];

/** 13 to 19 digits, spaces or dashes between groups allowed; masked only when the Luhn check passes. */
const CARD_NUMBER = /(?<![\w.-])\d(?:[ -]?\d){12,18}(?![\w.-])/g;

const passesLuhn = (digits: string): boolean => {
  let sum = 0;
  let double = false;
  let count = 0;
  for (let i = digits.length - 1; i >= 0; i--) {
    const code = digits.charCodeAt(i);
    if (code < 48 || code > 57) continue;
    let d = code - 48;
    count++;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return count >= 13 && sum % 10 === 0;
};

export function maskString(text: string): string {
  let out = text.replace(CARD_NUMBER, (m) => (passesLuhn(m) ? MASK : m));
  for (const pattern of VALUE_PATTERNS) out = out.replace(pattern, MASK);
  return out;
}

/** Masks the value of every sensitive query parameter in `url`, and secret-looking text elsewhere in it. */
export function maskUrl(url: string): string {
  const q = url.indexOf("?");
  if (q === -1) return maskString(url);
  const hash = url.indexOf("#", q);
  const query = url.slice(q + 1, hash === -1 ? undefined : hash);
  const masked = query
    .split("&")
    .map((pair) => {
      const eq = pair.indexOf("=");
      if (eq === -1) return pair;
      let name = pair.slice(0, eq);
      try {
        name = decodeURIComponent(name);
      } catch {
        // keep the raw name
      }
      return isSensitiveKey(name) ? `${pair.slice(0, eq)}=${MASK}` : pair;
    })
    .join("&");
  return maskString(url.slice(0, q + 1) + masked + (hash === -1 ? "" : url.slice(hash)));
}

/** Deep-copies `value`, masking sensitive keys and secret-looking strings. */
export function maskSecrets(value: unknown, key?: string): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return key && isSensitiveKey(key) ? MASK : maskString(value);
  if (typeof value === "number" || typeof value === "boolean") return key && isSensitiveKey(key) ? MASK : value;
  if (Array.isArray(value)) return value.map((item) => maskSecrets(item, key));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = maskSecrets(v, k);
    return out;
  }
  return value;
}

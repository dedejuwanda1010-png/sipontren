const crypto = require("node:crypto");

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;

function normalizeNis(value) {
  return typeof value === "string" ? value.trim() : "";
}

function validNis(value) {
  return /^[-A-Za-z0-9]{3,32}$/.test(normalizeNis(value));
}

function normalizeTeacherCode(value) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

function validTeacherCode(value) {
  return /^[A-Z0-9-]{2,20}$/.test(normalizeTeacherCode(value));
}

function validPin(value) {
  return typeof value === "string" && /^\d{4,12}$/.test(value);
}

function safeEqualHex(actualHex, expectedHex) {
  if (typeof actualHex !== "string" || typeof expectedHex !== "string" ||
      !/^[a-f0-9]{128}$/i.test(actualHex) || !/^[a-f0-9]{128}$/i.test(expectedHex)) {
    return false;
  }
  const actual = Buffer.from(actualHex, "hex");
  const expected = Buffer.from(expectedHex, "hex");
  return crypto.timingSafeEqual(actual, expected);
}

function derivePinHash(pin, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(pin, salt, 64, (error, key) => {
      if (error) reject(error);
      else resolve(key.toString("hex"));
    });
  });
}

function rateLimitKey(nis, ip, secret) {
  if (!secret) throw new Error("RATE_LIMIT_KEY_SECRET is not configured");
  return crypto.createHmac("sha256", secret)
    .update(normalizeNis(nis) + "|" + (ip || "unknown"))
    .digest("hex");
}

function nextRateLimitState(current, now) {
  if (!current || now - current.windowStartedAt >= WINDOW_MS) {
    current = { windowStartedAt: now, failures: 0, blockedUntil: 0 };
  }
  const failures = (Number(current.failures) || 0) + 1;
  return {
    windowStartedAt: current.windowStartedAt,
    failures,
    blockedUntil: failures >= MAX_FAILURES ? now + WINDOW_MS : 0
  };
}

function isBlocked(state, now) {
  return Boolean(state && Number(state.blockedUntil) > now);
}

module.exports = {
  WINDOW_MS,
  MAX_FAILURES,
  normalizeNis,
  validNis,
  normalizeTeacherCode,
  validTeacherCode,
  validPin,
  safeEqualHex,
  derivePinHash,
  rateLimitKey,
  nextRateLimitState,
  isBlocked
};

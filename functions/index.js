const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getDatabase } = require("firebase-admin/database");
const { defineSecret } = require("firebase-functions/params");
const crypto = require("node:crypto");

initializeApp();

const REGION = "asia-southeast1";
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;
const RATE_LIMIT_KEY_SECRET = defineSecret("RATE_LIMIT_KEY_SECRET");

function normalizeNis(value) {
  return typeof value === "string" ? value.trim() : "";
}

function validPin(value) {
  return typeof value === "string" && /^\d{4,12}$/.test(value);
}

function safeEqualHex(actualHex, expectedHex) {
  if (typeof actualHex !== "string" || typeof expectedHex !== "string") return false;
  const actual = Buffer.from(actualHex, "hex");
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && actual.length > 0 &&
    crypto.timingSafeEqual(actual, expected);
}

function derivePinHash(pin, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(pin, salt, 64, (error, key) => {
      if (error) reject(error);
      else resolve(key.toString("hex"));
    });
  });
}

function rateLimitKey(nis, ip) {
  const secret = RATE_LIMIT_KEY_SECRET.value();
  if (!secret) throw new Error("RATE_LIMIT_KEY_SECRET is not configured");
  return crypto.createHmac("sha256", secret)
    .update(nis + "|" + (ip || "unknown"))
    .digest("hex");
}

async function isRateLimited(ref, now) {
  const result = await ref.transaction((current) => {
    if (!current || now - current.windowStartedAt >= WINDOW_MS) {
      return { windowStartedAt: now, failures: 0, blockedUntil: 0 };
    }
    return current;
  });
  const state = result.snapshot.val();
  return Boolean(state && state.blockedUntil > now);
}

async function recordFailure(ref, now) {
  await ref.transaction((current) => {
    if (!current || now - current.windowStartedAt >= WINDOW_MS) {
      current = { windowStartedAt: now, failures: 0, blockedUntil: 0 };
    }
    const failures = (Number(current.failures) || 0) + 1;
    return {
      windowStartedAt: current.windowStartedAt,
      failures,
      blockedUntil: failures >= MAX_FAILURES ? now + WINDOW_MS : 0
    };
  });
}

exports.guardianSignIn = onCall(
  {
    region: REGION,
    enforceAppCheck: true,
    secrets: [RATE_LIMIT_KEY_SECRET]
  },
  async (request) => {
    const nis = normalizeNis(request.data && request.data.nis);
    const pin = request.data && request.data.pin;

    if (!/^[-A-Za-z0-9]{3,32}$/.test(nis) || !validPin(pin)) {
      throw new HttpsError("invalid-argument", "NIS atau PIN tidak valid.");
    }

    const db = getDatabase();
    const ip = request.rawRequest && request.rawRequest.ip;
    let limitRef;
    try {
      limitRef = db.ref("authRateLimits/guardianSignIn/" + rateLimitKey(nis, ip));
      if (await isRateLimited(limitRef, Date.now())) {
        throw new HttpsError("resource-exhausted", "Login sementara dibatasi. Coba lagi nanti.");
      }

      // Credentials and UID mapping are server-owned. Never expose this node to clients.
      const credentialSnapshot = await db.ref("authPrivate/guardianCredentials/" + nis).get();
      const credential = credentialSnapshot.val();
      let valid = Boolean(
        credential &&
        credential.active === true &&
        typeof credential.uid === "string" &&
        typeof credential.pinSalt === "string" &&
        typeof credential.pinHash === "string"
      );

      if (valid) {
        const candidateHash = await derivePinHash(pin, credential.pinSalt);
        valid = safeEqualHex(candidateHash, credential.pinHash);
      }

      if (!valid) {
        await recordFailure(limitRef, Date.now());
        throw new HttpsError("unauthenticated", "NIS atau PIN salah.");
      }

      // The UID and role come only from the protected server-side credential record.
      const customToken = await getAuth().createCustomToken(credential.uid, {
        role: "guardian"
      });
      await limitRef.remove();
      return { token: customToken };
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error("guardianSignIn failed", error);
      throw new HttpsError("internal", "Login belum dapat diproses. Coba lagi nanti.");
    }
  }
);

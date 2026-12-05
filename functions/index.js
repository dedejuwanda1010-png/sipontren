const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getDatabase } = require("firebase-admin/database");
const { defineSecret } = require("firebase-functions/params");
const {
  normalizeNis, validNis, validPin, safeEqualHex, derivePinHash,
  rateLimitKey, nextRateLimitState, isBlocked
} = require("./auth-core");

initializeApp();

const REGION = "asia-southeast1";
const WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_KEY_SECRET = defineSecret("RATE_LIMIT_KEY_SECRET");

async function isRateLimited(ref, now) {
  const result = await ref.transaction((current) => {
    if (!current || now - current.windowStartedAt >= WINDOW_MS) {
      return { windowStartedAt: now, failures: 0, blockedUntil: 0 };
    }
    return current;
  });
  const state = result.snapshot.val();
  return isBlocked(state, now);
}

async function recordFailure(ref, now) {
  await ref.transaction((current) => nextRateLimitState(current, now));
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

    if (!validNis(nis) || !validPin(pin)) {
      throw new HttpsError("invalid-argument", "NIS atau PIN tidak valid.");
    }

    const db = getDatabase();
    const ip = request.rawRequest && request.rawRequest.ip;
    let limitRef;
    try {
      limitRef = db.ref("authRateLimits/guardianSignIn/" + rateLimitKey(nis, ip, RATE_LIMIT_KEY_SECRET.value()));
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
      return { token: customToken, nis };
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error("guardianSignIn failed", error);
      throw new HttpsError("internal", "Login belum dapat diproses. Coba lagi nanti.");
    }
  }
);

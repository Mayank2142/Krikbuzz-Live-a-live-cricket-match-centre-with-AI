export function googleConfig() {
  const apiKey = process.env.FIREBASE_API_KEY?.trim();
  const authDomain = process.env.FIREBASE_AUTH_DOMAIN?.trim();
  if (apiKey && /^[a-z][a-z0-9-]+\.firebaseapp\.com$/.test(authDomain || ""))
    return { apiKey, authDomain };
  return null;
}

export async function googleIdentity(idToken, request = fetch) {
  const config = googleConfig();
  const invalid = () =>
    Object.assign(
      Error("Google sign-in could not be verified. Try signing in again."),
      {
        status: 401,
      },
    );
  if (!config)
    throw Object.assign(Error("Google sign-in is unavailable."), {
      status: 503,
    });
  if (
    typeof idToken !== "string" ||
    idToken.length > 8000 ||
    !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(idToken)
  )
    throw invalid();
  const project = config.authDomain.split(".")[0];
  let claims;
  try {
    claims = JSON.parse(
      Buffer.from(idToken.split(".")[1], "base64url").toString(),
    );
  } catch {
    throw invalid();
  }
  // The claims only narrow the input. Firebase validates the same signed token below.
  if (
    claims?.aud !== project ||
    claims.iss !== "https://securetoken.google.com/" + project ||
    claims.firebase?.sign_in_provider !== "google.com" ||
    claims.email_verified !== true ||
    !Number.isFinite(claims.auth_time) ||
    Math.abs(Date.now() / 1000 - claims.auth_time) > 5 * 60
  )
    throw invalid();
  let res, record;
  try {
    res = await request(
      "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" +
        encodeURIComponent(config.apiKey),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      },
    );
    record = (await res.json()).users?.[0];
  } catch {}
  if (!res || res.status >= 429)
    throw Object.assign(Error("Authentication service unavailable."), {
      status: 503,
    });
  const email = record?.email?.toLowerCase();
  const passwordVersion = Number(
    record?.passwordUpdatedAt || Number(record?.validSince) * 1000,
  );
  if (
    !res.ok ||
    !record?.localId ||
    record.localId !== claims.sub ||
    record.disabled ||
    !record.emailVerified ||
    !record.providerUserInfo?.some((p) => p.providerId === "google.com") ||
    typeof email !== "string" ||
    email.length > 254 ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    !Number.isFinite(passwordVersion) ||
    passwordVersion <= 0 ||
    Number(record.validSince) > claims.auth_time
  )
    throw invalid();
  return {
    firebaseId: record.localId,
    email,
    name:
      String(record.displayName || "")
        .replace(/[\p{Cc}\p{Cf}]/gu, "")
        .trim()
        .slice(0, 40) || "Cricket fan",
    passwordVersion,
  };
}

// Keep Firebase tokens off the browser session.
export async function firebase(method, email, password, request = fetch) {
  const key = process.env.FIREBASE_API_KEY?.trim();
  if (!key)
    throw Object.assign(
      Error(
        "Email recovery requires Firebase. Contact the match administrator for help.",
      ),
      { status: 503 },
    );
  const reset = method === "sendOobCode";
  let res, data;
  try {
    res = await request(
      "https://identitytoolkit.googleapis.com/v1/accounts:" +
        method +
        "?key=" +
        encodeURIComponent(key),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          reset
            ? { requestType: "PASSWORD_RESET", email }
            : { email, password, returnSecureToken: true },
        ),
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      },
    );
    data = await res.json();
  } catch {
    throw Object.assign(Error("Authentication service unavailable."), {
      status: 503,
    });
  }
  if (!data || typeof data !== "object")
    throw Object.assign(Error("Authentication unavailable."), { status: 503 });
  if (reset && (res.ok || data.error?.message === "EMAIL_NOT_FOUND")) return;
  if (!res.ok) {
    const code = data.error?.message;
    if (/^TOO_MANY_ATTEMPTS_TRY_LATER|^QUOTA_EXCEEDED/.test(code))
      throw Object.assign(Error("Try again later."), { status: 429 });
    if (/^WEAK_PASSWORD|^PASSWORD_DOES_NOT_MEET_REQUIREMENTS/.test(code))
      throw Object.assign(
        Error(
          "Choose a stronger password with upper and lowercase letters, numbers and symbols.",
        ),
        { status: 400 },
      );
    if (code === "EMAIL_EXISTS")
      throw Object.assign(Error("Email already registered."), { status: 409 });
    if (
      !reset &&
      res.status === 400 &&
      /^(INVALID_LOGIN_CREDENTIALS|EMAIL_NOT_FOUND|INVALID_PASSWORD|USER_DISABLED)$/.test(
        code,
      )
    )
      throw Object.assign(Error("Invalid credentials"), { status: 401 });
    throw Object.assign(
      Error("Unable to complete authentication. Try again later."),
      { status: res.status === 429 ? 429 : 503 },
    );
  }
  if (
    typeof data.localId !== "string" ||
    !data.localId ||
    typeof data.email !== "string" ||
    data.email.toLowerCase() !== email
  )
    throw Object.assign(Error("Identity mismatch."), { status: 401 });
  if (!data.idToken)
    throw Object.assign(Error("Missing identity token."), { status: 503 });
  // Only a password version is persisted, never a provider token.
  let user;
  try {
    const response = await request(
      "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" +
        encodeURIComponent(key),
      {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: data.idToken }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (response.ok) user = (await response.json()).users?.[0];
  } catch {}
  if (!user)
    throw Object.assign(Error("Authentication service unavailable."), {
      status: 503,
    });
  if (
    user.disabled ||
    user.localId !== data.localId ||
    user.email?.toLowerCase() !== email
  )
    throw Object.assign(Error("Invalid credentials"), { status: 401 });
  const version = Number(
    user.passwordUpdatedAt || Number(user.validSince) * 1000,
  );
  if (!Number.isFinite(version) || version <= 0)
    throw Object.assign(Error("Unable to verify password change."), {
      status: 503,
    });
  return { firebaseId: data.localId, passwordVersion: version };
}

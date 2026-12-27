// Keep Firebase credentials and provider tokens off the browser session.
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

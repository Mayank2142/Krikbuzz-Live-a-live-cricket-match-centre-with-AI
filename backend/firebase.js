// Keep Firebase credentials and provider tokens off the browser session.
export async function firebase(method, email, password, request = fetch) {
  const key = process.env.FIREBASE_API_KEY;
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
  if (reset && (res.ok || data.error?.message === "EMAIL_NOT_FOUND")) return;
  if (!res.ok) {
    const code = data.error?.message;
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
  if (!data.localId || data.email?.toLowerCase() !== email)
    throw Object.assign(Error("Identity mismatch."), { status: 401 });
  return data.localId;
}

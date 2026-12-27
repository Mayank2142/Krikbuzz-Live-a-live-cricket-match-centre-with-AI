import { initializeApp } from "firebase/app";
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  signInWithPopup,
  signOut,
} from "firebase/auth";

export function prepareGoogle(config) {
  const app = initializeApp(config, "krikbuzz-google");
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return async (exchange) => {
    try {
      const { user } = await signInWithPopup(
        auth,
        provider,
        browserPopupRedirectResolver,
      );
      return await exchange(await user.getIdToken());
    } catch (error) {
      const messages = {
        "auth/popup-blocked":
          "Allow pop-ups for Krikbuzz Live, then try again.",
        "auth/network-request-failed":
          "Google sign-in was interrupted. Check your connection and try again.",
        "auth/operation-not-allowed":
          "Google sign-in is currently unavailable. You can still sign in with email.",
        "auth/unauthorized-domain":
          "Google sign-in is unavailable on this address. You can still sign in with email.",
        "auth/account-exists-with-different-credential":
          "Use the original sign-in method for this email address.",
      };
      if (
        ["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(
          error.code,
        )
      )
        return null;
      if (!error.code?.startsWith("auth/")) throw error;
      throw Error(
        messages[error.code] ||
          "Google sign-in failed. Try again or sign in with email.",
      );
    } finally {
      if (auth.currentUser) await signOut(auth).catch(() => {});
    }
  };
}

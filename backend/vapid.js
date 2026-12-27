import { createECDH } from "node:crypto";
export function validPair(publicKey, privateKey, subject) {
  try {
    if (
      !/^[\w-]{87}$/.test(publicKey) ||
      !/^[\w-]{43}$/.test(privateKey) ||
      !/^https:\/\/|^mailto:[^\s@]+@[^\s@]+$/.test(subject)
    )
      return false;
    const url = new URL(subject);
    if (url.username || url.password) return false;
    const key = createECDH("prime256v1");
    key.setPrivateKey(Buffer.from(privateKey, "base64url"));
    return key.getPublicKey("base64url") === publicKey;
  } catch {
    return false;
  }
}

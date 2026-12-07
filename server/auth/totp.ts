import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function enrollmentSecret() {
  let bits = 0,
    value = 0,
    encoded = "";
  for (const byte of randomBytes(20)) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      encoded += alphabet[(value >>> bits) & 31];
    }
  }
  return encoded;
}
function fromBase32(secret: string) {
  const bytes = [];
  let bits = 0,
    value = 0;
  for (const digit of secret) {
    value = (value << 5) | alphabet.indexOf(digit);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 255);
    }
  }
  return Buffer.from(bytes);
}
export function matchingStep(
  secret: string,
  code: string,
  last: number,
  now = Date.now(),
) {
  if (!/^\d{6}$/.test(code)) return;
  const key = fromBase32(secret);
  const step = Math.floor(now / 30_000);
  for (const candidate of [step, step - 1, step + 1]) {
    if (candidate <= last || candidate < 0) continue;
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(candidate));
    const mac = createHmac("sha1", key).update(counter).digest();
    const offset = mac[mac.length - 1] & 15;
    const expected = String(
      (mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000,
    ).padStart(6, "0");
    if (timingSafeEqual(Buffer.from(code), Buffer.from(expected)))
      return candidate;
  }
}
const sealKey = () => {
  const key = process.env.CONTRACTOR_MFA_KEY;
  return key && /^[a-f0-9]{64}$/i.test(key)
    ? Buffer.from(key, "hex")
    : undefined;
};
export const mfaAvailable = () =>
  Boolean(sealKey()) || process.env.NODE_ENV !== "production";
export function sealSecret(secret: string) {
  const key = sealKey();
  if (!key) {
    if (!mfaAvailable())
      throw Error("La autenticación multifactor aún no está configurada.");
    return "local:" + secret;
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(secret, "ascii"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), ciphertext]
    .map((item) => item.toString("hex"))
    .join(".");
}
export function openSecret(sealed: string) {
  if (sealed.startsWith("local:") && process.env.NODE_ENV !== "production")
    return sealed.slice(6);
  const key = sealKey();
  if (!key)
    throw Error(
      "La autenticación multifactor no está disponible temporalmente.",
    );
  const [iv, tag, ciphertext] = sealed
    .split(".")
    .map((part) => Buffer.from(part, "hex"));
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("ascii");
}
export const recoveryHash = (code: string) =>
  createHash("sha256")
    .update(code.replace(/[-\s]/g, "").toUpperCase())
    .digest("hex");
export function createRecoveryCodes() {
  return Array.from({ length: 8 }, () =>
    randomBytes(10).toString("hex").toUpperCase().match(/.{5}/g)!.join("-"),
  );
}

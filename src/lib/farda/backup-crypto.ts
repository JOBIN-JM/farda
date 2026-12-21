/**
 * Encrypts text with a password so that only someone who knows the password can read it. The key comes from the
 * password with PBKDF2 (SHA-256) and a random salt; the text is sealed with AES-256-GCM and a random IV, which also
 * detects any change to the file. The password cannot be recovered: forget it and the file stays closed.
 */

export const KDF_ITERATIONS = 600_000;
const MIN_ITERATIONS = 1_000;
const MAX_ITERATIONS = 10_000_000;
export const MIN_PASSWORD_LENGTH = 8;
const FORMAT = "farda-backup";
const VERSION = 1;
const AAD = new TextEncoder().encode(`${FORMAT}:${VERSION}`);

export type EncryptedFile = {
  format: typeof FORMAT;
  version: typeof VERSION;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  data: string;
};

/** "damaged": the file is cut short or scrambled, so no password could open it. "password": the seal did not open. */
export type DecryptResult = { ok: true; text: string } | { ok: false; reason: "format" | "limits" | "damaged" | "password" };

const SALT_BYTES = 16;
const IV_BYTES = 12;
/** AES-GCM adds a 16-byte tag, so a sealed text is never shorter than that. */
const TAG_BYTES = 16;
/** A sealed file is far smaller than this; a bigger one is refused instead of read. */
const MAX_FILE_CHARS = 16_000_000;

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFKC")), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** The sealed file as text (JSON). `iterations` is only lowered in tests. */
export async function encryptText(plain: string, password: string, iterations = KDF_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(password, salt, iterations);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: AAD }, key, new TextEncoder().encode(plain));
  const file: EncryptedFile = {
    format: FORMAT,
    version: VERSION,
    kdf: "PBKDF2-SHA256",
    iterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(sealed)),
  };
  return JSON.stringify(file);
}

export async function decryptText(fileText: string, password: string): Promise<DecryptResult> {
  if (fileText.length > MAX_FILE_CHARS) return { ok: false, reason: "damaged" };
  let file: Partial<EncryptedFile>;
  try {
    file = JSON.parse(fileText);
  } catch {
    return { ok: false, reason: "format" };
  }
  if (!file || file.format !== FORMAT || file.version !== VERSION || file.kdf !== "PBKDF2-SHA256") return { ok: false, reason: "format" };
  const { iterations, salt, iv, data } = file;
  if (typeof salt !== "string" || typeof iv !== "string" || typeof data !== "string") return { ok: false, reason: "format" };
  if (typeof iterations !== "number" || !Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    return { ok: false, reason: "limits" };
  }
  // The parts must decode and have the sizes this app writes. Anything else is a damaged file, not a wrong password.
  let saltBytes: Uint8Array;
  let ivBytes: Uint8Array;
  let dataBytes: Uint8Array;
  try {
    saltBytes = fromBase64(salt);
    ivBytes = fromBase64(iv);
    dataBytes = fromBase64(data);
  } catch {
    return { ok: false, reason: "damaged" };
  }
  if (saltBytes.length !== SALT_BYTES || ivBytes.length !== IV_BYTES || dataBytes.length < TAG_BYTES) {
    return { ok: false, reason: "damaged" };
  }
  try {
    const key = await deriveKey(password, saltBytes, iterations);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: ivBytes as BufferSource, additionalData: AAD }, key, dataBytes as BufferSource);
    return { ok: true, text: new TextDecoder().decode(plain) };
  } catch {
    // A wrong password and a changed file look the same here: the seal does not open.
    return { ok: false, reason: "password" };
  }
}

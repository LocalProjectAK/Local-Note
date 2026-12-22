import type {BackupData, BackupEnvelope} from '../types/notebook';

export const PBKDF2_ITERATIONS = 310_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const VERIFIER_MAGIC = 'LOCAL_NOTE_VAULT_VERIFIER_V1';

function getSubtle(): SubtleCrypto {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }
  return cryptoObj.subtle;
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(length);
  const bytes = new Uint8Array(buf);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buf = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  if (!passphrase) {
    throw new Error('Passphrase cannot be empty.');
  }
  const subtle = getSubtle();
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    {name: 'PBKDF2'},
    false,
    ['deriveKey'],
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    {name: 'AES-GCM', length: 256},
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptJson<T>(
  key: CryptoKey,
  payload: T,
): Promise<{iv: string; ciphertext: string}> {
  const subtle = getSubtle();
  const iv = randomBytes(IV_BYTES);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await subtle.encrypt({name: 'AES-GCM', iv}, key, encoded);
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptJson<T>(
  key: CryptoKey,
  ivB64: string,
  ciphertextB64: string,
): Promise<T> {
  const subtle = getSubtle();
  const iv = base64ToBytes(ivB64);
  const ciphertext = base64ToBytes(ciphertextB64);
  const decrypted = await subtle.decrypt({name: 'AES-GCM', iv}, key, ciphertext);
  const text = new TextDecoder().decode(decrypted);
  return JSON.parse(text) as T;
}

export async function createKeyVerifier(
  key: CryptoKey,
): Promise<{verifierIv: string; verifierCiphertext: string}> {
  const {iv, ciphertext} = await encryptJson(key, {magic: VERIFIER_MAGIC});
  return {verifierIv: iv, verifierCiphertext: ciphertext};
}

export async function verifyKey(
  key: CryptoKey,
  verifierIv: string,
  verifierCiphertext: string,
): Promise<boolean> {
  try {
    const result = await decryptJson<{magic?: string}>(
      key,
      verifierIv,
      verifierCiphertext,
    );
    return result?.magic === VERIFIER_MAGIC;
  } catch {
    return false;
  }
}

export async function encryptBackupPayload(
  passphrase: string,
  data: BackupData,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<BackupEnvelope> {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveAesKey(passphrase, salt, iterations);
  const {iv, ciphertext} = await encryptJson(key, data);
  return {
    app: 'Local Note',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: bytesToBase64(salt),
    cipher: 'AES-GCM-256',
    iv,
    ciphertext,
  };
}

export function isValidBackupEnvelope(input: unknown): input is BackupEnvelope {
  if (!input || typeof input !== 'object') return false;
  const obj = input as Record<string, unknown>;
  return (
    obj.app === 'Local Note' &&
    obj.formatVersion === 1 &&
    obj.kdf === 'PBKDF2-SHA256' &&
    obj.cipher === 'AES-GCM-256' &&
    typeof obj.iterations === 'number' &&
    obj.iterations >= 1000 &&
    typeof obj.salt === 'string' &&
    obj.salt.length > 0 &&
    typeof obj.iv === 'string' &&
    obj.iv.length > 0 &&
    typeof obj.ciphertext === 'string' &&
    obj.ciphertext.length > 0
  );
}

export async function decryptBackupPayload(
  passphrase: string,
  envelope: unknown,
): Promise<BackupData> {
  if (!isValidBackupEnvelope(envelope)) {
    throw new Error(
      'Invalid backup file format. Please select a valid Local Note .json backup.',
    );
  }
  if (!passphrase) {
    throw new Error('Please enter the backup passphrase.');
  }

  let key: CryptoKey;
  try {
    const salt = base64ToBytes(envelope.salt);
    key = await deriveAesKey(passphrase, salt, envelope.iterations);
  } catch {
    throw new Error('Failed to process backup key parameters.');
  }

  let parsed: unknown;
  try {
    parsed = await decryptJson<unknown>(key, envelope.iv, envelope.ciphertext);
  } catch {
    throw new Error(
      'Incorrect passphrase or corrupted backup file. Decryption failed.',
    );
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray((parsed as BackupData).notebooks) ||
    !Array.isArray((parsed as BackupData).notes)
  ) {
    throw new Error('Decrypted backup payload is missing notebooks or notes.');
  }

  return parsed as BackupData;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PBKDF2_ITERATIONS,
  createKeyVerifier,
  decryptBackupPayload,
  decryptJson,
  deriveAesKey,
  encryptBackupPayload,
  encryptJson,
  randomBytes,
  verifyKey,
} from './crypto';
import type {BackupData} from '../types/notebook';

test('PBKDF2 + AES-GCM encrypts and decrypts JSON payloads with unique IVs', async () => {
  const salt = randomBytes(16);
  const key = await deriveAesKey('lab-secret-2026', salt, 10_000);
  const payload = {title: 'Buffer H₂O + SO₄²⁻', temp: '25 °C'};

  const enc1 = await encryptJson(key, payload);
  const enc2 = await encryptJson(key, payload);
  assert.notEqual(enc1.iv, enc2.iv);
  assert.notEqual(enc1.ciphertext, enc2.ciphertext);

  const decrypted = await decryptJson<typeof payload>(key, enc1.iv, enc1.ciphertext);
  assert.deepEqual(decrypted, payload);

  const wrongKey = await deriveAesKey('wrong-pass', salt, 10_000);
  await assert.rejects(() => decryptJson(wrongKey, enc1.iv, enc1.ciphertext));
});

test('Key verifier accepts matching passphrase and rejects wrong passphrase', async () => {
  const salt = randomBytes(16);
  const key = await deriveAesKey('correct-pin-4821', salt, 10_000);
  const {verifierIv, verifierCiphertext} = await createKeyVerifier(key);

  assert.equal(await verifyKey(key, verifierIv, verifierCiphertext), true);

  const wrongKey = await deriveAesKey('wrong-pin-0000', salt, 10_000);
  assert.equal(await verifyKey(wrongKey, verifierIv, verifierCiphertext), false);
});

test('Backup encryption uses PBKDF2 310k default and rejects invalid envelopes or wrong passphrases', async () => {
  assert.equal(PBKDF2_ITERATIONS, 310_000);
  const sampleData: BackupData = {
    notebooks: [
      {
        id: 'nb1',
        name: 'Organic Synthesis',
        color: 'cyan',
        icon: 'flask',
        createdAt: 1000,
        updatedAt: 2000,
      },
    ],
    notes: [
      {
        id: 'n1',
        notebookId: 'nb1',
        title: 'Grignard Prep',
        contentHtml: '<p>Mg + R-Br → R-MgBr in dry THF (H<sub>2</sub>O free)</p>',
        plainText: 'Mg + R-Br → R-MgBr in dry THF (H2O free)',
        createdAt: 1000,
        updatedAt: 2000,
        trashedAt: null,
      },
    ],
  };

  const envelope = await encryptBackupPayload('bench-backup-key', sampleData, 10_000);
  assert.equal(envelope.app, 'Local Note');
  assert.equal(envelope.formatVersion, 1);
  assert.equal(envelope.cipher, 'AES-GCM-256');

  const restored = await decryptBackupPayload('bench-backup-key', envelope);
  assert.deepEqual(restored, sampleData);

  await assert.rejects(
    () => decryptBackupPayload('wrong-key', envelope),
    /Incorrect passphrase/,
  );
  await assert.rejects(
    () => decryptBackupPayload('bench-backup-key', {app: 'Other'}),
    /Invalid backup file format/,
  );
});

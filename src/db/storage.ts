import {openDB, type DBSchema, type IDBPDatabase} from 'idb';
import {createStarterData} from '../data/starterData';
import type {
  AutoLockMinutes,
  BackupData,
  Note,
  NoteSnapshot,
  Notebook,
  SecurityMeta,
  StoredImage,
  TrashPreferences,
} from '../types/notebook';
import {
  PBKDF2_ITERATIONS,
  createKeyVerifier,
  decryptJson,
  deriveAesKey,
  encryptJson,
  randomBytes,
  bytesToBase64,
  base64ToBytes,
  verifyKey,
} from '../utils/crypto';
import {
  MAX_SNAPSHOTS_PER_NOTE,
  pruneSnapshotsForNote,
  sortSnapshotsNewestFirst,
} from '../utils/snapshotUtils';
import {
  DEFAULT_TRASH_PREFERENCES,
  normalizeTrashPreferences,
} from '../utils/trashUtils';

const DB_NAME = 'local-note-db';
const DB_VERSION = 2;

interface StoredRecord<T> {
  id: string;
  noteId?: string;
  updatedAt: number;
  encrypted: boolean;
  iv?: string;
  ciphertext?: string;
  data?: T;
}

interface LocalNoteDBSchema extends DBSchema {
  notebooks: {
    key: string;
    value: StoredRecord<Notebook>;
    indexes: {'by-updatedAt': number};
  };
  notes: {
    key: string;
    value: StoredRecord<Note>;
    indexes: {'by-updatedAt': number};
  };
  images: {
    key: string;
    value: StoredRecord<StoredImage>;
    indexes: {'by-updatedAt': number};
  };
  snapshots: {
    key: string;
    value: StoredRecord<NoteSnapshot>;
    indexes: {'by-noteId': string; 'by-updatedAt': number};
  };
  meta: {
    key: string;
    value: {
      key: string;
      value: unknown;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<LocalNoteDBSchema>> | null = null;

function getDB(): Promise<IDBPDatabase<LocalNoteDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<LocalNoteDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('notebooks')) {
          const nbStore = db.createObjectStore('notebooks', {keyPath: 'id'});
          nbStore.createIndex('by-updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('notes')) {
          const noteStore = db.createObjectStore('notes', {keyPath: 'id'});
          noteStore.createIndex('by-updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('images')) {
          const imgStore = db.createObjectStore('images', {keyPath: 'id'});
          imgStore.createIndex('by-updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('snapshots')) {
          const snapStore = db.createObjectStore('snapshots', {keyPath: 'id'});
          snapStore.createIndex('by-noteId', 'noteId');
          snapStore.createIndex('by-updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', {keyPath: 'key'});
        }
      },
    });
  }
  return dbPromise;
}

const DEFAULT_SECURITY_META: SecurityMeta = {
  enabled: false,
  salt: '',
  iterations: PBKDF2_ITERATIONS,
  verifierIv: '',
  verifierCiphertext: '',
  autoLockMinutes: 5,
};

export async function getSecurityMeta(): Promise<SecurityMeta> {
  const db = await getDB();
  const row = await db.get('meta', 'security');
  if (!row || !row.value) return {...DEFAULT_SECURITY_META};
  return {...DEFAULT_SECURITY_META, ...(row.value as Partial<SecurityMeta>)};
}

export async function saveSecurityMeta(meta: SecurityMeta): Promise<void> {
  const db = await getDB();
  await db.put('meta', {key: 'security', value: meta});
}

export async function getRecentSymbols(): Promise<string[]> {
  const db = await getDB();
  const row = await db.get('meta', 'recentSymbols');
  return Array.isArray(row?.value) ? (row.value as string[]) : [];
}

export async function saveRecentSymbols(symbols: string[]): Promise<void> {
  const db = await getDB();
  await db.put('meta', {key: 'recentSymbols', value: symbols.slice(0, 12)});
}

export async function getTrashPreferences(): Promise<TrashPreferences> {
  const db = await getDB();
  const row = await db.get('meta', 'trashPreferences');
  if (!row || !row.value) return {...DEFAULT_TRASH_PREFERENCES};
  return normalizeTrashPreferences(row.value as Partial<TrashPreferences>);
}

export async function saveTrashPreferences(
  prefs: TrashPreferences,
): Promise<void> {
  const db = await getDB();
  await db.put('meta', {
    key: 'trashPreferences',
    value: normalizeTrashPreferences(prefs),
  });
}

async function encodeRecord<T extends {id: string; updatedAt: number}>(
  item: T,
  vaultKey: CryptoKey | null,
  noteId?: string,
): Promise<StoredRecord<T>> {
  if (!vaultKey) {
    return {
      id: item.id,
      ...(noteId ? {noteId} : {}),
      updatedAt: item.updatedAt,
      encrypted: false,
      data: item,
    };
  }
  const {iv, ciphertext} = await encryptJson(vaultKey, item);
  return {
    id: item.id,
    ...(noteId ? {noteId} : {}),
    updatedAt: item.updatedAt,
    encrypted: true,
    iv,
    ciphertext,
  };
}

async function decodeRecord<T>(
  record: StoredRecord<T>,
  vaultKey: CryptoKey | null,
): Promise<T> {
  if (!record.encrypted) {
    if (!record.data) {
      throw new Error(`Corrupted unencrypted record ${record.id}`);
    }
    return record.data;
  }
  if (!vaultKey || !record.iv || !record.ciphertext) {
    throw new Error('Vault is locked.');
  }
  return decryptJson<T>(vaultKey, record.iv, record.ciphertext);
}

export async function readLibrary(
  vaultKey: CryptoKey | null,
): Promise<{notebooks: Notebook[]; notes: Note[]}> {
  const db = await getDB();
  const notebookRecords = await db.getAll('notebooks');
  const noteRecords = await db.getAll('notes');
  return {
    notebooks: await Promise.all(
      notebookRecords.map((rec) => decodeRecord(rec, vaultKey)),
    ),
    notes: await Promise.all(
      noteRecords.map((rec) => decodeRecord(rec, vaultKey)),
    ),
  };
}

/** True if the database no longer holds these versions. Works without the key. */
export async function isLibraryStale(
  notebooks: Notebook[],
  notes: Note[],
): Promise<boolean> {
  const db = await getDB();
  const differs = (
    records: Array<StoredRecord<unknown>>,
    items: Array<{id: string; updatedAt: number}>,
  ) => {
    const versions = new Map(items.map((item) => [item.id, item.updatedAt]));
    return (
      records.length !== items.length ||
      records.some((rec) => versions.get(rec.id) !== rec.updatedAt)
    );
  };
  return (
    differs(await db.getAll('notebooks'), notebooks) ||
    differs(await db.getAll('notes'), notes)
  );
}

export async function initializeAndLoadUnencrypted(): Promise<{
  locked: boolean;
  security: SecurityMeta;
  notebooks: Notebook[];
  notes: Note[];
  recentSymbols: string[];
  trashPreferences: TrashPreferences;
}> {
  const db = await getDB();
  const security = await getSecurityMeta();
  const recentSymbols = await getRecentSymbols();
  const trashPreferences = await getTrashPreferences();

  if (security.enabled) {
    return {
      locked: true,
      security,
      notebooks: [],
      notes: [],
      recentSymbols,
      trashPreferences,
    };
  }

  const initRow = await db.get('meta', 'initialized');
  const existingNotebooks = await db.getAll('notebooks');
  const existingNotes = await db.getAll('notes');

  if (!initRow && existingNotebooks.length === 0 && existingNotes.length === 0) {
    const starter = createStarterData();
    const tx = db.transaction(['notebooks', 'notes', 'meta'], 'readwrite');
    for (const nb of starter.notebooks) {
      await tx.objectStore('notebooks').put({
        id: nb.id,
        updatedAt: nb.updatedAt,
        encrypted: false,
        data: nb,
      });
    }
    for (const note of starter.notes) {
      await tx.objectStore('notes').put({
        id: note.id,
        updatedAt: note.updatedAt,
        encrypted: false,
        data: note,
      });
    }
    await tx.objectStore('meta').put({key: 'initialized', value: true});
    await tx.done;

    return {
      locked: false,
      security,
      notebooks: starter.notebooks,
      notes: starter.notes,
      recentSymbols,
      trashPreferences,
    };
  }

  const {notebooks, notes} = await readLibrary(null);

  return {
    locked: false,
    security,
    notebooks,
    notes,
    recentSymbols,
    trashPreferences,
  };
}

export async function unlockVaultWithPassphrase(passphrase: string): Promise<{
  key: CryptoKey;
  notebooks: Notebook[];
  notes: Note[];
  security: SecurityMeta;
}> {
  const security = await getSecurityMeta();
  if (!security.enabled || !security.salt) {
    throw new Error('Vault lock is not enabled.');
  }

  const saltBytes = base64ToBytes(security.salt);
  const key = await deriveAesKey(passphrase, saltBytes, security.iterations);
  const valid = await verifyKey(
    key,
    security.verifierIv,
    security.verifierCiphertext,
  );
  if (!valid) {
    throw new Error('Incorrect passphrase or PIN. Please try again.');
  }

  const {notebooks, notes} = await readLibrary(key);

  return {key, notebooks, notes, security};
}

export async function saveNotebook(
  notebook: Notebook,
  vaultKey: CryptoKey | null,
): Promise<void> {
  const db = await getDB();
  const encoded = await encodeRecord(notebook, vaultKey);
  await db.put('notebooks', encoded);
}

export async function deleteNotebookRecord(notebookId: string): Promise<void> {
  const db = await getDB();
  await db.delete('notebooks', notebookId);
}

export async function saveNote(
  note: Note,
  vaultKey: CryptoKey | null,
): Promise<void> {
  const db = await getDB();
  const encoded = await encodeRecord(note, vaultKey);
  await db.put('notes', encoded);
}

export async function saveManyNotes(
  notes: Note[],
  vaultKey: CryptoKey | null,
): Promise<void> {
  const db = await getDB();
  const encodedList = await Promise.all(
    notes.map((n) => encodeRecord(n, vaultKey)),
  );
  const tx = db.transaction('notes', 'readwrite');
  for (const rec of encodedList) {
    await tx.store.put(rec);
  }
  await tx.done;
}

export async function deleteNoteRecord(noteId: string): Promise<void> {
  const db = await getDB();
  await db.delete('notes', noteId);
}

export async function saveImageRecord(
  image: StoredImage,
  vaultKey: CryptoKey | null,
): Promise<void> {
  const db = await getDB();
  const encoded = await encodeRecord(image, vaultKey);
  await db.put('images', encoded);
}

export async function getImageRecord(
  imageId: string,
  vaultKey: CryptoKey | null,
): Promise<StoredImage | null> {
  const db = await getDB();
  const rec = await db.get('images', imageId);
  if (!rec) return null;
  return decodeRecord(rec, vaultKey);
}

export async function getAllImageRecords(
  vaultKey: CryptoKey | null,
): Promise<StoredImage[]> {
  const db = await getDB();
  const records = await db.getAll('images');
  return Promise.all(records.map((rec) => decodeRecord(rec, vaultKey)));
}

export async function deleteImageRecord(imageId: string): Promise<void> {
  const db = await getDB();
  await db.delete('images', imageId);
}

export async function getSnapshotsForNote(
  noteId: string,
  vaultKey: CryptoKey | null,
): Promise<NoteSnapshot[]> {
  const db = await getDB();
  const records = await db.getAllFromIndex('snapshots', 'by-noteId', noteId);
  const decoded = await Promise.all(
    records.map((rec) => decodeRecord(rec, vaultKey)),
  );
  return sortSnapshotsNewestFirst(decoded);
}

export async function saveSnapshotWithCap(
  snapshot: NoteSnapshot,
  vaultKey: CryptoKey | null,
  maxCount: number = MAX_SNAPSHOTS_PER_NOTE,
): Promise<NoteSnapshot[]> {
  const db = await getDB();
  const encoded = await encodeRecord(snapshot, vaultKey, snapshot.noteId);
  await db.put('snapshots', encoded);

  const all = await getSnapshotsForNote(snapshot.noteId, vaultKey);
  const {kept, deleteIds} = pruneSnapshotsForNote(all, maxCount);
  if (deleteIds.length > 0) {
    const tx = db.transaction('snapshots', 'readwrite');
    for (const id of deleteIds) {
      await tx.store.delete(id);
    }
    await tx.done;
  }
  return kept;
}

export async function deleteSnapshotsForNote(noteId: string): Promise<void> {
  const db = await getDB();
  const keys = await db.getAllKeysFromIndex('snapshots', 'by-noteId', noteId);
  if (keys.length === 0) return;
  const tx = db.transaction('snapshots', 'readwrite');
  for (const key of keys) {
    await tx.store.delete(key);
  }
  await tx.done;
}

export async function enableOrChangeVaultPassphrase(options: {
  currentVaultKey: CryptoKey | null;
  newPassphrase: string;
  autoLockMinutes: AutoLockMinutes;
  notebooks: Notebook[];
  notes: Note[];
}): Promise<{key: CryptoKey; security: SecurityMeta}> {
  const salt = randomBytes(16);
  const key = await deriveAesKey(
    options.newPassphrase,
    salt,
    PBKDF2_ITERATIONS,
  );
  const {verifierIv, verifierCiphertext} = await createKeyVerifier(key);

  const security: SecurityMeta = {
    enabled: true,
    salt: bytesToBase64(salt),
    iterations: PBKDF2_ITERATIONS,
    verifierIv,
    verifierCiphertext,
    autoLockMinutes: options.autoLockMinutes,
  };

  const db = await getDB();
  const rawImages = await db.getAll('images');
  const rawSnapshots = await db.getAll('snapshots');

  const decodedImages = await Promise.all(
    rawImages.map((rec) => decodeRecord(rec, options.currentVaultKey)),
  );
  const decodedSnapshots = await Promise.all(
    rawSnapshots.map((rec) => decodeRecord(rec, options.currentVaultKey)),
  );

  const encodedNotebooks = await Promise.all(
    options.notebooks.map((nb) => encodeRecord(nb, key)),
  );
  const encodedNotes = await Promise.all(
    options.notes.map((n) => encodeRecord(n, key)),
  );
  const encodedImages = await Promise.all(
    decodedImages.map((img) => encodeRecord(img, key)),
  );
  const encodedSnapshots = await Promise.all(
    decodedSnapshots.map((snap) => encodeRecord(snap, key, snap.noteId)),
  );

  const tx = db.transaction(
    ['notebooks', 'notes', 'images', 'snapshots', 'meta'],
    'readwrite',
  );
  await tx.objectStore('notebooks').clear();
  for (const nb of encodedNotebooks) {
    await tx.objectStore('notebooks').put(nb);
  }
  await tx.objectStore('notes').clear();
  for (const n of encodedNotes) {
    await tx.objectStore('notes').put(n);
  }
  await tx.objectStore('images').clear();
  for (const img of encodedImages) {
    await tx.objectStore('images').put(img);
  }
  await tx.objectStore('snapshots').clear();
  for (const snap of encodedSnapshots) {
    await tx.objectStore('snapshots').put(snap);
  }
  await tx.objectStore('meta').put({key: 'security', value: security});
  await tx.objectStore('meta').put({key: 'initialized', value: true});
  await tx.done;

  return {key, security};
}

export async function disableVaultPassphrase(options: {
  currentVaultKey: CryptoKey | null;
  notebooks: Notebook[];
  notes: Note[];
}): Promise<SecurityMeta> {
  const security: SecurityMeta = {...DEFAULT_SECURITY_META};
  const db = await getDB();
  const rawImages = await db.getAll('images');
  const rawSnapshots = await db.getAll('snapshots');

  const decodedImages = await Promise.all(
    rawImages.map((rec) => decodeRecord(rec, options.currentVaultKey)),
  );
  const decodedSnapshots = await Promise.all(
    rawSnapshots.map((rec) => decodeRecord(rec, options.currentVaultKey)),
  );

  const encodedNotebooks = await Promise.all(
    options.notebooks.map((nb) => encodeRecord(nb, null)),
  );
  const encodedNotes = await Promise.all(
    options.notes.map((n) => encodeRecord(n, null)),
  );
  const encodedImages = await Promise.all(
    decodedImages.map((img) => encodeRecord(img, null)),
  );
  const encodedSnapshots = await Promise.all(
    decodedSnapshots.map((snap) => encodeRecord(snap, null, snap.noteId)),
  );

  const tx = db.transaction(
    ['notebooks', 'notes', 'images', 'snapshots', 'meta'],
    'readwrite',
  );
  await tx.objectStore('notebooks').clear();
  for (const nb of encodedNotebooks) {
    await tx.objectStore('notebooks').put(nb);
  }
  await tx.objectStore('notes').clear();
  for (const n of encodedNotes) {
    await tx.objectStore('notes').put(n);
  }
  await tx.objectStore('images').clear();
  for (const img of encodedImages) {
    await tx.objectStore('images').put(img);
  }
  await tx.objectStore('snapshots').clear();
  for (const snap of encodedSnapshots) {
    await tx.objectStore('snapshots').put(snap);
  }
  await tx.objectStore('meta').put({key: 'security', value: security});
  await tx.done;

  return security;
}

export async function replaceAllData(
  data: BackupData,
  vaultKey: CryptoKey | null,
): Promise<void> {
  const encodedNotebooks = await Promise.all(
    data.notebooks.map((nb) => encodeRecord(nb, vaultKey)),
  );
  const encodedNotes = await Promise.all(
    data.notes.map((n) => encodeRecord(n, vaultKey)),
  );
  const encodedImages = await Promise.all(
    (data.images ?? []).map((img) => encodeRecord(img, vaultKey)),
  );

  const db = await getDB();
  const tx = db.transaction(
    ['notebooks', 'notes', 'images', 'snapshots', 'meta'],
    'readwrite',
  );
  tx.done.catch(() => undefined);
  try {
    await tx.objectStore('notebooks').clear();
    for (const nb of encodedNotebooks) {
      await tx.objectStore('notebooks').put(nb);
    }
    await tx.objectStore('notes').clear();
    for (const n of encodedNotes) {
      await tx.objectStore('notes').put(n);
    }
    await tx.objectStore('images').clear();
    for (const img of encodedImages) {
      await tx.objectStore('images').put(img);
    }
    await tx.objectStore('snapshots').clear();
    await tx.objectStore('meta').put({key: 'initialized', value: true});
  } catch (err) {
    // A damaged backup must not leave the old notes already cleared
    tx.abort();
    throw err;
  }
  await tx.done;
}

export async function mergeBackupData(
  current: BackupData,
  incoming: BackupData,
  vaultKey: CryptoKey | null,
): Promise<BackupData> {
  const nbMap = new Map<string, Notebook>();
  for (const nb of current.notebooks) nbMap.set(nb.id, nb);
  for (const nb of incoming.notebooks) {
    const existing = nbMap.get(nb.id);
    if (!existing || nb.updatedAt >= existing.updatedAt) {
      nbMap.set(nb.id, nb);
    }
  }

  const noteMap = new Map<string, Note>();
  for (const n of current.notes) noteMap.set(n.id, n);
  for (const n of incoming.notes) {
    const existing = noteMap.get(n.id);
    if (!existing || n.updatedAt >= existing.updatedAt) {
      noteMap.set(n.id, n);
    }
  }

  const existingImages = await getAllImageRecords(vaultKey);
  const imgMap = new Map<string, StoredImage>();
  for (const img of existingImages) imgMap.set(img.id, img);
  for (const img of incoming.images ?? []) {
    const existing = imgMap.get(img.id);
    if (!existing || img.updatedAt >= existing.updatedAt) {
      imgMap.set(img.id, img);
    }
  }

  const mergedNotebooks = Array.from(nbMap.values());
  const mergedNotes = Array.from(noteMap.values());
  const mergedImages = Array.from(imgMap.values());

  const encodedNotebooks = await Promise.all(
    mergedNotebooks.map((nb) => encodeRecord(nb, vaultKey)),
  );
  const encodedNotes = await Promise.all(
    mergedNotes.map((n) => encodeRecord(n, vaultKey)),
  );
  const encodedImages = await Promise.all(
    mergedImages.map((img) => encodeRecord(img, vaultKey)),
  );

  const db = await getDB();
  const tx = db.transaction(['notebooks', 'notes', 'images', 'meta'], 'readwrite');
  await tx.objectStore('notebooks').clear();
  for (const nb of encodedNotebooks) {
    await tx.objectStore('notebooks').put(nb);
  }
  await tx.objectStore('notes').clear();
  for (const n of encodedNotes) {
    await tx.objectStore('notes').put(n);
  }
  await tx.objectStore('images').clear();
  for (const img of encodedImages) {
    await tx.objectStore('images').put(img);
  }
  await tx.objectStore('meta').put({key: 'initialized', value: true});
  await tx.done;

  return {
    notebooks: mergedNotebooks,
    notes: mergedNotes,
    images: mergedImages,
  };
}

/**
 * Record counts for the storage meter. Works while the vault is locked.
 */
export async function getStorageRecordCounts(): Promise<{
  noteCount: number;
  imageCount: number;
}> {
  const db = await getDB();
  const [noteCount, imageCount] = await Promise.all([
    db.count('notes'),
    db.count('images'),
  ]);
  return {noteCount, imageCount};
}


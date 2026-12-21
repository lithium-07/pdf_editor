import { openDB } from 'idb';

const DB_NAME = 'pdf-editor-db';
const DB_VERSION = 1;

const STORES = {
  DOCUMENTS: 'documents',
  SIGNATURES: 'signatures',
  DRAFTS: 'drafts', // legacy, unused: annotations now live on the document record
};

let dbPromise;
function getDB() {
  dbPromise ??= openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORES.DOCUMENTS)) {
        const docStore = db.createObjectStore(STORES.DOCUMENTS, { keyPath: 'id' });
        docStore.createIndex('name', 'name');
        docStore.createIndex('createdAt', 'createdAt');
      }
      if (!db.objectStoreNames.contains(STORES.SIGNATURES)) {
        const sigStore = db.createObjectStore(STORES.SIGNATURES, { keyPath: 'id' });
        sigStore.createIndex('name', 'name');
        sigStore.createIndex('createdAt', 'createdAt');
      }
      if (!db.objectStoreNames.contains(STORES.DRAFTS)) {
        const draftStore = db.createObjectStore(STORES.DRAFTS, { keyPath: 'id' });
        draftStore.createIndex('documentId', 'documentId');
        draftStore.createIndex('updatedAt', 'updatedAt');
      }
    },
  });
  return dbPromise;
}

export function newRecordId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/**
 * A document record holds everything needed to resume editing:
 * { id, name, size, pageCount, data (current PDF bytes), annotations (per page),
 *   createdAt, updatedAt }
 */
export async function saveDocument(doc) {
  const db = await getDB();
  const now = new Date().toISOString();
  const record = { ...doc, id: doc.id || newRecordId(), createdAt: doc.createdAt || now, updatedAt: now };
  await db.put(STORES.DOCUMENTS, record);
  return record;
}

export async function getDocument(id) {
  return (await getDB()).get(STORES.DOCUMENTS, id);
}

// Most recently edited first.
export async function getAllDocuments() {
  const docs = await (await getDB()).getAll(STORES.DOCUMENTS);
  return docs.sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
}

export async function deleteDocument(id) {
  const db = await getDB();
  await db.delete(STORES.DOCUMENTS, id);
  const drafts = await db.getAllFromIndex(STORES.DRAFTS, 'documentId', id);
  await Promise.all(drafts.map(d => db.delete(STORES.DRAFTS, d.id)));
}

export async function saveSignature(sig) {
  const db = await getDB();
  const record = { ...sig, id: sig.id || newRecordId(), createdAt: sig.createdAt || new Date().toISOString() };
  await db.put(STORES.SIGNATURES, record);
  return record;
}

export async function getAllSignatures() {
  return (await getDB()).getAll(STORES.SIGNATURES);
}

export async function deleteSignature(id) {
  await (await getDB()).delete(STORES.SIGNATURES, id);
}

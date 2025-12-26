import { openDB } from 'idb';

const DB_NAME = 'pdf-editor-db';
const DB_VERSION = 1;

const STORES = {
  DOCUMENTS: 'documents',
  SIGNATURES: 'signatures',
  DRAFTS: 'drafts'
};

async function getDB() {
  return openDB(DB_NAME, DB_VERSION, {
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
    }
  });
}

export async function saveDocument(doc) {
  const db = await getDB();
  const id = doc.id || crypto.randomUUID();
  const record = {
    ...doc,
    id,
    createdAt: doc.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  await db.put(STORES.DOCUMENTS, record);
  return record;
}

export async function getDocument(id) {
  const db = await getDB();
  return db.get(STORES.DOCUMENTS, id);
}

export async function getAllDocuments() {
  const db = await getDB();
  return db.getAllFromIndex(STORES.DOCUMENTS, 'createdAt');
}

export async function deleteDocument(id) {
  const db = await getDB();
  await db.delete(STORES.DOCUMENTS, id);
}

export async function saveSignature(sig) {
  const db = await getDB();
  const id = sig.id || crypto.randomUUID();
  const record = {
    ...sig,
    id,
    createdAt: sig.createdAt || new Date().toISOString()
  };
  await db.put(STORES.SIGNATURES, record);
  return record;
}

export async function getAllSignatures() {
  const db = await getDB();
  return db.getAll(STORES.SIGNATURES);
}

export async function deleteSignature(id) {
  const db = await getDB();
  await db.delete(STORES.SIGNATURES, id);
}

export async function saveDraft(draft) {
  const db = await getDB();
  const id = draft.id || crypto.randomUUID();
  const record = {
    ...draft,
    id,
    updatedAt: new Date().toISOString()
  };
  await db.put(STORES.DRAFTS, record);
  return record;
}

export async function getDraftByDocumentId(documentId) {
  const db = await getDB();
  const drafts = await db.getAllFromIndex(STORES.DRAFTS, 'documentId', documentId);
  return drafts[0] || null;
}

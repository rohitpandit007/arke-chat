
import { MessageEnvelopeV1, EncryptedMessage, UserProfile } from '../types';

/**
 * SENIOR SECURITY ARCHITECT NOTE:
 * We use IndexedDB as a local Secure Vault.
 * This service implements the core cryptographic primitives and the local 
 * persistence layer for the Arke security model.
 */

const DB_NAME = 'arke_vault';
const STORE_IDENTITY = 'identity';
const STORE_CONTACTS = 'contacts';
const STORE_MESSAGES = 'messages';
const STORE_REPLAY = 'replay_cache';

const MAX_REPLAY_CACHE_SIZE = 500;
const STALE_ACK_THRESHOLD = 60000;

const getDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 5);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_IDENTITY)) db.createObjectStore(STORE_IDENTITY);
      if (!db.objectStoreNames.contains(STORE_CONTACTS)) db.createObjectStore(STORE_CONTACTS, { keyPath: 'username' });
      if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
        const msgStore = db.createObjectStore(STORE_MESSAGES, { keyPath: 'id' });
        msgStore.createIndex('peer', 'peer_id');
        msgStore.createIndex('status', 'status');
      }
      if (!db.objectStoreNames.contains(STORE_REPLAY)) {
        db.createObjectStore(STORE_REPLAY, { keyPath: 'peer_id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

// --- SECURITY LOGGING ---
const secLog = (lvl: 'INFO' | 'WARN' | 'FAIL', msg: string, data?: any) => {
  const prefix = `[SECURITY:${lvl}]`;
  if (lvl === 'FAIL') console.error(prefix, msg, data);
  else if (lvl === 'WARN') console.warn(prefix, msg, data);
  else console.info(prefix, msg);
};

// --- IDEMPOTENCY & REPLAY PROTECTION ---

export const checkAndCacheMessageId = async (peerId: string, messageId: string): Promise<boolean> => {
  const db = await getDB();
  const tx = db.transaction(STORE_REPLAY, 'readwrite');
  const store = tx.objectStore(STORE_REPLAY);

  const record: { peer_id: string, seen_ids: string[] } = await new Promise((res) => {
    const req = store.get(peerId);
    req.onsuccess = () => res(req.result || { peer_id: peerId, seen_ids: [] });
  });

  if (record.seen_ids.includes(messageId)) {
    secLog('WARN', 'REPLAY_DETECTION: Dropping duplicated message ID', { peerId, messageId });
    return false;
  }

  record.seen_ids.push(messageId);
  if (record.seen_ids.length > MAX_REPLAY_CACHE_SIZE) record.seen_ids.shift();

  store.put(record);
  return new Promise((resolve) => { tx.oncomplete = () => resolve(true); });
};

// --- QUEUE MANAGEMENT ---

export const getPendingOutboundMessages = async (): Promise<EncryptedMessage[]> => {
  const db = await getDB();
  const tx = db.transaction(STORE_MESSAGES, 'readwrite');
  const store = tx.objectStore(STORE_MESSAGES);
  const index = store.index('status');
  const now = Date.now();

  const sentReq = index.getAll('sent');
  const sentMessages: EncryptedMessage[] = await new Promise((res) => { sentReq.onsuccess = () => res(sentReq.result); });

  for (const msg of sentMessages) {
    if (msg.lastRetry && now - msg.lastRetry > STALE_ACK_THRESHOLD) {
      msg.status = 'pending';
      msg.retryCount += 1;
      msg.lastRetry = now;
      store.put(msg);
    }
  }

  return new Promise((resolve) => {
    const req = index.getAll('pending');
    req.onsuccess = () => {
      const filtered = (req.result as EncryptedMessage[]).filter(msg => {
        if (!msg.lastRetry) return true;
        const delay = Math.min(Math.pow(2, msg.retryCount) * 1000, 60000);
        return now - msg.lastRetry > delay;
      });
      resolve(filtered);
    };
  });
};

export const updateMessageStatus = async (msgId: string, status: 'sent' | 'delivered' | 'decryption_failed'): Promise<void> => {
  const db = await getDB();
  const tx = db.transaction(STORE_MESSAGES, 'readwrite');
  const store = tx.objectStore(STORE_MESSAGES);
  const req = store.get(msgId);
  req.onsuccess = () => {
    const data = req.result as EncryptedMessage;
    if (data) {
      data.status = status;
      data.lastRetry = Date.now();
      store.put(data);
    }
  };
  return new Promise((res) => { tx.oncomplete = () => res(); });
};

export const incrementRetryCount = async (msgId: string): Promise<void> => {
  const db = await getDB();
  const tx = db.transaction(STORE_MESSAGES, 'readwrite');
  const store = tx.objectStore(STORE_MESSAGES);
  const req = store.get(msgId);
  req.onsuccess = () => {
    const data = req.result as EncryptedMessage;
    if (data) {
      data.retryCount = (data.retryCount || 0) + 1;
      data.lastRetry = Date.now();
      store.put(data);
    }
  };
  return new Promise((res) => { tx.oncomplete = () => res(); });
};

// --- IDENTITY & VAULT ---

export const generateIdentityKeys = async (): Promise<{ publicKey: CryptoKey; privateKey: CryptoKey }> => {
  return await window.crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey", "deriveBits"]);
};

export const saveIdentityToVault = async (username: string, publicKey: CryptoKey, privateKey: CryptoKey): Promise<void> => {
  const db = await getDB();
  const tx = db.transaction(STORE_IDENTITY, 'readwrite');
  const store = tx.objectStore(STORE_IDENTITY);
  store.put(username, 'username');
  store.put(publicKey, 'publicKey');
  store.put(privateKey, 'privateKey');
  return new Promise((resolve) => { tx.oncomplete = () => resolve(); });
};

export const loadIdentityFromVault = async (): Promise<{ username: string; publicKey: CryptoKey; privateKey: CryptoKey } | null> => {
  const db = await getDB();
  const tx = db.transaction(STORE_IDENTITY, 'readonly');
  const store = tx.objectStore(STORE_IDENTITY);
  const get = (key: string): Promise<any> => new Promise((res) => {
    const req = store.get(key);
    req.onsuccess = () => res(req.result);
  });
  const username = await get('username');
  const publicKey = await get('publicKey');
  const privateKey = await get('privateKey');
  return (!username || !publicKey || !privateKey) ? null : { username, publicKey, privateKey };
};

export const saveContact = async (contact: UserProfile): Promise<void> => {
  const db = await getDB();
  const tx = db.transaction(STORE_CONTACTS, 'readwrite');
  const store = tx.objectStore(STORE_CONTACTS);
  store.put(contact);
  return new Promise((resolve) => { tx.oncomplete = () => resolve(); });
};

export const getContactByUsername = async (username: string): Promise<UserProfile | null> => {
  const db = await getDB();
  const tx = db.transaction(STORE_CONTACTS, 'readonly');
  const store = tx.objectStore(STORE_CONTACTS);
  return new Promise((resolve) => {
    const req = store.get(username);
    req.onsuccess = () => resolve(req.result || null);
  });
};

export const deleteContact = async (username: string): Promise<void> => {
  const db = await getDB();
  const tx = db.transaction(STORE_CONTACTS, 'readwrite');
  const store = tx.objectStore(STORE_CONTACTS);
  store.delete(username);
  return new Promise((resolve) => { tx.oncomplete = () => resolve(); });
};

export const getContacts = async (): Promise<UserProfile[]> => {
  const db = await getDB();
  const tx = db.transaction(STORE_CONTACTS, 'readonly');
  const store = tx.objectStore(STORE_CONTACTS);
  return new Promise((resolve) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result);
  });
};

export const saveMessageToVault = async (message: any): Promise<void> => {
  const db = await getDB();
  const tx = db.transaction(STORE_MESSAGES, 'readwrite');
  const store = tx.objectStore(STORE_MESSAGES);
  store.put(message);
  return new Promise((resolve) => { tx.oncomplete = () => resolve(); });
};

export const getMessagesForPeer = async (peerId: string): Promise<any[]> => {
  const db = await getDB();
  const tx = db.transaction(STORE_MESSAGES, 'readonly');
  const store = tx.objectStore(STORE_MESSAGES);
  const index = store.index('peer');
  return new Promise((resolve) => {
    const req = index.getAll(peerId);
    req.onsuccess = () => {
      const results = req.result.sort((a: any, b: any) => a.timestamp - b.timestamp);
      resolve(results);
    };
  });
};

// --- CRYPTO PRIMITIVES ---

export const deriveFingerprintFromB64 = async (base64: string): Promise<string> => {
  const binary = b64Decode(base64);
  const hashBuffer = await window.crypto.subtle.digest("SHA-256", binary);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  return hex.match(/.{1,4}/g)?.join('-').toUpperCase() || hex;
};

export const deriveFingerprint = async (publicKey: CryptoKey): Promise<string> => {
  const exported = await window.crypto.subtle.exportKey("spki", publicKey);
  const hashBuffer = await window.crypto.subtle.digest("SHA-256", exported);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  return hex.match(/.{1,4}/g)?.join('-').toUpperCase() || hex;
};

export const exportPublicKey = async (key: CryptoKey): Promise<string> => {
  const exported = await window.crypto.subtle.exportKey("spki", key);
  return b64Encode(exported);
};

export const importPublicKey = async (base64Key: string): Promise<CryptoKey> => {
  const binaryKey = b64Decode(base64Key);
  return await window.crypto.subtle.importKey("spki", binaryKey, { name: "ECDH", namedCurve: "P-256" }, true, []);
};

export const deriveSharedSecret = async (privateKey: CryptoKey, publicKey: CryptoKey): Promise<CryptoKey> => {
  return await window.crypto.subtle.deriveKey({ name: "ECDH", public: publicKey }, privateKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
};

export const encryptEnvelope = async (sharedKey: CryptoKey, envelope: MessageEnvelopeV1): Promise<{ payload: string; iv: string }> => {
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(envelope));
  const encrypted = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, sharedKey, encoded);
  return { payload: b64Encode(encrypted), iv: b64Encode(iv) };
};

/**
 * DECRYPT ENVELOPE
 * Implements strict MAC verification and routing checks.
 * NEVER FAILS SILENTLY: Throws specific errors for UI notification.
 */
export const decryptEnvelope = async (sharedKey: CryptoKey, payload: string, iv: string, expectedFrom: string, expectedTo: string): Promise<MessageEnvelopeV1> => {
  try {
    const decrypted = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64Decode(iv) },
      sharedKey,
      b64Decode(payload)
    );

    const decoded = new TextDecoder().decode(decrypted);
    const envelope = JSON.parse(decoded) as MessageEnvelopeV1;

    // Routing Check
    if (envelope.from !== expectedFrom || envelope.to !== expectedTo) {
      secLog('FAIL', 'ROUTING_VIOLATION: Metadata in envelope mismatch expected context', { envelope, expectedFrom, expectedTo });
      throw new Error("ROUTING_VIOLATION");
    }

    return envelope;
  } catch (e: any) {
    if (e.name === 'OperationError') {
      secLog('FAIL', 'INTEGRITY_VIOLATION: AES-GCM MAC check failed. Data is tampered or keys mismatched.');
      throw new Error("INTEGRITY_VIOLATION");
    }
    if (e.message === "ROUTING_VIOLATION") throw e;

    secLog('FAIL', 'STRUCTURAL_FAILURE: Failed to decode envelope JSON after decryption.', e);
    throw new Error("STRUCTURAL_FAILURE");
  }
};

function b64Encode(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function b64Decode(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

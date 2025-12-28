
export type EnvelopeType = 'msg' | 'ack';

/**
 * MESSAGE ENVELOPE V1
 * This is the plaintext structure that is encrypted.
 */
export interface MessageEnvelopeV1 {
  v: 1;               // Version Number
  id: string;         // Unique Message ID (UUID)
  from: string;       // Sender Fingerprint
  to: string;         // Recipient Fingerprint
  ts: number;         // Coarse Timestamp (Minute-level)
  type: EnvelopeType; // Action type
  body: string;       // Actual message content or referenced ID for ACKs
}

export interface UserProfile {
  id: string;         // Unique ID (typically the fingerprint)
  username: string;   // User handle
  public_key: string; // Base64 encoded public key
  is_pinned?: boolean; // Whether the user has manually verified this identity
  identity_conflict?: boolean; // Flagged if a different key was attempted for this handle
}

/**
 * TRANSPORT BLOB
 */
export interface EncryptedMessage {
  id: string;
  version: number;
  sender_id: string;      // Public Fingerprint (Routing)
  recipient_id: string;   // Public Fingerprint (Routing)
  peer_id: string;        // Local reference for indexing
  payload: string;        // Base64 (Ciphertext + AuthTag) of MessageEnvelopeV1
  iv: string;             // Base64 Nonce
  timestamp: number;      // Unix timestamp (Coarse)
  status: 'pending' | 'sent' | 'delivered' | 'decryption_failed';
  retryCount: number;    // For exponential backoff
  lastRetry?: number;     // Timestamp of last attempt
  ack_for?: string;       // Optional reference to a message ID being acknowledged
}

export interface LocalIdentity {
  publicKey: CryptoKey;
  privateKey: CryptoKey;
  publicKeyBase64: string;
  fingerprint: string;
}

export enum AppState {
  LOADING = 'LOADING',
  AUTH = 'AUTH',
  VERIFY = 'VERIFY',
  DASHBOARD = 'DASHBOARD',
  CHAT = 'CHAT',
  SPECS = 'SPECS'
}

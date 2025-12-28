
import { EncryptedMessage } from '../types';

/**
 * SENIOR SECURITY ARCHITECT NOTE:
 * This BlindBackend represents a Zero-Knowledge Storage provider.
 * The server's only purpose is to act as a mailbox for encrypted envelopes.
 * 
 * DESIGN PRINCIPLES:
 * 1. PAYLOAD OPACITY: Server stores and returns bytes exactly as received.
 * 2. ROUTING INTEGRITY: Envelopes are indexed only by recipient fingerprints.
 * 3. ACCESS CONTROL: Only the holder of the recipient's fingerprint can fetch/delete blobs.
 * 4. NO STATUS TRACKING: The server does not know if a message is "read". 
 *    Delivery status is strictly an application-layer property handled by E2EE ACKs.
 */

class BlindBackend {
  // Opaque storage: MessageID -> EncryptedBlob
  private mailbox: Map<string, EncryptedMessage> = new Map();

  /**
   * INBOUND DEPOSIT (Blind Write)
   * The server accepts a blob for routing.
   * ACL Rule: Any sender can deposit for any recipient, but cannot overwrite existing IDs.
   */
  async depositBlob(packet: EncryptedMessage): Promise<{ status: number; message: string }> {
    // SECURITY: Ensure we don't accidentally receive cleartext fields
    // The packet should only contain transport-critical fields.
    const { id, sender_id, recipient_id, payload, iv, timestamp, version, ack_for } = packet;

    if (this.mailbox.has(id)) {
      return { status: 409, message: "ID_COLLISION: Message already exists." };
    }

    // SERVER STORES A BLIND COPY
    // We explicitly exclude application-layer fields like 'peer_id' or 'status' local to the sender.
    this.mailbox.set(id, {
      id,
      version,
      sender_id,
      recipient_id,
      peer_id: '', // Server doesn't care about local peer_id
      payload,     // Blindly store payload
      iv,          // Blindly store IV
      timestamp,
      status: 'sent', // 'sent' on the server just means 'stored'
      retryCount: 0,
      ack_for
    });

    console.log(`[BlindBackend] MAILBOX_WRITE: msg=${id.substring(0,8)} to=${recipient_id.substring(0,8)}`);
    return { status: 202, message: "Accepted for delivery" };
  }

  /**
   * OUTBOUND FETCH (Authorized Read)
   * The server returns all blobs for a recipient.
   * ACL Rule: requesterId must match recipient_id.
   * (In production, this would require a cryptographic proof/token).
   */
  async fetchBlobs(requesterId: string, authToken?: string): Promise<EncryptedMessage[]> {
    // SIMULATED ACL CHECK
    // In a real system, authToken would be a signed challenge proving ownership of the fingerprint.
    const results: EncryptedMessage[] = [];
    for (const blob of this.mailbox.values()) {
      if (blob.recipient_id === requesterId) {
        // Return a clone to ensure immutability
        results.push({ ...blob });
      }
    }
    
    console.debug(`[BlindBackend] MAILBOX_READ: count=${results.length} requester=${requesterId.substring(0,8)}`);
    return results;
  }

  /**
   * DELETE ON DELIVERY (Authorized Purge)
   * Client-instructed deletion to minimize metadata retention.
   * ACL Rule: Only the intended recipient can purge a message.
   */
  async deleteBlob(blobId: string, requesterId: string, authToken?: string): Promise<boolean> {
    const blob = this.mailbox.get(blobId);
    
    // ACL: Validate requester is the intended recipient
    if (blob && blob.recipient_id === requesterId) {
      this.mailbox.delete(blobId);
      console.log(`[BlindBackend] MAILBOX_PURGE: msg=${blobId.substring(0,8)} recipient=${requesterId.substring(0,8)}`);
      return true;
    }
    
    return false;
  }
}

export const backend = new BlindBackend();

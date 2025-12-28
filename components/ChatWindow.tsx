
import React, { useState, useEffect, useRef } from 'react';
import { UserProfile, LocalIdentity, EncryptedMessage, MessageEnvelopeV1 } from '../types';
import { ChevronLeft, Send, Shield, Lock, ShieldCheck, Clock, Check, CheckCheck, WifiOff, Terminal, ShieldAlert, CheckCircle2, AlertTriangle, XCircle, Loader2, ShieldX, EyeOff, ShieldOff } from 'lucide-react';
import { 
  importPublicKey, 
  deriveSharedSecret, 
  encryptEnvelope, 
  decryptEnvelope, 
  saveMessageToVault, 
  getMessagesForPeer,
  checkAndCacheMessageId,
  getPendingOutboundMessages,
  updateMessageStatus,
  deriveFingerprintFromB64,
  incrementRetryCount,
  getContactByUsername
} from '../services/crypto';
import { backend } from '../services/backend';

interface ChatWindowProps {
  currentUser: UserProfile;
  identity: LocalIdentity;
  peer: UserProfile;
  onBack: () => void;
}

interface UIMessage extends EncryptedMessage {
  decryptedContent?: string;
  isInspected?: boolean;
  isReplayAttack?: boolean;
  integrityError?: string;
  envelopeType?: 'msg' | 'ack';
}

const ChatWindow: React.FC<ChatWindowProps> = ({ currentUser, identity, peer, onBack }) => {
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sharedKey, setSharedKey] = useState<CryptoKey | null>(null);
  const [isNegotiating, setIsNegotiating] = useState(true);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [keyMismatch, setKeyMismatch] = useState<string | null>(null);
  const [identityConflict, setIdentityConflict] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const syncTimerRef = useRef<number | null>(null);

  const getCoarseTimestamp = () => Math.floor(Date.now() / 60000) * 60000;

  useEffect(() => {
    const syncLoop = async () => {
      if (!navigator.onLine || keyMismatch || identityConflict) return;
      
      const pending = await getPendingOutboundMessages();
      for (const msg of pending) {
        try {
          const response = await backend.depositBlob(msg);
          if (response.status === 202 || response.status === 409) {
            await updateMessageStatus(msg.id, 'sent');
            setMessages(prev => prev.map(m => m.id === msg.id ? { ...m, status: 'sent' } : m));
          } else {
            await incrementRetryCount(msg.id);
          }
        } catch (e) {
          console.error("Outbound transport failed", e);
          await incrementRetryCount(msg.id);
        }
      }

      try {
        const inboundBlobs = await backend.fetchBlobs(identity.fingerprint);
        for (const blob of inboundBlobs) {
          if (blob.sender_id === peer.id) {
            await receivePacket(blob);
            await backend.deleteBlob(blob.id, identity.fingerprint);
          }
        }
      } catch (e) {
        console.error("Inbound polling failed", e);
      }
    };

    const handleNetworkChange = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', handleNetworkChange);
    window.addEventListener('offline', handleNetworkChange);
    
    syncLoop();
    syncTimerRef.current = window.setInterval(syncLoop, 3000);
    
    return () => {
      window.removeEventListener('online', handleNetworkChange);
      window.removeEventListener('offline', handleNetworkChange);
      if (syncTimerRef.current) clearInterval(syncTimerRef.current);
    };
  }, [identity, peer, keyMismatch, identityConflict]);

  useEffect(() => {
    const initChat = async () => {
      try {
        const storedPeer = await getContactByUsername(peer.username);
        if (storedPeer?.identity_conflict) {
          setIdentityConflict(true);
          setIsNegotiating(false);
          return;
        }

        const peerPub = await importPublicKey(peer.public_key);
        const secret = await deriveSharedSecret(identity.privateKey, peerPub);
        setSharedKey(secret);

        const stored = await getMessagesForPeer(peer.id);
        const processed = await Promise.all(stored.map(async (m: EncryptedMessage): Promise<UIMessage> => {
          try {
            const isIncoming = m.sender_id === peer.id;
            const from = isIncoming ? peer.id : identity.fingerprint;
            const to = isIncoming ? identity.fingerprint : peer.id;
            
            const envelope = await decryptEnvelope(secret, m.payload, m.iv, from, to);
            
            if (envelope.type === 'ack') return { ...m, envelopeType: 'ack' };
            return { 
              ...m, 
              decryptedContent: envelope.body, 
              envelopeType: 'msg' 
            };
          } catch (e: any) {
            return { 
              ...m, 
              status: 'decryption_failed', 
              integrityError: e.message,
              envelopeType: 'msg'
            };
          }
        }));
        
        setMessages(processed.filter(m => m.envelopeType !== 'ack'));
        setIsNegotiating(false);
      } catch (err: any) {
        console.error("Secure channel initialization failed", err);
        setKeyMismatch(err.message);
      }
    };
    initChat();
  }, [identity, peer]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: 'smooth'
      });
    }
  }, [messages]);

  const handleSend = async () => {
    if (!inputText.trim() || !sharedKey || keyMismatch || identityConflict) return;
    const cleartext = inputText.trim();
    setInputText('');

    try {
      const envelope: MessageEnvelopeV1 = {
        v: 1,
        id: crypto.randomUUID(),
        from: identity.fingerprint,
        to: peer.id,
        ts: getCoarseTimestamp(),
        type: 'msg',
        body: cleartext
      };

      const { payload, iv } = await encryptEnvelope(sharedKey, envelope);
      
      const newMsg: UIMessage = {
        id: envelope.id,
        version: 1,
        sender_id: identity.fingerprint,
        recipient_id: peer.id,
        peer_id: peer.id,
        payload,
        iv,
        timestamp: envelope.ts,
        status: 'pending',
        decryptedContent: cleartext,
        envelopeType: 'msg',
        retryCount: 0
      };

      await saveMessageToVault(newMsg);
      setMessages(prev => [...prev, newMsg]);
    } catch (err) {
      console.error("Encryption failure", err);
    }
  };

  const receivePacket = async (packet: EncryptedMessage) => {
    if (!sharedKey || keyMismatch || identityConflict) return;

    // 1. REPLAY DETECTION (Never fail silently, log attempt)
    const isTransportValid = await checkAndCacheMessageId(peer.id, packet.id);
    if (!isTransportValid) return; // Silent discard for replay is architecturally safer, but logged in crypto.ts

    let envelope: MessageEnvelopeV1;

    try {
      envelope = await decryptEnvelope(sharedKey, packet.payload, packet.iv, peer.id, identity.fingerprint);
      
      const isEnvelopeNew = await checkAndCacheMessageId(peer.id, envelope.id);
      if (!isEnvelopeNew) {
        if (envelope.type === 'msg') await sendExplicitAck(envelope.id);
        return;
      }

      if (envelope.type === 'ack') {
        const ackedMsgId = envelope.body;
        await updateMessageStatus(ackedMsgId, 'delivered');
        setMessages(prev => prev.map(m => m.id === ackedMsgId ? { ...m, status: 'delivered' } : m));
        await saveMessageToVault({ ...packet, id: envelope.id, envelopeType: 'ack' });
        return;
      }

      const uiMsg: UIMessage = { 
        ...packet, 
        id: envelope.id,
        decryptedContent: envelope.body, 
        integrityError: undefined, 
        status: packet.status,
        envelopeType: 'msg' 
      };
      await saveMessageToVault(uiMsg);
      setMessages(prev => [...prev, uiMsg]);
      await sendExplicitAck(envelope.id);

    } catch (e: any) {
      // 2. INTEGRITY / DECRYPTION FAILURE (Notify user immediately)
      const errorMsg: UIMessage = { 
        ...packet, 
        status: 'decryption_failed', 
        integrityError: e.message,
        envelopeType: 'msg',
        retryCount: 0
      };
      await saveMessageToVault(errorMsg);
      setMessages(prev => [...prev, errorMsg]);
    }
  };

  const sendExplicitAck = async (originalMsgId: string) => {
    if (!sharedKey) return;
    try {
      const envelope: MessageEnvelopeV1 = {
        v: 1,
        id: crypto.randomUUID(),
        from: identity.fingerprint,
        to: peer.id,
        ts: getCoarseTimestamp(),
        type: 'ack',
        body: originalMsgId
      };
      const { payload, iv } = await encryptEnvelope(sharedKey, envelope);
      const ackPacket: EncryptedMessage = {
        id: envelope.id,
        version: 1,
        sender_id: identity.fingerprint,
        recipient_id: peer.id,
        peer_id: peer.id,
        payload,
        iv,
        timestamp: envelope.ts,
        status: 'pending',
        retryCount: 0
      };
      await saveMessageToVault({ ...ackPacket, envelopeType: 'ack' });
    } catch (e) {
      console.error("ACK generation failed", e);
    }
  };

  const toggleInspect = (id: string) => {
    setMessages(prev => prev.map(m => m.id === id ? { ...m, isInspected: !m.isInspected } : m));
  };

  return (
    <div className="flex flex-col h-full bg-[#050505]">
      <header className="px-4 py-4 flex items-center justify-between bg-zinc-900/80 backdrop-blur-md border-b border-zinc-800/50 sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="p-2 -ml-2 hover:bg-zinc-800 rounded-full transition-colors">
            <ChevronLeft className="w-5 h-5 text-zinc-400" />
          </button>
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 border rounded-xl flex items-center justify-center transition-colors shadow-sm ${
              identityConflict ? 'bg-red-950 border-red-900' : 'bg-zinc-800 border-zinc-700'
            }`}>
               <span className={`font-bold uppercase ${identityConflict ? 'text-red-500' : 'text-zinc-400'}`}>
                 {peer.username.charAt(0)}
               </span>
            </div>
            <div>
              <h2 className={`font-bold text-sm flex items-center gap-1.5 leading-none ${
                (keyMismatch || identityConflict) ? 'text-red-500' : 'text-zinc-100'
              }`}>
                {peer.username}
                {(keyMismatch || identityConflict) && <ShieldX className="w-3 h-3" />}
              </h2>
              <div className="flex items-center gap-1 mt-1 opacity-80">
                {identityConflict ? (
                  <span className="text-[9px] text-red-500 mono font-bold uppercase tracking-tighter">Security Freeze</span>
                ) : keyMismatch ? (
                  <span className="text-[9px] text-red-500 mono font-bold uppercase tracking-tighter flex items-center gap-1">
                     <ShieldOff className="w-2.5 h-2.5" /> Identity Blocked
                   </span>
                ) : (
                  <>
                    <ShieldCheck className="w-2.5 h-2.5 text-emerald-500" />
                    <span className="text-[9px] text-emerald-500 mono font-bold uppercase tracking-tighter">Identity Pinned</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {(identityConflict || keyMismatch) && (
        <div className="bg-red-900/20 border-b border-red-900/30 p-6 animate-in slide-in-from-top duration-300">
           <div className="flex flex-col items-center text-center gap-4">
              <ShieldAlert className="w-12 h-12 text-red-500" />
              <div className="space-y-2">
                <h4 className="text-sm font-bold text-red-500 uppercase tracking-widest">PROTOCOL FAILURE</h4>
                <p className="text-[11px] text-red-400/80 leading-relaxed px-4">
                  {identityConflict 
                    ? "Identity conflict detected. This contact has a different key in your vault." 
                    : "Cryptographic initialization failed. Local key store is inaccessible or corrupted."}
                </p>
                <button onClick={onBack} className="mt-4 text-[10px] font-bold uppercase tracking-widest text-white bg-red-600 px-6 py-3 rounded-xl shadow-lg shadow-red-900/40">
                  Return to Dashboard
                </button>
              </div>
           </div>
        </div>
      )}

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-6">
        {isNegotiating ? (
          <div className="flex flex-col items-center justify-center h-full opacity-40">
            <div className="w-10 h-10 border-2 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin mb-4" />
            <p className="text-[10px] mono uppercase font-bold tracking-widest text-center px-8">Verifying Peer Authenticity...</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full opacity-20 text-center px-10">
            <Lock className="w-8 h-8 mb-3" />
            <p className="text-[11px] mono uppercase tracking-widest leading-relaxed">Secure Channel Established.<br/>Zero-Knowledge Storage Active.</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMe = m.sender_id === identity.fingerprint;
            const isCorrupt = m.status === 'decryption_failed';
            
            return (
              <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} group animate-in slide-in-from-bottom-2`}>
                <div 
                  onClick={() => toggleInspect(m.id)}
                  className={`relative max-w-[85%] px-4 py-3 rounded-2xl text-[14px] leading-relaxed cursor-pointer transition-all shadow-sm ${
                    isCorrupt
                      ? 'bg-red-900/20 text-red-400 border border-red-900/40 italic font-mono text-[11px] flex items-center gap-3'
                      : isMe 
                        ? 'bg-zinc-100 text-black font-medium rounded-tr-none' 
                        : 'bg-zinc-900 text-zinc-200 border border-zinc-800 rounded-tl-none'
                  }`}
                >
                  {isCorrupt ? (
                    <>
                      <ShieldOff className="w-4 h-4 shrink-0 text-red-500" />
                      <div>
                        <span className="font-bold uppercase text-[9px] block mb-0.5 tracking-tight">Security Violation</span>
                        {m.integrityError === 'INTEGRITY_VIOLATION' 
                          ? 'MAC Mismatch: Message likely tampered.' 
                          : 'Structural Failure: Malformed envelope.'}
                      </div>
                    </>
                  ) : m.decryptedContent}
                </div>
                
                {m.isInspected && (
                   <div className="mt-2 w-full max-w-[280px] bg-black border border-zinc-800 rounded-xl p-3 mono text-[9px] text-zinc-500 space-y-1 animate-in fade-in zoom-in-95">
                     <div className="flex items-center gap-1.5 text-zinc-400 mb-1 font-bold border-b border-zinc-900 pb-1 uppercase">
                       Packet Inspector
                     </div>
                     <div className="truncate"><span className="text-emerald-900 uppercase">Fingerprint:</span> {m.sender_id}</div>
                     <div className="truncate"><span className="text-emerald-900 uppercase">Packet ID:</span> {m.id}</div>
                     <div className={`truncate ${isCorrupt ? 'text-red-500 font-bold' : 'text-emerald-500'}`}>
                       <span className="text-emerald-900 uppercase">AuthTag:</span> {isCorrupt ? 'FAILED' : 'VERIFIED'}
                     </div>
                     <div className="pt-1 text-[8px] text-zinc-700 italic border-t border-zinc-900 mt-1 uppercase text-center">AES-256-GCM NIST Authenticated</div>
                   </div>
                )}

                <div className="flex items-center gap-2 mt-1.5 px-1 opacity-40">
                  <span className="text-[9px] mono font-bold">
                    {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  {isMe && !isCorrupt && (
                    <span className="flex items-center gap-1 scale-75">
                      {m.status === 'pending' && <Loader2 className="w-3 h-3 text-amber-500 animate-spin" />}
                      {m.status === 'sent' && <Check className="w-3 h-3 text-zinc-400" />}
                      {m.status === 'delivered' && <CheckCheck className="w-3 h-3 text-emerald-500" />}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <footer className="p-4 bg-[#0a0a0a] border-t border-zinc-900/50">
        <div className={`flex items-end gap-3 rounded-2xl p-2 border transition-all ${
          (keyMismatch || identityConflict) 
            ? 'bg-red-950/10 border-red-900/40 opacity-50' 
            : 'bg-zinc-900/50 border-zinc-800 focus-within:border-zinc-700'
        }`}>
          <textarea
            rows={1}
            disabled={!!keyMismatch || identityConflict}
            placeholder={identityConflict ? "Identity Locked" : keyMismatch ? "Secure Channel Failed" : "Send encrypted message..."}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            className="flex-1 bg-transparent text-zinc-100 px-3 py-2 text-sm focus:outline-none resize-none max-h-32 disabled:cursor-not-allowed placeholder:text-zinc-600"
          />
          <button 
            onClick={handleSend}
            disabled={!inputText.trim() || isNegotiating || !!keyMismatch || identityConflict}
            className={`p-3 rounded-xl transition-all ${
              !inputText.trim() || isNegotiating || !!keyMismatch || identityConflict 
              ? 'text-zinc-700' 
              : 'bg-zinc-100 text-black active:scale-95'
            }`}
          >
            <Send className="w-4 h-4 fill-current" />
          </button>
        </div>
      </footer>
    </div>
  );
};

export default ChatWindow;

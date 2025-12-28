
import React from 'react';
import { ChevronLeft, Terminal, ShieldAlert, Cpu, Database, Network, EyeOff } from 'lucide-react';

interface SecuritySpecsProps {
  onBack: () => void;
}

const SecuritySpecs: React.FC<SecuritySpecsProps> = ({ onBack }) => {
  return (
    <div className="flex flex-col h-full bg-zinc-950 overflow-y-auto">
      <div className="px-4 py-3 flex items-center gap-3 bg-zinc-900 border-b border-zinc-800 sticky top-0 z-10">
        <button onClick={onBack} className="p-1 hover:bg-zinc-800 rounded-lg text-gray-400">
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h2 className="font-bold text-sm uppercase tracking-widest">Security Architecture</h2>
      </div>

      <div className="p-6 space-y-8 pb-12">
        {/* Intro */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-emerald-500">
            <ShieldAlert className="w-5 h-5" />
            <h3 className="font-bold text-sm uppercase">Threat Model</h3>
          </div>
          <div className="bg-zinc-900 rounded-xl p-4 border border-zinc-800 space-y-4">
            <div>
              <p className="text-[10px] mono text-emerald-500 font-bold uppercase mb-1">Mitigated Attacks</p>
              <ul className="text-xs text-gray-400 list-disc list-inside space-y-1">
                <li>Server-side plaintext inspection</li>
                <li>Database theft (opaque blobs only)</li>
                <li>In-transit interception (TLS + E2EE)</li>
                <li>Correlation attacks (via quantized timestamps)</li>
              </ul>
            </div>
            <div>
              <p className="text-[10px] mono text-red-400 font-bold uppercase mb-1">Non-Mitigated Attacks</p>
              <ul className="text-xs text-gray-400 list-disc list-inside space-y-1">
                <li>Device physical compromise</li>
                <li>Packet size analysis (Side-channel)</li>
                <li>Browser-level XSS / Memory scrapers</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Metadata section */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-zinc-400">
            <EyeOff className="w-5 h-5" />
            <h3 className="font-bold text-sm uppercase">Metadata Reduction</h3>
          </div>
          <div className="bg-zinc-900 rounded-xl p-4 border border-zinc-800 space-y-3">
            <p className="text-xs text-gray-400 leading-relaxed">
              Arke quantizes message timestamps to 1-minute intervals. Even if the backend is compromised, individual message timings cannot be correlated with specific user actions.
            </p>
            <div className="grid grid-cols-2 gap-2 text-[10px] mono uppercase font-bold text-zinc-500">
              <div className="bg-black/40 p-2 rounded border border-zinc-800">No Typing Ind.</div>
              <div className="bg-black/40 p-2 rounded border border-zinc-800">No Last-Seen</div>
              <div className="bg-black/40 p-2 rounded border border-zinc-800">No Presence</div>
              <div className="bg-black/40 p-2 rounded border border-zinc-800">Minute-Sync</div>
            </div>
          </div>
        </section>

        {/* Crypto Design */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-blue-400">
            <Cpu className="w-5 h-5" />
            <h3 className="font-bold text-sm uppercase">Encryption primitives</h3>
          </div>
          <div className="bg-zinc-900 rounded-xl p-4 border border-zinc-800 mono text-[11px] space-y-4 leading-relaxed">
            <div className="space-y-1">
              <span className="text-zinc-500"># Key Agreement</span>
              <p className="text-blue-300">ECDH (NIST P-256)</p>
            </div>
            <div className="space-y-1">
              <span className="text-zinc-500"># Symmetric Cipher</span>
              <p className="text-blue-300">AES-256-GCM</p>
            </div>
            <div className="space-y-1">
              <span className="text-zinc-500"># Key Derivation</span>
              <p className="text-blue-300">Shared Secret from P-256 Pair</p>
            </div>
          </div>
        </section>

        {/* Database Design */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-amber-500">
            <Database className="w-5 h-5" />
            <h3 className="font-bold text-sm uppercase">Data persistence</h3>
          </div>
          <div className="bg-zinc-900 rounded-xl p-4 border border-zinc-800 space-y-3">
             <div className="space-y-1">
              <p className="text-[10px] mono text-zinc-500 font-bold">MESSAGES VAULT (IndexedDB)</p>
              <div className="text-[10px] mono text-gray-400 bg-black/50 p-2 rounded">
                ID: UUID<br/>
                PEER_ID: UUID<br/>
                PAYLOAD: B64 CIPHERTEXT<br/>
                IV: B64 NONCE<br/>
                TS: QUANTIZED TIMESTAMP
              </div>
            </div>
            <p className="text-xs text-gray-500 italic">
              Blobs are purged from the blind backend immediately upon delivery acknowledgment.
            </p>
          </div>
        </section>

        {/* Footer Note */}
        <div className="text-center space-y-2 opacity-30 pt-4">
          <ShieldAlert className="w-6 h-6 mx-auto" />
          <p className="text-[10px] mono uppercase">Privacy-First Architecture</p>
        </div>
      </div>
    </div>
  );
};

export default SecuritySpecs;

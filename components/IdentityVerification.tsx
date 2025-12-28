
import React from 'react';
import { LocalIdentity } from '../types';
import { ShieldCheck, Copy, ShieldAlert } from 'lucide-react';

interface IdentityVerificationProps {
  identity: LocalIdentity;
  onConfirm: () => void;
}

const IdentityVerification: React.FC<IdentityVerificationProps> = ({ identity, onConfirm }) => {
  const copyFingerprint = () => {
    navigator.clipboard.writeText(identity.fingerprint);
    alert("Fingerprint copied to clipboard.");
  };

  return (
    <div className="flex flex-col h-full px-8 py-12 justify-between bg-zinc-950">
      <div className="space-y-8">
        <div className="text-center space-y-2">
          <ShieldCheck className="w-16 h-16 text-emerald-500 mx-auto" />
          <h1 className="text-2xl font-bold tracking-tight">Identity Verified</h1>
          <p className="text-gray-500 text-sm">
            Your cryptographic keys have been generated and sealed in the device vault.
          </p>
        </div>

        <div className="space-y-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">Public Fingerprint</span>
              <button onClick={copyFingerprint} className="text-emerald-500 hover:text-emerald-400">
                <Copy className="w-4 h-4" />
              </button>
            </div>
            <div className="mono text-sm break-all font-bold text-gray-200 tracking-wider text-center py-4 bg-black/30 rounded-lg border border-zinc-800/50">
              {identity.fingerprint}
            </div>
            <p className="text-[10px] text-gray-500 text-center leading-relaxed">
              This unique identifier allows peers to verify you out-of-band. 
              Never share your private key stored in the vault.
            </p>
          </div>

          <div className="bg-amber-900/10 border border-amber-900/20 rounded-xl p-4 flex gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="text-[10px] font-bold text-amber-500 uppercase">Warning</h4>
              <p className="text-[10px] text-amber-500/80 leading-normal">
                Keys are stored locally. If you clear your browser data or lose this device, 
                this identity and all encrypted messages will be permanently unrecoverable.
              </p>
            </div>
          </div>
        </div>
      </div>

      <button
        onClick={onConfirm}
        className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-4 rounded-xl transition-all shadow-lg shadow-emerald-900/20"
      >
        I have secured my identity
      </button>
    </div>
  );
};

export default IdentityVerification;

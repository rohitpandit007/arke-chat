
import React, { useState, useEffect } from 'react';
import { UserProfile } from '../types';
import { UserPlus, MessageSquare, Search, ShieldCheck, X, Copy, Check, ShieldAlert, Trash2, AlertTriangle } from 'lucide-react';
import { deriveFingerprintFromB64, saveContact, getContacts, getContactByUsername, deleteContact } from '../services/crypto';

interface DashboardProps {
  currentUser: UserProfile;
  onSelectPeer: (peer: UserProfile) => void;
}

const Dashboard: React.FC<DashboardProps> = ({ currentUser, onSelectPeer }) => {
  const [contacts, setContacts] = useState<UserProfile[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importKey, setImportKey] = useState('');
  const [importUsername, setImportUsername] = useState('');
  const [calculatedFingerprint, setCalculatedFingerprint] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [identityConflict, setIdentityConflict] = useState<UserProfile | null>(null);

  useEffect(() => {
    loadContacts();
  }, []);

  const loadContacts = async () => {
    const list = await getContacts();
    setContacts(list);
  };

  const handleKeyChange = async (val: string) => {
    setImportKey(val);
    if (val.length > 50) {
      try {
        const fp = await deriveFingerprintFromB64(val);
        setCalculatedFingerprint(fp);
      } catch (e) {
        setCalculatedFingerprint(null);
      }
    } else {
      setCalculatedFingerprint(null);
    }
  };

  const handleAddContact = async () => {
    if (!importUsername || !importKey || !calculatedFingerprint) return;

    // SECURITY: Detect identity change for existing handle
    const existing = await getContactByUsername(importUsername);
    if (existing && existing.public_key !== importKey) {
      setIdentityConflict(existing);
      return;
    }
    
    const newContact: UserProfile = {
      id: calculatedFingerprint,
      username: importUsername,
      public_key: importKey,
      is_pinned: true
    };

    await saveContact(newContact);
    await loadContacts();
    resetImport();
  };

  const handleRevokeAndReplace = async () => {
    if (!identityConflict || !calculatedFingerprint) return;
    
    // Explicit manual verification of key change
    await deleteContact(identityConflict.username);
    const newContact: UserProfile = {
      id: calculatedFingerprint,
      username: importUsername,
      public_key: importKey,
      is_pinned: true
    };

    await saveContact(newContact);
    await loadContacts();
    resetImport();
  };

  const resetImport = () => {
    setIsImporting(false);
    setImportKey('');
    setImportUsername('');
    setCalculatedFingerprint(null);
    setIdentityConflict(null);
  };

  const copyMyInfo = () => {
    navigator.clipboard.writeText(currentUser.public_key);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col h-full relative">
      <div className="p-4 bg-zinc-900/30 border-b border-zinc-900">
        <div className="flex items-center justify-between bg-zinc-900 border border-zinc-800 p-4 rounded-2xl">
           <div className="flex items-center gap-3">
             <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center font-bold">
               {currentUser.username.charAt(0).toUpperCase()}
             </div>
             <div>
               <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">My Identity</p>
               <p className="text-sm font-bold">@{currentUser.username}</p>
             </div>
           </div>
           <button onClick={copyMyInfo} className="p-2 hover:bg-zinc-800 rounded-lg text-zinc-400 flex items-center gap-2 text-[10px] font-bold uppercase transition-all">
             {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
             {copied ? 'Copied Key' : 'Share Key'}
           </button>
        </div>
      </div>

      <div className="p-4 space-y-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          <input
            type="text"
            placeholder="Search contacts..."
            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl pl-10 pr-4 py-3 text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500/50"
          />
        </div>
        
        <button 
          onClick={() => setIsImporting(true)}
          className="w-full bg-emerald-600/10 border border-emerald-600/20 text-emerald-500 p-4 rounded-xl flex items-center justify-center gap-2 hover:bg-emerald-600/20 transition-colors text-sm font-bold uppercase tracking-wider"
        >
          <UserPlus className="w-4 h-4" />
          Import Secure Peer
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4">
        <h3 className="text-[10px] uppercase tracking-widest text-gray-500 font-bold mb-3 ml-1">Secure Connections ({contacts.length})</h3>
        <div className="space-y-2">
          {contacts.length === 0 ? (
            <div className="text-center py-12 opacity-20">
              <ShieldCheck className="w-12 h-12 mx-auto mb-2" />
              <p className="text-xs mono uppercase tracking-widest">No verified peers</p>
            </div>
          ) : (
            contacts.map((peer) => (
              <div
                key={peer.id}
                onClick={() => onSelectPeer(peer)}
                className={`flex items-center justify-between p-4 bg-zinc-900/50 border rounded-2xl transition-all active:scale-[0.98] cursor-pointer ${
                  peer.identity_conflict ? 'border-red-900/50 bg-red-900/5' : 'border-zinc-900 hover:bg-zinc-800/50'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center border ${
                    peer.identity_conflict ? 'bg-red-950 border-red-900' : 'bg-zinc-800 border-zinc-700'
                  }`}>
                    <span className={`font-bold ${peer.identity_conflict ? 'text-red-500' : 'text-zinc-400'}`}>
                      {peer.username.charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <h4 className={`font-semibold ${peer.identity_conflict ? 'text-red-400' : 'text-gray-200'}`}>@{peer.username}</h4>
                    <div className="flex items-center gap-1">
                      {peer.identity_conflict ? (
                        <>
                          <AlertTriangle className="w-3 h-3 text-red-500" />
                          <span className="text-[9px] text-red-500 mono uppercase font-bold">Identity Frozen</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-3 h-3 text-emerald-500" />
                          <span className="text-[9px] text-zinc-500 mono uppercase">Identity Pinned</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <MessageSquare className={`w-5 h-5 ${peer.identity_conflict ? 'text-red-900' : 'text-zinc-600'}`} />
              </div>
            ))
          )}
        </div>
      </div>

      {isImporting && (
        <div className="absolute inset-0 bg-black/95 z-30 flex flex-col p-6 animate-in fade-in duration-200">
          <div className="flex justify-between items-center mb-8">
            <h2 className="text-lg font-bold tracking-tight">
              {identityConflict ? 'Security Alert' : 'Import Peer'}
            </h2>
            <button onClick={resetImport} className="p-2 hover:bg-zinc-800 rounded-full">
              <X className="w-6 h-6" />
            </button>
          </div>

          {!identityConflict ? (
            <div className="space-y-6">
              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold ml-1">Peer Username</label>
                <input
                  type="text"
                  placeholder="e.g. alice_crypt"
                  value={importUsername}
                  onChange={(e) => setImportUsername(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-4 text-white focus:outline-none focus:ring-1 focus:ring-emerald-500/50"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold ml-1">Peer Public Key (Base64)</label>
                <textarea
                  rows={4}
                  placeholder="Paste key here..."
                  value={importKey}
                  onChange={(e) => handleKeyChange(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-1 focus:ring-emerald-500/50 text-xs mono"
                />
              </div>

              {calculatedFingerprint && (
                <div className="bg-emerald-900/10 border border-emerald-900/20 rounded-xl p-4 space-y-2">
                  <p className="text-[10px] text-emerald-500 uppercase font-bold tracking-widest">Verify Fingerprint</p>
                  <p className="mono text-xs break-all font-bold text-gray-300">{calculatedFingerprint}</p>
                </div>
              )}

              <button
                onClick={handleAddContact}
                disabled={!importUsername || !calculatedFingerprint}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 py-4 rounded-xl font-bold transition-all shadow-lg shadow-emerald-900/20 mt-4"
              >
                Trust & Verify
              </button>
            </div>
          ) : (
            <div className="space-y-8">
               <div className="bg-red-900/20 border border-red-900/40 rounded-2xl p-6 text-center space-y-4">
                  <ShieldAlert className="w-16 h-16 text-red-500 mx-auto" />
                  <div className="space-y-1">
                    <h3 className="text-xl font-bold text-red-500">Identity Mismatch</h3>
                    <p className="text-xs text-red-400/80 leading-relaxed">
                      You already have a pinned key for <strong>@{identityConflict.username}</strong>. 
                      The key you are trying to import is DIFFERENT.
                    </p>
                  </div>
               </div>

               <div className="space-y-4">
                 <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
                   <p className="text-[10px] uppercase font-bold text-zinc-500">Old Pinned Fingerprint</p>
                   <p className="mono text-[11px] break-all opacity-40">{identityConflict.id}</p>
                 </div>
                 <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
                   <p className="text-[10px] uppercase font-bold text-red-500">New Attempted Fingerprint</p>
                   <p className="mono text-[11px] break-all font-bold">{calculatedFingerprint}</p>
                 </div>
               </div>

               <div className="space-y-4 pt-4">
                 <p className="text-[10px] text-zinc-500 text-center leading-relaxed italic">
                   Proceed ONLY if your peer confirmed they lost their device or rotated their keys. 
                   Otherwise, this is a likely impersonation attempt.
                 </p>
                 <button
                   onClick={handleRevokeAndReplace}
                   className="w-full bg-red-600 hover:bg-red-500 text-white font-bold py-4 rounded-xl transition-all shadow-lg shadow-red-900/20 flex items-center justify-center gap-2"
                 >
                   <Trash2 className="w-4 h-4" />
                   Revoke Old Key & Trust New
                 </button>
                 <button
                   onClick={resetImport}
                   className="w-full border border-zinc-800 text-zinc-400 py-4 rounded-xl font-bold transition-all"
                 >
                   Cancel Import
                 </button>
               </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Dashboard;

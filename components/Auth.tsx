
import React, { useState } from 'react';
import { Shield, Lock, Fingerprint } from 'lucide-react';

interface AuthProps {
  onLogin: (username: string) => void;
}

const Auth: React.FC<AuthProps> = ({ onLogin }) => {
  const [username, setUsername] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (username.trim().length >= 3) {
      onLogin(username.trim());
    }
  };

  return (
    <div className="flex flex-col h-full px-8 justify-center items-center text-center space-y-12">
      <div className="space-y-4">
        <div className="relative inline-block">
          <Shield className="w-20 h-20 text-emerald-500 mx-auto" />
          <Lock className="w-8 h-8 text-black bg-emerald-500 rounded-full p-1.5 absolute -bottom-1 -right-1 border-2 border-black" />
        </div>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Arke Chat</h1>
          <p className="text-gray-500 text-sm mt-2 max-w-[240px] mx-auto">
            Private, encrypted communication.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="w-full space-y-4">
        <div className="space-y-1 text-left">
          <label className="text-[10px] uppercase tracking-widest text-gray-500 font-bold ml-1">Identity handle</label>
          <input
            type="text"
            placeholder="e.g. cypher_punk"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-4 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition-all placeholder:text-zinc-600"
            autoComplete="off"
          />
        </div>

        <button
          type="submit"
          disabled={username.trim().length < 3}
          className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:hover:bg-emerald-600 text-white font-bold py-4 rounded-xl transition-colors shadow-lg shadow-emerald-900/20 flex items-center justify-center gap-2"
        >
          <Fingerprint className="w-5 h-5" />
          Generate Identity
        </button>
      </form>

      <div className="text-[10px] text-gray-600 space-y-2 uppercase tracking-tight">
        <p>This will generate a P-256 key pair locally on your device.</p>
        <p>Private keys never leave this browser context.</p>
      </div>
    </div>
  );
};

export default Auth;

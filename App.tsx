import React, { useState, useEffect } from 'react';
import { AppState, UserProfile, LocalIdentity } from './types';
import {
  generateIdentityKeys,
  exportPublicKey,
  deriveFingerprint,
  saveIdentityToVault,
  loadIdentityFromVault
} from './services/crypto';
import Dashboard from './components/Dashboard';
import Auth from './components/Auth';
import ChatWindow from './components/ChatWindow';
import SecuritySpecs from './components/SecuritySpecs';
import IdentityVerification from './components/IdentityVerification';
import { Shield, Lock, Info, LogOut, Download, WifiOff } from 'lucide-react';

const App: React.FC = () => {
  const [currentStep, setCurrentStep] = useState<AppState>(AppState.LOADING);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [identity, setIdentity] = useState<LocalIdentity | null>(null);
  const [selectedPeer, setSelectedPeer] = useState<UserProfile | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const initApp = async () => {
      const stored = await loadIdentityFromVault();
      if (stored) {
        const pubBase64 = await exportPublicKey(stored.publicKey);
        const fingerprint = await deriveFingerprint(stored.publicKey);

        setIdentity({
          publicKey: stored.publicKey,
          privateKey: stored.privateKey,
          publicKeyBase64: pubBase64,
          fingerprint
        });

        setUser({
          id: 'local_user',
          username: stored.username,
          public_key: pubBase64
        });

        setCurrentStep(AppState.DASHBOARD);
      } else {
        setCurrentStep(AppState.AUTH);
      }
    };
    initApp();

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  const handleAuthSuccess = async (username: string) => {
    setCurrentStep(AppState.LOADING);
    const keys = await generateIdentityKeys();
    const pubBase64 = await exportPublicKey(keys.publicKey);
    const fingerprint = await deriveFingerprint(keys.publicKey);
    await saveIdentityToVault(username, keys.publicKey, keys.privateKey);

    setIdentity({
      publicKey: keys.publicKey,
      privateKey: keys.privateKey,
      publicKeyBase64: pubBase64,
      fingerprint
    });

    setUser({
      id: 'local_user',
      username,
      public_key: pubBase64
    });

    setCurrentStep(AppState.VERIFY);
  };

  const handleLogout = () => {
    if (confirm("Permanently erase keys? This action is IRREVERSIBLE.")) {
      indexedDB.deleteDatabase('arke_vault');
      window.location.reload();
    }
  };

  return (
    <div className="flex flex-col h-screen w-screen max-w-md mx-auto bg-black text-gray-100 overflow-hidden border-x border-zinc-900 safe-top">
      {/* Network Alert */}
      {!isOnline && (
        <div className="bg-amber-600/90 backdrop-blur text-black py-1 px-4 flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-widest z-50">
          <WifiOff className="w-3 h-3" />
          Offline Mode • Storage Active
        </div>
      )}

      {/* Header */}
      {![AppState.AUTH, AppState.LOADING, AppState.VERIFY].includes(currentStep) && (
        <header className="flex items-center justify-between px-4 py-3 bg-zinc-900/50 backdrop-blur-md border-b border-zinc-800/50 sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <Shield className="w-6 h-6 text-emerald-500" />
            <span className="font-bold tracking-tight text-lg uppercase">Arke Chat</span>
          </div>
          <div className="flex items-center gap-4">
            {deferredPrompt && (
              <button onClick={handleInstall} className="text-emerald-500 animate-bounce">
                <Download className="w-5 h-5" />
              </button>
            )}
            <button onClick={() => setCurrentStep(AppState.SPECS)} className="text-zinc-500 hover:text-zinc-300">
              <Info className="w-5 h-5" />
            </button>
            <button onClick={handleLogout} className="text-zinc-500 hover:text-red-500">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>
      )}

      {/* Main View Area */}
      <main className="flex-1 overflow-hidden relative bg-black no-bounce">
        {currentStep === AppState.LOADING && (
          <div className="flex flex-col items-center justify-center h-full gap-4">
            <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
            <p className="text-zinc-500 mono text-[10px] uppercase tracking-widest">Sealing Session...</p>
          </div>
        )}

        {currentStep === AppState.AUTH && <Auth onLogin={handleAuthSuccess} />}

        {currentStep === AppState.VERIFY && identity && (
          <IdentityVerification
            identity={identity}
            onConfirm={() => setCurrentStep(AppState.DASHBOARD)}
          />
        )}

        {currentStep === AppState.DASHBOARD && user && (
          <Dashboard
            currentUser={user}
            onSelectPeer={(peer) => {
              setSelectedPeer(peer);
              setCurrentStep(AppState.CHAT);
            }}
          />
        )}

        {currentStep === AppState.CHAT && user && selectedPeer && identity && (
          <ChatWindow
            currentUser={user}
            identity={identity}
            peer={selectedPeer}
            onBack={() => setCurrentStep(AppState.DASHBOARD)}
          />
        )}

        {currentStep === AppState.SPECS && (
          <SecuritySpecs onBack={() => setCurrentStep(AppState.DASHBOARD)} />
        )}
      </main>

      {/* Footer / Status Bar */}
      {![AppState.AUTH, AppState.VERIFY].includes(currentStep) && (
        <footer className="px-4 py-2 bg-zinc-950 border-t border-zinc-900 flex justify-between items-center safe-bottom">
          <div className="flex items-center gap-2">
            <div className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' : 'bg-zinc-700'}`}></div>
            <span className="text-[9px] mono text-zinc-600 uppercase tracking-tighter">
              {isOnline ? 'Vault Synchronized' : 'Offline Vault'}
            </span>
          </div>
          {user && (
            <span className="text-[9px] mono text-zinc-600 lowercase font-bold tracking-tight">@{user.username}</span>
          )}
        </footer>
      )}
    </div>
  );
};

export default App;
import React, { useState } from 'react';
import { VideoDubber } from './components/VideoDubber';
import { LiveAssistant } from './components/LiveAssistant';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AppMode } from './types';
import { Video, Mic2, Sparkles } from 'lucide-react';

const App: React.FC = () => {
  const [mode, setMode] = useState<AppMode>(AppMode.DUBBING);
  
  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col">
      {/* Header */}
      <header className="bg-slate-950/50 backdrop-blur-lg border-b border-slate-800 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 bg-gradient-to-br from-purple-600 to-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-purple-900/20 shrink-0">
              <Sparkles className="text-white w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400 truncate">
                تكلم في مكاني
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">Speak in my Place</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <nav className="flex bg-slate-800/50 p-1 rounded-lg">
               <button
                  onClick={() => setMode(AppMode.DUBBING)}
                  className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-md text-xs sm:text-sm font-medium transition-all ${
                    mode === AppMode.DUBBING 
                      ? 'bg-slate-700 text-white shadow-sm' 
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
               >
                  <Video className="w-4 h-4 shrink-0" />
                  <span className="hidden xs:inline sm:inline">Video Dubbing</span>
               </button>
               <button
                  onClick={() => setMode(AppMode.LIVE)}
                  className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-md text-xs sm:text-sm font-medium transition-all ${
                    mode === AppMode.LIVE 
                      ? 'bg-slate-700 text-white shadow-sm' 
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
               >
                  <Mic2 className="w-4 h-4 shrink-0" />
                  <span className="hidden xs:inline sm:inline">Live Conversation</span>
               </button>
            </nav>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-4 md:p-6 lg:p-8 min-h-[calc(100dvh-4rem)] lg:h-[calc(100dvh-4rem)]">
        {mode === AppMode.DUBBING ? (
           <VideoDubber />
        ) : (
           <LiveAssistant />
        )}
      </main>
      <OfflineIndicator />
    </div>
  );
};

export default App;

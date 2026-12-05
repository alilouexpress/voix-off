import React, { useState } from 'react';
import { Smartphone, Download, X, Copy, Check, ExternalLink } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  const handleCopy = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback if clipboard API is restricted
    }
  };

  const handleButtonClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleButtonClick}
        className="flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 px-3 py-1.5 text-xs sm:text-sm font-medium text-white shadow-sm transition-colors shrink-0"
        title="Installer sur Android"
      >
        {isInstallable ? (
          <Download className="w-4 h-4 shrink-0" />
        ) : (
          <Smartphone className="w-4 h-4 shrink-0" />
        )}
        <span className="hidden sm:inline">
          {isInstallable ? 'Installer' : 'App Android'}
        </span>
        <span className="sm:hidden">Android</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-slate-800 border border-slate-700 p-6 shadow-2xl text-slate-100 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold flex items-center gap-2 text-white">
                <Smartphone className="w-5 h-5 text-purple-400" />
                {isIOS ? 'Installer sur iPhone / Android' : 'Installer sur Android'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-700 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isInstallable && (
              <button
                type="button"
                onClick={install}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 py-3 text-sm font-semibold text-white shadow-lg transition-colors"
              >
                <Download className="w-4 h-4" />
                Installer maintenant sur cet appareil
              </button>
            )}

            {/* QR Code for scanning with Android camera */}
            {appUrl && (
              <div className="flex flex-col items-center bg-slate-900/80 border border-slate-700 rounded-xl p-4 gap-3">
                <div className="bg-white p-3 rounded-xl shadow-md">
                  <QRCodeSVG value={appUrl} size={148} level="M" />
                </div>
                <p className="text-xs text-slate-300 text-center">
                  Scannez ce QR code avec la caméra de votre téléphone Android pour ouvrir l&apos;app dans Chrome.
                </p>
              </div>
            )}

            {/* Direct Link & Copy */}
            {appUrl && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-xl p-2">
                  <input
                    type="text"
                    readOnly
                    value={appUrl}
                    className="flex-1 bg-transparent text-xs text-slate-300 px-2 outline-none select-all"
                  />
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-medium text-white transition-colors shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copié' : 'Copier'}
                  </button>
                </div>

                {isInIframe && (
                  <a
                    href={appUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/50 py-2.5 text-xs font-medium text-purple-200 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    Ouvrir directement dans Chrome (hors aperçu)
                  </a>
                )}
              </div>
            )}

            {/* Steps */}
            <div className="bg-slate-900/50 border border-slate-700/70 rounded-xl p-4 text-xs sm:text-sm text-slate-300 space-y-2 leading-relaxed">
              <p className="font-semibold text-white">Comment installer sur Android :</p>
              <p>1. Ouvrez le lien ci-dessus dans <strong>Google Chrome</strong> sur votre Android.</p>
              <p>2. Appuyez sur le menu <strong>⋮</strong> en haut à droite de Chrome.</p>
              <p>3. Choisissez <strong>Installer l&apos;application</strong> ou <strong>Ajouter à l&apos;écran d&apos;accueil</strong>.</p>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-xl bg-slate-700 hover:bg-slate-600 py-2.5 text-sm font-medium text-white transition-colors"
            >
              Fermer
            </button>
          </div>
        </div>
      )}
    </>
  );
};

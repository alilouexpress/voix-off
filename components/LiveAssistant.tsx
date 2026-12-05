import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Loader2, Volume2 } from 'lucide-react';
import { LiveClient } from '../services/liveService';

// Audio decoding utilities
const decodeAudioData = async (
  base64Data: string,
  ctx: AudioContext
): Promise<AudioBuffer> => {
  const binaryString = atob(base64Data);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  
  // Create an Int16Array from the bytes (assuming 16-bit PCM)
  const dataInt16 = new Int16Array(bytes.buffer);
  
  // Create an AudioBuffer
  const buffer = ctx.createBuffer(1, dataInt16.length, 24000);
  const channelData = buffer.getChannelData(0);
  
  // Convert Int16 to Float32
  for (let i = 0; i < dataInt16.length; i++) {
    channelData[i] = dataInt16[i] / 32768.0;
  }
  
  return buffer;
};

export const LiveAssistant: React.FC = () => {
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const liveClientRef = useRef<LiveClient | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    return () => {
      // Cleanup on unmount
      if (liveClientRef.current) {
        liveClientRef.current.disconnect();
      }
      if (outputCtxRef.current) {
        outputCtxRef.current.close();
      }
    };
  }, []);

  const handleConnect = async () => {
    setError(null);
    try {
      if (!outputCtxRef.current) {
        outputCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }

      const client = new LiveClient();
      liveClientRef.current = client;

      await client.connect(
        async (base64Audio) => {
            setIsPlaying(true);
            if (!outputCtxRef.current) return;
            
            const buffer = await decodeAudioData(base64Audio, outputCtxRef.current);
            const source = outputCtxRef.current.createBufferSource();
            source.buffer = buffer;
            source.connect(outputCtxRef.current.destination);
            
            const currentTime = outputCtxRef.current.currentTime;
            const startTime = Math.max(nextStartTimeRef.current, currentTime);
            source.start(startTime);
            nextStartTimeRef.current = startTime + buffer.duration;
            
            source.onended = () => {
                 if (outputCtxRef.current && outputCtxRef.current.currentTime >= nextStartTimeRef.current) {
                     setIsPlaying(false);
                 }
            };
        },
        () => {
          setIsConnected(false);
          setIsPlaying(false);
        },
        (errMessage) => {
          setError(errMessage);
        },
        () => {
          if (outputCtxRef.current) {
            nextStartTimeRef.current = outputCtxRef.current.currentTime;
          }
          setIsPlaying(false);
        }
      );
      setIsConnected(true);
    } catch (err: any) {
      setError("Failed to connect: " + err.message);
      setIsConnected(false);
    }
  };

  const handleDisconnect = async () => {
    if (liveClientRef.current) {
      await liveClientRef.current.disconnect();
      liveClientRef.current = null;
    }
    setIsConnected(false);
    setIsPlaying(false);
  };

  return (
    <div className="flex flex-col items-center justify-center h-full p-8 text-center space-y-8">
      <div className="space-y-2">
        <h2 className="text-3xl font-bold text-white">Live Conversation</h2>
        <p className="text-slate-400">Talk to Gemini 2.5 in real-time.</p>
      </div>

      <div className={`relative flex items-center justify-center w-48 h-48 rounded-full transition-all duration-500 ${isConnected ? 'bg-purple-900/30' : 'bg-slate-800'}`}>
         {/* Pulse Effect */}
         {isConnected && (
            <div className={`absolute w-full h-full rounded-full border-4 border-purple-500 opacity-50 ${isPlaying ? 'animate-ping' : ''}`}></div>
         )}
         
         {isConnected ? (
             <Volume2 className={`w-20 h-20 text-purple-400 ${isPlaying ? 'animate-pulse' : ''}`} />
         ) : (
             <MicOff className="w-20 h-20 text-slate-500" />
         )}
      </div>

      <div className="flex gap-4">
        {!isConnected ? (
          <button
            onClick={handleConnect}
            className="flex items-center gap-2 px-8 py-4 bg-purple-600 hover:bg-purple-700 text-white rounded-full font-semibold transition-all transform hover:scale-105 shadow-lg shadow-purple-900/50"
          >
            <Mic className="w-5 h-5" />
            Start Chat
          </button>
        ) : (
          <button
            onClick={handleDisconnect}
            className="flex items-center gap-2 px-8 py-4 bg-red-600 hover:bg-red-700 text-white rounded-full font-semibold transition-all shadow-lg"
          >
            <MicOff className="w-5 h-5" />
            End Chat
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 bg-red-900/50 border border-red-500/50 rounded-lg text-red-200 text-sm">
          {error}
        </div>
      )}
    </div>
  );
};

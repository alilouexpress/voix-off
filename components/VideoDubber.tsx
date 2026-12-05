import React, { useState, useRef, useEffect } from 'react';
import { Upload, FileVideo, Wand2, Play, Pause, RefreshCw, CheckCircle2, AlertCircle, Edit3, Loader2, Download, Music, Captions, Mic, Square, Volume2 } from 'lucide-react';
import { DubbingState, Language, VOICE_OPTIONS, VoiceOption, Caption } from '../types';
import { generateVideoScript, generateSpeech, estimateCaptions } from '../services/geminiService';
import { LiveTranscriber } from '../services/liveService';

export const VideoDubber: React.FC = () => {
  const [state, setState] = useState<DubbingState>({
    videoFile: null,
    videoSrc: null,
    generatedScript: '',
    generatedAudioSrc: null,
    captions: [],
    isAnalyzing: false,
    isGeneratingAudio: false,
    error: null,
  });

  const [selectedLanguage, setSelectedLanguage] = useState<Language>(Language.ARABIC_ALGERIAN);
  const [selectedVoice, setSelectedVoice] = useState<string>('dz_karim');
  const [voiceGenderFilter, setVoiceGenderFilter] = useState<'All' | 'Male' | 'Female'>('All');
  const [videoContext, setVideoContext] = useState<string>('');
  const [showCaptions, setShowCaptions] = useState(true);
  const [isPreviewingVoice, setIsPreviewingVoice] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  
  // Playback state
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState('Rendering Video...');
  const [exportFormat, setExportFormat] = useState<'mp4' | 'mov' | 'mpeg' | 'webm'>('mp4');
  const isExportingRef = useRef(false);
  const exportCleanupRef = useRef<(() => void) | null>(null);
  const rawRecordedBlobRef = useRef<Blob | null>(null);
  const [exportedVideo, setExportedVideo] = useState<{ url: string; filename: string } | null>(null);
  const exportedVideoUrlRef = useRef<string | null>(null);

  // Direct audio script dictation state
  const [isDictating, setIsDictating] = useState(false);
  const [isConnectingDictation, setIsConnectingDictation] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const transcriberRef = useRef<LiveTranscriber | null>(null);
  const interimRef = useRef<string>('');

  // Cleanup blob URLs and dictation on unmount
  useEffect(() => {
    return () => {
      isExportingRef.current = false;
      if (exportCleanupRef.current) {
        exportCleanupRef.current();
      }
      if (transcriberRef.current) {
        transcriberRef.current.disconnect();
      }
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      if (exportedVideoUrlRef.current) {
        URL.revokeObjectURL(exportedVideoUrlRef.current);
      }
      if (state.generatedAudioSrc) {
        URL.revokeObjectURL(state.generatedAudioSrc);
      }
      if (state.videoSrc) {
        URL.revokeObjectURL(state.videoSrc);
      }
    };
  }, []);

  // Auto-switch voice if gender filter changes and current voice doesn't match
  useEffect(() => {
    if (voiceGenderFilter === 'All') return;
    
    const currentVoice = VOICE_OPTIONS.find(v => v.id === selectedVoice);
    if (!currentVoice || currentVoice.gender !== voiceGenderFilter) {
        const firstMatch = VOICE_OPTIONS.find(v => v.gender === voiceGenderFilter);
        if (firstMatch) {
            setSelectedVoice(firstMatch.id);
        }
    }
  }, [voiceGenderFilter, selectedVoice]);

  // When audio is generated (duration becomes available), generate captions
  const handleAudioLoadedMetadata = () => {
      if (audioRef.current && state.generatedScript) {
          const audioDur = audioRef.current.duration;
          if (audioDur && audioDur !== Infinity) {
              const newCaptions = estimateCaptions(state.generatedScript, audioDur);
              setState(prev => ({ ...prev, captions: newCaptions }));
          }
      }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 50 * 1024 * 1024) { // 50MB limit warning
         setState(prev => ({ ...prev, error: "Video is too large. Please use a video under 50MB for this demo." }));
         return;
      }
      
      if (exportedVideoUrlRef.current) {
        URL.revokeObjectURL(exportedVideoUrlRef.current);
        exportedVideoUrlRef.current = null;
      }
      rawRecordedBlobRef.current = null;
      setExportedVideo(null);
      const url = URL.createObjectURL(file);
      setState({
        videoFile: file,
        videoSrc: url,
        generatedScript: '',
        generatedAudioSrc: null,
        captions: [],
        isAnalyzing: false,
        isGeneratingAudio: false,
        error: null,
      });
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
    }
  };

  const handleAnalyze = async () => {
    if (!state.videoFile) return;

    setState(prev => ({ ...prev, isAnalyzing: true, error: null }));
    try {
      const script = await generateVideoScript(state.videoFile, selectedLanguage, videoContext);
      setState(prev => ({ ...prev, generatedScript: script, isAnalyzing: false }));
    } catch (err: any) {
      setState(prev => ({ ...prev, isAnalyzing: false, error: err.message || "Failed to analyze video." }));
    }
  };

  const handleGenerateAudio = async () => {
    if (!state.generatedScript) return;

    setState(prev => ({ ...prev, isGeneratingAudio: true, error: null }));
    try {
      // Revoke old audio URL and exported video if exists
      if (state.generatedAudioSrc) {
        URL.revokeObjectURL(state.generatedAudioSrc);
      }
      if (exportedVideoUrlRef.current) {
        URL.revokeObjectURL(exportedVideoUrlRef.current);
        exportedVideoUrlRef.current = null;
      }
      rawRecordedBlobRef.current = null;
      setExportedVideo(null);

      const audioUrl = await generateSpeech(state.generatedScript, selectedVoice, selectedLanguage);
      setState(prev => ({ ...prev, generatedAudioSrc: audioUrl, isGeneratingAudio: false, captions: [] }));
    } catch (err: any) {
      setState(prev => ({ ...prev, isGeneratingAudio: false, error: err.message || "Failed to generate speech." }));
    }
  };

  const handlePreviewVoice = async () => {
    if (isPreviewingVoice) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      setIsPreviewingVoice(false);
      return;
    }

    const voiceOption = VOICE_OPTIONS.find(v => v.id === selectedVoice);
    if (!voiceOption) return;

    setIsPreviewingVoice(true);
    setState(prev => ({ ...prev, error: null }));

    try {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }

      const url = await generateSpeech(voiceOption.sampleText, voiceOption.id, selectedLanguage);
      previewUrlRef.current = url;

      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.onended = () => {
        setIsPreviewingVoice(false);
        previewAudioRef.current = null;
      };
      audio.onerror = () => {
        setIsPreviewingVoice(false);
        previewAudioRef.current = null;
      };
      await audio.play();
    } catch (err: any) {
      setIsPreviewingVoice(false);
      setState(prev => ({ ...prev, error: err.message || "Failed to preview voice." }));
    }
  };

  const appendScriptText = (text: string) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    setState(prev => {
      const existing = prev.generatedScript;
      const needsSpace = existing.length > 0 && !/[\s\n]$/.test(existing);
      return {
        ...prev,
        generatedScript: existing + (needsSpace ? ' ' : '') + cleaned,
      };
    });
  };

  const stopDictation = async () => {
    if (transcriberRef.current) {
      await transcriberRef.current.disconnect();
      transcriberRef.current = null;
    }
    if (interimRef.current.trim()) {
      appendScriptText(interimRef.current);
      interimRef.current = '';
    }
    setInterimTranscript('');
    setIsDictating(false);
    setIsConnectingDictation(false);
  };

  const handleToggleDictation = async () => {
    if (isDictating) {
      await stopDictation();
      return;
    }

    setState(prev => ({ ...prev, error: null }));
    setIsConnectingDictation(true);
    interimRef.current = '';
    setInterimTranscript('');

    const transcriber = new LiveTranscriber();
    transcriberRef.current = transcriber;

    try {
      await transcriber.connect({
        onInterim: (text) => {
          interimRef.current = text;
          setInterimTranscript(text);
        },
        onTranscript: (text) => {
          interimRef.current = '';
          setInterimTranscript('');
          appendScriptText(text);
        },
        onClose: () => {
          if (interimRef.current.trim()) {
            appendScriptText(interimRef.current);
            interimRef.current = '';
          }
          setInterimTranscript('');
          setIsDictating(false);
          setIsConnectingDictation(false);
          transcriberRef.current = null;
        },
        onError: (message) => {
          setState(prev => ({ ...prev, error: message }));
        },
      });
      setIsConnectingDictation(false);
      setIsDictating(true);
    } catch (err: any) {
      transcriberRef.current = null;
      setIsConnectingDictation(false);
      setIsDictating(false);
      setState(prev => ({
        ...prev,
        error: err?.message || "Failed to start microphone dictation.",
      }));
    }
  };

  // Sync Audio and Video Players
  const togglePlay = () => {
    if (videoRef.current && audioRef.current && state.generatedAudioSrc) {
      if (isPlaying) {
        videoRef.current.pause();
        audioRef.current.pause();
      } else {
        // Sync reset if drifting significantly
        if (Math.abs(videoRef.current.currentTime - audioRef.current.currentTime) > 0.5) {
             audioRef.current.currentTime = videoRef.current.currentTime;
        }
        videoRef.current.play();
        audioRef.current.play();
      }
      setIsPlaying(!isPlaying);
    } else if (videoRef.current) {
        // Just video playing
        if (isPlaying) videoRef.current.pause();
        else videoRef.current.play();
        setIsPlaying(!isPlaying);
    }
  };

  const handleTimeUpdate = () => {
     if (videoRef.current) {
         setCurrentTime(videoRef.current.currentTime);
         // Poor man's sync check during playback (not export)
         if (!isExporting && audioRef.current && state.generatedAudioSrc && !audioRef.current.paused) {
             const diff = Math.abs(videoRef.current.currentTime - audioRef.current.currentTime);
             if (diff > 0.3) {
                 audioRef.current.currentTime = videoRef.current.currentTime;
             }
         }
     }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
      const time = parseFloat(e.target.value);
      if (videoRef.current) videoRef.current.currentTime = time;
      if (audioRef.current) audioRef.current.currentTime = time;
      setCurrentTime(time);
  };

  const handleLoadedMetadata = () => {
      if (videoRef.current) setDuration(videoRef.current.duration);
  };

  const handleVideoError = () => {
      setState(prev => ({
          ...prev,
          error: "Error loading video. The format might not be supported by your browser.",
          videoSrc: null,
          videoFile: null
      }));
  };

  const formatTime = (t: number) => {
      const mins = Math.floor(t / 60);
      const secs = Math.floor(t % 60);
      return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleDownloadAudio = () => {
    if (!state.generatedAudioSrc) return;
    const link = document.createElement('a');
    link.href = state.generatedAudioSrc;
    link.download = `voiceover_${selectedLanguage}_${Date.now()}.wav`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getCurrentCaption = (time: number): Caption | undefined => {
      return state.captions.find(c => time >= c.start && time <= c.end);
  };

  // Helper to wrap text for canvas
  const wrapText = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) => {
      const words = text.split(' ');
      let line = '';
      const lines = [];

      for(let n = 0; n < words.length; n++) {
        const testLine = line + words[n] + ' ';
        const metrics = ctx.measureText(testLine);
        const testWidth = metrics.width;
        if (testWidth > maxWidth && n > 0) {
          lines.push(line);
          line = words[n] + ' ';
        } else {
          line = testLine;
        }
      }
      lines.push(line);
      
      // Draw lines upward from bottom (y) or downward? 
      // Let's draw downward but we need to calculate total height to position correctly if we want bottom alignment
      // Simple approach: start drawing lines
      for (let i = 0; i < lines.length; i++) {
          // Add a shadow/outline for readability
          ctx.strokeText(lines[i], x, y + (i * lineHeight));
          ctx.fillText(lines[i], x, y + (i * lineHeight));
      }
  };

  const handleCancelExport = () => {
    isExportingRef.current = false;
    if (exportCleanupRef.current) {
      exportCleanupRef.current();
    }
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    if (exportedVideoUrlRef.current) {
      URL.revokeObjectURL(exportedVideoUrlRef.current);
      exportedVideoUrlRef.current = null;
    }
    const url = URL.createObjectURL(blob);
    exportedVideoUrlRef.current = url;
    setExportedVideo({ url, filename });

    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const finalizeExportBlob = async (
    rawBlob: Blob,
    targetFormat: 'mp4' | 'mov' | 'mpeg' | 'webm'
  ) => {
    const rawExt = rawBlob.type.includes('mp4') ? 'mp4' : 'webm';

    if (targetFormat === rawExt) {
      triggerBlobDownload(rawBlob, `dubbed_video_${Date.now()}.${targetFormat}`);
      return;
    }

    if (targetFormat === 'webm' && rawExt !== 'webm') {
      triggerBlobDownload(rawBlob, `dubbed_video_${Date.now()}.${rawExt}`);
      return;
    }

    setExportStatus(`Converting to ${targetFormat.toUpperCase()}...`);
    isExportingRef.current = true;
    setIsExporting(true);

    try {
      const response = await fetch(`/api/export/convert?format=${targetFormat}`, {
        method: 'POST',
        headers: {
          'Content-Type': rawBlob.type || 'video/webm',
        },
        body: rawBlob,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to convert video to ${targetFormat.toUpperCase()}.`);
      }

      const convertedBlob = await response.blob();
      triggerBlobDownload(
        convertedBlob,
        `dubbed_video_${Date.now()}.${targetFormat}`
      );
    } finally {
      isExportingRef.current = false;
      setIsExporting(false);
    }
  };

  const handleExport = async () => {
    if (!videoRef.current || !state.generatedAudioSrc || isExportingRef.current) return;
    if (isDictating) {
      await stopDictation();
    }

    setState(prev => ({ ...prev, error: null }));

    // Reuse cached rendered recording if available for instant format conversion
    if (rawRecordedBlobRef.current) {
      try {
        await finalizeExportBlob(rawRecordedBlobRef.current, exportFormat);
      } catch (err: any) {
        setState(prev => ({
          ...prev,
          error: err?.message || "Failed to export video.",
        }));
      }
      return;
    }

    // Revoke any previous exported video URL
    if (exportedVideoUrlRef.current) {
      URL.revokeObjectURL(exportedVideoUrlRef.current);
      exportedVideoUrlRef.current = null;
    }
    setExportedVideo(null);

    // 1. Prepare UI
    setExportStatus('Rendering Video...');
    isExportingRef.current = true;
    setIsExporting(true);
    videoRef.current.pause();
    if (audioRef.current) audioRef.current.pause();

    const video = videoRef.current;
    const originalTime = video.currentTime;
    const originalMuted = video.muted;
    const originalLoop = video.loop;

    // 2. Setup Audio Context for mixing
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }
    const dest = audioCtx.createMediaStreamDestination();

    // Create a temporary audio element specifically for export
    const exportAudio = new Audio(state.generatedAudioSrc);
    exportAudio.crossOrigin = "anonymous";

    // Wait for audio to be ready
    try {
      await new Promise((resolve, reject) => {
        exportAudio.oncanplaythrough = resolve;
        exportAudio.onerror = reject;
        exportAudio.load();
      });
    } catch {
      isExportingRef.current = false;
      setState(prev => ({ ...prev, error: "Failed to load generated audio for export." }));
      setIsExporting(false);
      await audioCtx.close().catch(() => {});
      return;
    }

    const source = audioCtx.createMediaElementSource(exportAudio);
    source.connect(dest);

    // 3. Setup Canvas for Video Capture
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || video.clientWidth || 1280;
    canvas.height = video.videoHeight || video.clientHeight || 720;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      isExportingRef.current = false;
      setIsExporting(false);
      await audioCtx.close().catch(() => {});
      return;
    }

    // 4. Create MediaRecorder
    const canvasStream = canvas.captureStream(30);
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...dest.stream.getAudioTracks()
    ]);

    const preferredMimeType = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
      'video/mp4',
    ].find((type) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type));

    const mediaRecorder = preferredMimeType
      ? new MediaRecorder(combinedStream, { mimeType: preferredMimeType })
      : new MediaRecorder(combinedStream);

    const chunks: Blob[] = [];
    let cancelled = false;
    let rafId: number | null = null;
    let stopTriggered = false;

    const cleanupResources = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      video.removeEventListener('ended', finishRecording);
      video.pause();
      exportAudio.pause();
      canvasStream.getTracks().forEach(t => t.stop());
      combinedStream.getTracks().forEach(t => t.stop());
      void audioCtx.close().catch(() => {});
      video.currentTime = originalTime;
      video.muted = originalMuted;
      video.loop = originalLoop;
      isExportingRef.current = false;
      exportCleanupRef.current = null;
      setIsExporting(false);
      setIsPlaying(false);
    };

    const finishRecording = () => {
      if (stopTriggered) return;
      stopTriggered = true;
      video.pause();
      exportAudio.pause();
      if (mediaRecorder.state !== 'inactive') {
        try {
          mediaRecorder.stop();
        } catch {
          cleanupResources();
        }
      } else {
        cleanupResources();
      }
    };

    exportCleanupRef.current = () => {
      cancelled = true;
      finishRecording();
    };

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunks.push(e.data);
      }
    };

    mediaRecorder.onerror = () => {
      cleanupResources();
      setState(prev => ({ ...prev, error: "Video export failed on this browser." }));
    };

    mediaRecorder.onstop = async () => {
      if (cancelled) {
        cleanupResources();
        return;
      }

      const actualMimeType = mediaRecorder.mimeType || preferredMimeType || 'video/webm';
      const rawBlob = new Blob(chunks, { type: actualMimeType });

      cleanupResources();

      if (rawBlob.size === 0) {
        setState(prev => ({ ...prev, error: "Export produced an empty file. Please try again." }));
        return;
      }

      rawRecordedBlobRef.current = rawBlob;

      try {
        await finalizeExportBlob(rawBlob, exportFormat);
      } catch (err: any) {
        setState(prev => ({
          ...prev,
          error: err?.message || "Failed to convert exported video.",
        }));
      }
    };

    // 5. Start Recording Process
    video.loop = false;
    video.currentTime = 0;
    exportAudio.currentTime = 0;
    video.muted = true;

    video.addEventListener('ended', finishRecording, { once: true });

    mediaRecorder.start(250);

    try {
      await video.play();
      await exportAudio.play();
    } catch (e) {
      console.error("Export playback failed", e);
      cancelled = true;
      finishRecording();
      setState(prev => ({ ...prev, error: "Playback failed during export. Tap Export Video again." }));
      return;
    }

    // 6. Draw Loop
    const draw = () => {
      if (!isExportingRef.current || cancelled || stopTriggered) return;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      if (showCaptions) {
        const audioTime = exportAudio.currentTime;
        const activeCaption = state.captions.find(c => audioTime >= c.start && audioTime <= c.end);

        if (activeCaption) {
          const fontSize = Math.max(16, Math.floor(canvas.height * 0.05));
          ctx.font = `bold ${fontSize}px "Noto Kufi Arabic", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = Math.max(2, fontSize / 8);

          const padding = fontSize;
          const maxWidth = canvas.width - (padding * 4);
          const x = canvas.width / 2;
          const y = canvas.height - (padding * 2);

          wrapText(ctx, activeCaption.text, x, y, maxWidth, fontSize * 1.5);
        }
      }

      if (video.ended) {
        finishRecording();
      } else {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
  };

  const currentCaption = getCurrentCaption(currentTime);

  const selectedVoiceOption: VoiceOption | undefined = VOICE_OPTIONS.find(v => v.id === selectedVoice);

  const renderVoiceOptions = () => {
      const dzMale = VOICE_OPTIONS.filter(v => v.isAlgerian && v.gender === 'Male');
      const dzFemale = VOICE_OPTIONS.filter(v => v.isAlgerian && v.gender === 'Female');
      const stdMale = VOICE_OPTIONS.filter(v => !v.isAlgerian && v.gender === 'Male');
      const stdFemale = VOICE_OPTIONS.filter(v => !v.isAlgerian && v.gender === 'Female');

      return (
        <>
          {(voiceGenderFilter === 'All' || voiceGenderFilter === 'Male') && (
            <optgroup label="Algerian Darja — Male (جزائري - رجال)">
              {dzMale.map(v => (
                <option key={v.id} value={v.id}>{v.label}</option>
              ))}
            </optgroup>
          )}
          {(voiceGenderFilter === 'All' || voiceGenderFilter === 'Female') && (
            <optgroup label="Algerian Darja — Female (جزائرية - نساء)">
              {dzFemale.map(v => (
                <option key={v.id} value={v.id}>{v.label}</option>
              ))}
            </optgroup>
          )}
          {(voiceGenderFilter === 'All' || voiceGenderFilter === 'Male') && (
            <optgroup label="Standard — Male">
              {stdMale.map(v => (
                <option key={v.id} value={v.id}>{v.label}</option>
              ))}
            </optgroup>
          )}
          {(voiceGenderFilter === 'All' || voiceGenderFilter === 'Female') && (
            <optgroup label="Standard — Female">
              {stdFemale.map(v => (
                <option key={v.id} value={v.id}>{v.label}</option>
              ))}
            </optgroup>
          )}
        </>
      );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 h-full relative">
      
      {/* Export Overlay */}
      {isExporting && (
        <div className="absolute inset-0 z-50 bg-slate-900/95 flex flex-col items-center justify-center rounded-2xl backdrop-blur-md animate-in fade-in duration-300">
            <Loader2 className="w-16 h-16 text-purple-500 animate-spin mb-6" />
            <h2 className="text-2xl font-bold text-white">{exportStatus}</h2>
            <p className="text-slate-400 mt-2 text-center max-w-md">
                Creating your new video with {selectedLanguage} voiceover {showCaptions ? 'and captions' : ''}.
            </p>
             <p className="text-slate-500 text-sm mb-8 text-center max-w-xs bg-slate-800/50 p-3 rounded-lg border border-slate-700 mt-4">
                <span className="font-semibold text-purple-400">Note:</span> Export happens in real-time (1x speed) to ensure perfect synchronization.
            </p>
            
            <div className="w-64 md:w-96 bg-slate-700 rounded-full h-4 overflow-hidden shadow-inner border border-slate-600">
                <div 
                    className="h-full bg-gradient-to-r from-purple-600 to-blue-500 transition-all duration-200 ease-linear"
                    style={{width: `${duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0}%`}}
                />
            </div>

            <button
                type="button"
                onClick={handleCancelExport}
                className="mt-6 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sm text-slate-300 transition-colors"
            >
                Cancel
            </button>
        </div>
      )}

      {/* LEFT COLUMN: Input & Controls */}
      <div className="flex flex-col gap-6 overflow-y-auto pr-2 scrollbar-thin h-full">
        
        {/* 1. Upload Section */}
        <div className="bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-xl">
            <h3 className="text-lg font-semibold mb-4 flex items-center gap-2 text-purple-400">
                <FileVideo className="w-5 h-5" /> Step 1: Upload Video
            </h3>
            
            {!state.videoSrc ? (
                <div className="relative border-2 border-dashed border-slate-600 rounded-xl p-10 flex flex-col items-center justify-center text-slate-400 hover:border-purple-500 hover:bg-slate-700/30 transition-all group">
                    <input 
                        type="file" 
                        accept="video/*" 
                        onChange={handleFileChange} 
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <Upload className="w-12 h-12 mb-3 group-hover:text-purple-400 transition-colors" />
                    <p className="font-medium">Drag & Drop or Click to Upload</p>
                    <p className="text-sm text-slate-500 mt-1">MP4, MOV up to 50MB</p>
                </div>
            ) : (
                <div className="relative group rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center border border-slate-700 shadow-inner">
                     <video 
                        ref={videoRef}
                        src={state.videoSrc}
                        className="w-full h-full object-contain"
                        onTimeUpdate={handleTimeUpdate}
                        onLoadedMetadata={handleLoadedMetadata}
                        onEnded={() => setIsPlaying(false)}
                        onError={handleVideoError}
                        muted={!!state.generatedAudioSrc || isExporting}
                     />
                     
                     {/* Caption Overlay */}
                     {showCaptions && currentCaption && !isExporting && (
                         <div className="absolute bottom-8 left-0 right-0 flex justify-center pointer-events-none px-6">
                             <div className="bg-black/60 backdrop-blur-sm px-4 py-2 rounded-lg text-white font-medium text-center text-lg md:text-xl shadow-lg border border-white/10" dir="auto">
                                 {currentCaption.text}
                             </div>
                         </div>
                     )}

                     {/* Overlay Controls for basic preview */}
                     {!isExporting && (
                        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                            <button 
                                className="bg-white/20 backdrop-blur-sm p-4 rounded-full pointer-events-auto hover:bg-white/40 transition transform hover:scale-105"
                                onClick={togglePlay}
                            >
                                {isPlaying ? <Pause className="fill-white text-white w-8 h-8" /> : <Play className="fill-white text-white w-8 h-8 ml-1" />}
                            </button>
                        </div>
                     )}
                     <button 
                        onClick={() => {
                          if (isDictating) {
                            void stopDictation();
                          }
                          setState(prev => ({...prev, videoSrc: null, videoFile: null}));
                        }}
                        className="absolute top-2 right-2 bg-red-500/80 hover:bg-red-600 text-white text-xs px-2 py-1 rounded shadow pointer-events-auto backdrop-blur-sm"
                        disabled={isExporting}
                     >
                        Remove
                     </button>
                </div>
            )}
        </div>

        {/* 2. Configuration & Analysis */}
        {state.videoSrc && (
            <div className="bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-xl space-y-4 animate-in slide-in-from-bottom-4 duration-500">
                 <h3 className="text-lg font-semibold flex items-center gap-2 text-purple-400">
                    <Wand2 className="w-5 h-5" /> Step 2: Analyze & Script
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm text-slate-400 mb-1">Target Language</label>
                        <select 
                            value={selectedLanguage}
                            onChange={(e) => setSelectedLanguage(e.target.value as Language)}
                            className="w-full bg-slate-900 border border-slate-600 rounded-lg p-2 text-sm focus:border-purple-500 outline-none text-white"
                            disabled={isExporting}
                        >
                            {Object.values(Language).map(l => (
                                <option key={l} value={l}>{l}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm text-slate-400 mb-2">Voice</label>
                        
                        {/* Gender Toggle */}
                        <div className="flex bg-slate-900 p-1 rounded-lg border border-slate-600 mb-2">
                            {(['All', 'Male', 'Female'] as const).map((gender) => (
                                <button
                                    key={gender}
                                    onClick={() => setVoiceGenderFilter(gender)}
                                    disabled={isExporting}
                                    className={`flex-1 text-xs font-medium py-1.5 rounded-md transition-all ${
                                        voiceGenderFilter === gender
                                            ? 'bg-slate-700 text-white shadow-sm'
                                            : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                >
                                    {gender}
                                </button>
                            ))}
                        </div>

                        <div className="flex gap-2 items-center">
                          <select 
                              value={selectedVoice}
                              onChange={(e) => setSelectedVoice(e.target.value)}
                              className="flex-1 min-w-0 bg-slate-900 border border-slate-600 rounded-lg p-2 text-sm focus:border-purple-500 outline-none text-white"
                              disabled={isExporting}
                          >
                              {renderVoiceOptions()}
                          </select>
                          <button
                              type="button"
                              onClick={handlePreviewVoice}
                              disabled={isExporting}
                              title="Listen to voice sample"
                              className="p-2 rounded-lg bg-slate-900 border border-slate-600 hover:border-purple-500 text-purple-300 hover:text-white transition-colors shrink-0 disabled:opacity-50"
                          >
                              {isPreviewingVoice ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <Volume2 className="w-4 h-4" />
                              )}
                          </button>
                        </div>
                        {selectedVoiceOption && (
                          <p className="text-xs text-slate-400 mt-1.5 leading-snug">
                            {selectedVoiceOption.description}
                          </p>
                        )}
                    </div>
                </div>

                <div>
                    <label className="block text-sm text-slate-400 mb-1">Context / Instructions (Optional)</label>
                    <textarea 
                        value={videoContext}
                        onChange={(e) => setVideoContext(e.target.value)}
                        placeholder="E.g., Make it sound like a fast-paced sports commentary..."
                        className="w-full bg-slate-900 border border-slate-600 rounded-lg p-3 text-sm focus:border-purple-500 outline-none h-20 resize-none text-white"
                        disabled={isExporting}
                    />
                </div>

                <button
                    onClick={handleAnalyze}
                    disabled={state.isAnalyzing || isExporting}
                    className="w-full bg-purple-600 hover:bg-purple-700 disabled:bg-purple-600/50 disabled:cursor-not-allowed text-white font-medium py-3 rounded-xl transition-all flex items-center justify-center gap-2"
                >
                    {state.isAnalyzing ? <Loader2 className="animate-spin w-5 h-5" /> : <Wand2 className="w-5 h-5" />}
                    {state.isAnalyzing ? 'Analyzing Video...' : 'Generate Script with Gemini 3.0'}
                </button>
            </div>
        )}
      </div>

      {/* RIGHT COLUMN: Results */}
      <div className="flex flex-col gap-6 h-full overflow-hidden">
        {state.videoSrc && (
             <div className="bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-xl h-full flex flex-col animate-in slide-in-from-right-4 duration-500">
                <h3 className="text-lg font-semibold mb-4 flex items-center gap-2 text-purple-400">
                    <Edit3 className="w-5 h-5" /> Step 3: Review & Generate
                </h3>

                {state.error && (
                    <div className="bg-red-900/50 border border-red-500/50 text-red-200 p-4 rounded-xl mb-4 text-sm flex items-start gap-2">
                        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                        {state.error}
                    </div>
                )}

                <div className="flex-1 min-h-0 flex flex-col gap-2 mb-4">
                    <div className="flex justify-between items-center mb-1 gap-2">
                         <label className="text-sm text-slate-400">Generated Script (Editable)</label>
                         <div className="flex items-center gap-2">
                             <button
                                 type="button"
                                 onClick={handleToggleDictation}
                                 disabled={isExporting || isConnectingDictation}
                                 className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all border ${
                                     isDictating
                                         ? 'bg-red-600/20 border-red-500 text-red-300 hover:bg-red-600/30 animate-pulse'
                                         : 'bg-purple-600/20 border-purple-500/50 text-purple-300 hover:bg-purple-600/30'
                                 } disabled:opacity-50 disabled:cursor-not-allowed`}
                                 title="Speak directly to write the script without typing"
                             >
                                 {isConnectingDictation ? (
                                     <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                 ) : isDictating ? (
                                     <Square className="w-3.5 h-3.5 fill-current" />
                                 ) : (
                                     <Mic className="w-3.5 h-3.5" />
                                 )}
                                 {isConnectingDictation ? 'Connecting...' : isDictating ? 'Stop Speaking' : 'Speak Script'}
                             </button>
                             {state.generatedScript && (
                                 <span className="text-xs bg-slate-700 px-2 py-1 rounded text-slate-300">
                                    {state.generatedScript.length} chars
                                 </span>
                             )}
                         </div>
                    </div>
                    <textarea 
                        value={state.generatedScript}
                        onChange={(e) => setState(prev => ({...prev, generatedScript: e.target.value}))}
                        className="flex-1 w-full bg-slate-900 border border-slate-600 rounded-xl p-4 text-base focus:border-purple-500 outline-none resize-none font-serif leading-relaxed scrollbar-thin text-white"
                        placeholder="Script will appear here after analysis, or click 'Speak Script' to dictate directly..."
                        dir={selectedLanguage.includes('Arabic') ? 'rtl' : 'ltr'}
                        disabled={isExporting}
                    />
                    {isDictating && (
                        <div
                            className="bg-slate-900/90 border border-purple-500/40 rounded-lg px-3 py-2 text-sm text-purple-200 flex items-center gap-2"
                            dir={selectedLanguage.includes('Arabic') ? 'rtl' : 'ltr'}
                        >
                            <span className="w-2 h-2 rounded-full bg-red-500 animate-ping shrink-0" />
                            <span className="truncate">
                                {interimTranscript || 'Listening... speak directly to write your script'}
                            </span>
                        </div>
                    )}
                </div>

                <div className="flex flex-col gap-3">
                    <button
                        onClick={handleGenerateAudio}
                        disabled={!state.generatedScript || state.isGeneratingAudio || isExporting}
                        className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-600/50 disabled:cursor-not-allowed text-white font-medium py-3 rounded-xl transition-all flex items-center justify-center gap-2"
                    >
                        {state.isGeneratingAudio ? <Loader2 className="animate-spin w-5 h-5" /> : <RefreshCw className="w-5 h-5" />}
                        {state.isGeneratingAudio ? 'Synthesizing Voice...' : 'Generate Audio'}
                    </button>

                    {state.generatedAudioSrc && (
                        <div className="flex flex-col gap-3 bg-slate-900/50 p-4 rounded-xl border border-slate-700/50 animate-in fade-in">
                            <div className="flex items-center justify-between text-green-400 text-sm font-medium">
                                <span className="flex items-center gap-2">
                                    <CheckCircle2 className="w-4 h-4" /> Audio Ready
                                </span>
                                <span className="text-xs text-slate-500">{formatTime(duration)}</span>
                            </div>
                            
                            <audio 
                                ref={audioRef}
                                src={state.generatedAudioSrc} 
                                className="hidden"
                                onLoadedMetadata={handleAudioLoadedMetadata}
                                onEnded={() => setIsPlaying(false)}
                            />

                            {/* Playback Progress for Audio Preview */}
                            <div className="flex items-center gap-3">
                                <button 
                                    onClick={togglePlay}
                                    className="w-10 h-10 rounded-full bg-white text-slate-900 flex items-center justify-center hover:bg-slate-200 transition"
                                    disabled={isExporting}
                                >
                                    {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
                                </button>
                                <input 
                                    type="range" 
                                    min={0} 
                                    max={duration || 100} 
                                    value={currentTime}
                                    onChange={handleSeek}
                                    className="flex-1 accent-purple-500 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer"
                                    disabled={isExporting}
                                />
                            </div>

                            <div className="flex items-center gap-2 mt-2">
                                <button 
                                    onClick={() => {
                                      rawRecordedBlobRef.current = null;
                                      setShowCaptions(!showCaptions);
                                    }}
                                    className={`flex-1 text-sm py-2 rounded-lg border flex items-center justify-center gap-2 transition-colors ${showCaptions ? 'bg-slate-700 border-purple-500 text-purple-200' : 'border-slate-600 text-slate-400 hover:border-slate-500'}`}
                                >
                                    <Captions className="w-4 h-4" />
                                    {showCaptions ? 'Captions On' : 'Captions Off'}
                                </button>
                            </div>

                            {/* Export Video Format Selector */}
                            <div className="flex flex-col gap-1.5 mt-1">
                                <span className="text-xs text-slate-400">Video Download Format</span>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 bg-slate-900 p-1 rounded-lg border border-slate-700">
                                    {([
                                      { id: 'mp4', label: 'MP4 (.mp4)' },
                                      { id: 'mov', label: 'MOV (.mov)' },
                                      { id: 'mpeg', label: 'MPEG (.mpeg)' },
                                      { id: 'webm', label: 'WebM' },
                                    ] as const).map((fmt) => (
                                        <button
                                            key={fmt.id}
                                            type="button"
                                            onClick={() => setExportFormat(fmt.id)}
                                            disabled={isExporting}
                                            className={`text-xs font-medium py-1.5 px-2 rounded-md transition-all ${
                                                exportFormat === fmt.id
                                                    ? 'bg-emerald-600 text-white shadow-sm'
                                                    : 'text-slate-400 hover:text-slate-200'
                                            }`}
                                        >
                                            {fmt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3 mt-1">
                                <button
                                    onClick={handleDownloadAudio}
                                    disabled={isExporting}
                                    className="bg-slate-700 hover:bg-slate-600 text-white font-medium py-2 rounded-lg transition-all flex items-center justify-center gap-2 text-sm"
                                >
                                    <Music className="w-4 h-4" />
                                    Audio Only
                                </button>
                                <button
                                    onClick={handleExport}
                                    disabled={isExporting}
                                    className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-600/50 text-white font-medium py-2 rounded-lg transition-all flex items-center justify-center gap-2 text-sm shadow-lg shadow-emerald-900/20"
                                >
                                    <Download className="w-4 h-4" />
                                    Export {exportFormat.toUpperCase()}
                                </button>
                            </div>

                            {exportedVideo && (
                                <a
                                    href={exportedVideo.url}
                                    download={exportedVideo.filename}
                                    className="w-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/60 text-emerald-200 font-medium py-2.5 rounded-lg transition-all flex items-center justify-center gap-2 text-sm"
                                >
                                    <Download className="w-4 h-4" />
                                    Télécharger la vidéo prête ({exportedVideo.filename.split('.').pop()?.toUpperCase()})
                                </a>
                            )}
                        </div>
                    )}
                </div>
            </div>
        )}

        {!state.videoSrc && (
             <div className="flex-1 flex flex-col items-center justify-center text-slate-600 p-8 border border-slate-800 rounded-2xl border-dashed">
                <FileVideo className="w-16 h-16 mb-4 opacity-20" />
                <p>Upload a video to start the dubbing process</p>
             </div>
        )}
      </div>
    </div>
  );
};
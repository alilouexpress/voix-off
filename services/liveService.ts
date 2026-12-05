function pcmFloatToBase64(data: Float32Array): string {
  const l = data.length;
  const int16 = new Int16Array(l);
  for (let i = 0; i < l; i++) {
    const clamped = Math.max(-1, Math.min(1, data[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const uint8 = new Uint8Array(int16.buffer);
  let binary = '';
  const len = uint8.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(uint8[i]);
  }
  return btoa(binary);
}

export class LiveClient {
  private ws: WebSocket | null = null;
  private audioContext: AudioContext | null = null;
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private currentStream: MediaStream | null = null;

  async connect(
    onAudioData: (base64Data: string) => void,
    onClose: () => void,
    onError?: (message: string) => void,
    onInterrupted?: () => void
  ): Promise<void> {
    // Audio Context for Input (16kHz PCM)
    this.audioContext = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)({
      sampleRate: 16000,
    });

    // Get User Media
    try {
      this.currentStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      await this.cleanupAudio();
      throw err;
    }

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/api/live`;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            data?: string;
            message?: string;
          };

          if (msg.type === 'ready') {
            if (!settled) {
              settled = true;
              this.startAudioStream();
              resolve();
            }
          } else if (msg.type === 'audio' && msg.data) {
            onAudioData(msg.data);
          } else if (msg.type === 'interrupted') {
            onInterrupted?.();
          } else if (msg.type === 'error') {
            const errorMsg = msg.message || 'Live session error';
            if (!settled) {
              settled = true;
              reject(new Error(errorMsg));
            } else {
              onError?.(errorMsg);
            }
          } else if (msg.type === 'closed') {
            onClose();
          }
        } catch {
          // Ignore malformed server messages
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error('WebSocket connection failed'));
        } else {
          onError?.('Live connection error');
        }
      };

      ws.onclose = () => {
        if (!settled) {
          settled = true;
          reject(new Error('Live connection closed before ready'));
        } else {
          onClose();
        }
      };
    }).catch(async (err) => {
      await this.disconnect();
      throw err;
    });
  }

  private startAudioStream() {
    if (!this.audioContext || !this.currentStream || !this.ws) return;

    this.inputSource = this.audioContext.createMediaStreamSource(this.currentStream);
    this.processor = this.audioContext.createScriptProcessor(4096, 1, 1);

    this.processor.onaudioprocess = (e) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const inputData = e.inputBuffer.getChannelData(0);
      const base64 = pcmFloatToBase64(inputData);
      this.ws.send(JSON.stringify({ type: 'audio', data: base64 }));
    };

    this.inputSource.connect(this.processor);
    this.processor.connect(this.audioContext.destination);
  }

  private async cleanupAudio() {
    if (this.processor) {
      this.processor.disconnect();
      this.processor.onaudioprocess = null;
      this.processor = null;
    }

    if (this.inputSource) {
      this.inputSource.disconnect();
      this.inputSource = null;
    }

    if (this.currentStream) {
      this.currentStream.getTracks().forEach((track) => track.stop());
      this.currentStream = null;
    }

    if (this.audioContext) {
      await this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
  }

  async disconnect() {
    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close();
      }
    }

    await this.cleanupAudio();
  }
}

export class LiveTranscriber {
  private ws: WebSocket | null = null;
  private audioContext: AudioContext | null = null;
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private currentStream: MediaStream | null = null;

  async connect(callbacks: {
    onInterim: (text: string) => void;
    onTranscript: (text: string) => void;
    onClose: () => void;
    onError?: (message: string) => void;
  }): Promise<void> {
    this.audioContext = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)({
      sampleRate: 16000,
    });

    try {
      this.currentStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      await this.cleanupAudio();
      throw err;
    }

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/api/transcribe-live`;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            text?: string;
            message?: string;
          };

          if (msg.type === 'ready') {
            if (!settled) {
              settled = true;
              this.startAudioStream();
              resolve();
            }
          } else if (msg.type === 'interim' && msg.text) {
            callbacks.onInterim(msg.text);
          } else if (msg.type === 'transcript' && msg.text) {
            callbacks.onTranscript(msg.text);
          } else if (msg.type === 'error') {
            const errorMsg = msg.message || 'Live transcription error';
            if (!settled) {
              settled = true;
              reject(new Error(errorMsg));
            } else {
              callbacks.onError?.(errorMsg);
            }
          } else if (msg.type === 'closed') {
            callbacks.onClose();
          }
        } catch {
          // Ignore malformed server messages
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error('WebSocket connection failed'));
        } else {
          callbacks.onError?.('Live transcription connection error');
        }
      };

      ws.onclose = () => {
        if (!settled) {
          settled = true;
          reject(new Error('Live transcription closed before ready'));
        } else {
          callbacks.onClose();
        }
      };
    }).catch(async (err) => {
      await this.disconnect();
      throw err;
    });
  }

  private startAudioStream() {
    if (!this.audioContext || !this.currentStream || !this.ws) return;

    this.inputSource = this.audioContext.createMediaStreamSource(this.currentStream);
    this.processor = this.audioContext.createScriptProcessor(4096, 1, 1);

    this.processor.onaudioprocess = (e) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const inputData = e.inputBuffer.getChannelData(0);
      const base64 = pcmFloatToBase64(inputData);
      this.ws.send(JSON.stringify({ type: 'audio', data: base64 }));
    };

    this.inputSource.connect(this.processor);
    this.processor.connect(this.audioContext.destination);
  }

  private async cleanupAudio() {
    if (this.processor) {
      this.processor.disconnect();
      this.processor.onaudioprocess = null;
      this.processor = null;
    }

    if (this.inputSource) {
      this.inputSource.disconnect();
      this.inputSource = null;
    }

    if (this.currentStream) {
      this.currentStream.getTracks().forEach((track) => track.stop());
      this.currentStream = null;
    }

    if (this.audioContext) {
      await this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
  }

  async disconnect() {
    await this.cleanupAudio();

    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      if (socket.readyState === WebSocket.OPEN) {
        await new Promise((r) => setTimeout(r, 350));
      }
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close();
      }
    }
  }
}

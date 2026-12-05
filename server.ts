import express from "express";
import type { Request, Response } from "express";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import os from "node:os";
import crypto from "node:crypto";
import { GoogleGenAI, Modality } from "@google/genai";
import type { LiveServerMessage } from "@google/genai";
import { WebSocketServer } from "ws";
import type { WebSocket } from "ws";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// speechConfig requires v1beta (SDK 3.0+ defaults to v1).
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Live API (BidiGenerateContent) requires v1beta (SDK 3.0+ defaults to v1).
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

function addWavHeader(
  samples: Buffer,
  sampleRate = 24000,
  numChannels = 1
): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + samples.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * numChannels * 2, 28);
  header.writeUInt16LE(numChannels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(samples.length, 40);
  return Buffer.concat([header, samples]);
}

function getErrorStatus(error: unknown): number {
  if (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof (error as { status: unknown }).status === "number"
  ) {
    const status = (error as { status: number }).status;
    if (status >= 400 && status < 600) {
      return status;
    }
  }
  if (error instanceof Error && error.message) {
    if (
      error.message.includes("RESOURCE_EXHAUSTED") ||
      error.message.includes('"code":429')
    ) {
      return 429;
    }
  }
  return 500;
}

function getErrorMessage(error: unknown, fallback: string): string {
  const status = getErrorStatus(error);
  if (status === 429) {
    return "Daily free-tier quota exceeded for this model. Please retry later or select a billing-enabled API key in Settings > Secrets.";
  }

  if (error instanceof Error && error.message) {
    const raw = error.message.trim();
    if (raw.startsWith("{")) {
      try {
        const parsed = JSON.parse(raw) as { error?: { message?: string } };
        if (parsed?.error?.message) {
          return parsed.error.message;
        }
      } catch {
        // Fall through to raw message
      }
    }
    return raw;
  }
  return fallback;
}

const ttsAudioCache = new Map<string, string>();
const MAX_TTS_CACHE_ENTRIES = 50;

function getCachedTtsAudio(key: string): string | undefined {
  const hit = ttsAudioCache.get(key);
  if (hit !== undefined) {
    ttsAudioCache.delete(key);
    ttsAudioCache.set(key, hit);
  }
  return hit;
}

function setCachedTtsAudio(key: string, base64Wav: string): void {
  if (ttsAudioCache.has(key)) {
    ttsAudioCache.delete(key);
  } else if (ttsAudioCache.size >= MAX_TTS_CACHE_ENTRIES) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey !== undefined) {
      ttsAudioCache.delete(oldestKey);
    }
  }
  ttsAudioCache.set(key, base64Wav);
}

const ALGERIAN_VOICE_PRESETS: Record<string, { voiceName: string; style: string }> = {
  dz_karim: {
    voiceName: "Charon",
    style:
      "Native Algerian man speaking natural Algerian Darja (Algiers accent), warm, friendly, expressive social media narrator voice, authentic North African Arabic pronunciation and rhythm",
  },
  dz_yacine: {
    voiceName: "Puck",
    style:
      "Energetic young Algerian man speaking lively Algerian Darja, fast-paced engaging storytelling and commentary tone, authentic Algerian pronunciation",
  },
  dz_sofiane: {
    voiceName: "Fenrir",
    style:
      "Deep, authoritative Algerian man speaking clear Algerian Darja, calm documentary and cinematic voiceover tone, authentic Algerian accent",
  },
  dz_amine: {
    voiceName: "Orpheus",
    style:
      "Charismatic Algerian man speaking natural Algerian Darja with a warm western Algerian cadence, conversational and engaging presenter tone",
  },
  dz_yasmine: {
    voiceName: "Kore",
    style:
      "Native Algerian woman speaking natural Algerian Darja (Algiers accent), warm, clear, friendly lifestyle and vlog narrator voice, authentic Algerian Arabic pronunciation",
  },
  dz_meriem: {
    voiceName: "Aoede",
    style:
      "Expressive Algerian woman speaking fluent Algerian Darja, bright, engaging commercial and storytelling voiceover tone, authentic Algerian pronunciation",
  },
  dz_lina: {
    voiceName: "Zephyr",
    style:
      "Modern young Algerian woman speaking clear Algerian Darja, calm, articulate and soothing explainer narration tone, authentic Algerian Arabic accent",
  },
  dz_kenza: {
    voiceName: "Leda",
    style:
      "Lively young Algerian woman speaking energetic Algerian Darja, playful, enthusiastic and expressive short-video narration tone",
  },
};

const app = express();
app.use(express.json({ limit: "100mb" }));

app.post("/api/dubbing/script", async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }

    const { videoBase64, mimeType, language, context } = req.body as {
      videoBase64?: string;
      mimeType?: string;
      language?: string;
      context?: string;
    };

    if (!videoBase64 || typeof videoBase64 !== "string") {
      res.status(400).json({ error: "Missing video data." });
      return;
    }

    const safeMimeType =
      typeof mimeType === "string" && mimeType.startsWith("video/")
        ? mimeType
        : "video/mp4";

    let langPrompt = "";
    switch (language) {
      case "Arabic (Algerian/Darja)":
        langPrompt =
          "The script MUST be in natural spoken Algerian Arabic dialect (Darja). Write it in Arabic script (including any common Algerian-French terms written phonetically in Arabic script if needed) so it reads smoothly for Algerian voiceover narration.";
        break;
      case "French":
        langPrompt = "The script MUST be in French.";
        break;
      case "English":
        langPrompt = "The script MUST be in English.";
        break;
      default:
        langPrompt = "The script MUST be in Modern Standard Arabic.";
    }

    const prompt = `
      You are a professional voiceover artist and scriptwriter.
      Task: Analyze the visual content of the attached video and write a synchronized narration script.
      
      Requirements:
      1. ${langPrompt}
      2. The script should match the video's pacing and events.
      3. Tone: ${context || "Casual and engaging"}.
      4. Output ONLY the raw text of the script to be spoken. Do not include timestamps, scene descriptions, or actor notes in the final output text block, just the words to be spoken by the narrator.
      5. Keep it concise enough to fit within the video duration.
    `;

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: {
        parts: [
          { inlineData: { mimeType: safeMimeType, data: videoBase64 } },
          { text: prompt },
        ],
      },
    });

    res.json({ script: response.text || "Could not generate script." });
  } catch (error) {
    console.error("Error generating script:", error);
    res
      .status(getErrorStatus(error))
      .json({ error: getErrorMessage(error, "Failed to analyze video.") });
  }
});

app.post("/api/dubbing/speech", async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }

    const { text, voice, language } = req.body as {
      text?: string;
      voice?: string;
      language?: string;
    };

    if (!text || typeof text !== "string" || !text.trim()) {
      res.status(400).json({ error: "Missing script text." });
      return;
    }

    const trimmedText = text.trim();
    const preset = typeof voice === "string" ? ALGERIAN_VOICE_PRESETS[voice] : undefined;
    const voiceName = preset
      ? preset.voiceName
      : typeof voice === "string" && voice
      ? voice
      : "Charon";

    const style =
      preset?.style ??
      (language === "Arabic (Algerian/Darja)"
        ? "Speak in natural Algerian Arabic (Darja) dialect with authentic Algerian pronunciation"
        : undefined);

    const model = "gemini-3.8-flash-lite-tts";
    const cacheKey = `${model}:${voiceName}:${style ?? ""}:${trimmedText}`;
    const cachedAudioBase64 = getCachedTtsAudio(cacheKey);
    if (cachedAudioBase64) {
      res.json({
        audioBase64: cachedAudioBase64,
        mimeType: "audio/wav",
      });
      return;
    }

    const response = await ttsAi.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            style
              ? { text: trimmedText, speechMetadata: { style } }
              : { text: trimmedText },
          ],
        },
      ],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName,
            },
          },
        },
      },
    });

    const base64Audio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

    if (!base64Audio) {
      res.status(500).json({ error: "No audio data received" });
      return;
    }

    const audioBytes = Buffer.from(base64Audio, "base64");
    const isWav =
      audioBytes.length >= 4 &&
      audioBytes.subarray(0, 4).toString("ascii") === "RIFF";
    const wavBytes = isWav ? audioBytes : addWavHeader(audioBytes);
    const wavBase64 = wavBytes.toString("base64");
    setCachedTtsAudio(cacheKey, wavBase64);

    res.json({
      audioBase64: wavBase64,
      mimeType: "audio/wav",
    });
  } catch (error) {
    console.error("Error generating speech:", error);
    res
      .status(getErrorStatus(error))
      .json({ error: getErrorMessage(error, "Failed to generate speech.") });
  }
});

app.post(
  "/api/export/convert",
  express.raw({
    type: ["application/octet-stream", "video/*"],
    limit: "150mb",
  }),
  async (req: Request, res: Response) => {
    const formatParam = req.query.format;
    const format =
      formatParam === "mpeg" || formatParam === "mp4" || formatParam === "mov"
        ? formatParam
        : null;

    if (!format) {
      res
        .status(400)
        .json({ error: "Unsupported format. Use 'mp4', 'mov', or 'mpeg'." });
      return;
    }

    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: "Missing video binary data." });
      return;
    }

    const id = crypto.randomUUID();
    const contentType = req.headers["content-type"] || "";
    const inputExt = contentType.includes("mp4")
      ? "mp4"
      : contentType.includes("quicktime") || contentType.includes("mov")
      ? "mov"
      : "webm";
    const inputPath = path.join(os.tmpdir(), `dub_in_${id}.${inputExt}`);
    const outputPath = path.join(os.tmpdir(), `dub_out_${id}.${format}`);

    try {
      await fs.writeFile(inputPath, req.body);

      const ffmpegArgs =
        format === "mpeg"
          ? [
              "-y",
              "-i",
              inputPath,
              "-vf",
              "scale=trunc(iw/2)*2:trunc(ih/2)*2",
              "-r",
              "30",
              "-c:v",
              "mpeg2video",
              "-q:v",
              "4",
              "-c:a",
              "mp2",
              "-ar",
              "44100",
              "-ac",
              "2",
              "-b:a",
              "192k",
              "-f",
              "mpeg",
              outputPath,
            ]
          : [
              "-y",
              "-i",
              inputPath,
              "-vf",
              "scale=trunc(iw/2)*2:trunc(ih/2)*2",
              "-r",
              "30",
              "-c:v",
              "libx264",
              "-preset",
              "fast",
              "-crf",
              "22",
              "-pix_fmt",
              "yuv420p",
              "-c:a",
              "aac",
              "-ar",
              "44100",
              "-ac",
              "2",
              "-b:a",
              "192k",
              "-movflags",
              "+faststart",
              "-f",
              format === "mov" ? "mov" : "mp4",
              outputPath,
            ];

      await execFileAsync("ffmpeg", ffmpegArgs, { maxBuffer: 10 * 1024 * 1024 });
      const outputBuffer = await fs.readFile(outputPath);

      const outputMimeType =
        format === "mpeg"
          ? "video/mpeg"
          : format === "mov"
          ? "video/quicktime"
          : "video/mp4";

      res.setHeader("Content-Type", outputMimeType);
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="dubbed_video.${format}"`
      );
      res.send(outputBuffer);
    } catch (error) {
      console.error("Error converting exported video:", error);
      res.status(500).json({
        error: getErrorMessage(error, "Failed to convert video format."),
      });
    } finally {
      await fs.unlink(inputPath).catch(() => {});
      await fs.unlink(outputPath).catch(() => {});
    }
  }
);

async function startServer() {
  const isProd = process.env.NODE_ENV === "production";

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    });

    app.get("/@vite/client", async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest("/@vite/client");
        if (!result) {
          next();
          return;
        }
        const patched = result.code.replace(
          "const createWebSocketModuleRunnerTransport = (options) => {",
          "const createWebSocketModuleRunnerTransport = () => ({ async connect() {}, async disconnect() {}, send() {} }); const _unusedCreateWebSocketModuleRunnerTransport = (options) => {"
        );
        res.setHeader("Content-Type", "application/javascript");
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*splat", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const transcribeWss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (req, socket, head) => {
    const { pathname } = new URL(req.url || "/", "http://localhost");
    if (pathname === "/api/live") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } else if (pathname === "/api/transcribe-live") {
      transcribeWss.handleUpgrade(req, socket, head, (ws) => {
        transcribeWss.emit("connection", ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  transcribeWss.on("connection", async (clientWs: WebSocket) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          type: "error",
          message: "GEMINI_API_KEY is not configured on the server.",
        })
      );
      clientWs.close();
      return;
    }

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosed = false;
    const pendingAudio: string[] = [];

    clientWs.on("message", (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as {
          type?: string;
          data?: string;
        };
        if (parsed.type === "audio" && typeof parsed.data === "string") {
          if (session && !isClosed) {
            session.sendRealtimeInput({
              audio: { data: parsed.data, mimeType: "audio/pcm;rate=16000" },
            });
          } else if (!isClosed) {
            pendingAudio.push(parsed.data);
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on("close", () => {
      isClosed = true;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close errors
        }
        session = null;
      }
    });

    try {
      const liveSession = await liveAi.live.connect({
        model: "gemini-3.5-transcribe-live",
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes: [],
          },
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ type: "ready" }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== clientWs.OPEN) return;
            const content = message.serverContent;
            if (content?.interimInputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: "interim",
                  text: content.interimInputTranscription.text,
                })
              );
            }
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: "transcript",
                  text: content.inputTranscription.text,
                })
              );
            }
          },
          onclose: () => {
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ type: "closed" }));
              clientWs.close();
            }
          },
          onerror: (err: unknown) => {
            console.error("Live Transcription Error", err);
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: "error",
                  message: getErrorMessage(err, "Live transcription error"),
                })
              );
              clientWs.close();
            }
          },
        },
      });

      if (isClosed) {
        liveSession.close();
        return;
      }

      session = liveSession;
      while (pendingAudio.length > 0 && !isClosed) {
        const audioData = pendingAudio.shift();
        if (audioData) {
          session.sendRealtimeInput({
            audio: { data: audioData, mimeType: "audio/pcm;rate=16000" },
          });
        }
      }
    } catch (error) {
      console.error("Failed to connect to Gemini Live Transcription:", error);
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: "error",
            message: getErrorMessage(
              error,
              "Failed to start live transcription."
            ),
          })
        );
        clientWs.close();
      }
    }
  });

  wss.on("connection", async (clientWs: WebSocket) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          type: "error",
          message: "GEMINI_API_KEY is not configured on the server.",
        })
      );
      clientWs.close();
      return;
    }

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosed = false;
    const pendingAudio: string[] = [];

    clientWs.on("message", (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as {
          type?: string;
          data?: string;
        };
        if (parsed.type === "audio" && typeof parsed.data === "string") {
          if (session && !isClosed) {
            session.sendRealtimeInput({
              audio: { data: parsed.data, mimeType: "audio/pcm;rate=16000" },
            });
          } else if (!isClosed) {
            pendingAudio.push(parsed.data);
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on("close", () => {
      isClosed = true;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close errors
        }
        session = null;
      }
    });

    try {
      const liveSession = await liveAi.live.connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Puck" } },
          },
          systemInstruction:
            "You are a helpful, conversational AI assistant. You speak concisely.",
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ type: "ready" }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== clientWs.OPEN) return;
            for (const part of message.serverContent?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({ type: "audio", data: part.inlineData.data })
                );
              }
            }
            if (message.serverContent?.interrupted) {
              clientWs.send(JSON.stringify({ type: "interrupted" }));
            }
          },
          onclose: () => {
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ type: "closed" }));
              clientWs.close();
            }
          },
          onerror: (err: unknown) => {
            console.error("Live Session Error", err);
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: "error",
                  message: getErrorMessage(err, "Live session error"),
                })
              );
              clientWs.close();
            }
          },
        },
      });

      if (isClosed) {
        liveSession.close();
        return;
      }

      session = liveSession;
      while (pendingAudio.length > 0 && !isClosed) {
        const audioData = pendingAudio.shift();
        if (audioData) {
          session.sendRealtimeInput({
            audio: { data: audioData, mimeType: "audio/pcm;rate=16000" },
          });
        }
      }
    } catch (error) {
      console.error("Failed to connect to Gemini Live:", error);
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: "error",
            message: getErrorMessage(error, "Failed to connect to Gemini Live."),
          })
        );
        clientWs.close();
      }
    }
  });

  const PORT = Number(process.env.PORT) || 3000;
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

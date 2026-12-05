import { Language, VoiceName, Caption } from "../types";

// Helper to convert File to Base64
export const fileToGenerativePart = async (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64String = reader.result as string;
      // Remove data url prefix (e.g. "data:video/mp4;base64,")
      const base64Data = base64String.split(',')[1];
      resolve(base64Data);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

// Helper to convert base64 to Uint8Array
const base64ToUint8Array = (base64: string): Uint8Array => {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
};

export const generateVideoScript = async (
  videoFile: File,
  language: Language,
  context: string
): Promise<string> => {
  try {
    const videoBase64 = await fileToGenerativePart(videoFile);

    const response = await fetch('/api/dubbing/script', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        videoBase64,
        mimeType: videoFile.type || 'video/mp4',
        language,
        context,
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Failed to analyze video.');
    }

    return data.script || "Could not generate script.";
  } catch (error) {
    console.error("Error generating script:", error);
    throw error;
  }
};

export const generateSpeech = async (
  text: string,
  voice: string,
  language?: Language
): Promise<string> => {
  try {
    const response = await fetch('/api/dubbing/speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text,
        voice,
        language,
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Failed to generate speech.');
    }

    const base64Audio = data.audioBase64;
    if (!base64Audio) {
      throw new Error("No audio data received");
    }

    const wavBytes = base64ToUint8Array(base64Audio);
    const blob = new Blob([wavBytes], { type: data.mimeType || 'audio/wav' });

    return URL.createObjectURL(blob);
  } catch (error) {
    console.error("Error generating speech:", error);
    throw error;
  }
};

/**
 * Estimates caption timings by distributing the total audio duration
 * across sentences based on their character length.
 */
export const estimateCaptions = (script: string, totalDuration: number): Caption[] => {
  // Split script into sentences or major phrases
  // This regex looks for sentence terminators (. ! ?) followed by whitespace or end of string
  const sentences = script.match(/[^.!?\n]+[.!?\n]*/g) || [script];
  
  const captions: Caption[] = [];
  const totalLength = script.length;
  let currentTime = 0;

  sentences.forEach((sentence) => {
    const trimmed = sentence.trim();
    if (!trimmed) return;

    const duration = (sentence.length / totalLength) * totalDuration;
    
    captions.push({
      text: trimmed,
      start: currentTime,
      end: currentTime + duration
    });
    
    currentTime += duration;
  });

  return captions;
};
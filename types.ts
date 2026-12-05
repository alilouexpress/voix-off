export enum AppMode {
  DUBBING = 'dubbing',
  LIVE = 'live',
}

export enum Language {
  ARABIC_ALGERIAN = 'Arabic (Algerian/Darja)',
  ARABIC_MSA = 'Arabic (Modern Standard)',
  FRENCH = 'French',
  ENGLISH = 'English',
}

export enum VoiceName {
  PUCK = 'Puck',
  CHARON = 'Charon',
  KORE = 'Kore',
  FENRIR = 'Fenrir',
  ZEPHYR = 'Zephyr',
  ORPHEUS = 'Orpheus',
  PEGASUS = 'Pegasus',
  AOEDE = 'Aoede',
  LEDA = 'Leda',
}

export interface VoiceOption {
  id: string;
  label: string;
  gender: 'Male' | 'Female';
  isAlgerian: boolean;
  prebuiltVoice: VoiceName;
  description: string;
  sampleText: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  // Algerian Darja - Male
  {
    id: 'dz_karim',
    label: 'كريم — Karim (دارجة عاصمية)',
    gender: 'Male',
    isAlgerian: true,
    prebuiltVoice: VoiceName.CHARON,
    description: 'Warm, natural Algerian Darja male narrator (Algiers accent)',
    sampleText: 'السلام عليكم خاوتي، مرحبا بيكم معايا فهاد الفيديو الجديد، تبعو مليح!',
  },
  {
    id: 'dz_yacine',
    label: 'ياسين — Yacine (حماس وريلز)',
    gender: 'Male',
    isAlgerian: true,
    prebuiltVoice: VoiceName.PUCK,
    description: 'Energetic young Algerian male voice for Reels & fast commentary',
    sampleText: 'واش راكم يا جماعة! اليوم جبنالكم حاجة واعرة بزاف، ما تراطوش!',
  },
  {
    id: 'dz_sofiane',
    label: 'سفيان — Sofiane (صوت وثائقي عميق)',
    gender: 'Male',
    isAlgerian: true,
    prebuiltVoice: VoiceName.FENRIR,
    description: 'Deep, authoritative Algerian male voice for documentaries & stories',
    sampleText: 'في كل بلاصة في بلادنا كاينة حكاية، واليوم راح نحكيو قصة تستاهل تسمعها.',
  },
  {
    id: 'dz_amine',
    label: 'أمين — Amine (ودي / وهراني)',
    gender: 'Male',
    isAlgerian: true,
    prebuiltVoice: VoiceName.ORPHEUS,
    description: 'Charismatic, friendly Western Algerian Darja presenter voice',
    sampleText: 'أهلا خويا، راك واجد؟ ارواح تشوف معايا كيفاش درنا هاد الخدمة الشابة.',
  },

  // Algerian Darja - Female
  {
    id: 'dz_yasmine',
    label: 'ياسمين — Yasmine (دارجة عاصمية دافئة)',
    gender: 'Female',
    isAlgerian: true,
    prebuiltVoice: VoiceName.KORE,
    description: 'Warm, clear Algerian female Darja voice for vlogs & tutorials',
    sampleText: 'سلام لبنات، إن شاء الله تكونو كامل بخير! اليوم راح نشارك معاكم وصفة هايلة.',
  },
  {
    id: 'dz_meriem',
    label: 'مريم — Meriem (صوت إعلاني وقصصي)',
    gender: 'Female',
    isAlgerian: true,
    prebuiltVoice: VoiceName.AOEDE,
    description: 'Expressive, bright Algerian female voice for ads & storytelling',
    sampleText: 'تخيلو منتوج يسهللكم حياتكم كامل! اكتشفو العرض الجديد اللي راهو داير حالة.',
  },
  {
    id: 'dz_lina',
    label: 'لينا — Lina (هادئة وعصرية)',
    gender: 'Female',
    isAlgerian: true,
    prebuiltVoice: VoiceName.ZEPHYR,
    description: 'Soft, modern Algerian female voice for explainers & calm narration',
    sampleText: 'مرحبا بيكم، فهاد الفيديو راح نشرحولكم الخطوات وحدة بوحدة بكل بساطة.',
  },
  {
    id: 'dz_kenza',
    label: 'كنزة — Kenza (حيوية للريلز)',
    gender: 'Female',
    isAlgerian: true,
    prebuiltVoice: VoiceName.LEDA,
    description: 'Lively, upbeat Algerian female voice for short videos & Reels',
    sampleText: 'يا جماعة شوفو واش صرا اليوم! والله غير حاجة ما تتصورش، كملو للخر!',
  },

  // Standard Voices - Male
  {
    id: VoiceName.PUCK,
    label: 'Puck',
    gender: 'Male',
    isAlgerian: false,
    prebuiltVoice: VoiceName.PUCK,
    description: 'Standard upbeat male voice',
    sampleText: 'Hello! This is a preview of the Puck voiceover.',
  },
  {
    id: VoiceName.CHARON,
    label: 'Charon',
    gender: 'Male',
    isAlgerian: false,
    prebuiltVoice: VoiceName.CHARON,
    description: 'Standard deep, steady male voice',
    sampleText: 'Hello! This is a preview of the Charon voiceover.',
  },
  {
    id: VoiceName.FENRIR,
    label: 'Fenrir',
    gender: 'Male',
    isAlgerian: false,
    prebuiltVoice: VoiceName.FENRIR,
    description: 'Standard bold male voice',
    sampleText: 'Hello! This is a preview of the Fenrir voiceover.',
  },
  {
    id: VoiceName.ORPHEUS,
    label: 'Orpheus',
    gender: 'Male',
    isAlgerian: false,
    prebuiltVoice: VoiceName.ORPHEUS,
    description: 'Standard warm male voice',
    sampleText: 'Hello! This is a preview of the Orpheus voiceover.',
  },
  {
    id: VoiceName.PEGASUS,
    label: 'Pegasus',
    gender: 'Male',
    isAlgerian: false,
    prebuiltVoice: VoiceName.PEGASUS,
    description: 'Standard articulate male voice',
    sampleText: 'Hello! This is a preview of the Pegasus voiceover.',
  },

  // Standard Voices - Female
  {
    id: VoiceName.KORE,
    label: 'Kore',
    gender: 'Female',
    isAlgerian: false,
    prebuiltVoice: VoiceName.KORE,
    description: 'Standard clear female voice',
    sampleText: 'Hello! This is a preview of the Kore voiceover.',
  },
  {
    id: VoiceName.ZEPHYR,
    label: 'Zephyr',
    gender: 'Female',
    isAlgerian: false,
    prebuiltVoice: VoiceName.ZEPHYR,
    description: 'Standard calm female voice',
    sampleText: 'Hello! This is a preview of the Zephyr voiceover.',
  },
  {
    id: VoiceName.AOEDE,
    label: 'Aoede',
    gender: 'Female',
    isAlgerian: false,
    prebuiltVoice: VoiceName.AOEDE,
    description: 'Standard expressive female voice',
    sampleText: 'Hello! This is a preview of the Aoede voiceover.',
  },
  {
    id: VoiceName.LEDA,
    label: 'Leda',
    gender: 'Female',
    isAlgerian: false,
    prebuiltVoice: VoiceName.LEDA,
    description: 'Standard bright female voice',
    sampleText: 'Hello! This is a preview of the Leda voiceover.',
  },
];

export interface ScriptSegment {
  text: string;
}

export interface Caption {
  text: string;
  start: number;
  end: number;
}

export interface DubbingState {
  videoFile: File | null;
  videoSrc: string | null;
  generatedScript: string;
  generatedAudioSrc: string | null;
  captions: Caption[];
  isAnalyzing: boolean;
  isGeneratingAudio: boolean;
  error: string | null;
}
// The interviewer's voices, by the names people see. Client-safe.
//
// goonj 1 82M, a Kokoro voice model trained on Indian English; the owner picked
// these two by ear (December 12, 2026). It runs on the candidate's own computer
// (public/voice-worker.mjs), so it costs nothing per interview and no sound
// leaves the device.
//
// NOT CLEARED FOR RELEASE: its author trained it on audio made with ElevenLabs
// and Fish Audio. Settle that before customers hear it (scripts/voice/README.md).

export interface InterviewerVoice {
  id: string;
  name: string;
  who: "woman" | "man";
  /** The voice file in public/voice. */
  file: string;
}

export const INTERVIEWER_VOICES: InterviewerVoice[] = [
  { id: "divya", name: "Divya", who: "woman", file: "divya.bin" },
  { id: "sameer", name: "Sameer", who: "man", file: "sameer.bin" },
];

export const interviewerVoice = (id: string | null | undefined) => INTERVIEWER_VOICES.find((v) => v.id === id);

/** How fast they speak. 1 is the model's own pace, too slow for a conversation; the owner chose 1.3 as the usual one. */
export const PACES = [
  { id: "slower", label: "Slower", speed: 1.15 },
  { id: "normal", label: "Normal", speed: 1.3 },
  { id: "faster", label: "Faster", speed: 1.45 },
  { id: "fastest", label: "Fastest", speed: 1.6 },
] as const;
export type PaceId = (typeof PACES)[number]["id"];
export const paceOf = (id: string | null | undefined) => PACES.find((p) => p.id === id) ?? PACES[1];

/** Where the files live. The version is in the path, so browsers can keep them for good. */
export const VOICE_PATH = "/voice/v2";
export const VOICE_MODEL = `${VOICE_PATH}/model.onnx`;
/** For the progress shown while it loads the first time. */
export const VOICE_MODEL_BYTES = 118055640;

/** One sentence ready to be spoken. */
export interface SpokenSentence {
  /** The model's sound codes. */
  tokens: number[];
  /** Seconds of quiet after it. */
  pause: number;
}

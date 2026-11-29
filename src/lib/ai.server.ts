import { GatewayError, generateChatCompletion, generateEmbeddings } from "@lovable.dev/ai-gateway";
import { canonicalYouTubeUrl } from "./youtube";

export interface RawSegment {
  start_seconds: number;
  end_seconds: number;
  speaker: string;
  text: string;
  uncertain: boolean;
}
export interface RawTranscript {
  complete: boolean;
  language: string;
  notes: string;
  segments: RawSegment[];
}

export type AiResult<T> = { ok: true; data: T } | { ok: false; code: string; error: string };

export function aiConfigured(): boolean {
  // Fail closed pending authenticated archive access.
  return false;
}

function fail(e: unknown): { ok: false; code: string; error: string } {
  if (e instanceof GatewayError) {
    console.error("gateway error", e.code, e.httpStatus, e.ids);
    const code = String(e.code ?? "gateway_error");
    const msg =
      e.httpStatus === 402
        ? "Закончились кредиты AI в рабочем пространстве."
        : e.httpStatus === 429
          ? "Слишком много запросов к AI, попробуйте позже."
          : "AI-провайдер вернул ошибку. Видео может быть закрытым, слишком длинным или недоступным.";
    return { ok: false, code, error: msg };
  }
  console.error(e);
  return { ok: false, code: "unknown", error: "Не удалось выполнить запрос к AI." };
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["complete", "language", "notes", "segments"],
  properties: {
    complete: { type: "boolean", description: "true only if the entire video was transcribed" },
    language: { type: "string" },
    notes: { type: "string", description: "problems: inaudible parts, truncation, music, etc." },
    segments: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["start_seconds", "end_seconds", "speaker", "text", "uncertain"],
        properties: {
          start_seconds: { type: "number" },
          end_seconds: { type: "number" },
          speaker: { type: "string", description: "Speaker 1, Speaker 2... or a name if stated on screen/audio" },
          text: { type: "string", description: "verbatim speech in the original language, no paraphrase" },
          uncertain: { type: "boolean", description: "true if any word in this segment is unclear or guessed" },
        },
      },
    },
  },
} as const;

const PROMPT = `Transcribe the speech in this video verbatim, in its original language.
Do not summarize, translate, correct or paraphrase. Split into segments of one or two sentences with accurate start/end times in seconds.
Label speakers consistently. Mark uncertain=true where words are unclear; write [неразборчиво] for inaudible words.
If you cannot process the whole video, set complete=false and explain in notes. Return JSON only.`;

export async function transcribeYouTube(id: string): Promise<AiResult<RawTranscript>> {
  try {
    const res = await generateChatCompletion({
      model: "google/gemini-4-hydrogen",
      messages: [
        {
          role: "user",
          content: [
            { type: "video_url", video_url: { url: canonicalYouTubeUrl(id) } },
            { type: "text", text: PROMPT },
          ],
        },
      ],
      response_format: { type: "json_schema", json_schema: { name: "transcript", schema: SCHEMA, strict: true } },
    });
    const choice = res.choices?.[0];
    const content = choice?.message?.content;
    if (typeof content !== "string" || !content) {
      return { ok: false, code: "empty", error: "AI вернул пустой ответ." };
    }
    let parsed: RawTranscript;
    try {
      parsed = JSON.parse(content) as RawTranscript;
    } catch {
      return { ok: false, code: "bad_json", error: "Ответ AI оборван или повреждён (не JSON)." };
    }
    if (!Array.isArray(parsed.segments)) return { ok: false, code: "bad_shape", error: "В ответе AI нет сегментов." };
    if (choice?.finish_reason === "length") {
      parsed.complete = false;
      parsed.notes = `${parsed.notes ?? ""} Ответ обрезан по длине.`.trim();
    }
    return { ok: true, data: parsed };
  } catch (e) {
    return fail(e);
  }
}

export async function embed(texts: string[]): Promise<AiResult<number[][]>> {
  try {
    const res = await generateEmbeddings({ model: "google/gemini-embedding-2", input: texts });
    const vectors = (res.data ?? []).map((d: { embedding: unknown }) => d.embedding as number[]);
    if (vectors.length !== texts.length) return { ok: false, code: "count", error: "Неполный ответ эмбеддингов." };
    return { ok: true, data: vectors };
  } catch (e) {
    return fail(e);
  }
}
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { aiConfigured, embed, transcribeYouTube } from "./ai.server";
import { canonicalYouTubeUrl } from "./youtube";

const idSchema = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{11}$/) });

export const getProviderStatus = createServerFn({ method: "GET" }).handler(async () => ({
  ai: aiConfigured(),
  database: false,
}));

export const getYouTubeTitle = createServerFn({ method: "GET" })
  .inputValidator((d) => idSchema.parse(d))
  .handler(async ({ data }) => {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(canonicalYouTubeUrl(data.id))}`;
    try {
      const r = await fetch(url);
      if (!r.ok) return { title: null, author: null, error: r.status === 401 || r.status === 403 ? "Видео закрыто или встраивание запрещено." : "Видео не найдено." };
      const j = (await r.json()) as { title?: string; author_name?: string };
      return { title: j.title ?? null, author: j.author_name ?? null, error: null };
    } catch {
      return { title: null, author: null, error: "Не удалось получить название." };
    }
  });

export const transcribeVideo = createServerFn({ method: "POST" })
  .inputValidator((d) => idSchema.parse(d))
  .handler(async ({ data }) => {
    if (!aiConfigured()) return { ok: false as const, code: "not_configured", error: "AI-провайдер не подключён." };
    return transcribeYouTube(data.id);
  });

export const embedTexts = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ texts: z.array(z.string().min(1).max(4000)).min(1).max(100) }).parse(d))
  .handler(async ({ data }) => {
    if (!aiConfigured()) return { ok: false as const, code: "not_configured", error: "AI-провайдер не подключён." };
    return embed(data.texts);
  });
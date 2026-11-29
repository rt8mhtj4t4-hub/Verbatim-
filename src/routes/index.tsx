import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import {
  citation,
  formatTime,
  hybridSearch,
  isHttpsUrl,
  parseTranscript,
  sourceLink,
  type Hit,
  type Segment,
  type Source,
} from "@/lib/transcript";
import { canonicalYouTubeUrl, extractYouTubeId } from "@/lib/youtube";
import { embedTexts, getProviderStatus, getYouTubeTitle, transcribeVideo } from "@/lib/verbatim.functions";

const statusQuery = queryOptions({ queryKey: ["provider-status"], queryFn: () => getProviderStatus() });

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Verbatim — архив цитат из видео" },
      { name: "description", content: "Добавьте ссылку на видео и ищите точные цитаты с таймкодами." },
      { property: "og:title", content: "Verbatim — архив цитат из видео" },
      { property: "og:description", content: "Точные цитаты из видео с таймкодами." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(statusQuery),
  component: Index,
});

const STATUS: Record<NonNullable<Source["status"]>, string> = {
  queued: "В очереди",
  transcribing: "Расшифровка…",
  embedding: "Индексация для смыслового поиска…",
  ready: "Готово",
  incomplete: "Неполная расшифровка",
  error: "Ошибка",
  no_provider: "Ожидает: AI-провайдер не подключён",
};

function highlight(text: string, q: string) {
  const t = q.trim();
  const i = t ? text.toLocaleLowerCase().indexOf(t.toLocaleLowerCase()) : -1;
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="bg-accent text-accent-foreground">{text.slice(i, i + t.length)}</mark>
      {text.slice(i + t.length)}
    </>
  );
}

let counter = 0;
const newId = () => `${Date.now()}-${counter++}`;

function Index() {
  const { data: status } = useSuspenseQuery(statusQuery);
  const fetchTitle = useServerFn(getYouTubeTitle);
  const transcribe = useServerFn(transcribeVideo);
  const embedFn = useServerFn(embedTexts);

  const [sources, setSources] = useState<Source[]>([]);
  const [link, setLink] = useState("");
  const [addError, setAddError] = useState("");
  const [query, setQuery] = useState("");
  const [queryVec, setQueryVec] = useState<{ q: string; v: number[] } | null>(null);
  const [semState, setSemState] = useState<{ busy: boolean; error: string }>({ busy: false, error: "" });
  const [copied, setCopied] = useState<string | null>(null);
  const [manual, setManual] = useState({ title: "", url: "", text: "" });
  const [manualError, setManualError] = useState("");

  const patch = (id: string, p: Partial<Source>) =>
    setSources((all) => all.map((s) => (s.id === id ? { ...s, ...p } : s)));

  const vec = queryVec && queryVec.q === query.trim() ? queryVec.v : null;
  const hits = useMemo(() => hybridSearch(sources, query, vec), [sources, query, vec]);

  async function indexSegments(id: string, segments: Segment[]) {
    if (!status.ai || segments.length === 0) return null;
    const vectors: number[][] = [];
    for (let i = 0; i < segments.length; i += 100) {
      const batch = segments.slice(i, i + 100).map((s) => s.text.slice(0, 4000));
      const r = await embedFn({ data: { texts: batch } });
      if (!r.ok) return r.error;
      vectors.push(...r.data);
    }
    patch(id, { vectors });
    return null;
  }

  async function runTranscription(id: string, videoId: string) {
    if (!status.ai) {
      patch(id, { status: "no_provider" });
      return;
    }
    patch(id, { status: "transcribing", error: "" });
    const r = await transcribe({ data: { id: videoId } });
    if (!r.ok) {
      patch(id, { status: r.code === "not_configured" ? "no_provider" : "error", error: r.error });
      return;
    }
    const segments: Segment[] = r.data.segments
      .filter((s) => s.text.trim())
      .map((s) => ({ start: s.start_seconds, end: s.end_seconds, text: s.text.trim(), speaker: s.speaker, uncertain: s.uncertain }));
    const incomplete = !r.data.complete || segments.length === 0;
    patch(id, { segments, origin: "machine", notes: r.data.notes, status: "embedding" });
    const embErr = await indexSegments(id, segments);
    patch(id, {
      status: incomplete ? "incomplete" : "ready",
      ...(embErr ? { error: `Смысловой поиск недоступен для этого источника: ${embErr}` } : {}),
    });
  }

  async function onAddLink(e: FormEvent) {
    e.preventDefault();
    setAddError("");
    const raw = link.trim();
    if (!isHttpsUrl(raw) && !extractYouTubeId(raw)) return setAddError("Вставьте ссылку, начинающуюся с https://");
    const videoId = extractYouTubeId(raw);
    const id = newId();
    const url = videoId ? canonicalYouTubeUrl(videoId) : raw;
    setSources((all) => [{ id, title: url, url, segments: [], status: "queued" }, ...all]);
    setLink("");
    if (!videoId) {
      patch(id, {
        status: "error",
        error: "Автоматическая расшифровка работает только для публичных видео YouTube. Загрузите файл расшифровки ниже.",
      });
      return;
    }
    const t = await fetchTitle({ data: { id: videoId } });
    patch(id, { title: t.title ?? "Без названия", ...(t.error ? { error: t.error } : {}) });
    await runTranscription(id, videoId);
  }

  async function attachFile(source: Source, e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const segments = parseTranscript(await f.text());
    if (segments.length === 0) return patch(source.id, { error: "В файле не найден текст." });
    patch(source.id, { segments, origin: "imported", status: "embedding", error: "", notes: `Из файла ${f.name}` });
    const embErr = await indexSegments(source.id, segments);
    patch(source.id, { status: "ready", ...(embErr ? { error: `Смысловой поиск недоступен: ${embErr}` } : {}) });
  }

  async function onManual(e: FormEvent) {
    e.preventDefault();
    setManualError("");
    const url = manual.url.trim();
    if (url && !isHttpsUrl(url)) return setManualError("Ссылка должна начинаться с https://");
    const segments = parseTranscript(manual.text);
    if (segments.length === 0) return setManualError("Вставьте текст расшифровки.");
    const id = newId();
    const vid = extractYouTubeId(url);
    setSources((all) => [
      { id, title: manual.title.trim() || "Без названия", url: vid ? canonicalYouTubeUrl(vid) : url, segments, origin: "imported", status: "embedding" },
      ...all,
    ]);
    setManual({ title: "", url: "", text: "" });
    const embErr = await indexSegments(id, segments);
    patch(id, { status: "ready", ...(embErr ? { error: `Смысловой поиск недоступен: ${embErr}` } : {}) });
  }

  async function onSemantic(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q || !status.ai) return;
    setSemState({ busy: true, error: "" });
    const r = await embedFn({ data: { texts: [q.slice(0, 4000)] } });
    if (r.ok && r.data[0]) setQueryVec({ q, v: r.data[0] });
    setSemState({ busy: false, error: r.ok ? "" : r.error });
  }

  async function copy(key: string, h: Hit) {
    const label = h.source.origin === "machine" && !h.source.verified ? " [машинная расшифровка, не проверена]" : "";
    try {
      await navigator.clipboard.writeText(citation(h.source, h.segment) + label);
      setCopied(key);
    } catch {
      setCopied(null);
    }
  }

  const field = "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-base";
  const hasVectors = sources.some((s) => s.vectors?.length);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <header>
        <h1 className="font-serif text-4xl font-semibold tracking-tight">Verbatim</h1>
        <p className="mt-1 text-sm text-muted-foreground">Архив точных цитат из видео.</p>
      </header>

      <div role="note" className="mt-5 space-y-1 rounded-md border border-border bg-muted p-3 text-sm">
        <p>
          <strong>Хранилище не подключено.</strong> Записи живут только в этой вкладке и пропадут после перезагрузки. Вход и
          личный архив появятся после подключения базы данных.
        </p>
        <p>
          AI-расшифровка и смысловой поиск: {status.ai ? "подключены (Gemini через Lovable AI)." : <strong>AI-провайдер не подключён.</strong>}
        </p>
      </div>

      <form onSubmit={onAddLink} className="mt-8">
        <label htmlFor="link" className="text-sm font-medium">Ссылка на видео</label>
        <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <input id="link" type="url" inputMode="url" className="w-full min-w-0 rounded-md border border-input bg-background px-3 py-3 text-base" placeholder="https://www.youtube.com/watch?v=…" value={link} onChange={(e) => setLink(e.target.value)} />
          <button type="submit" className="rounded-md bg-primary px-5 text-primary-foreground">Добавить</button>
        </div>
        {addError && <p role="alert" className="mt-2 text-sm text-destructive">{addError}</p>}
      </form>

      <form onSubmit={onSemantic} className="mt-10">
        <input
          aria-label="Поиск по расшифровкам"
          className="w-full border-b-2 border-foreground bg-transparent py-3 font-serif text-2xl outline-hidden"
          placeholder="Найти фразу…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span>Точное совпадение ищется сразу.</span>
          {status.ai && hasVectors && (
            <button type="submit" disabled={semState.busy || !query.trim()} className="underline disabled:opacity-50">
              {semState.busy ? "Ищу по смыслу…" : "Искать также по смыслу"}
            </button>
          )}
        </div>
        {semState.error && <p role="alert" className="mt-1 text-sm text-destructive">{semState.error}</p>}
      </form>

      <section className="mt-4">
        {query.trim() && (
          <p className="text-sm text-muted-foreground">
            {sources.length === 0 ? "Сначала добавьте видео." : `Найдено фрагментов: ${hits.length}`}
          </p>
        )}
        <ul className="mt-3 space-y-5">
          {hits.map((h) => {
            const key = `${h.source.id}-${h.index}-${h.match}`;
            const machine = h.source.origin === "machine";
            return (
              <li key={key} className="border-l-2 border-foreground pl-4">
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded border border-border px-1.5 py-0.5">
                    {h.source.verified ? "Проверено: дословно" : machine ? "Машинная расшифровка · не проверена" : "Импортированный текст · не проверен"}
                  </span>
                  {h.match === "semantic" && <span className="rounded bg-muted px-1.5 py-0.5">По смыслу — не точная цитата запроса</span>}
                  {h.segment.uncertain && <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-destructive">Есть неуверенные слова</span>}
                </div>
                <p className="mt-2 font-serif text-lg leading-relaxed">
                  {h.segment.speaker && <span className="mr-1 text-sm font-sans text-muted-foreground">{h.segment.speaker}:</span>}
                  {highlight(h.segment.text, query)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{h.source.title}</p>
                <div className="mt-2 flex flex-wrap gap-4 text-sm">
                  {h.source.url && (
                    <a className="underline" href={sourceLink(h.source.url, h.segment.start)} target="_blank" rel="noopener noreferrer">
                      {h.segment.start != null ? `Открыть на ${formatTime(h.segment.start)}` : "Открыть источник"}
                    </a>
                  )}
                  <button className="underline" onClick={() => copy(key, h)}>{copied === key ? "Скопировано" : "Копировать цитату"}</button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {sources.length > 0 && (
        <section className="mt-12">
          <h2 className="font-serif text-2xl">Очередь и библиотека</h2>
          <ul className="mt-3 divide-y divide-border">
            {sources.map((s) => {
              const vid = extractYouTubeId(s.url);
              return (
                <li key={s.id} className="py-3 text-sm">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                    <p className="min-w-0 truncate font-medium">{s.title}</p>
                    <button className="shrink-0 underline" onClick={() => setSources((all) => all.filter((x) => x.id !== s.id))}>Удалить</button>
                  </div>
                  <p className="text-muted-foreground">
                    {s.status ? STATUS[s.status] : ""}
                    {s.segments.length > 0 && ` · ${s.segments.length} фрагм.`}
                    {s.vectors?.length ? " · смысловой индекс" : ""}
                  </p>
                  {s.notes && <p className="text-muted-foreground">Примечание: {s.notes}</p>}
                  {s.error && <p role="alert" className="text-destructive">{s.error}</p>}
                  <div className="mt-1 flex flex-wrap gap-4">
                    {vid && status.ai && (s.status === "error" || s.status === "incomplete") && (
                      <button className="underline" onClick={() => runTranscription(s.id, vid)}>Повторить расшифровку</button>
                    )}
                    {s.segments.length > 0 && (
                      <label className="flex items-center gap-1">
                        <input type="checkbox" checked={!!s.verified} onChange={(e) => patch(s.id, { verified: e.target.checked })} />
                        Я сверил(а) текст с оригиналом
                      </label>
                    )}
                    <label className="underline">
                      Загрузить SRT/VTT/TXT
                      <input type="file" className="sr-only" accept=".srt,.vtt,.txt,text/plain,text/vtt" onChange={(e) => attachFile(s, e)} />
                    </label>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <details className="mt-12 border-t border-border pt-6">
        <summary className="cursor-pointer text-sm text-muted-foreground">Дополнительно: вставить расшифровку вручную</summary>
        <form onSubmit={onManual} className="mt-4 space-y-3 text-sm">
          <label className="block">Название (необязательно)<input className={field} value={manual.title} onChange={(e) => setManual({ ...manual, title: e.target.value })} /></label>
          <label className="block">Ссылка на источник (необязательно)<input className={field} type="url" value={manual.url} onChange={(e) => setManual({ ...manual, url: e.target.value })} /></label>
          <label className="block">Текст или SRT/VTT<textarea className={`${field} h-40 font-mono text-sm`} value={manual.text} onChange={(e) => setManual({ ...manual, text: e.target.value })} /></label>
          {manualError && <p role="alert" className="text-destructive">{manualError}</p>}
          <button type="submit" className="rounded-md border border-input px-4 py-2">Добавить текст</button>
        </form>
      </details>
    </main>
  );
}
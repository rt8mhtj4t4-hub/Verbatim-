export interface Segment {
  start: number | null;
  end: number | null;
  text: string;
  speaker?: string;
  uncertain?: boolean;
}

export type SourceStatus = "queued" | "transcribing" | "embedding" | "ready" | "incomplete" | "error" | "no_provider";

export interface Source {
  id: string;
  title: string;
  url: string;
  segments: Segment[];
  /** machine = AI transcript (unverified); imported = text supplied by the user */
  origin?: "machine" | "imported";
  /** user confirmed the text matches the original verbatim */
  verified?: boolean;
  status?: SourceStatus;
  error?: string;
  notes?: string;
  vectors?: number[][];
}

export interface Hit {
  source: Source;
  segment: Segment;
  index: number;
  match: "exact" | "semantic";
  score?: number;
}

const TIME = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?/;

export function parseTime(raw: string): number | null {
  const m = TIME.exec(raw.trim());
  if (!m) return null;
  const h = Number(m[1] ?? 0);
  const min = Number(m[2] ?? 0);
  const s = Number(m[3] ?? 0);
  const ms = m[4] ? Number(m[4].padEnd(3, "0")) : 0;
  return h * 3600 + min * 60 + s + ms / 1000;
}

export function formatTime(sec: number): string {
  const t = Math.floor(sec);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, "").trim();
}

export function parseTranscript(input: string): Segment[] {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (text.includes("-->")) {
    const segments: Segment[] = [];
    for (const block of text.split(/\n\s*\n/)) {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      const ti = lines.findIndex((l) => l.includes("-->"));
      if (ti === -1) continue;
      const [a = "", b = ""] = (lines[ti] ?? "").split("-->");
      const body = lines.slice(ti + 1).map(stripTags).filter(Boolean).join(" ");
      if (!body) continue;
      segments.push({ start: parseTime(a), end: parseTime(b), text: body });
    }
    return segments;
  }
  const segments: Segment[] = [];
  const lead = /^\[?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)\]?\s*[-–—]?\s*(.*)$/;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const m = lead.exec(line);
    if (m && m[2]) segments.push({ start: parseTime(m[1] ?? ""), end: null, text: m[2] });
    else if (m) continue;
    else segments.push({ start: null, end: null, text: line });
  }
  return segments;
}

export function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

export function sourceLink(url: string, start: number | null): string {
  if (start == null) return url;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    if (host === "youtube.com" || host === "youtu.be") {
      u.searchParams.set("t", `${Math.floor(start)}s`);
      return u.toString();
    }
  } catch {
    /* fall through */
  }
  return url;
}

export function searchSources(sources: Source[], query: string): Hit[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [];
  const hits: Hit[] = [];
  for (const source of sources) {
    source.segments.forEach((segment, index) => {
      if (segment.text.toLocaleLowerCase().includes(q)) hits.push({ source, segment, index, match: "exact" });
    });
  }
  return hits;
}

export function citation(source: Source, segment: Segment): string {
  const time = segment.start != null ? `, ${formatTime(segment.start)}` : "";
  return `«${segment.text}» — ${source.title}${time}. ${sourceLink(source.url, segment.start)}`;
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? 0, y = b[i] ?? 0;
    dot += x * y; na += x * x; nb += y * y;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Exact hits first, then semantic hits above minScore that are not already exact hits. */
export function hybridSearch(sources: Source[], query: string, queryVec: number[] | null, limit = 10, minScore = 0.55): Hit[] {
  const exact = searchSources(sources, query);
  if (!queryVec) return exact;
  const seen = new Set(exact.map((h) => `${h.source.id}:${h.index}`));
  const sem: Hit[] = [];
  for (const source of sources) {
    source.vectors?.forEach((v, index) => {
      const segment = source.segments[index];
      if (!segment || seen.has(`${source.id}:${index}`)) return;
      const score = cosine(queryVec, v);
      if (score >= minScore) sem.push({ source, segment, index, match: "semantic", score });
    });
  }
  sem.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  return [...exact, ...sem.slice(0, limit)];
}
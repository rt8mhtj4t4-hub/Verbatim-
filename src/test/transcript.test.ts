import { describe, expect, it } from "vitest";
import { citation, parseTranscript, searchSources, sourceLink, type Source } from "@/lib/transcript";

const srt = `1
00:00:01,000 --> 00:00:03,500
Привет, мир

2
00:01:05,250 --> 00:01:08,000
Право на <i>защиту</i> данных
`;

describe("transcript", () => {
  it("parses SRT timestamps and strips tags", () => {
    const s = parseTranscript(srt);
    expect(s).toHaveLength(2);
    expect(s[1]).toEqual({ start: 65.25, end: 68, text: "Право на защиту данных" });
  });
  it("parses VTT", () => {
    const s = parseTranscript("WEBVTT\n\n00:10.000 --> 00:12.000\nHello there\n");
    expect(s).toEqual([{ start: 10, end: 12, text: "Hello there" }]);
  });
  it("parses TXT with and without timestamps", () => {
    const s = parseTranscript("[01:02] first\nplain line");
    expect(s).toEqual([
      { start: 62, end: null, text: "first" },
      { start: null, end: null, text: "plain line" },
    ]);
  });
  const src: Source = { id: "1", title: "Лекция", url: "https://youtu.be/abc", segments: parseTranscript(srt) };
  it("searches literally, case-insensitively", () => {
    expect(searchSources([src], "ЗАЩИТУ")).toHaveLength(1);
    expect(searchSources([src], "защита")).toHaveLength(0);
  });
  it("cites the exact text with YouTube timestamp", () => {
    const seg = src.segments[1]!;
    expect(citation(src, seg)).toBe("«Право на защиту данных» — Лекция, 01:05. https://youtu.be/abc?t=65s");
  });
  it("leaves non-YouTube links unchanged", () => {
    expect(sourceLink("https://example.com/v", 30)).toBe("https://example.com/v");
  });
});

import { hybridSearch } from "@/lib/transcript";
import { extractYouTubeId } from "@/lib/youtube";

describe("youtube ids", () => {
  it("extracts canonical IDs", () => {
    expect(extractYouTubeId("https://youtu.be/dQw4w9WgXcQ?t=3")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=x")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://evil.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  });
});

describe("hybrid search", () => {
  const s: Source = {
    id: "a", title: "t", url: "https://youtu.be/abc",
    segments: [{ start: 0, end: 1, text: "кошка" }, { start: 2, end: 3, text: "собака" }],
    vectors: [[1, 0], [0, 1]],
  };
  it("puts exact hits first and adds semantic ones without duplicates", () => {
    const hits = hybridSearch([s], "кошка", [0.1, 1]);
    expect(hits.map((h) => [h.index, h.match])).toEqual([[0, "exact"], [1, "semantic"]]);
  });
  it("drops semantic hits below threshold", () => {
    expect(hybridSearch([s], "зебра", [1, 0.01]).map((h) => h.index)).toEqual([0]);
  });
});
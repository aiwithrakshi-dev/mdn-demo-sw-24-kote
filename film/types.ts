/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */

export type Beat = {
  id: string;
  text: string;
  start: number;
  end: number;
  words?: Array<{ text: string; sourceText?: string; start: number; end: number; measured?: boolean; approximate?: boolean }>;
};

export type Chapter = {
  id: string;
  eyebrow: string;
  headline: string;
  bullets: string[];
  highlight: string;
  subline: string;
  route: string;
  narration: string;
  beats?: Beat[];
  start?: number;
  end?: number;
  sourceOffset?: number;
  sourceDuration?: number;
  measuredAsr?: { path: string; text: string; wer: number; findings: Array<{ kind: string; expected: string | null; actual: string | null }> };
  screenClip?: string;
};

export type FilmTimeline = {
  fps: number;
  width: number;
  height: number;
  duration: number;
  chapterGap: number;
  chapters: Chapter[];
  wordsAreApproximate: boolean;
  wordTimingSource?: string;
  wordTimingGranularity?: 'segment' | 'word';
  warnings: string[];
};

export type FilmData = {
  timeline: FilmTimeline;
  introCallout: { title: string; subtitle: string; source: string };
  clipBase: string;
  media: {
    voice: string;
    mix?: string;
    music?: string;
  };
};

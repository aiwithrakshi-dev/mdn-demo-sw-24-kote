/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import {
  SourceMapConsumer,
  type RawIndexMap,
  type RawSourceMap,
} from "source-map";
import { inExactScope } from "./safe-scan";

export type SourceMapDocument = RawSourceMap | RawIndexMap;

export type SourceMapUnresolvedReason =
  | "missing"
  | "malformed"
  | "out-of-scope-map"
  | "out-of-scope-source"
  | "unmapped"
  | "invalid-position";

export type SourceMapReference = {
  url?: string;
  reason?: "out-of-scope-map";
};

export type SourceMapResolution = {
  generatedLine: number;
  generatedColumn: number;
  sourceMapUrl?: string;
  original?: {
    source: string;
    line: number;
    column: number;
    name: string | null;
  };
  unresolvedReason?: SourceMapUnresolvedReason;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function safeMapDocument(value: unknown): SourceMapDocument | null {
  if (!isRecord(value) || value.version !== 3) return null;

  if (Array.isArray(value.sections)) {
    const sections = value.sections.map(section => {
      if (!isRecord(section) || !isRecord(section.offset)) return null;
      const line = section.offset.line;
      const column = section.offset.column;
      if (
        typeof line !== "number" ||
        typeof column !== "number" ||
        !Number.isInteger(line) ||
        !Number.isInteger(column) ||
        line < 0 ||
        column < 0
      )
        return null;
      const map = safeMapDocument(section.map);
      return map ? { offset: { line, column }, map } : null;
    });
    if (!sections.length || sections.some(section => section === null))
      return null;
    return { version: 3, sections: sections as RawIndexMap["sections"] };
  }

  if (
    !Array.isArray(value.sources) ||
    value.sources.some(source => typeof source !== "string") ||
    typeof value.mappings !== "string"
  )
    return null;
  if (
    value.names !== undefined &&
    (!Array.isArray(value.names) ||
      value.names.some(name => typeof name !== "string"))
  )
    return null;
  if (value.sourceRoot !== undefined && typeof value.sourceRoot !== "string")
    return null;
  if (value.file !== undefined && typeof value.file !== "string") return null;

  // Deliberately omit sourcesContent: it can contain an entire original source, including secrets.
  const document: RawSourceMap = {
    version: 3,
    sources: [...value.sources],
    names: Array.isArray(value.names) ? [...value.names] : [],
    mappings: value.mappings,
    file: typeof value.file === "string" ? value.file : "",
  };
  if (typeof value.sourceRoot === "string")
    document.sourceRoot = value.sourceRoot;
  return document;
}

/** Parse a downloaded map while retaining only mapping metadata, never sourcesContent. */
export function parseSourceMapBody(body: string): SourceMapDocument | null {
  try {
    return safeMapDocument(JSON.parse(body));
  } catch {
    return null;
  }
}

function validScopedUrl(
  candidate: string,
  baseUrl: string,
  origin: string,
  scopePath: string
): string | null {
  try {
    const resolved = new URL(candidate, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:")
      return null;
    return inExactScope(resolved.toString(), origin, scopePath)
      ? resolved.toString()
      : null;
  } catch {
    return null;
  }
}

function defaultMapUrl(scriptUrl: string): string {
  const url = new URL(scriptUrl);
  url.pathname = `${url.pathname}.map`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

/** Resolve a sourceMappingURL comment (or the conventional .map URL) without leaving scan scope. */
export function sourceMapReference(
  scriptUrl: string,
  scriptBody: string,
  origin: string,
  scopePath: string
): SourceMapReference {
  const comment = scriptBody.match(
    /(?:\/\/|\/\*)[#@]\s*sourceMappingURL\s*=\s*([^\s*]+?)(?:\s*\*\/)?(?:\r?\n|$)/i
  )?.[1];
  const candidate = comment ?? defaultMapUrl(scriptUrl);
  try {
    const resolved = new URL(candidate, scriptUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:")
      return { reason: "out-of-scope-map" };
    if (!inExactScope(resolved.toString(), origin, scopePath))
      return { reason: "out-of-scope-map" };
    return { url: resolved.toString() };
  } catch {
    return { reason: "out-of-scope-map" };
  }
}

/**
 * Map one exact generated token position. A nearest mapping is intentionally not accepted:
 * exposing an original position for an un-mapped token would be a false claim.
 */
export async function resolveSourceMapPosition(options: {
  map: unknown;
  mapUrl: string;
  origin: string;
  scopePath: string;
  generatedLine: number;
  generatedColumn: number;
}): Promise<SourceMapResolution> {
  const result: SourceMapResolution = {
    generatedLine: options.generatedLine,
    generatedColumn: options.generatedColumn,
  };
  if (
    !Number.isInteger(options.generatedLine) ||
    options.generatedLine < 1 ||
    !Number.isInteger(options.generatedColumn) ||
    options.generatedColumn < 0
  ) {
    return { ...result, unresolvedReason: "invalid-position" };
  }

  const mapUrl = validScopedUrl(
    options.mapUrl,
    options.mapUrl,
    options.origin,
    options.scopePath
  );
  if (!mapUrl) return { ...result, unresolvedReason: "out-of-scope-map" };
  result.sourceMapUrl = mapUrl;

  const document = safeMapDocument(options.map);
  if (!document)
    return {
      ...result,
      unresolvedReason:
        options.map === null || options.map === undefined
          ? "missing"
          : "malformed",
    };

  try {
    return await SourceMapConsumer.with(document, mapUrl, consumer => {
      let exactMapping = false;
      consumer.eachMapping(mapping => {
        if (
          mapping.generatedLine === options.generatedLine &&
          mapping.generatedColumn === options.generatedColumn
        )
          exactMapping = true;
      });
      if (!exactMapping) return { ...result, unresolvedReason: "unmapped" };

      const mapped = consumer.originalPositionFor({
        line: options.generatedLine,
        column: options.generatedColumn,
        bias: SourceMapConsumer.GREATEST_LOWER_BOUND,
      });
      if (!mapped.source || mapped.line === null || mapped.column === null)
        return { ...result, unresolvedReason: "unmapped" };
      const source = validScopedUrl(
        mapped.source,
        mapUrl,
        options.origin,
        options.scopePath
      );
      if (!source)
        return { ...result, unresolvedReason: "out-of-scope-source" };
      return {
        ...result,
        original: {
          source,
          line: mapped.line,
          column: mapped.column,
          name: mapped.name,
        },
      };
    });
  } catch {
    return { ...result, unresolvedReason: "malformed" };
  }
}

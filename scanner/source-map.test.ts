/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { SourceMapGenerator } from "source-map";
import { describe, expect, it } from "vitest";
import { parseSourceMapBody, resolveSourceMapPosition } from "./source-map";

const origin = "https://demo.test";
const scopePath = "/demo/";
const mapUrl = "https://demo.test/demo/app.js.map";

function mapFor(
  code: string,
  source = "src/App.tsx",
  originalLine = 7,
  originalColumn = 11
): string {
  const token = "sk-live-demo-123456";
  const generatedColumn = code.indexOf(token);
  const generator = new SourceMapGenerator({ file: "app.js" });
  generator.addMapping({
    generated: { line: 1, column: generatedColumn },
    original: { line: originalLine, column: originalColumn },
    source,
  });
  return JSON.stringify(generator.toJSON());
}

describe("scoped source-map resolution", () => {
  it("maps an exact token in minified generated code and preserves the generated position", async () => {
    const generated = "(()=>{const e='sk-live-demo-123456';return e})()";
    const map = parseSourceMapBody(mapFor(generated));
    const resolved = await resolveSourceMapPosition({
      map,
      mapUrl,
      origin,
      scopePath,
      generatedLine: 1,
      generatedColumn: generated.indexOf("sk-live-demo-123456"),
    });

    expect(resolved).toMatchObject({
      generatedLine: 1,
      generatedColumn: generated.indexOf("sk-live-demo-123456"),
      sourceMapUrl: mapUrl,
      original: {
        source: "https://demo.test/demo/src/App.tsx",
        line: 7,
        column: 11,
        name: null,
      },
    });
    expect(resolved.unresolvedReason).toBeUndefined();
  });

  it("drops sourcesContent instead of retaining a full original source", () => {
    const parsed = parseSourceMapBody(
      JSON.stringify({
        version: 3,
        file: "app.js",
        sources: ["src/App.tsx"],
        sourcesContent: ["const secret = 'do-not-retain';"],
        names: [],
        mappings: "AAAA",
      })
    );
    expect(parsed).not.toHaveProperty("sourcesContent");
  });

  it("leaves malformed maps unresolved", async () => {
    const resolved = await resolveSourceMapPosition({
      map: { version: 3, mappings: "not-valid-enough" },
      mapUrl,
      origin,
      scopePath,
      generatedLine: 1,
      generatedColumn: 0,
    });
    expect(resolved).toMatchObject({
      sourceMapUrl: mapUrl,
      unresolvedReason: "malformed",
    });
    expect(resolved.original).toBeUndefined();
  });

  it("does not resolve an out-of-scope map or source", async () => {
    const generated = "const e='sk-live-demo-123456'";
    const map = parseSourceMapBody(
      mapFor(generated, "https://outside.test/private.ts")
    );
    const outsideMap = await resolveSourceMapPosition({
      map,
      mapUrl: "https://outside.test/app.js.map",
      origin,
      scopePath,
      generatedLine: 1,
      generatedColumn: generated.indexOf("sk-live-demo-123456"),
    });
    expect(outsideMap).toMatchObject({ unresolvedReason: "out-of-scope-map" });
    expect(outsideMap.sourceMapUrl).toBeUndefined();

    const outsideSource = await resolveSourceMapPosition({
      map,
      mapUrl,
      origin,
      scopePath,
      generatedLine: 1,
      generatedColumn: generated.indexOf("sk-live-demo-123456"),
    });
    expect(outsideSource).toMatchObject({
      sourceMapUrl: mapUrl,
      unresolvedReason: "out-of-scope-source",
    });
    expect(outsideSource.original).toBeUndefined();
  });
});

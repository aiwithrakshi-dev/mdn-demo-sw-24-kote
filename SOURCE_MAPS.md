<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Source-map handling

Kote resolves a finding's generated JavaScript position only when a downloaded source map contains an exact mapping for that position. The scanner preserves the generated `line` and zero-based `column` and keeps the existing redacted, bounded `maskedContext`. It does not infer an original position from a nearby mapping.

## Download and scope

For each discovered JavaScript bundle, Kote first honors a `//# sourceMappingURL=...` or `//@ sourceMappingURL=...` comment. When no comment is present, it checks the conventional `<bundle>.map` URL. A map URL must be HTTP(S), use the verified origin, and remain under the requested scope path. Out-of-scope or unsupported references are not fetched. The resolved original source URL must pass the same exact-scope check before it can appear in evidence.

Map responses are parsed as metadata and `sourcesContent` is discarded. Kote never fetches original source files referenced by a map and does not place full original source text in finding evidence. Secret evidence continues to use redacted values and bounded context only.

## Resolution outcomes

A finding may include `sourceMapUrl`, `originalSource`, `originalLine`, and `originalColumn` only after the source-map consumer confirms a real exact mapping and both URLs are in scope. `originalLine` is the line returned by the map; it is not a scanner default or a hard-coded claim.

If a map is absent, malformed, unsupported, out of scope, has no exact mapping for the generated token, or points to an out-of-scope source, evidence includes `sourceMapUnresolved: true` and a reason such as `missing`, `malformed`, `out-of-scope-map`, `unmapped`, or `out-of-scope-source`. No original location is shown in those cases.

The resolver uses `SourceMapConsumer.with`, so the installed source-map consumer is destroyed automatically after each lookup. This avoids retaining the consumer's manually managed mapping data.

## Demo fixtures and limitations

The built-in demo route generates `app.js` and its map from the same fictional bundle state. The Chai Corner map marks the actual generated secret and AI-key token positions, while omitting `sourcesContent`. The demo source path is fictional (`src/App.tsx`) and is not downloaded. Demo mappings demonstrate scanner behavior; they are not claims about a real application's source tree.

Minifiers and bundlers can omit mappings for comments, generated helpers, or transformed regions. A valid map can therefore still be honestly unresolved for a particular finding. Source maps with indexed sections are accepted when their sections and child maps are structurally valid; unsupported or malformed documents remain unresolved.

<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Generation 10 focused v6 — stopped harness failure

This run was stopped after repeated `page.evaluate` errors, not accepted as UI coverage. Its partial `ui-results.json` is preserved unchanged. It did not establish a layout, accessibility, credit, token, or performance pass.

Two source-confirmed harness defects caused the failures:

1. The serialized measurement function used the outer Node variable `loadingSelector` without passing it as a Playwright evaluation argument. The browser reported `ReferenceError: loadingSelector is not defined`.
2. The caller passed `AUDIT_EXCEPTIONS.tokens` (an array) as `exceptions`, while the browser function read `exceptions.tokens.some(...)`. The browser reported an undefined `.some` access when encountering non-token spacing.

The correction passes the complete exceptions object and the loading selector explicitly. A new `--measure-unit` mode executes the real function through Chromium serialization on a self-contained DOM and checks both loading states, argument shape, complete execution, and continued detection of a deliberately invalid spacing value. Existing five route/provenance unit fixtures are separate evidence, not proof that browser serialization worked.

Any corrected application run must use a fresh versioned output directory. The corrected harness refuses to overwrite an existing `ui-results.json`. The v6 run overlapped a real worker audit, so it cannot establish an isolated performance baseline either.

<!-- Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ -->
# Raw evidence and narration backup

The implementation is unfinished and unpublished. This backup protects costly raw evidence and prepared narration; it is **not a final film, release or acceptance pass**.

## Base snapshot

The private managed-storage upload succeeded on 4 December 2026. Its immutable object key is:

`private/kote-generation11-evidence-base.tar_544c5c2c.gz`

The local archive is `/home/ubuntu/kote-delivery/kote-generation11-evidence-base.tar.gz` (161,491,078 bytes). SHA-256:

`e4aa94676d111ad2655d858342b589ac7684ebb935f35284abafb2714b21245d`

The archive contains `audit/`, `output/`, `film/audio/`, `film/generated/audio/` and `film/.investigate-asr/` as they existed at backup time. The then-active `output/reports/resource-identity-runtime-v1` directory was deliberately excluded. It includes completed UI v8, prior failed/withdrawn evidence, source-gate logs, nine original narration WAVs, generated audio derivatives, mix/pad/voice and ASR timing preparation. No application `.env`, project credential, DB dump, session cookie or secret key was included by the archive command. Historical invalid two-account reports remain historical and must not be treated as valid positive evidence.

Large generated captures/WAVs/PDFs are excluded from Git, while application source, tests, scripts, safe JSON and Markdown evidence remain versioned. Source references to local raw evidence are recoverable from this private backup rather than silently discarded.

## Restore

Use the project owner's File Storage controls, or an authorized server-side presigned private download using the storage API documented in `/home/ubuntu/skills/webdev/references/storage.md`. Private keys intentionally do not resolve through `/manus-storage/private/*`; do not make this archive public to work around that boundary. Never store or print temporary signed download URLs in repository files.

Verify the downloaded archive with `sha256sum` before extracting. In a restored project working directory, run `tar -xzf <archive>` only after reviewing `tar -tzf <archive>` and preserving any newer local evidence. The tar members are project-relative. Do not overwrite newer audit versions.

Later runner/harness/source changes require a separate supplement and receipt. This base snapshot does not claim to contain outcomes produced after its creation. Final film capture/render/player/QA remain behind Sections15/16; no `AUDIT_READY` marker or final media is asserted here.

## Completed follow-up supplement

The separate private upload succeeded after all selected raw runs completed. Object key:

`private/kote-generation11-evidence-supplement.tar_f5907058.gz`

Local archive: `/home/ubuntu/kote-delivery/kote-generation11-evidence-supplement.tar.gz`, **23,188,233bytes**,242selected files plus `SUPPLEMENT_MANIFEST.json`. SHA-256:

`fc00b3d0aaf7eb3d4f6b9297a56c86b47814103fb55a4f5769aa847dec79e4b3`

It contains completed resource-runtime v1/v2, the no-fixture pool probe, final-source and fresh checkpoint-gate ignored logs, V9/V10/V11 raw captures/results, both More-sheet regressions and diagnosis traces, exact bundle JSONs, and a documentation snapshot at archive creation. Each member has size/SHA metadata in the manifest. No environment file or DB dump was selected; original failed and withdrawn evidence remains historical. Later backup-receipt/metadata text is retained in canonical source and the development handoff archive, not retroactively claimed inside this snapshot. The161,491,078-bytebase remains a separate private object and was not reuploaded.

Use the same authorized private restore flow above and verify the exact digest before extraction. No temporary signed URL is recorded or promoted to public. This backup is not publication, final media or acceptance.

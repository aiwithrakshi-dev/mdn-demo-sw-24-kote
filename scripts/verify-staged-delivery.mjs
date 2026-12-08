/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import "dotenv/config";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";

const output = process.argv.find(value => value.startsWith("--out="))?.slice(6);
if (!output) throw new Error("Supply a new --out= evidence JSON path.");
try { await fs.access(output); throw new Error("Prior evidence exists; choose a fresh path."); }
catch (error) { if (error.code !== "ENOENT") throw error; }
const files = execFileSync("git", ["ls-files", "--cached", "-z"], { maxBuffer: 16 * 1024 * 1024 }).toString().split("\0").filter(Boolean);
const credentials = Object.entries(process.env)
  .filter(([name, value]) => /SECRET|TOKEN|PASSWORD|API_KEY|DATABASE_URL|MASTER_KEY|CREDENTIAL|PRIVATE_KEY|ACCESS_KEY/i.test(name) && value && value.length >= 12)
  .map(([, value]) => Buffer.from(value));
const failures = [];
let bytes = 0;
for (const file of files) {
  const data = execFileSync("git", ["show", `:${file}`], { maxBuffer: 32 * 1024 * 1024 });
  bytes += data.length;
  if (/(^|\/)\.env(?:\.|$)/.test(file) && !/(^|\/)\.env\.example$/.test(file)) failures.push({ file, code: "ENVIRONMENT_FILE_STAGED" });
  if (/(^|\/)__pycache__\//.test(file) || /\.py[cod]$/.test(file)) failures.push({ file, code: "GENERATED_PYTHON_CACHE_STAGED" });
  if (/^(?:audit|output)\/.*\.(?:png|webp|jpg|mp4|webm|pdf)$/i.test(file) || /^film\/(?:audio|generated\/audio)\/.*\.wav$/i.test(file)) failures.push({ file, code: "RAW_MEDIA_REQUIRES_PRIVATE_BACKUP_NOT_GIT" });
  if (data.length > 3 * 1024 * 1024) failures.push({ file, code: "STAGED_FILE_OVER_3_MIB", bytes: data.length });
  if (credentials.some(value => data.includes(value))) failures.push({ file, code: "AVAILABLE_CREDENTIAL_VALUE_DETECTED" });
}
const result = {
  scope: "Staged tracked tree only; compares against available environment credential values and basic file-policy checks. Not a complete secret, dependency, history, database, log, bundle or production audit.",
  filesChecked: files.length,
  bytesChecked: bytes,
  environmentCredentialCandidatesCompared: credentials.length,
  failures,
  passed: failures.length === 0,
  credentialValuesPrinted: false,
};
await fs.writeFile(output, JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ filesChecked: result.filesChecked, bytesChecked: bytes, environmentCredentialCandidatesCompared: credentials.length, failures, passed: result.passed }));
process.exitCode = result.passed ? 0 : 1;

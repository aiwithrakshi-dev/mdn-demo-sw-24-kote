/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import fs from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { parse } from "acorn";

const publicRoot = path.resolve("dist/public");
const output = process.argv.find(value => value.startsWith("--out="))?.slice(6);
if (output) {
  const exists = await fs.access(output).then(() => true, error => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
  if (exists) throw new Error("Choose a fresh budget evidence path; prior evidence is not overwritten.");
}
const html = await fs.readFile(path.join(publicRoot, "index.html"), "utf8");
const scriptTags = [...html.matchAll(/<script\b([^>]*)>/gi)].map(match => match[1]);
const scripts = scriptTags.map(attributes => ({
  src: attributes.match(/\bsrc=["']([^"']+)["']/i)?.[1],
  module: /\btype=["']module["']/i.test(attributes),
})).filter(script => script.src && !/^https?:\/\//i.test(script.src));
const entry = scripts.find(script => script.module)?.src;
if (!entry) throw new Error("No emitted module entry found.");
const cache = new Map();
function absoluteFile(url) {
  const file = path.resolve(publicRoot, url.replace(/^\//, ""));
  if (!file.startsWith(publicRoot + path.sep)) throw new Error("Asset escaped public output.");
  return file;
}
async function moduleInfo(file) {
  if (cache.has(file)) return cache.get(file);
  const source = await fs.readFile(file);
  const ast = parse(source.toString(), { ecmaVersion: "latest", sourceType: "module" });
  const imports = ast.body.filter(node => ["ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration"].includes(node.type) && node.source).map(node => node.source.value);
  const dynamic = [];
  const stack = [ast];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;
    if (node.type === "ImportExpression" && typeof node.source?.value === "string") dynamic.push(node.source.value);
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) stack.push(...value.filter(item => item && typeof item === "object"));
      else if (value && typeof value === "object") stack.push(value);
    }
  }
  const info = { file, bytes: source.length, gzipBytes: gzipSync(source).length, imports, dynamic };
  cache.set(file, info);
  return info;
}
function resolveImport(file, specifier) {
  if (!specifier.startsWith(".")) throw new Error(`Non-relative emitted import requires explicit review: ${specifier}`);
  const result = path.resolve(path.dirname(file), specifier);
  if (!result.startsWith(publicRoot + path.sep)) throw new Error("Import escaped public output.");
  return result;
}
const entryFile = absoluteFile(entry);
const rootInfo = await moduleInfo(entryFile);
const workspaceImports = rootInfo.dynamic.filter(value => /^\.\/Workspace-[^/]+\.js$/.test(value));
if (workspaceImports.length !== 1) throw new Error("Expected exactly one actual lazy Workspace entry.");
const workspace = resolveImport(entryFile, workspaceImports[0]);
async function graph(starts, omit = new Set()) {
  const found = new Set();
  const pending = [...starts];
  while (pending.length) {
    const file = pending.pop();
    if (found.has(file) || omit.has(file)) continue;
    found.add(file);
    for (const specifier of (await moduleInfo(file)).imports) pending.push(resolveImport(file, specifier));
  }
  return [...found];
}
function row(info) {
  return { asset: path.relative(publicRoot, info.file), bytes: info.bytes, gzipBytes: info.gzipBytes, gzipKB: Number((info.gzipBytes / 1000).toFixed(3)), staticImports: info.imports };
}
const initialFiles = await graph([entryFile, workspace]);
const initial = await Promise.all(initialFiles.map(async file => row(await moduleInfo(file))));
const bootstrap = await Promise.all(scripts.filter(script => !script.module).map(async script => {
  const file = absoluteFile(script.src);
  const content = await fs.readFile(file);
  return { asset: path.relative(publicRoot, file), bytes: content.length, gzipBytes: gzipSync(content).length };
}));
const fortName = (await fs.readdir(path.join(publicRoot, "assets"))).find(file => /^FortScene-[^/]+\.js$/.test(file));
if (!fortName) throw new Error("No emitted lazy FortScene asset found.");
const fortFile = path.join(publicRoot, "assets", fortName);
const fort = await Promise.all((await graph([fortFile], new Set([entryFile]))).map(async file => row(await moduleInfo(file))));
const sum = rows => rows.reduce((total, item) => total + item.gzipBytes, 0);
const appGraphGzipBytes = sum(initial);
const appIncludingBootstrapGzipBytes = appGraphGzipBytes + sum(bootstrap);
const fortIncrementalGzipBytes = sum(fort);
const result = {
  scope: "Actual emitted production static-import graph for /app and incremental lazy FortScene after the already-loaded root; emitted classic bootstrap scripts counted separately. Build bytes only, not browser/Lighthouse/runtime evidence.",
  initial, bootstrap, fort,
  appGraphGzipBytes, appIncludingBootstrapGzipBytes, fortIncrementalGzipBytes,
  budgetBytes: { app: 240000, fort: 200000 },
  pass: { app: appIncludingBootstrapGzipBytes < 240000, fort: fortIncrementalGzipBytes < 200000 },
};
if (output) {
  await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
  await fs.writeFile(output, JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
}
console.log(JSON.stringify(result, null, 2));
if (!result.pass.app || !result.pass.fort) process.exitCode = 1;

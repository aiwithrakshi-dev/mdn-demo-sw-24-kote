/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import fs from 'node:fs/promises';
import path from 'node:path';
const root=process.cwd();const excluded=new Set(['node_modules','.git','dist','audit','output','audio','generated','.manus-logs','.webdev','.cache']);
const extensions=new Set(['.ts','.tsx','.js','.mjs','.css','.html','.md','.sql','.sh','.yaml','.yml']);
async function walk(dir){const result=[];for(const item of await fs.readdir(dir,{withFileTypes:true})){if(excluded.has(item.name))continue;const full=path.join(dir,item.name);if(item.isDirectory())result.push(...await walk(full));else if(extensions.has(path.extname(item.name)))result.push(full);}return result;}
const missing=[];
for(const full of await walk(root)){const source=await fs.readFile(full,'utf8');if(!source.slice(0,500).includes('mydesignnexus'))missing.push(path.relative(root,full));}
if(process.argv.includes('--bundles')){for(const dir of ['dist/public/assets']){try{for(const name of await fs.readdir(dir)){if(!/\.(js|css)$/.test(name))continue;const full=path.join(dir,name);const s=await fs.readFile(full,'utf8');if(!s.includes('Design & developed by mydesignnexus'))missing.push(full);}}catch{missing.push(dir+' (build missing)');}}}
console.log(JSON.stringify({sourceFilesChecked:(await walk(root)).length,missing,scope:'Source and built bundles only; visible-route and film-frame credit checks are separate audit gates.'},null,2));
process.exitCode=missing.length?1:0;

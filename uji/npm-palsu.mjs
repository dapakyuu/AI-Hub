// npm tiruan: menaruh paket kecil yang memanggil CLI tiruan, tanpa internet.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const arg = process.argv.slice(2), folder = arg[arg.indexOf('--prefix') + 1], [, nama, versi] = arg.at(-1).match(/^(.+)@([^@]+)$/);
if (/rusak/.test(nama)) { console.error('npm error 404 tidak ada'); process.exit(1); }
if (/lambat/.test(nama)) await new Promise((ok) => setTimeout(ok, 60_000));
const p = path.join(folder, 'node_modules', nama);
fs.mkdirSync(p, { recursive: true });
fs.writeFileSync(path.join(p, 'package.json'), JSON.stringify({ name: nama, version: versi, type: 'module', bin: { x: 'x.js' } }));
fs.writeFileSync(path.join(p, 'x.js'), `await import(${JSON.stringify(pathToFileURL(path.join(import.meta.dirname, 'ai-palsu.mjs')).href)});\n`);

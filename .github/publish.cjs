#!/usr/bin/env node
// What GitHub Pages publishes for a game in its own repo, and the list of files Benny's Hub saves for offline play.
//   node .github/publish.cjs _site    copy the published files to _site, with _site/offline.json (the Pages workflow)
//   node .github/publish.cjs --list   write ./offline.json only, to try offline play locally (Git ignores it)
// The list gives each file's size and SHA-256 exactly as published; the Hub checks every file it saves against it.
// Made at deploy time, so it always matches the site. Each game repo has its copy at .github/publish.cjs;
// the original is scripts/game-publish.cjs in the bennyshub repo.
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const extensions = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.wav', '.mp3', '.mp4', '.webm', '.ogg', '.wasm', '.gz', '.csv', '.txt', '.woff', '.woff2', '.ttf', '.glb', '.gltf', '.bin', '.obj', '.mtl']);
// The rule the website build used for games: page and media files, licences and credits. Tests, tools, docs and
// source art stay in the repo only.
function published(rel) {
  const parts = rel.split('/'), name = parts[parts.length - 1];
  const dirs = parts.slice(0, -1);
  if (parts.some(part => part.startsWith('.')) || dirs.some(dir => /^(?:node_modules|__pycache__|tests|docs|source|incoming|reference|prototype|art-source)$/.test(dir))) return false;
  if (/^(?:ARTWORK|CHARACTERS|.*-PROMPTS)\.json$/i.test(name)) return false;
  // These games load finished images (and Food Court's art indexes) from directories
  // otherwise reserved for authoring. Keep the exceptions confined to runtime paths.
  if (dirs.some(dir => dir === 'art' || dir === 'tools')) {
    return /^packs\/[a-z0-9-]+\/art\/(?:manifest\.js|(?:(?:backdrops|food|props|cast\/[a-z0-9-]+)\/)?[\w-]+\.webp)$/.test(rel)
      || /^assets\/art\/[a-z0-9-]+\/[\w-]+\.webp$/.test(rel)
      || /^stories\/[a-z0-9-]+\/art\/[\w-]+\.(?:jpg|webp)$/.test(rel)
      || /^images\/tools\/[\w-]+-rig\.png$/.test(rel);
  }
  if (/^package(?:-lock)?\.json$/.test(name) || rel === 'offline.json') return false;
  return rel === 'README.md' || /(?:^|[-_.])(?:LICENSE|COPYING|NOTICE|CREDITS)(?:\.(?:md|txt))?$/i.test(name) || extensions.has(path.extname(name).toLowerCase());
}
const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }).split('\0')
  .filter(rel => rel && published(rel) && fs.existsSync(path.join(root, rel))).sort();
// sw.js is published, but the Hub never saves it: the browser keeps workers itself.
const assets = files.filter(rel => rel !== 'sw.js').map(rel => {
  const body = fs.readFileSync(path.join(root, rel));
  return { url: rel.split('/').map(encodeURIComponent).join('/'), revision: crypto.createHash('sha256').update(body).digest('hex'), bytes: body.length };
});
const list = { schema: 1, version: crypto.createHash('sha256').update(JSON.stringify(assets)).digest('hex'), totalBytes: assets.reduce((sum, a) => sum + a.bytes, 0), assets };
const json = JSON.stringify(list, null, 1) + '\n';
const target = process.argv[2];
if (target === '--list') fs.writeFileSync(path.join(root, 'offline.json'), json);
else if (target === '_site') {
  if (!['index.html', 'sw.js'].every(rel => files.includes(rel))) throw Error('Missing tracked game entry point or offline worker.');
  const dest = path.join(root, target);
  // Pages uses a fresh checkout. Never delete or merge with existing output.
  fs.mkdirSync(dest);
  for (const rel of files) { const out = path.join(dest, rel); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.copyFileSync(path.join(root, rel), out); }
  fs.writeFileSync(path.join(dest, 'offline.json'), json);
  fs.writeFileSync(path.join(dest, '.nojekyll'), '');
} else { console.error('Usage: node .github/publish.cjs _site | --list'); process.exit(2); }
console.log(files.length + ' files published, ' + assets.length + ' saved for offline play (' + (list.totalBytes / 1048576).toFixed(1) + ' MB)');

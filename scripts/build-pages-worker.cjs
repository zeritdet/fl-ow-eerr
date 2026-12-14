const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'cloudflare-worker/index.js'),'utf8');
const marker='// BEGIN PAGE EDITOR BUNDLE';
const core=source.includes(marker)?source.slice(0,source.indexOf(marker)).trimEnd():source.trimEnd();
const schema=fs.readFileSync(path.join(root,'js/page-schema.js'),'utf8');
const route=fs.readFileSync(path.join(root,'cloudflare-worker/pages-route.js'),'utf8');
fs.writeFileSync(path.join(root,'cloudflare-worker/index.js'),core+'\n\n'+marker+'\n'+schema+'\n'+route+'\n');

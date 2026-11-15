import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../../',import.meta.url));
const {out}=JSON.parse(readFileSync(path.join(root,'build','cinema-os','latest-desktop.json'),'utf8'));
const report=JSON.parse(readFileSync(path.join(out,'report.json'),'utf8'));
const cards=report.screenshots.map(name=>`<a href="${name}"><img loading="lazy" src="${name}" alt="${name}"/><span>${name}</span></a>`).join('');
writeFileSync(path.join(out,'gallery.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Cinema OS · Electron 视觉验收</title><style>body{background:#151719;color:#ecece6;font:14px 'Segoe UI','Microsoft YaHei',sans-serif;margin:40px}h1{font-weight:500}p{color:#a1a5a2;line-height:1.8}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:24px}a{background:#1c1e20;color:#d8b77b;border:1px solid #ffffff16;border-radius:10px;overflow:hidden;text-decoration:none}img{width:100%;aspect-ratio:16/10;object-fit:contain;background:#101214;display:block}span{display:block;padding:16px;font-size:12px}a:focus-visible{outline:2px solid #d8b77b}</style><h1>AVHub Cinema OS 2.0</h1><p>真实 Electron / 合成资料 / ${report.screenshots.length} 张截图 / ${report.status}<br>点击查看原图。这是验收截图索引，运行应用请使用 npm run cinema:desktop。</p><main>${cards}</main></html>`);
console.log(path.join(out,'gallery.html'));

import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url))),review=path.join(root,'build/cinema-os');
const groups=['latest-desktop.json','latest-completion.json'].filter(file=>existsSync(path.join(review,file))).map(file=>{
 const {out}=JSON.parse(readFileSync(path.join(review,file),'utf8'));
 return {out,report:JSON.parse(readFileSync(path.join(out,'report.json'),'utf8'))};
});
const document=(body)=>`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Cinema OS · Electron 视觉验收</title><style>body{background:#151719;color:#ecece6;font:14px 'Segoe UI','Microsoft YaHei',sans-serif;margin:32px}h1,h2{font-weight:500}p{color:#a1a5a2;line-height:1.8}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:20px}a{background:#1c1e20;color:#bfd3b7;border-radius:10px;overflow:hidden;text-decoration:none}img{width:100%;aspect-ratio:16/10;object-fit:contain;background:#101214;display:block}span{display:block;padding:16px;font-size:12px;overflow-wrap:anywhere}a:focus-visible{outline:2px solid #bfd3b7}section{margin:40px 0}</style><h1>AVHub Cinema OS 2.0 · C5 视觉评审</h1><p>真实 Electron / 合成资料。点击查看原图；启动交互预览使用 npm run cinema:desktop。此材料不代表真实媒体、刮削或播放器接入。</p>${body}</html>`;
const cards=(report,prefix='')=>report.screenshots.map(name=>`<a href="${prefix}${name}"><img loading="lazy" src="${prefix}${name}" alt="${name}"/><span>${name}</span></a>`).join('');
groups.forEach(({out,report})=>writeFileSync(path.join(out,'gallery.html'),document(`<p>${report.screenshots.length} 张截图 / ${report.status}</p><main>${cards(report)}</main>`)));
writeFileSync(path.join(review,'review.html'),document(groups.map(({out,report})=>`<section><h2>${report.kind}</h2><p>${report.screenshots.length} 张截图 / ${report.status}</p><main>${cards(report,path.relative(review,out).replaceAll('\\','/')+'/')}</main></section>`).join('')));
console.log(path.join(review,'review.html'));

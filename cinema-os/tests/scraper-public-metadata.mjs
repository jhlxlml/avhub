// Opt-in online metadata probe. No images, video, login or catalogue writes.
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {searchProvider,hydrateCandidate} from '../../build/cinema-os/scraper-engine/providers.mjs';
import {recognizeQuery} from '../../build/cinema-os/scraper-engine/query.mjs';

mkdirSync('build/cinema-os',{recursive:true});
const out=mkdtempSync(path.resolve('build/cinema-os/jav-metadata-probe-'));
const provider=process.env.CINEMA_JAV_PROVIDER||'javdb';
if(!['javdb','avbase','mgstage'].includes(provider))throw new Error('元数据探测仅支持 javdb / avbase / mgstage');
const report={at:new Date().toISOString(),provider,scope:'Live search/detail number consistency only; not human identity review or complete scraper acceptance',imagesDownloaded:0,recordsApplied:0,humanIdentityReviewed:false};
const credentials={tmdbToken:'',dmmApiId:'',dmmAffiliateId:''};
try{
 let query=process.env.CINEMA_JAV_QUERY||(provider==='mgstage'?'SIRO-00000':'DEMO-001');
 if(provider==='avbase'&&!process.env.CINEMA_JAV_QUERY){
  const discovered=await searchProvider('javdb',query,'jav',credentials,new AbortController().signal);if(!discovered.length)throw new Error('公开元数据发现阶段没有候选');
  const sample=await hydrateCandidate(discovered[0],credentials,new AbortController().signal);if(typeof sample.fields.number!=='string')throw new Error('发现阶段未提供番号');query=sample.fields.number;report.discoveryProvider='javdb';
 }
 const initial=await searchProvider(provider,query,'jav',credentials,new AbortController().signal);
 report.initialCandidates=initial.length;
 if(!initial.length)throw new Error('没有可供元数据对照的候选');
 const detail=await hydrateCandidate(initial[0],credentials,new AbortController().signal);
 report.initialNumberStatus=detail.numberCheck?.status;
 report.parsedFields=Object.keys(detail.fields);
 if(provider==='avbase')report.productVariants=detail.raw.rawWork.products?.length??0;
 if(typeof detail.fields.number!=='string'||recognizeQuery(detail.fields.number,'jav').kind!=='jav-number')throw new Error('详情编号不属于当前可对照格式，未猜测身份');
 // The first result is a connectivity sample, never an automatic library match.
 // Query its observed number and check the same source page can be found again.
 const repeated=await searchProvider(provider,detail.fields.number,'jav',credentials,new AbortController().signal);
 report.repeatedCandidates=repeated.length;
 const samePage=repeated.find(candidate=>candidate.identity===detail.identity);
 if(!samePage)throw new Error('按详情编号重新搜索未找到相同来源页面');
 const verified=await hydrateCandidate(samePage,credentials,new AbortController().signal);
 report.sameSourcePage=true;report.numberStatus=verified.numberCheck?.status;
 if(report.numberStatus!=='same')throw new Error('查询、列表和详情编号尚未得到一致结果');
 report.status='number-consistent';
}catch(error){report.status='not-verified';report.error=error instanceof Error?error.message:'元数据探测失败';process.exitCode=1;}
finally{writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({out,...report}));}

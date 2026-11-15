import {Badge} from './ui';
import type {NumberCheck} from '../../engine/contracts.mjs';

export function CandidateNumberCheck({check,privacy,expanded=false}:{check:NumberCheck|undefined;privacy:boolean;expanded?:boolean}){
 if(!check)return null;
 const label={same:'番号一致 · 仍需核对作品',different:'番号有差异 · 请复核',unknown:'番号未核实'}[check.status];
 if(!expanded)return <Badge tone={check.status==='different'?'warning':''}>{label}</Badge>;
 return <div className="scraper-number-check" role="group" aria-label="候选番号对照"><strong>{label}</strong><div className="tag-row">{[['查询番号',check.requestedNumber],['列表番号',check.searchNumber],['详情番号',check.detailNumber]].map(([name,value])=><span key={name}>{name}：{value?(privacy?'已隐藏':value):'未提供可比较的番号'}</span>)}</div><small>保留前导零；编号一致仍需核对作品，同号页面保持独立。</small></div>;
}

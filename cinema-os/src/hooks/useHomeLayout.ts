import {useEffect,useState} from 'react';

export const homeModules=['继续观看','最近添加','4K 未看精选','电影推荐','电视剧推荐','JAV 分类入口','动漫与纪录片','收藏影片','最近播放','最近扫描任务','智能快捷入口'];
const defaultVisible=['继续观看','最近添加','4K 未看精选','收藏影片'];
const storageKey='cinema-os-v2:home-layout';
export function useHomeLayout(){
 const [layout,setLayout]=useState(()=>{
  const saved=localStorage.getItem(storageKey)?.split('\n');
  const savedOrder=saved?.[0]?.split('|').filter(name=>homeModules.includes(name))??[];
  const order=Array.from(new Set([...savedOrder,...homeModules]));
  const visible=saved?.[1]===undefined?defaultVisible:saved[1].split('|').filter(name=>homeModules.includes(name));
  return {order,hidden:homeModules.filter(name=>!visible.includes(name))};
 });
 useEffect(()=>{localStorage.setItem(storageKey,`${layout.order.join('|')}\n${layout.order.filter(name=>!layout.hidden.includes(name)).join('|')}`);},[layout]);
 return {layout,setLayout,resetLayout:()=>setLayout({order:homeModules,hidden:homeModules.filter(name=>!defaultVisible.includes(name))})};
}

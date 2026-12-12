import {test,expect} from '@playwright/test';
import {createPreviewMedia} from '../src/data/preview';
import {canFeature,selectHomeFeatures} from '../src/services/homeFeatures';

test('home selection is stable, day based, diverse and uses eligible catalogue identities',()=>{
 const items=createPreviewMedia();
 const first=selectHomeFeatures(items,'2026-11-15');
 expect(first.length).toBeGreaterThan(1);expect(first.length).toBeLessThanOrEqual(5);
 expect(first.every(media=>canFeature(media)&&!(media.progress>0&&!media.watched))).toBe(true);
 expect(new Set(first.map(media=>media.backdrop)).size).toBe(first.length);
 expect(selectHomeFeatures(items.toReversed(),'2026-11-15').map(media=>media.id)).toEqual(first.map(media=>media.id));
 expect(selectHomeFeatures(items,'2026-11-16')[0].id).not.toBe(first[0].id);
 expect(selectHomeFeatures(items,'2026-11-15','preview-0').map(media=>media.id)).toEqual(['preview-0']);
 expect(selectHomeFeatures(items,'2026-11-15','missing-id').map(media=>media.id)).toEqual(first.map(media=>media.id));
 expect(selectHomeFeatures(items.map(media=>({...media,fileState:'offline' as const})),'2026-11-15')).toEqual([]);
 const javOnly=items.filter(media=>media.mediaType==='jav');
 expect(selectHomeFeatures(javOnly,'2026-11-15','',false).length).toBeGreaterThan(0);
 expect(selectHomeFeatures(javOnly,'2026-11-15','',true)).toEqual([]);
});

test('home film art, details and manual selection stay consistent, with a persistent pin',async({page})=>{
 await page.goto('/');
 await expect(page.locator('.topbar .workspace-title')).toHaveCount(0);
 await expect(page.getByText('今晚，为自己留一场电影。',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'自定义首页'})).toHaveAttribute('title','自定义首页');
 const first=await page.locator('.feature-hero').getAttribute('data-feature-id');
 await page.getByRole('button',{name:'下一部精选',exact:true}).click();
 await expect(page.locator('.feature-hero')).not.toHaveAttribute('data-feature-id',first!);
 const current=await page.locator('.feature-hero').getAttribute('data-feature-id');
 expect(current).not.toBe(first);
 const media=createPreviewMedia().find(media=>media.id===current)!;
 await expect(page.locator('.hero h1')).toHaveText(media.title);
 await expect(page.locator('.hero')).toHaveAttribute('style',new RegExp(media.backdrop.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 await page.getByRole('button',{name:'探索作品',exact:true}).click();
 await expect(page.locator('.detail-intro h1')).toHaveText(media.title);
 await page.getByRole('button',{name:'返回浏览',exact:true}).click();
 await expect(page.locator('.feature-hero')).toHaveAttribute('data-feature-id',current!);
 await page.getByRole('button',{name:'自定义首页'}).click();
 await page.getByRole('button',{name:'固定当前作品',exact:true}).click();
 await page.keyboard.press('Escape');await page.reload();
 await expect(page.locator('.feature-hero')).toHaveAttribute('data-feature-id',current!);
 await expect(page.getByRole('button',{name:'下一部精选',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'自定义首页'}).click();
 await page.getByRole('button',{name:'每日精选',exact:true}).click();
 await page.keyboard.press('Escape');
 await expect(page.getByRole('button',{name:'下一部精选',exact:true})).toBeVisible();
 await expect(page.locator('.feature-hero')).toHaveAttribute('data-feature-id',first!);
});

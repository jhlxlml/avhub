import {test,expect,type Page} from '@playwright/test';

const nav=(page:Page,name:string)=>page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name,exact:true}).click();
const feature=(page:Page)=>page.locator('.feature-hero');
type DecodeHarness={pending:{resolve:()=>void;reject:()=>void}[]};

test('fade uses overlapping decoded artwork and persists its configurable duration',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});await page.goto('/');
 await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'首页',exact:true}).click();
 await page.getByRole('checkbox',{name:'自动切换精选作品'}).uncheck();
 await page.getByRole('slider',{name:'精选淡入过渡时长'}).fill('1000');
 await nav(page,'首页');const before=await feature(page).getAttribute('data-feature-id');
 await page.getByRole('button',{name:'下一部精选',exact:true}).click();
 await expect(feature(page)).not.toHaveAttribute('data-feature-id',before!);
 await expect(feature(page)).toHaveAttribute('data-transition-state','fading');
 const overlay=page.locator('.feature-backdrop-outgoing');
 await expect(overlay).toHaveCount(1);
 await expect.poll(()=>overlay.evaluate(element=>Number(getComputedStyle(element).opacity))).toBeLessThan(.95);
 expect(await overlay.evaluate(element=>Number(getComputedStyle(element).opacity))).toBeGreaterThan(0);
 await expect(feature(page)).toHaveAttribute('data-transition-state','idle');
 await expect(overlay).toHaveCount(0);
 const title=await page.locator('.hero h1').innerText();
 await page.getByRole('button',{name:'探索作品',exact:true}).click();
 await expect(page.locator('.detail-intro h1')).toHaveText(title);
 await page.reload();await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'首页',exact:true}).click();
 await expect(page.getByRole('slider',{name:'精选淡入过渡时长'})).toHaveValue('1000');
 await page.getByRole('combobox',{name:'精选切换效果'}).selectOption('none');
 await expect(page.getByRole('slider',{name:'精选淡入过渡时长'})).toBeDisabled();
 await nav(page,'首页');const direct=await feature(page).getAttribute('data-feature-id');
 await page.getByRole('button',{name:'下一部精选',exact:true}).click();
 await expect(feature(page)).not.toHaveAttribute('data-feature-id',direct!);
 await expect(feature(page)).toHaveAttribute('data-transition-effect','none');
 await expect(overlay).toHaveCount(0);
});

test('system and application reduced motion override the selected fade effect',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');
 await expect(feature(page)).toHaveAttribute('data-transition-effect','none');
 const first=await feature(page).getAttribute('data-feature-id');
 await page.getByRole('button',{name:'下一部精选',exact:true}).click();
 await expect(feature(page)).not.toHaveAttribute('data-feature-id',first!);
 await expect(page.locator('.feature-backdrop-outgoing')).toHaveCount(0);
 await page.emulateMedia({reducedMotion:'no-preference'});
 await expect(feature(page)).toHaveAttribute('data-transition-effect','fade');
 await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'外观',exact:true}).click();
 await page.getByRole('checkbox',{name:'减少动画',exact:true}).check();
 await nav(page,'首页');await expect(feature(page)).toHaveAttribute('data-transition-effect','none');
});

test('browser decode harness holds identity until ready, ignores superseded loads and allows retry',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');
 await page.evaluate(()=>{
  const original=HTMLImageElement.prototype.decode;
  const pending:DecodeHarness['pending']=[];
  HTMLImageElement.prototype.decode=function(){
   if(this.isConnected)return original.call(this);
   return new Promise<void>((resolve,reject)=>pending.push({resolve:()=>{void original.call(this).then(resolve,reject);},reject:()=>reject(new Error('synthetic decode failure'))}));
  };
  Reflect.set(window,'featureDecodeHarness',{pending});
 });
 const originalId=await feature(page).getAttribute('data-feature-id');
 await page.getByRole('button',{name:'下一部精选',exact:true}).click();
 await expect(feature(page)).toHaveAttribute('data-transition-state','loading');
 await expect(feature(page)).toHaveAttribute('data-feature-id',originalId!);
 const target=page.locator('.feature-thumbnail').nth(2);
 const targetTitle=(await target.getAttribute('aria-label'))!.replace('精选：','');
 await target.click();
 await expect.poll(()=>page.evaluate(()=>(Reflect.get(window,'featureDecodeHarness') as DecodeHarness).pending.length)).toBe(2);
 await page.evaluate(()=>(Reflect.get(window,'featureDecodeHarness') as DecodeHarness).pending[0].resolve());
 await expect(feature(page)).toHaveAttribute('data-feature-id',originalId!);
 await page.evaluate(()=>(Reflect.get(window,'featureDecodeHarness') as DecodeHarness).pending[1].resolve());
 await expect(page.locator('.hero h1')).toHaveText(targetTitle);
 const committed=await feature(page).getAttribute('data-feature-id');
 await page.getByRole('button',{name:'下一部精选',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>(Reflect.get(window,'featureDecodeHarness') as DecodeHarness).pending.length)).toBe(3);
 await page.evaluate(()=>(Reflect.get(window,'featureDecodeHarness') as DecodeHarness).pending[2].reject());
 await expect(feature(page)).toHaveAttribute('data-transition-state','error');
 await expect(feature(page)).toHaveAttribute('data-feature-id',committed!);
 await expect(page.getByText('横幅暂不可用，保留当前影片。')).toBeVisible();
 await page.getByRole('button',{name:'重试横幅',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>(Reflect.get(window,'featureDecodeHarness') as DecodeHarness).pending.length)).toBe(4);
 await page.evaluate(()=>(Reflect.get(window,'featureDecodeHarness') as DecodeHarness).pending[3].resolve());
 await expect(feature(page)).not.toHaveAttribute('data-feature-id',committed!);
 await expect(feature(page)).toHaveAttribute('data-transition-state','idle');
});

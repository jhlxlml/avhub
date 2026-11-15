import {test,expect,type Page} from '@playwright/test';

const nav=(page:Page,name:string)=>page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name,exact:true}).click();
const id=(page:Page)=>page.locator('.feature-hero').getAttribute('data-feature-id');

test('home automatically rotates, pauses for hover and dialogs, and resets after manual navigation',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.clock.install({time:new Date('2030-01-01T12:00:00Z')});
 await page.goto('/');await page.clock.pauseAt(new Date('2030-01-01T12:00:02Z'));
 const initial=await id(page);await page.getByRole('button',{name:'下一部精选',exact:true}).click();await expect(page.locator('.feature-hero')).not.toHaveAttribute('data-feature-id',initial!);
 await page.getByRole('button',{name:'AVHub 首页',exact:true}).click();await expect(page.locator('.feature-hero')).toHaveAttribute('data-rotation-state','running');
 const first=await id(page);
 await page.clock.runFor(9999);await expect(page.locator('.feature-hero')).toHaveAttribute('data-feature-id',first!);
 await page.clock.runFor(1);await expect(page.locator('.feature-hero')).not.toHaveAttribute('data-feature-id',first!);
 await page.locator('.feature-hero').hover();await expect(page.locator('.feature-hero')).toHaveAttribute('data-rotation-state','hover');const hovered=await id(page);
 await page.clock.runFor(30000);await expect(page.locator('.feature-hero')).toHaveAttribute('data-feature-id',hovered!);
 await page.getByRole('button',{name:'AVHub 首页',exact:true}).click();
 await expect(page.locator('.feature-hero')).toHaveAttribute('data-rotation-state','running');await page.clock.runFor(10000);await expect(page.locator('.feature-hero')).not.toHaveAttribute('data-feature-id',hovered!);
 await page.getByRole('button',{name:'自定义首页'}).click();const modal=await id(page);
 await page.clock.runFor(30000);await expect(page.locator('.feature-hero')).toHaveAttribute('data-feature-id',modal!);
 await page.keyboard.press('Escape');await page.getByRole('button',{name:'AVHub 首页',exact:true}).click();
 await page.clock.runFor(10000);await expect(page.locator('.feature-hero')).not.toHaveAttribute('data-feature-id',modal!);
 const beforeManual=await id(page);await page.getByRole('button',{name:'下一部精选',exact:true}).click();await expect(page.locator('.feature-hero')).not.toHaveAttribute('data-feature-id',beforeManual!);const manual=await id(page);
 await page.mouse.move(0,0);
 await page.clock.runFor(20000);await expect(page.locator('.feature-hero')).toHaveAttribute('data-feature-id',manual!);
 await page.getByRole('button',{name:'AVHub 首页',exact:true}).click();
 await page.clock.runFor(9999);await expect(page.locator('.feature-hero')).toHaveAttribute('data-feature-id',manual!);
 await page.clock.runFor(1);await expect(page.locator('.feature-hero')).not.toHaveAttribute('data-feature-id',manual!);
});

test('rotation settings persist and a pinned film can be released from settings',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.clock.install({time:new Date('2030-01-01T12:00:00Z')});
 await page.goto('/');await page.clock.pauseAt(new Date('2030-01-01T12:00:02Z'));
 await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'首页',exact:true}).click();
 await page.getByRole('slider',{name:'精选自动切换间隔'}).fill('5');
 await page.getByRole('checkbox',{name:'鼠标悬停时暂停精选轮播'}).uncheck();
 await page.getByRole('checkbox',{name:'焦点位于精选区域时暂停轮播'}).uncheck();
 await nav(page,'首页');const first=await id(page);
 await page.clock.runFor(5000);await expect(page.locator('.feature-hero')).not.toHaveAttribute('data-feature-id',first!);
 await page.getByRole('button',{name:'暂停精选轮播',exact:true}).click();const paused=await id(page);
 await page.clock.runFor(30000);await expect(page.locator('.feature-hero')).toHaveAttribute('data-feature-id',paused!);
 await page.reload();
 await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'首页',exact:true}).click();
 await expect(page.getByRole('slider',{name:'精选自动切换间隔'})).toHaveValue('5');
 await expect(page.getByRole('checkbox',{name:'自动切换精选作品'})).not.toBeChecked();
 await page.getByRole('checkbox',{name:'自动切换精选作品'}).check();
 await nav(page,'首页');await page.getByRole('button',{name:'自定义首页'}).click();
 await page.getByRole('button',{name:'固定当前作品',exact:true}).click();await page.keyboard.press('Escape');const pinned=await id(page);
 await page.clock.runFor(30000);await expect(page.locator('.feature-hero')).toHaveAttribute('data-feature-id',pinned!);
 await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('button',{name:'恢复每日精选',exact:true}).click();
 await nav(page,'首页');const resumed=await id(page);
 await page.clock.runFor(5000);await expect(page.locator('.feature-hero')).not.toHaveAttribute('data-feature-id',resumed!);
});

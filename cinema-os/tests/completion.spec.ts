import {test,expect} from '@playwright/test';

test('preview playlists support rename, reorder, batch removal, delete and undo',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'我的片单',exact:true}).click();
 await page.getByRole('button',{name:'重命名片单',exact:true}).click();await page.getByRole('textbox',{name:'片单名称'}).fill('周末精选');await page.getByRole('button',{name:'保存片单名称'}).click();
 await expect(page.getByRole('heading',{name:'周末精选',exact:true})).toBeVisible();
 const first=await page.locator('.work-row .text-button').first().textContent();await page.getByRole('button',{name:'下移片单作品 1',exact:true}).click();await expect(page.locator('.work-row .text-button').nth(1)).toHaveText(first!);
 await page.getByRole('button',{name:'撤销片单更改'}).click();await expect(page.locator('.work-row .text-button').first()).toHaveText(first!);
 await page.getByRole('button',{name:'选择本页',exact:true}).click();await page.getByRole('button',{name:'移除所选（3）',exact:true}).click();await expect(page.getByRole('heading',{name:'片单等待你的第一部作品'})).toBeVisible();
 await page.getByRole('button',{name:'撤销片单更改'}).click();await expect(page.locator('.work-row:visible')).toHaveCount(3);
 await page.getByRole('button',{name:'删除片单',exact:true}).click();await page.getByRole('button',{name:'确认删除片单',exact:true}).click();await expect(page.getByRole('heading',{name:'暂无片单'})).toBeVisible();
 await page.getByRole('button',{name:'撤销片单更改'}).click();await expect(page.getByRole('heading',{name:'周末精选',exact:true})).toBeVisible();
 await page.getByRole('textbox',{name:'片单搜索'}).fill('不存在');await expect(page.getByRole('heading',{name:'片单中没有匹配的作品'})).toBeVisible();
});

test('preview format, duration and hierarchical directory scopes produce removable conditions',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'全部媒体',exact:true}).first().click();await page.getByRole('button',{name:'筛选',exact:true}).click();
 await page.getByRole('combobox',{name:'文件格式',exact:true}).selectOption('mkv');await page.getByRole('combobox',{name:'时长筛选',exact:true}).selectOption('short');await expect(page.getByRole('heading',{name:'没有符合条件的媒体'})).toBeVisible();
 await page.getByRole('button',{name:'移除时长条件'}).click();await expect(page.locator('.media-card:visible')).toHaveCount(48);
 await page.getByRole('button',{name:'目录',exact:true}).click();await page.getByRole('button',{name:'Preview:/Cinema',exact:true}).click();await expect(page.locator('.media-card:visible')).toHaveCount(48);
 await page.getByRole('checkbox',{name:'包含子目录'}).uncheck();await expect(page.getByRole('heading',{name:'没有符合条件的媒体'})).toBeVisible();await page.getByRole('button',{name:'移除目录范围条件'}).click();await expect(page.locator('.media-card:visible')).toHaveCount(48);
 await page.getByRole('button',{name:'一键清除',exact:true}).click();await expect(page.getByRole('group',{name:'已选条件'})).toHaveCount(0);
});

test('playback preferences affect the simulator and episode progress stays on the selected episode',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'播放',exact:true}).click();
 await page.getByRole('checkbox',{name:'继续上次进度'}).uncheck();await page.getByRole('combobox',{name:'模拟播放器默认模式'}).selectOption('independent');await page.getByRole('textbox',{name:'截图目录标签'}).fill('Preview:/Shots-C5');
 await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'字幕',exact:true}).click();await page.getByRole('slider',{name:'字幕大小'}).fill('42');
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'电视剧',exact:true}).click();await page.locator('.card-title').first().click();await page.getByRole('combobox',{name:'季选择'}).selectOption('2');
 await page.locator('.episode-list article').nth(1).getByRole('button',{name:/播放/}).click();await expect(page.locator('.player-heading')).toContainText('第 2 季');await expect(page.locator('.player-heading')).toContainText('第 2 集');
 await expect(page.getByRole('heading',{name:'原生窗口控制台',exact:true})).toBeVisible();await expect(page.getByRole('slider',{name:'播放进度'})).toHaveValue('0');await expect(page.getByLabel('模拟字幕')).toHaveCSS('font-size','42px');
 await page.getByRole('button',{name:'截图',exact:true}).click();await expect(page.locator('.toast')).toContainText('Preview:/Shots-C5');await page.getByRole('slider',{name:'播放进度'}).fill('77');await page.getByRole('button',{name:'退出播放器'}).click();
 await page.getByRole('combobox',{name:'季选择'}).selectOption('2');await expect(page.locator('.episode-list article').nth(1).getByRole('progressbar')).toHaveAttribute('value','77');await expect(page.locator('.episode-list article').first().getByRole('progressbar')).toHaveAttribute('value','62');
});

test('preview migration, diagnostics and scan cancellation are explicit simulations',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('textbox',{name:'数据目录标签'}).fill('Preview:/New-data');await page.getByRole('button',{name:'预览数据位置变更'}).click();
 await expect(page.getByRole('button',{name:'确认模拟迁移'})).toBeDisabled();await page.getByRole('checkbox',{name:'确认仅改变预览标签'}).check();await page.getByRole('button',{name:'确认模拟迁移'}).click();await expect(page.locator('.settings-content')).toContainText('Preview:/New-data');
 await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'性能',exact:true}).click();await page.getByRole('button',{name:'采集当前 UI 诊断'}).click();await expect(page.getByLabel('UI 诊断报告')).toContainText('UI PREVIEW');
 await page.getByRole('button',{name:'媒体管理',exact:true}).click();await page.getByRole('button',{name:'模拟扫描',exact:true}).first().click();await page.getByRole('button',{name:'取消演示扫描',exact:true}).first().click();await expect(page.locator('main')).toContainText('已取消（模拟）');
});

test('preview backups restore playlist names and references and revoke directory permissions',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'媒体管理',exact:true}).click();await page.getByRole('button',{name:'数据备份',exact:true}).click();await page.getByRole('button',{name:'创建预览目录快照'}).click();
 await page.getByRole('button',{name:'我的片单',exact:true}).click();await page.getByRole('button',{name:'重命名片单'}).click();await page.getByRole('textbox',{name:'片单名称'}).fill('快照之后的名字');await page.getByRole('button',{name:'保存片单名称'}).click();
 await page.getByRole('button',{name:'媒体管理',exact:true}).click();await page.getByRole('button',{name:'演示恢复确认'}).click();await page.getByRole('checkbox',{name:'确认恢复后需要重新授权文件操作'}).check();await page.getByRole('button',{name:'确认演示',exact:true}).click();
 await page.getByRole('button',{name:'目录与扫描'}).click();await expect(page.getByRole('checkbox',{name:'单文件重命名'}).first()).not.toBeChecked();
 await page.getByRole('button',{name:'我的片单',exact:true}).click();await expect(page.getByRole('heading',{name:'周末的放映室'})).toBeVisible();await expect(page.locator('.work-row:visible')).toHaveCount(3);
});

test('simulated end of file respects the configured automatic next item',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'播放',exact:true}).click();await page.getByRole('checkbox',{name:'模拟自动下一部'}).check();
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'电影',exact:true}).click();await page.locator('.card-title').first().click();await page.locator('.detail-main-actions').getByRole('button',{name:'模拟播放',exact:true}).click();
 const before=await page.locator('.player-heading').textContent();await page.getByRole('slider',{name:'播放进度'}).fill('100');await expect(page.locator('.player-heading')).not.toHaveText(before!);await expect(page.getByRole('button',{name:'暂停',exact:true})).toBeVisible();
});

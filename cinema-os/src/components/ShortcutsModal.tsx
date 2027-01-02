import {Modal} from './ui';

export function ShortcutsModal({onClose}:{onClose:()=>void}){
 return <Modal title="快捷键速查" onClose={onClose}>
  <div className="shortcuts-modal-grid">
   <section>
    <h3>浏览与详情页</h3>
    <dl className="shortcuts-list">
     <div><dt>全站命令面板 / 当前页搜索</dt><dd><kbd>Ctrl + K</kbd> / <kbd>/</kbd></dd></div>
     <div><dt>快速开关隐私模式</dt><dd><kbd>Ctrl + Shift + P</kbd></dd></div>
     <div><dt>老板键（隐身 + 停播 + 最小化）</dt><dd><kbd>Ctrl + Shift + H</kbd></dd></div>
     <div><dt>收起 / 展开侧栏</dt><dd><kbd>Ctrl + B</kbd></dd></div>
     <div><dt>返回上一页 / 前进下一页</dt><dd><kbd>Alt + ←/→</kbd> / <kbd>鼠标侧键</kbd></dd></div>
     <div><dt>详情页切上一部 / 下一部</dt><dd><kbd>[</kbd> / <kbd>]</kbd></dd></div>
     <div><dt>卡片中键播放 / 悬停预览空降</dt><dd><kbd>中键</kbd> / <kbd>Shift + 点击</kbd></dd></div>
     <div><dt>媒体库键盘浏览</dt><dd><kbd>↑↓←→</kbd> / <kbd>Enter</kbd> / <kbd>Space</kbd></dd></div>
     <div><dt>详情页收藏 / 标为已看</dt><dd><kbd>F</kbd> / <kbd>W</kbd></dd></div>
     <div><dt>详情页片单 / 编辑资料</dt><dd><kbd>P</kbd> / <kbd>E</kbd></dd></div>
     <div><dt>详情页立即播放</dt><dd><kbd>Shift + Enter</kbd></dd></div>
     <div><dt>灯箱切图与缩放</dt><dd><kbd>←</kbd> / <kbd>→</kbd> / <kbd>滚轮</kbd></dd></div>
     <div><dt>打开 / 关闭速查</dt><dd><kbd>?</kbd> / <kbd>Esc</kbd></dd></div>
    </dl>
    <h3 style={{marginTop:14}}>客厅大屏模式</h3>
    <dl className="shortcuts-list">
     <div><dt>切换频道与焦点海报</dt><dd><kbd>↑↓←→</kbd> / <kbd>1–9</kbd></dd></div>
     <div><dt>起播当前 / 从头重播</dt><dd><kbd>Enter</kbd> / <kbd>Shift + Enter</kbd></dd></div>
     <div><dt>连播本频道剩余 / 抽屉清单</dt><dd><kbd>Q</kbd> / <kbd>B</kbd></dd></div>
     <div><dt>快速搜片 / 手气不错</dt><dd><kbd>S</kbd> / <kbd>R</kbd></dd></div>
     <div><dt>收藏作品 / 作品详情</dt><dd><kbd>F</kbd> / <kbd>I</kbd></dd></div>
     <div><dt>退出客厅大屏</dt><dd><kbd>Esc</kbd></dd></div>
    </dl>
   </section>
   <section>
    <h3>独立 MPV 播放窗口</h3>
    <dl className="shortcuts-list">
     <div><dt>播放 / 暂停</dt><dd><kbd>Space</kbd> / <kbd>K</kbd> / <kbd>右键</kbd></dd></div>
     <div><dt>快退 / 快进 5 秒</dt><dd><kbd>←</kbd> / <kbd>→</kbd></dd></div>
     <div><dt>快退 / 快进 10 秒</dt><dd><kbd>J</kbd> / <kbd>L</kbd></dd></div>
     <div><dt>音量（最高 150%）/ 静音</dt><dd><kbd>↑</kbd> / <kbd>↓</kbd> / <kbd>M</kbd></dd></div>
     <div><dt>音频延迟微调（±0.1s）</dt><dd><kbd>Ctrl + Z</kbd> / <kbd>Ctrl + X</kbd></dd></div>
     <div><dt>旋转画面</dt><dd><kbd>R</kbd> / <kbd>Shift + R</kbd></dd></div>
     <div><dt>缩放 / 原画截图 / 设当前帧为封面</dt><dd><kbd>Ctrl + 滚轮</kbd> / <kbd>C</kbd> / <kbd>Shift + C</kbd></dd></div>
     <div><dt>书签 / 书签+记笔记 / 高光 / 跳转</dt><dd><kbd>B</kbd> / <kbd>N</kbd> / <kbd>Alt + B</kbd> / <kbd>Shift + B</kbd></dd></div>
     <div><dt>切换内嵌章节 / 章节书签清单 / 回片头</dt><dd><kbd>Alt + ←/→</kbd> / <kbd>Shift + M</kbd> / <kbd>Home</kbd></dd></div>
     <div><dt>A-B 片段循环 / 原画参数面板</dt><dd><kbd>Shift + L</kbd> / <kbd>I</kbd></dd></div>
     <div><dt>切换音轨 / 字幕轨</dt><dd><kbd>A</kbd> / <kbd>Shift + V</kbd></dd></div>
     <div><dt>鼠标侧键（可在设置切换）</dt><dd><kbd>侧键后退 / 前进</kbd></dd></div>
     <div><dt>逐帧步进 / 画面镜像</dt><dd><kbd>,</kbd> / <kbd>.</kbd> / <kbd>H</kbd></dd></div>
     <div><dt>画面比例切换 / 一键全还原</dt><dd><kbd>Shift + A</kbd> / <kbd>Ctrl + 0</kbd></dd></div>
     <div><dt>对比度 / 亮度 / 饱和度微调</dt><dd><kbd>1·2</kbd> / <kbd>3·4</kbd> / <kbd>5·6</kbd></dd></div>
     <div><dt>播放倍速 / 快捷循环 / 复位</dt><dd><kbd>[</kbd> / <kbd>]</kbd> / <kbd>Shift + S</kbd> / <kbd>Backspace</kbd></dd></div>
     <div><dt>字幕显隐 / 延迟 / 缩放 / 位置</dt><dd><kbd>V</kbd> / <kbd>Z·X</kbd> / <kbd>G·Shift+G</kbd> / <kbd>Shift + ↑↓</kbd></dd></div>
     <div><dt>窗口置顶 / 全屏 / 睡眠定时 / 关闭</dt><dd><kbd>T</kbd> / <kbd>F</kbd> / <kbd>Ctrl + T</kbd> / <kbd>Q</kbd></dd></div>
     <div><dt>画中画小窗尺寸 / 双击还原</dt><dd><kbd>Alt + 1·2·3</kbd> / <kbd>双击小窗</kbd></dd></div>
    </dl>
   </section>
  </div>
 </Modal>;
}

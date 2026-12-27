/** Allowlisted native input. No native file opening, watch-later writes,
 * arbitrary console, or screenshots outside the AVHub screenshot service. */
export type MouseSideAction='seek'|'playlist'|'chapter'|'bookmark'|'speed';
export type WheelAction='volume'|'seek';
export function independentInput(mouseSeconds:number,keySeconds=5,longKeySeconds=10,mouseSideAction:MouseSideAction='seek',wheelAction:WheelAction='volume'){
  if(!Number.isInteger(mouseSeconds)||mouseSeconds<1||mouseSeconds>120)throw new Error('鼠标跳播步长无效');
  const k=Number.isInteger(keySeconds)&&keySeconds>=1&&keySeconds<=60?keySeconds:5;
  const lk=Number.isInteger(longKeySeconds)&&longKeySeconds>=5&&longKeySeconds<=120?longKeySeconds:10;
  const sideMap:Record<MouseSideAction,[string,string]>={
    seek:[`script-message-to avhub_ui seek-relative -${mouseSeconds}`,`script-message-to avhub_ui seek-relative ${mouseSeconds}`],
    playlist:['script-message avhub previous','script-message avhub next'],
    chapter:['script-message avhub prev-chapter','script-message avhub next-chapter'],
    bookmark:['script-message avhub prev-bookmark','script-message avhub next-bookmark'],
    speed:['script-message avhub speed-down','script-message avhub speed-up'],
  };
  const [sideBack,sideForward]=sideMap[mouseSideAction]??sideMap.seek;
  const [ctrlBack,ctrlForward]=mouseSideAction==='seek'?sideMap.playlist:sideMap.seek;
  return `SPACE cycle pause
k cycle pause
LEFT script-message-to avhub_ui seek-relative -${k}
RIGHT script-message-to avhub_ui seek-relative ${k}
j script-message-to avhub_ui seek-relative -${lk}
l script-message-to avhub_ui seek-relative ${lk}
UP add volume 5
DOWN add volume -5
m cycle mute
f cycle fullscreen
ESC set fullscreen no
q script-message-to avhub_ui close
Q script-message-to avhub_ui close
c script-message avhub screenshot
C script-message avhub set-cover
b script-message avhub bookmark
n script-message avhub bookmark-note
B script-message avhub next-bookmark
Ctrl+b script-message avhub prev-bookmark
Alt+LEFT script-message avhub prev-chapter
Alt+RIGHT script-message avhub next-chapter
HOME script-message avhub seek-start
a script-message avhub cycle-audio
V script-message avhub cycle-sub
t script-message avhub toggle-ontop
L script-message avhub ab-loop
[ script-message avhub speed-down
] script-message avhub speed-up
BS script-message avhub speed-reset
s ignore
S ignore
Ctrl+s ignore
PGUP script-message avhub previous
PGDWN script-message avhub next
MBTN_BACK ${sideBack}
MBTN_FORWARD ${sideForward}
Ctrl+MBTN_BACK ${ctrlBack}
Ctrl+MBTN_FORWARD ${ctrlForward}
MBTN_LEFT_DBL script-message avhub dbl-click
MBTN_RIGHT cycle pause
WHEEL_UP ${wheelAction==='seek'?`script-message-to avhub_ui seek-relative ${k}`:'add volume 2'}
WHEEL_DOWN ${wheelAction==='seek'?`script-message-to avhub_ui seek-relative -${k}`:'add volume -2'}
r script-message-to avhub_ui rotate 90
R script-message-to avhub_ui rotate -90
Alt+1 script-message avhub pip-size-sm
Alt+2 script-message avhub pip-size-md
Alt+3 script-message avhub pip-size-lg
Ctrl+WHEEL_UP script-message-to avhub_ui zoom-step 1
Ctrl+WHEEL_DOWN script-message-to avhub_ui zoom-step -1
= script-message-to avhub_ui zoom-step 1
+ script-message-to avhub_ui zoom-step 1
- script-message-to avhub_ui zoom-step -1
0 script-message-to avhub_ui zoom-reset
o show-progress
v cycle sub-visibility
\n`;
}

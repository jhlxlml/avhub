/** Allowlisted native input. No native file opening, watch-later writes,
 * arbitrary console, or screenshots outside the AVHub screenshot service. */
export function independentInput(mouseSeconds:number,keySeconds=5,longKeySeconds=10){
  if(!Number.isInteger(mouseSeconds)||mouseSeconds<1||mouseSeconds>120)throw new Error('鼠标跳播步长无效');
  const k=Number.isInteger(keySeconds)&&keySeconds>=1&&keySeconds<=60?keySeconds:5;
  const lk=Number.isInteger(longKeySeconds)&&longKeySeconds>=5&&longKeySeconds<=120?longKeySeconds:10;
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
b script-message avhub bookmark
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
C ignore
PGUP script-message avhub previous
PGDWN script-message avhub next
MBTN_BACK script-message-to avhub_ui seek-relative -${mouseSeconds}
MBTN_FORWARD script-message-to avhub_ui seek-relative ${mouseSeconds}
MBTN_LEFT_DBL cycle fullscreen
MBTN_RIGHT cycle pause
WHEEL_UP add volume 2
WHEEL_DOWN add volume -2
r script-message-to avhub_ui rotate 90
R script-message-to avhub_ui rotate -90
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

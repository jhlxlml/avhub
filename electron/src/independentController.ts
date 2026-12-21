import {nativeColorsJson,type NativeColors} from './nativeTheme';
/** App-owned native ASS controls. Runs inside MPV, never in an Electron overlay.
 * Fixed commands only; media titles are data, not Lua/ASS or command strings.
 */
export const independentController=String.raw`
local mp = require 'mp'
local utils = require 'mp.utils'
local overlay = mp.create_osd_overlay('ass-events')
overlay.z = 1000
local W,H,scale = 960,540,1
local mx,my,inside = -1,-1,false
local seek_policy,seek_strategy,seek_observed,seek_smart='exact','exact',false,false
local relative_goal,relative_direction=nil,0
local keyframe_forward=false
local sparse_keyframes=false
local seek_policy_labels={exact='精确',fast='快速（关键帧）',smart='智能'}
local ui = {
    thumb_bucket=nil,thumb_at=0,thumb=nil,thumb_shown=false,
    preset_idx=1,
    presets={
        {name='原画标准',b=0,c=0,s=0},
        {name='明亮通透',b=8,c=6,s=8},
        {name='影院对比',b=-2,c=12,s=10},
        {name='柔和护眼',b=-6,c=-4,s=-8},
    },
}
local function hide_thumb_overlay()
    if ui.thumb_shown then
        pcall(mp.command_native,{'overlay-remove',1})
        ui.thumb_shown=false
    end
end
mp.register_script_message('seek-policy',function(value) if seek_policy_labels[value] then seek_policy=value;sparse_keyframes=false;relative_goal=nil end end)
mp.register_event('file-loaded',function() sparse_keyframes=false;relative_goal=nil;ui.thumb=nil;ui.thumb_bucket=nil;ui.clip_start=nil;hide_thumb_overlay() end)
mp.register_script_message('seek-smart-evidence',function(value) seek_smart=value=='yes' end)
local controller_ready=false
local visible,panel,drag,pressed,show_remaining = true,false,nil,nil,false
local startup = mp.get_time()+1
local toast,capturing=nil,false
local toast_timer=nil
local seek_target,seek_timer=nil,nil
local function trace_seek(kind,delta)
    if os.getenv('AVHUB_NATIVE_SEEK_TRACE')=='1' then
        mp.msg.info('avhub-seek '..utils.format_json({kind=kind,delta=delta,clock=mp.get_property_number('time-pos'),target=seek_target,seeking=mp.get_property_bool('seeking'),at=mp.get_time()}))
    end
end
local title = 'AVHub'
local bookmarks = {}
local boxes,parts = {},{}
local pending,last_state,cursor_locked = nil,'',false
local last_w,last_h,last_visible,last_toast=nil,nil,nil,false
local accent,white,muted = 'FFBC9B','F4F2F2','CAC3C3'
local backdrop,panel_bg,hover_bg,selected_bg,selected_text = '161414','242020','393432','393432','FFBC9B'
local theme_rgb = nil -- AVHUB_INITIAL_THEME
local theme_revision=0
local request,render
local function ass_color(value) return (value:sub(6,7)..value:sub(4,5)..value:sub(2,3)):upper() end
local function apply_theme(value)
    if type(value)~='table' then return end
    local expected={accent=true,surface=true,raised=true,hover=true,text=true,muted=true,selection=true,selectionText=true}
    local count=0
    for key,color in pairs(value) do
        if not expected[key] or type(color)~='string' or not color:match('^#%x%x%x%x%x%x$') then return end
        count=count+1
    end
    if count~=8 then return end
    theme_rgb=value;theme_revision=theme_revision+1
    accent=ass_color(value.accent);white=ass_color(value.text);muted=ass_color(value.muted)
    backdrop=ass_color(value.surface);panel_bg=ass_color(value.raised);hover_bg=ass_color(value.hover)
    selected_bg=ass_color(value.selection);selected_text=ass_color(value.selectionText)
    mp.set_property_native('user-data/avhub-ui/theme',{colors=value,revision=theme_revision})
    if request then request() end
end
apply_theme(theme_rgb or {accent='#bfd3b7',surface='#1b2226',raised='#252e33',hover='#313c42',text='#edf1ee',muted='#a7b1ad',selection='#252e33',selectionText='#bfd3b7'})
local function num(name,default) return mp.get_property_number(name,default or 0) end
local function flag(name) return mp.get_property_bool(name,false) end
local function clamp(v,a,b) return math.max(a,math.min(b,v)) end
local function safe(value,limit)
    local s=tostring(value or ''):gsub('[%c]',' '):gsub('\\','＼'):gsub('{','｛'):gsub('}','｝')
    local out,n={},0
    for ch in s:gmatch('[%z\1-\127\194-\244][\128-\191]*') do
        n=n+1;if n>(limit or 100) then out[#out+1]='…';break end
        out[#out+1]=ch
    end
    return table.concat(out)
end
local function time(v)
    v=math.max(0,math.floor(v or 0))
    if v>=3600 then return string.format('%d:%02d:%02d',math.floor(v/3600),math.floor(v/60)%60,v%60) end
    return string.format('%02d:%02d',math.floor(v/60),v%60)
end
local function shape(color,alpha,path)
    parts[#parts+1]=string.format('{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H%s&\\1a&H%02X&\\p1}%s{\\p0}',color,alpha or 0,path)
end
local function round(x,y,w,h,r,color,alpha)
    r=math.min(r,w/2,h/2);local k=r*.552285
    shape(color,alpha,string.format('m %f %f l %f %f b %f %f %f %f %f %f l %f %f b %f %f %f %f %f %f l %f %f b %f %f %f %f %f %f l %f %f b %f %f %f %f %f %f',
      x+r,y,x+w-r,y,x+w-r+k,y,x+w,y+r-k,x+w,y+r,x+w,y+h-r,x+w,y+h-r+k,x+w-r+k,y+h,x+w-r,y+h,x+r,y+h,x+r-k,y+h,x,y+h-r+k,x,y+h-r,x,y+r,x,y+r-k,x+r-k,y,x+r,y))
end
local function line(x1,y1,x2,y2,width,color)
    local d=math.sqrt((x2-x1)^2+(y2-y1)^2);if d==0 then return end
    local dx,dy=(y2-y1)/d*width/2,(x1-x2)/d*width/2
    shape(color or white,0,string.format('m %f %f l %f %f %f %f %f %f',x1+dx,y1+dy,x2+dx,y2+dy,x2-dx,y2-dy,x1-dx,y1-dy))
end
local function text(x,y,s,size,color,align)
    parts[#parts+1]=string.format('{\\an%d\\pos(%f,%f)\\fnSegoe UI\\fs%f\\b0\\bord0.7\\3c&H141416&\\shad0\\1c&H%s&}%s',align or 7,x,y,(size or 13)*(W<330 and 1.25 or 1.5),color or white,safe(s,180))
end
local function mono_text(x,y,s,size,color,align)
    parts[#parts+1]=string.format('{\\an%d\\pos(%f,%f)\\fnConsolas\\fs%f\\b0\\bord0.7\\3c&H141416&\\shad0\\1c&H%s&}%s',align or 7,x,y,(size or 12)*(W<330 and 1.25 or 1.5),color or white,safe(s,64))
end
local function fit(value,width,size)
    local out,used={},0
    for ch in safe(value,180):gmatch('[%z\1-\127\194-\244][\128-\191]*') do
        local step=(#ch>1 and .95 or .53)*size*1.5
        if used+step>width-16 then out[#out+1]='…';used=used+16;break end
        out[#out+1]=ch;used=used+step
    end
    return table.concat(out),used
end
local function polygon(points,color)
    local p={};for i,v in ipairs(points) do p[#p+1]=string.format('%s %f %f',i==1 and 'm' or 'l',v[1],v[2]) end
    shape(color or white,0,table.concat(p,' '))
end
local function icon(kind,x,y,size,color)
    local s=size/24;color=color or white
    local function L(a,b,c,d) line(x+a*s,y+b*s,x+c*s,y+d*s,1.65*s,color) end
    local function P(p) local q={};for _,v in ipairs(p) do q[#q+1]={x+v[1]*s,y+v[2]*s} end;polygon(q,color) end
    if kind=='play' then P({{8,5},{19,12},{8,19}})
    elseif kind=='pause' then round(x+7*s,y+5*s,3*s,14*s,s,color,0);round(x+14*s,y+5*s,3*s,14*s,s,color,0)
    elseif kind=='close' then L(6,6,18,18);L(18,6,6,18)
    elseif kind=='min' then L(5,12,19,12)
    elseif kind=='max' or kind=='restore' then
        if kind=='restore' then L(8,5,19,5);L(19,5,19,16) end
        local a=kind=='restore' and 4 or 5;local b=kind=='restore' and 16 or 19
        L(a,8,b,8);L(b,8,b,19);L(b,19,a,19);L(a,19,a,8)
    elseif kind=='pin' then L(9,4,17,7);L(11,5,8,12);L(16,7,13,14);L(6,12,14,15);L(6,12,7,15);L(7,15,13,17);L(13,17,14,15);L(10,16,7,22)
    elseif kind=='fullscreen' then L(4,9,4,4);L(4,4,9,4);L(15,4,20,4);L(20,4,20,9);L(20,15,20,20);L(20,20,15,20);L(9,20,4,20);L(4,20,4,15)
    elseif kind=='exit-fullscreen' then L(9,4,9,9);L(9,9,4,9);L(15,4,15,9);L(15,9,20,9);L(20,15,15,15);L(15,15,15,20);L(9,20,9,15);L(9,15,4,15)
    elseif kind=='previous' or kind=='next' then
        if kind=='previous' then L(5,5,5,19);P({{18,5},{7,12},{18,19}}) else L(19,5,19,19);P({{6,5},{17,12},{6,19}}) end
    elseif kind=='camera' then
        L(3,7,8,7);L(8,7,10,4);L(10,4,15,4);L(15,4,17,7);L(17,7,21,7);L(21,7,21,20);L(21,20,3,20);L(3,20,3,7)
        for i=0,15 do local a,b=i*math.pi/8,(i+1)*math.pi/8;L(12+4*math.cos(a),13+4*math.sin(a),12+4*math.cos(b),13+4*math.sin(b)) end
    elseif kind=='volume' or kind=='muted' then
        L(4,9,8,9);L(8,9,13,5);L(13,5,13,19);L(13,19,8,15);L(8,15,4,15);L(4,15,4,9)
        if kind=='muted' then L(17,9,22,15);L(22,9,17,15) else L(17,8,19,10);L(19,10,19,14);L(19,14,17,16);L(20,5,23,9);L(23,9,23,15);L(23,15,20,19) end
    elseif kind=='settings' then
        for _,v in ipairs({{6,3,6,8},{6,12,6,21},{12,3,12,13},{12,17,12,21},{18,3,18,6},{18,10,18,21},{3,10,9,10},{9,15,15,15},{15,8,21,8}}) do L(v[1],v[2],v[3],v[4]) end
    elseif kind=='back' or kind=='forward' then
        local mirror=kind=='forward';local function X(a) return mirror and 24-a or a end
        for i=0,13 do local a,b=(-135+i*21)*math.pi/180,(-135+(i+1)*21)*math.pi/180;L(X(12+8*math.cos(a)),12+8*math.sin(a),X(12+8*math.cos(b)),12+8*math.sin(b)) end
        L(X(3),4,X(3),9);L(X(3),9,X(8),9)
        text(x+12*s,y+12*s,'5',10*s,color,5)
    elseif kind=='rotate' then
        for i=0,12 do local a,b=(25+i*23)*math.pi/180,(25+(i+1)*23)*math.pi/180;L(12+7.5*math.cos(a),12+7.5*math.sin(a),12+7.5*math.cos(b),12+7.5*math.sin(b)) end
        L(18.1,3.2,18.1,7.6);L(18.1,7.6,13.7,7.6)
    elseif kind=='zoom' then
        for i=0,15 do local a,b=i*math.pi/8,(i+1)*math.pi/8;L(10.5+6*math.cos(a),10.5+6*math.sin(a),10.5+6*math.cos(b),10.5+6*math.sin(b)) end
        L(15,15,20,20);L(10.5,7.8,10.5,13.2);L(7.8,10.5,13.2,10.5)
    elseif kind=='zoom-reset' then
        L(4,8,4,4);L(4,4,8,4);L(16,4,20,4);L(20,4,20,8);L(20,16,20,20);L(20,20,16,20);L(8,20,4,20);L(4,20,4,16)
        round(x+10*s,y+10*s,4*s,4*s,2*s,color,0)
    end
end
local function contains(b) return inside and mx>=b.x and mx<=b.x+b.w and my>=b.y and my<=b.y+b.h end
local function hit()
    for i=#boxes,1,-1 do if contains(boxes[i]) then return boxes[i] end end
end
local function box(id,x,y,w,h,label)
    local b={id=id,x=x,y=y,w=w,h=h,label=label};boxes[#boxes+1]=b;return b
end
local function button(id,x,y,size,label,kind,active)
    local b=box(id,x,y,size,size,label)
    if not visible then return end
    local hover=contains(b)
    round(x,y,size,size,math.min(size/2,12),id=='close' and hover and '5E5EBD' or active and selected_bg or hover and hover_bg or backdrop,(hover or active) and 24 or 72)
    icon(kind or id,x+(size-21)/2,y+(size-21)/2,21,active and selected_text or hover and id~='close' and accent or white)
end
local function tracks(kind)
    local list={};for _,t in ipairs(mp.get_property_native('track-list',{})) do if t.type==kind then list[#list+1]=t end end;return list
end
local function track_label(kind)
    local id=mp.get_property_native(kind=='audio' and 'aid' or 'sid')
    for i,t in ipairs(tracks(kind)) do if t.id==id then return safe(t.title or t.lang or ((kind=='audio' and '音轨 ' or '字幕 ')..i),18) end end
    return kind=='sub' and '关闭' or '无音轨'
end
local function layout()
    local w,h=mp.get_osd_size();if not w or not h or w<=0 or h<=0 then return false end
    scale=clamp(h/720,.85,1.6);W,H=w/scale,h/scale
    local pos=mp.get_property_native('mouse-pos',{})
    mx,my=(pos.x or -100)/scale,(pos.y or -100)/scale;inside=pos.hover==true
    return true
end
local function menu_row(id,y,label,value)
    local w=math.min(274,W-36);local x=W-w-18;box(id,x+6,y,w-12,34,label)
    if contains(boxes[#boxes]) then round(x+6,y,w-12,34,8,hover_bg,30) end
    text(x+18,y+17,label,13,white,4);text(x+w-18,y+17,fit(value,w-110,12),12,accent,6)
end
render=function()
    if pending then pending:kill();pending=nil end
    if not layout() then
        -- Initial OSD dimensions may arrive after all startup notifications.
        -- Retry actual layout/rendering; never announce readiness without it.
        if not controller_ready then pending=mp.add_timeout(.1,render) end
        return
    end
    local hot=inside and (my<58 or my>H-126)
    visible=hot or panel or drag~=nil or mp.get_time()<startup
    local lock=inside and (hot or panel or drag~=nil)
    if lock~=cursor_locked then mp.set_property('cursor-autohide',lock and 'no' or '400');cursor_locked=lock end
    if not visible and not toast and not last_toast and last_visible==false and last_w==W and last_h==H then return end
    parts={};boxes={}
    local size=W<340 and 26 or W<395 and 27 or W<450 and 28 or W<520 and 33 or 38
    local gap=W<395 and 3 or W<450 and 4 or W<520 and 5 or 7
    local margin=W<395 and 14 or 18
    local rot=math.floor((num('video-rotate')%360+360)%360)
    local zoom=num('video-zoom',0)
    local zoomPct=math.floor((2^zoom)*100+.5)
    local topSize=32;local topX=W-margin-4*(topSize+5)+5
    box('title',0,0,math.max(0,topX-8),54,'拖动窗口；双击最大化')
    if visible then
        local pillsW=(rot~=0 and 54 or 0)+(zoom>1e-4 and 62 or 0)
        local titleWidth=math.max(0,topX-30-pillsW)
        local pillX=14
        if titleWidth>80 then
            local label,used=fit('AVHub · '..title,titleWidth-45,13)
            local tw=math.min(titleWidth,used+48)
            round(14,12,tw,32,10,backdrop,72)
            icon('play',21,19,17,accent)
            text(45,28,label,13,white,4)
            pillX=14+tw+8
        end
        if rot~=0 and pillX+46<=topX-8 then
            local b=box('status-rotate',pillX,15,46,26,'点击还原画面方向 · 0°')
            round(pillX,15,46,26,9,contains(b) and hover_bg or selected_bg,24)
            text(pillX+23,28,string.format('%d°',rot),11,selected_text,5)
            pillX=pillX+52
        end
        if zoom>1e-4 and pillX+54<=topX-8 then
            local b=box('status-zoom',pillX,15,54,26,'点击还原缩放 · 100%')
            round(pillX,15,54,26,9,contains(b) and hover_bg or selected_bg,24)
            text(pillX+27,28,string.format('%d%%',zoomPct),11,selected_text,5)
        end
    end
    button('pin',topX,12,topSize,flag('ontop') and '取消置顶' or '窗口置顶','pin',flag('ontop'))
    button('min',topX+37,12,topSize,'最小化','min')
    button('max',topX+74,12,topSize,flag('window-maximized') and '还原窗口' or '最大化',flag('window-maximized') and 'restore' or 'max')
    button('close',topX+111,12,topSize,'关闭播放','close')
    local y=H-60
    local right=W-margin-size
    button('fullscreen',right,y,size,flag('fullscreen') and '退出全屏 · F' or '视频全屏 · F',flag('fullscreen') and 'exit-fullscreen' or 'fullscreen');right=right-size-gap
    button('settings',right,y,size,'播放设置','settings',panel);right=right-size-gap
    if W>340 then button('next',right,y,size,'下一条 · PageDown','next');right=right-size-gap;button('previous',right,y,size,'上一条 · PageUp','previous');right=right-size-gap end
    local rightLeftEdge=right+size+gap
    local x=margin
    button('play',x,y,size,flag('pause') and '播放 · 空格' or '暂停 · 空格',flag('pause') and 'play' or 'pause');x=x+size+gap
    button('back',x,y,size,'后退 5 秒','back');x=x+size+gap
    button('forward',x,y,size,'前进 5 秒','forward');x=x+size+gap
    button('mute',x,y,size,'静音 · M',flag('mute') and 'muted' or 'volume');x=x+size+gap
    if W>800 then
        box('volume',x,y,90,size,'音量')
        if visible then round(x,y+size/2-2,90,4,2,'F4F2F2',130);round(x+60,y+size/2-4,1,8,0,'F4F2F2',150);round(x,y+size/2-2,clamp(num('volume')/150,0,1)*90,4,2,accent,0);round(x+clamp(num('volume')/150,0,1)*90-4,y+size/2-4,8,8,4,white,0) end
        x=x+105
    end
    button('screenshot',x,y,size,capturing and '正在保存截图…' or '保存截图 · C','camera',capturing)
    if x+size+gap+size+6<=rightLeftEdge then
        x=x+size+gap
        button('rotate-bar',x,y,size,rot==0 and '旋转画面 · R' or string.format('旋转画面 %d° · R',rot),'rotate',rot~=0)
    end
    if x+size+gap+size+6<=rightLeftEdge then
        x=x+size+gap
        button('zoom-bar',x,y,size,zoom<=1e-4 and '缩放画面 · Ctrl+滚轮 / +' or string.format('画面缩放 %d%% · 点击切换',zoomPct),'zoom',zoom>1e-4)
    end
    if zoom>1e-4 and x+size+gap+size+6<=rightLeftEdge then
        x=x+size+gap
        button('zoom-reset-bar',x,y,size,'还原缩放 · 0','zoom-reset',true)
    end
    local duration,position=num('duration'),drag and drag.id=='timeline' and drag.target or num('time-pos')
    local sy=H-86;box('timeline',margin,sy-11,W-2*margin,22,'播放进度')
    if visible then
        local target=hit()
        local activeSeek=(target and target.id=='timeline') or (drag and drag.id=='timeline')
        local trackH=activeSeek and 6 or 4
        local thumbD=activeSeek and 14 or 10
        round(margin,sy-trackH/2-1,W-2*margin,trackH+2,(trackH+2)/2,backdrop,45)
        round(margin,sy-trackH/2,W-2*margin,trackH,trackH/2,'F4F2F2',130)
        local ratio=duration>0 and clamp(position/duration,0,1) or 0
        if ratio>0 then round(margin,sy-trackH/2,(W-2*margin)*ratio,trackH,trackH/2,accent,0) end
        local trackW=W-2*margin
        if duration>0 and trackW>40 then
            local chapters=mp.get_property_native('chapter-list',{})
            if type(chapters)=='table' then
                for _,ch in ipairs(chapters) do
                    local ct=type(ch)=='table' and tonumber(ch.time) or nil
                    if ct and ct>0 and ct<duration then
                        local cx=margin+trackW*clamp(ct/duration,0,1)
                        round(cx-1,sy-trackH/2-1,2,trackH+2,1,white,110)
                    end
                end
            end
            for _,bm in ipairs(bookmarks) do
                if bm.pos>=0 and bm.pos<=duration then
                    local bx=margin+trackW*clamp(bm.pos/duration,0,1)
                    round(bx-2.5,sy-5,5,10,2.5,'6EE7B7',0)
                end
            end
            local abA,abB=tonumber(mp.get_property('ab-loop-a')),tonumber(mp.get_property('ab-loop-b'))
            if abA and abA>=0 and abA<=duration then
                local ax=margin+trackW*clamp(abA/duration,0,1)
                if abB and abB>abA and abB<=duration then
                    local bx=margin+trackW*clamp(abB/duration,0,1)
                    round(ax,sy-trackH/2-1,math.max(3,bx-ax),trackH+2,2,'FBBF24',35)
                    round(bx-1.5,sy-7,3,14,1.5,'FBBF24',0)
                end
                round(ax-1.5,sy-7,3,14,1.5,'FBBF24',0)
            end
        end
        if activeSeek then round(margin+(W-2*margin)*ratio-thumbD/2-3,sy-thumbD/2-3,thumbD+6,thumbD+6,(thumbD+6)/2,accent,160) end
        round(margin+(W-2*margin)*ratio-thumbD/2,sy-thumbD/2,thumbD,thumbD,thumbD/2,white,0)
        local fs=W<330 and 1.25 or 1.5
        local charW=12*fs*0.56
        local posStr=time(position)
        local posW=math.max(60,math.floor(#posStr*charW+22))
        local rem=duration>0 and math.max(0,duration-position) or 0
        local durStr=(show_remaining and duration>0) and ('-'..time(rem)) or time(duration)
        local durW=math.max(60,math.floor(#durStr*charW+22))
        round(margin,sy-38,posW,24,10,backdrop,48);mono_text(margin+posW/2,sy-26,posStr,12,white,5)
        local tbox=box('time-mode',W-margin-durW,sy-38,durW,24,show_remaining and '剩余时间 · 点击切换总时长' or '总时长 · 点击切换剩余时间')
        local thover=contains(tbox)
        round(tbox.x,tbox.y,tbox.w,tbox.h,10,thover and hover_bg or backdrop,thover and 22 or 48)
        mono_text(tbox.x+tbox.w/2,sy-26,durStr,12,thover and accent or white,5)
        if target and target.id=='timeline' and duration>0 and not panel then
            local hoverPos=duration*clamp((mx-margin)/(W-margin*2),0,1)
            local step=math.max(1,math.floor(duration/240))
            local bucket=math.floor(hoverPos/step)*step
            local now_t=mp.get_time()
            if ui.thumb_bucket~=bucket and now_t-ui.thumb_at>=0.12 then
                ui.thumb_bucket=bucket;ui.thumb_at=now_t
                mp.commandv('script-message','avhub','hover-thumb',tostring(bucket))
            end
            if ui.thumb and math.abs(ui.thumb.bucket-bucket)<=step*4 and H>ui.thumb.h+150 then
                local tw,th=ui.thumb.w,ui.thumb.h
                local ox=math.floor(clamp(mx-tw/2,margin,W-margin-tw))
                local oy=math.floor(sy-72-th)
                round(ox-4,oy-4,tw+8,th+8,12,backdrop,20)
                local ok=pcall(mp.command_native,{'overlay-add',1,ox,oy,ui.thumb.path,0,'bgra',tw,th,tw*4})
                if ok then ui.thumb_shown=true end
            else
                hide_thumb_overlay()
            end
            local tipStr=time(hoverPos)
            local nearTol=math.max(2,duration*0.014)
            local nearNote=nil
            for _,bm in ipairs(bookmarks) do
                if math.abs(bm.pos-hoverPos)<=nearTol then
                    nearNote='★ '..(bm.label~='' and bm.label or '书签')
                    break
                end
            end
            if not nearNote then
                local chapters=mp.get_property_native('chapter-list',{})
                if type(chapters)=='table' and #chapters>0 then
                    local chTitle=nil
                    for _,ch in ipairs(chapters) do
                        local ct=type(ch)=='table' and tonumber(ch.time) or nil
                        if ct and ct<=hoverPos then chTitle=type(ch.title)=='string' and ch.title or nil end
                    end
                    if chTitle and chTitle~='' then nearNote=safe(chTitle,36) end
                end
            end
            if nearNote then
                local fullTip=tipStr..' · '..nearNote
                local labelFit,usedW=fit(fullTip,math.min(340,W-margin*2-20),12)
                local tipW=math.max(84,usedW+24)
                local tx=clamp(mx,margin+tipW/2,W-margin-tipW/2)
                round(tx-tipW/2,sy-68,tipW,25,8,backdrop,22)
                text(tx,sy-55.5,labelFit,12,white,5)
            else
                local tipW=math.max(64,math.floor(#tipStr*charW+22))
                local tx=clamp(mx,margin+tipW/2,W-margin-tipW/2)
                round(tx-tipW/2,sy-68,tipW,25,8,backdrop,25)
                mono_text(tx,sy-55.5,tipStr,12,white,5)
            end
        else
            hide_thumb_overlay()
        end
    else
        hide_thumb_overlay()
    end
    if panel and visible then
        local pw=math.min(274,W-36);local ph=504;local px,py=W-pw-18,math.max(8,H-ph-114)
        box('panel',px,py,pw,ph,'播放设置')
        round(px,py,pw,ph,14,panel_bg,8)
        menu_row('speed',py+10,'倍速',string.format('%g×',num('speed',1)))
        menu_row('audio',py+44,'音轨',track_label('audio'))
        menu_row('subtitle',py+78,'字幕',track_label('sub'))
        text(px+18,py+129,pw<250 and '延迟' or '字幕延迟',13,white,4)
        box('delay-down',px+pw-146,py+112,26,34,'字幕延迟 − 0.25 秒')
        box('delay-up',px+pw-40,py+112,26,34,'字幕延迟 + 0.25 秒')
        round(px+pw-146,py+116,26,26,7,hover_bg,20);round(px+pw-40,py+116,26,26,7,hover_bg,20)
        text(px+pw-133,py+129,'−',13,white,5);text(px+pw-27,py+129,'+',13,white,5)
        text(px+pw-78,py+129,string.format('%+.2fs',num('sub-delay')),11,accent,5)
        text(px+18,py+163,pw<250 and '字号' or '字幕字号',13,white,4)
        box('sub-scale-down',px+pw-146,py+146,26,34,'缩小字幕 · Shift+G')
        box('sub-scale-reset',px+pw-118,py+146,76,34,'复位字幕字号')
        box('sub-scale-up',px+pw-40,py+146,26,34,'放大字幕 · G')
        round(px+pw-146,py+150,26,26,7,hover_bg,20);round(px+pw-40,py+150,26,26,7,hover_bg,20)
        text(px+pw-133,py+163,'−',13,white,5);text(px+pw-27,py+163,'+',13,white,5)
        text(px+pw-80,py+163,string.format('%.1f×',num('sub-scale',1)),11,accent,5)
        text(px+18,py+197,pw<250 and '位置' or '字幕位置',13,white,4)
        box('sub-pos-up',px+pw-146,py+180,26,34,'字幕上移 · Shift+↑')
        box('sub-pos-reset',px+pw-118,py+180,76,34,'复位字幕位置')
        box('sub-pos-down',px+pw-40,py+180,26,34,'字幕下移 · Shift+↓')
        round(px+pw-146,py+184,26,26,7,hover_bg,20);round(px+pw-40,py+184,26,26,7,hover_bg,20)
        text(px+pw-133,py+197,'↑',12,white,5);text(px+pw-27,py+197,'↓',12,white,5)
        text(px+pw-80,py+197,string.format('%d%%',math.floor(num('sub-pos',100)+.5)),11,accent,5)
        menu_row('rotate',py+214,'旋转画面',string.format('%d°',rot))
        text(px+18,py+265,pw<250 and '缩放' or '画面缩放',13,white,4)
        box('zoom-out',px+pw-146,py+248,26,34,'缩小画面 · -')
        box('zoom-reset',px+pw-118,py+248,76,34,'还原缩放 · 0')
        box('zoom-in',px+pw-40,py+248,26,34,'放大画面 · +')
        round(px+pw-146,py+252,26,26,7,hover_bg,20);round(px+pw-40,py+252,26,26,7,hover_bg,20)
        text(px+pw-133,py+265,'−',13,white,5);text(px+pw-27,py+265,'+',13,white,5)
        text(px+pw-80,py+265,string.format('%d%%',zoomPct),11,accent,5)
        menu_row('seek-policy',py+282,'跳播模式',seek_policy_labels[seek_policy])
        local curBright=math.floor(num('brightness',0)+.5)
        text(px+18,py+333,'亮度',13,white,4)
        box('bright-down',px+pw-146,py+316,26,34,'降低亮度')
        box('bright-reset',px+pw-118,py+316,76,34,'点击还原画面微调')
        box('bright-up',px+pw-40,py+316,26,34,'提高亮度')
        round(px+pw-146,py+320,26,26,7,hover_bg,20);round(px+pw-40,py+320,26,26,7,hover_bg,20)
        text(px+pw-133,py+333,'−',13,white,5);text(px+pw-27,py+333,'+',13,white,5)
        text(px+pw-80,py+333,curBright==0 and '标准' or string.format('%+d',curBright),11,accent,5)
        menu_row('picture-preset',py+350,'画面预设',ui.presets[ui.preset_idx].name)
        text(px+18,py+401,pw<250 and '跳过' or '剧集跳过',13,white,4)
        box('set-intro',px+pw-146,py+384,62,34,'将当前时间设为跳过片头')
        box('set-outro',px+pw-76,py+384,62,34,'将当前位置设为跳过片尾')
        round(px+pw-146,py+388,62,26,7,hover_bg,20);round(px+pw-76,py+388,62,26,7,hover_bg,20)
        text(px+pw-115,py+401,'设片头',11.5,accent,5);text(px+pw-45,py+401,'设片尾',11.5,accent,5)
        text(px+18,py+435,pw<250 and '收藏' or '快捷收藏',13,white,4)
        box('set-cover',px+pw-146,py+418,62,34,'将当前帧设为作品封面 · Shift+C')
        box('bookmark-note',px+pw-76,py+418,62,34,'打书签并记入观影笔记 · N')
        round(px+pw-146,py+422,62,26,7,hover_bg,20);round(px+pw-76,py+422,62,26,7,hover_bg,20)
        text(px+pw-115,py+435,'设封面',11.5,accent,5);text(px+pw-45,py+435,'记笔记',11.5,accent,5)
        round(px+16,py+460,pw-32,1,0,muted,205)
        local vp=mp.get_property_native('video-params',{})
        local vcodec=mp.get_property('video-format','')
        local infoParts={}
        if vp and vp.w and vp.h and vp.w>0 and vp.h>0 then infoParts[#infoParts+1]=string.format('%d×%d',vp.w,vp.h) end
        if vcodec and vcodec~='' then infoParts[#infoParts+1]=string.upper(vcodec) end
        local infoStr=#infoParts>0 and table.concat(infoParts,' · ') or '无损直出'
        text(px+18,py+481,'原画播放',11.5,muted,4)
        mono_text(px+pw-18,py+481,fit(infoStr,pw-100,11),11,muted,6)
    end
    local hover=hit()
    if visible and hover and hover.label and hover.id~='timeline' and hover.id~='title' and hover.id~='panel' and not panel and not drag then
        local label=hover.label;local tw=math.min(W-28,math.max(70,#label*5.5))
        local tx=clamp(hover.x+hover.w/2,tw/2+12,W-tw/2-12);local ty=hover.y<60 and 55 or (hover.y<y-10 and hover.y-30 or y-31)
        round(tx-tw/2,ty,tw,24,8,backdrop,16);text(tx,ty+12,label,11,white,5)
    end
    if toast then
        local label,used=fit(toast.text,W-72,13);local tw=math.min(W-36,used+36)
        round((W-tw)/2,66,tw,36,14,backdrop,20)
        text(W/2,84,label,13,toast.error and 'A5A5F4' or accent,5)
    end
    if ui.info_open and W>=360 and H>=220 then
        local vp=mp.get_property_native('video-params',{}) or {}
        local ap=mp.get_property_native('audio-params',{}) or {}
        local iw,ih=tonumber(vp.w) or 0,tonumber(vp.h) or 0
        local fps=num('container-fps',0)
        local vcodec=mp.get_property('video-codec','') or ''
        local hw=mp.get_property('hwdec-current','no') or 'no'
        local acodec=mp.get_property('audio-codec-name','') or ''
        local ch=tonumber(ap['channel-count']) or 0
        local prim=tostring(vp.primaries or '')
        local gam=tostring(vp.gamma or '')
        local hdr=(gam=='pq' or gam=='hlg') and ('HDR · '..string.upper(gam)) or (prim~='' and string.upper(prim) or 'SDR')
        local bx,by,bw,bh=18,52,math.min(396,W-36),118
        round(bx,by,bw,bh,14,backdrop,26)
        text(bx+14,by+18,'原画实时技术参数（按 I 关闭）',12,accent,4)
        mono_text(bx+14,by+42,string.format('画面: %dx%d%s · %s',iw,ih,fps>0 and string.format(' @ %.2ffps',fps) or '',hdr),11,white,4)
        mono_text(bx+14,by+64,string.format('视频: %s · 解码 %s',safe(vcodec,26),hw=='no' and '软件解码' or hw),11,white,4)
        mono_text(bx+14,by+86,string.format('音频: %s%s · 倍速 %g× · 音量 %d%%',acodec~='' and string.upper(acodec) or '无',ch>0 and string.format(' %dch',ch) or '',num('speed',1),math.floor(num('volume',100)+0.5)),11,white,4)
    end
    if ui.marks_open and W>=360 and H>=220 then
        local merged={}
        for _,bm in ipairs(bookmarks) do
            merged[#merged+1]={pos=bm.pos,kind='bm',label=(bm.label~='' and bm.label or '精彩书签')}
        end
        local chs=mp.get_property_native('chapter-list',{})
        if type(chs)=='table' then
            for idx,ch in ipairs(chs) do
                local ct=type(ch)=='table' and tonumber(ch.time) or nil
                if ct and ct>=0 then
                    local ttl=type(ch.title)=='string' and ch.title~='' and ch.title or ('章节 '..idx)
                    merged[#merged+1]={pos=ct,kind='ch',label=safe(ttl,40)}
                end
            end
        end
        table.sort(merged,function(a,b) return a.pos<b.pos end)
        ui.marks_items=merged
        local perPage=math.max(4,math.min(10,math.floor((H-220)/30)))
        local totalPages=math.max(1,math.ceil(#merged/perPage))
        ui.marks_page=clamp(ui.marks_page or 1,1,totalPages)
        local startIdx=(ui.marks_page-1)*perPage+1
        local endIdx=math.min(#merged,startIdx+perPage-1)
        local rowCount=math.max(1,endIdx-startIdx+1)
        local mw=math.min(340,W-36)
        local mh=44+rowCount*30+(totalPages>1 and 34 or 10)
        local mx0,my0=18,ui.info_open and 180 or 52
        if my0+mh>H-110 then my0=math.max(52,H-110-mh) end
        box('marks-panel',mx0,my0,mw,mh,'章节与书签')
        round(mx0,my0,mw,mh,14,panel_bg,12)
        text(mx0+14,my0+22,string.format('章节与书签（%d）· Shift+M',#merged),12,accent,4)
        box('marks-close',mx0+mw-34,my0+8,26,26,'关闭列表')
        text(mx0+mw-21,my0+21,'×',14,muted,5)
        if #merged==0 then
            text(mx0+14,my0+56,'暂无章节或书签（按 B 键保存当前时间点）',11.5,muted,4)
        else
            local curT=num('time-pos',0)
            local activeIdx=0
            for idx,item in ipairs(merged) do if item.pos<=curT+0.5 then activeIdx=idx end end
            for i=startIdx,endIdx do
                local item=merged[i]
                local ry=my0+40+(i-startIdx)*30
                local isAct=i==activeIdx
                box('mark:'..i,mx0+8,ry,mw-16,28,'点击跳转 · '..time(item.pos))
                if isAct then round(mx0+8,ry,mw-16,26,8,hover_bg,18) end
                local prefix=item.kind=='bm' and '★ ' or '· '
                mono_text(mx0+16,ry+13,time(item.pos),11,isAct and accent or muted,4)
                text(mx0+78,ry+13,fit(prefix..item.label,mw-92,12),12,isAct and white or (item.kind=='bm' and accent or white),4)
            end
            if totalPages>1 then
                local py=my0+42+rowCount*30
                box('marks-prev',mx0+12,py,56,24,'上一页')
                round(mx0+12,py,56,24,7,hover_bg,22)
                text(mx0+40,py+12,'上一页',11,ui.marks_page>1 and white or muted,5)
                text(mx0+mw/2,py+12,string.format('%d / %d',ui.marks_page,totalPages),11,muted,5)
                box('marks-next',mx0+mw-68,py,56,24,'下一页')
                round(mx0+mw-68,py,56,24,7,hover_bg,22)
                text(mx0+mw-40,py+12,'下一页',11,ui.marks_page<totalPages and white or muted,5)
            end
        end
    end
    local data=table.concat(parts,'\n')
    if overlay.data~=data or last_w~=W or last_h~=H then overlay.res_x=W;overlay.res_y=H;overlay.data=data;overlay:update() end
    last_w,last_h,last_visible,last_toast=W,H,not not visible,toast~=nil
    local state={version=1,visible=not not visible,panel=panel,width=W,height=H,scale=scale,dragging=drag and drag.id or '',capturing=capturing,toast=toast~=nil,buttons=boxes}
    local signature=utils.format_json(state)
    if signature~=last_state then mp.set_property_native('user-data/avhub-ui/layout',state);last_state=signature end
    mp.set_property_native('user-data/avhub-ui/version',1)
    controller_ready=true
end
request=function() if not pending then pending=mp.add_timeout(1/30,render) end end
local function show_toast(message,is_error,duration)
    toast={text=message,error=is_error==true}
    if toast_timer then toast_timer:kill() end
    if duration and duration>0 then toast_timer=mp.add_timeout(duration,function() toast=nil;request() end) end
    request()
end
mp.register_script_message('show-settings',function() panel=true;request() end)
local function cycle_track(kind)
    local list=tracks(kind);local prop=kind=='audio' and 'aid' or 'sid';local id=mp.get_property_native(prop);local next_id=kind=='sub' and 'no' or nil
    for i,t in ipairs(list) do if t.id==id then next_id=list[i+1] and list[i+1].id or (kind=='sub' and 'no' or list[1].id);break end end
    if next_id==nil or kind=='sub' and (id==false or id=='no' or id==nil) then next_id=list[1] and list[1].id or 'no' end
    if next_id then mp.set_property_native(prop,next_id) end
end
local function seek_to(target,direction)
    local input_started=mp.get_time()
    local stable=seek_target==nil and not flag('seeking')
    local duration=num('duration')
    if duration<=0 or not target or target~=target then return end
    target=clamp(target,0,math.max(0,duration-.01))
    seek_target=target
    trace_seek('dispatch')
    relative_goal=direction and target or nil;relative_direction=direction or 0
    if seek_timer then seek_timer:kill() end
    seek_timer=mp.add_timeout(15,function() seek_target=nil;seek_timer=nil end)
    local quick=(not sparse_keyframes) and (seek_policy=='fast' or seek_policy=='smart' and seek_smart and not flag('pause') and math.abs(target-num('time-pos'))>=10)
    seek_strategy=quick and 'keyframe' or 'exact'
    seek_observed=false
    mp.commandv('script-message','avhub','seek-intent',string.format('%.9f',target),seek_strategy,string.format('%.3f',(mp.get_time()-input_started)*1000))
    keyframe_forward=seek_strategy=='keyframe' and stable and target>num('time-pos')
    if seek_strategy=='keyframe' then
        if stable then mp.commandv('seek',tostring(target-num('time-pos')),'relative+keyframes')
        else mp.commandv('seek',tostring(target),'absolute+keyframes') end
    else mp.set_property_number('time-pos',target) end
end
local function seek_relative(delta)
    trace_seek('relative',delta)
    local position=num('time-pos');local direction=delta>0 and 1 or -1
    local goal=position
    if seek_policy=='fast' and relative_goal and relative_direction==direction and (delta>0 and position<relative_goal or delta<0 and position>relative_goal) then goal=relative_goal end
    seek_to((seek_target or goal)+delta,direction)
end
mp.register_script_message('seek-relative',function(value)
    local delta=tonumber(value)
    if delta and math.abs(delta)<=120 then seek_relative(delta) end
end)
mp.register_event('seek',function() seek_observed=true end)
mp.register_event('playback-restart',function()
    trace_seek('restart')
    if seek_target and keyframe_forward and flag('eof-reached') then
        keyframe_forward=false;seek_observed=false;seek_strategy='exact'
        mp.commandv('script-message','avhub','seek-exact-fallback',string.format('%.9f',seek_target))
        mp.commandv('seek',tostring(seek_target),'absolute+exact');return
    end
    if seek_target and seek_strategy=='keyframe' and seek_observed and not flag('seeking') and math.abs(num('time-pos')-seek_target)>25 then
        local first_detect=not sparse_keyframes
        sparse_keyframes=true;keyframe_forward=false;seek_observed=false;seek_strategy='exact'
        mp.commandv('script-message','avhub','seek-exact-fallback',string.format('%.9f',seek_target))
        mp.commandv('seek',tostring(seek_target),'absolute+exact')
        if first_detect then show_toast('关键帧间隔过大，已为本片自动切换精确跳播',false,2.6) end
        return
    end
    if seek_target and (seek_strategy=='keyframe' and seek_observed and not flag('seeking') or seek_strategy=='exact' and math.abs(num('time-pos')-seek_target)<=.5) then
        seek_target=nil;if seek_timer then seek_timer:kill();seek_timer=nil end
    end
end)
local function display_size()
    local vp=mp.get_property_native('video-params',{})
    local ratio=(vp and vp.dw and vp.dh and vp.dh>0) and (vp.dw/vp.dh) or (W/math.max(1,H))
    if vp and vp.rotate and (math.floor(vp.rotate)%180~=0) then ratio=1/ratio end
    local dh=math.min(H,W/math.max(.01,ratio))
    return dh*ratio,dh
end
local function bound_transform(zoom,px,py)
    if zoom<=1e-4 then return 0,0,0 end
    zoom=clamp(zoom,0,3)
    local s=2^zoom;local dw,dh=display_size()
    local lx=math.max(0,(dw*s-W)/(2*dw*s))
    local ly=math.max(0,(dh*s-H)/(2*dh*s))
    return zoom,clamp(px,-lx,lx),clamp(py,-ly,ly)
end
local function apply_transform(zoom,px,py,announce)
    if capturing then return end
    local nz,nx,ny=bound_transform(zoom,px,py)
    mp.set_property_number('video-zoom',nz)
    mp.set_property_number('video-pan-x',nx)
    mp.set_property_number('video-pan-y',ny)
    if announce then
        local pct=math.floor((2^nz)*100+.5)
        show_toast(nz<=1e-4 and '画面缩放已还原 · 100%' or string.format('画面缩放 · %d%%',pct),false,1.5)
    end
    request()
end
local function zoom_step(dir)
    if capturing then return end
    local cur=num('video-zoom',0);local prev=2^cur
    local factor=tonumber(dir)<0 and (1/1.1) or 1.1
    local next_s=clamp(prev*factor,1,8)
    local nx,ny=num('video-pan-x',0),num('video-pan-y',0)
    if inside then
        local dw,dh=display_size()
        local dx,dy=(mx-W/2)/math.max(1,dw),(my-H/2)/math.max(1,dh)
        nx=nx+dx*(1/next_s-1/prev);ny=ny+dy*(1/next_s-1/prev)
    end
    apply_transform(math.log(next_s)/math.log(2),nx,ny,true)
end
local function zoom_reset() apply_transform(0,0,0,true) end
local function zoom_cycle()
    local cur=2^num('video-zoom',0)
    local next_s=cur<1.2 and 1.25 or cur<1.45 and 1.5 or cur<1.95 and 2 or 1
    apply_transform(math.log(next_s)/math.log(2),num('video-pan-x',0),num('video-pan-y',0),true)
end
local function rotate_video(delta)
    if capturing then return end
    local step=tonumber(delta)==-90 and 270 or 90
    local next_rot=math.floor(((num('video-rotate')+step)%360+360)%360)
    mp.set_property_number('video-rotate',next_rot)
    if num('video-zoom',0)>1e-4 then apply_transform(num('video-zoom',0),num('video-pan-x',0),num('video-pan-y',0),false) end
    show_toast(next_rot==0 and '画面方向已还原 · 0°' or string.format('画面旋转 · %d°',next_rot),false,1.5)
end
mp.register_script_message('rotate',rotate_video)
mp.register_script_message('zoom-step',zoom_step)
mp.register_script_message('zoom-reset',zoom_reset)
local function close_native()
    mp.commandv('script-message','avhub','closing')
    mp.commandv('quit')
end
mp.register_script_message('close',close_native)
local function action(id)
    if id=='play' then mp.commandv('cycle','pause')
    elseif id=='back' or id=='forward' then seek_relative(id=='back' and -5 or 5)
    elseif id=='mute' then mp.commandv('cycle','mute')
    elseif id=='screenshot' or id=='previous' or id=='next' then if id~='screenshot' or not capturing then mp.commandv('script-message','avhub',id) end
    elseif id=='fullscreen' then mp.commandv('cycle','fullscreen')
    elseif id=='pin' then mp.commandv('cycle','ontop')
    elseif id=='min' then mp.set_property_bool('window-minimized',true)
    elseif id=='max' then if flag('fullscreen') then mp.set_property_bool('fullscreen',false) else mp.commandv('cycle','window-maximized') end
    elseif id=='close' then close_native()
    elseif id=='settings' then panel=not panel
    elseif id=='seek-policy' then
        seek_policy=seek_policy=='exact' and 'fast' or seek_policy=='fast' and 'smart' or 'exact'
        sparse_keyframes=false
        relative_goal=nil
        mp.commandv('script-message','avhub','seek-policy',seek_policy)
    elseif id=='speed' then
        local values={.5,.75,1,1.25,1.5,2};local index=1
        for i,v in ipairs(values) do if math.abs(v-num('speed',1))<.01 then index=i%#values+1 end end
        mp.set_property_number('speed',values[index])
        show_toast(string.format('播放倍速 %g×',values[index]),false,1.4)
    elseif id=='audio' then cycle_track('audio')
    elseif id=='subtitle' then cycle_track('sub')
    elseif id=='delay-down' or id=='delay-up' then mp.set_property_number('sub-delay',clamp(num('sub-delay')+(id=='delay-up' and .25 or -.25),-10,10))
    elseif id=='sub-scale-down' or id=='sub-scale-up' or id=='sub-scale-reset' then
        local ns=id=='sub-scale-reset' and 1.0 or math.floor((clamp(num('sub-scale',1)+(id=='sub-scale-up' and 0.1 or -0.1),0.4,2.5))*10+0.5)/10
        mp.set_property_number('sub-scale',ns)
        show_toast(string.format('字幕字号 %.1f×',ns),false,1.4)
    elseif id=='sub-pos-up' or id=='sub-pos-down' or id=='sub-pos-reset' then
        local np=id=='sub-pos-reset' and 100 or math.floor(clamp(num('sub-pos',100)+(id=='sub-pos-down' and 3 or -3),50,100)+0.5)
        mp.set_property_number('sub-pos',np)
        show_toast(string.format('字幕位置 %d%%',np),false,1.4)
    elseif id=='set-intro' or id=='set-outro' or id=='set-cover' or id=='bookmark-note' then
        mp.commandv('script-message','avhub',id)
    elseif id=='rotate' or id=='rotate-bar' then rotate_video(90)
    elseif id=='status-rotate' then
        if not capturing then
            mp.set_property_number('video-rotate',0)
            if num('video-zoom',0)>1e-4 then apply_transform(num('video-zoom',0),num('video-pan-x',0),num('video-pan-y',0),false) end
            show_toast('画面方向已还原 · 0°',false,1.5)
        end
    elseif id=='zoom-bar' then zoom_cycle()
    elseif id=='zoom-reset' or id=='zoom-reset-bar' or id=='status-zoom' then zoom_reset()
    elseif id=='zoom-in' then zoom_step(1)
    elseif id=='zoom-out' then zoom_step(-1)
    elseif id=='bright-down' or id=='bright-up' then
        local nb=clamp(math.floor(num('brightness',0)+.5)+(id=='bright-up' and 5 or -5),-50,50)
        mp.set_property_number('brightness',nb)
        show_toast(nb==0 and '亮度已还原 · 标准' or string.format('亮度 · %+d',nb),false,1.5)
    elseif id=='bright-reset' then
        ui.preset_idx=1
        mp.set_property_number('brightness',0);mp.set_property_number('contrast',0);mp.set_property_number('saturation',0)
        show_toast('画面色彩与亮度已还原',false,1.6)
    elseif id=='picture-preset' then
        ui.preset_idx=(ui.preset_idx%#ui.presets)+1
        local p=ui.presets[ui.preset_idx]
        mp.set_property_number('brightness',p.b);mp.set_property_number('contrast',p.c);mp.set_property_number('saturation',p.s)
        show_toast('画面预设 · '..p.name,false,1.8)
    elseif id=='time-mode' then show_remaining=not show_remaining
    elseif id=='marks-close' then ui.marks_open=false
    elseif id=='marks-prev' then ui.marks_page=math.max(1,(ui.marks_page or 1)-1)
    elseif id=='marks-next' then ui.marks_page=(ui.marks_page or 1)+1
    elseif id:sub(1,5)=='mark:' then
        local idx=tonumber(id:sub(6))
        local item=idx and ui.marks_items and ui.marks_items[idx] or nil
        if item then
            seek_to(item.pos)
            show_toast(string.format('跳转 · %s · %s',time(item.pos),item.label),false,1.8)
        end
    end
    request()
end
local function update_drag()
    if not drag then return end
    if drag.id=='timeline' then drag.target=num('duration')*clamp((mx-18)/(W-36),0,1)
    elseif drag.id=='volume' then mp.set_property_number('volume',150*clamp((mx-drag.x)/drag.w,0,1))
    elseif drag.id=='pan' then
        local z=num('video-zoom',0)
        if z>1e-4 then
            if math.abs(mx-drag.sx)+math.abs(my-drag.sy)>2 then drag.moved=true end
            if drag.moved then
                local dw,dh=display_size();local s=2^z
                local _,nx,ny=bound_transform(z,drag.panX+(mx-drag.sx)/math.max(1,dw*s),drag.panY+(my-drag.sy)/math.max(1,dh*s))
                mp.set_property_number('video-pan-x',nx)
                mp.set_property_number('video-pan-y',ny)
            end
        end
    end
end
mp.add_forced_key_binding('MBTN_LEFT','pointer',function(e)
    layout();if e.canceled then drag=nil;pressed=nil;request();return end
    if e.event=='down' or e.event=='press' then
        render();local b=hit();pressed=b and b.id or 'picture'
        if b and b.id=='title' then if not flag('fullscreen') then mp.commandv('begin-vo-dragging') end;pressed=nil
        elseif b and (b.id=='timeline' or b.id=='volume') then drag={id=b.id,x=b.x,w=b.w,target=0};update_drag()
        elseif panel and (not b or b.id=='picture') then panel=false;pressed=nil
        elseif ui.marks_open and (not b or b.id=='picture') then ui.marks_open=false;pressed=nil
        elseif not b and num('video-zoom',0)>1e-4 then drag={id='pan',sx=mx,sy=my,panX=num('video-pan-x',0),panY=num('video-pan-y',0),moved=false} end
    end
    if e.event=='up' or e.event=='press' then
        if drag then if drag.id=='timeline' then seek_to(drag.target) end;drag=nil
        else local b=hit();if b and b.id==pressed then action(b.id) end end
        pressed=nil
    end
    request()
end,{complex=true})
mp.add_forced_key_binding('MBTN_LEFT_DBL','double',function()
    layout();local b=hit()
    if b and b.id=='title' then mp.commandv('cycle','window-maximized')
    elseif not b then mp.commandv('cycle','fullscreen') end
end)
mp.add_forced_key_binding('ESC','escape',function() if panel then panel=false elseif ui.marks_open then ui.marks_open=false elseif ui.clip_start then ui.clip_start=nil;show_toast('已取消高光区间标记',false,1.5) else mp.set_property_bool('fullscreen',false) end;request() end)
mp.add_forced_key_binding('v','avhub-sub-vis',function()
    local vis=not flag('sub-visibility')
    mp.set_property_bool('sub-visibility',vis)
    show_toast(vis and '字幕：已显示' or '字幕：已隐藏',false,1.5)
end)
mp.add_forced_key_binding('z','avhub-sub-delay-down',function()
    local d=math.floor((clamp(num('sub-delay')-0.2,-10,10))*100+0.5)/100
    mp.set_property_number('sub-delay',d)
    show_toast(math.abs(d)<0.005 and '字幕延迟已复位' or string.format('字幕延迟 %+.1fs',d),false,1.5)
end,{repeatable=true})
mp.add_forced_key_binding('x','avhub-sub-delay-up',function()
    local d=math.floor((clamp(num('sub-delay')+0.2,-10,10))*100+0.5)/100
    mp.set_property_number('sub-delay',d)
    show_toast(math.abs(d)<0.005 and '字幕延迟已复位' or string.format('字幕延迟 %+.1fs',d),false,1.5)
end,{repeatable=true})
mp.add_forced_key_binding('g','avhub-sub-scale-up',function()
    local s=math.floor((clamp(num('sub-scale',1)+0.1,0.4,2.5))*10+0.5)/10
    mp.set_property_number('sub-scale',s)
    show_toast(string.format('字幕缩放 %.1fx',s),false,1.5)
end,{repeatable=true})
mp.add_forced_key_binding('G','avhub-sub-scale-down',function()
    local s=math.floor((clamp(num('sub-scale',1)-0.1,0.4,2.5))*10+0.5)/10
    mp.set_property_number('sub-scale',s)
    show_toast(string.format('字幕缩放 %.1fx',s),false,1.5)
end,{repeatable=true})
mp.add_forced_key_binding('Shift+UP','avhub-sub-pos-up',function()
    local p=math.floor(clamp(num('sub-pos',100)-2,50,100)+0.5)
    mp.set_property_number('sub-pos',p)
    show_toast(p==100 and '字幕位置已还原 · 底部' or string.format('字幕垂直位置 %d%%',p),false,1.5)
end,{repeatable=true})
mp.add_forced_key_binding('Shift+DOWN','avhub-sub-pos-down',function()
    local p=math.floor(clamp(num('sub-pos',100)+2,50,100)+0.5)
    mp.set_property_number('sub-pos',p)
    show_toast(p==100 and '字幕位置已还原 · 底部' or string.format('字幕垂直位置 %d%%',p),false,1.5)
end,{repeatable=true})
mp.add_forced_key_binding('.','avhub-frame-next',function()
    mp.commandv('frame-step')
    mp.add_timeout(0.06,function() show_toast(string.format('步进下一帧 · %.2fs',num('time-pos')),false,1.4) end)
end,{repeatable=true})
mp.add_forced_key_binding(',','avhub-frame-prev',function()
    mp.commandv('frame-back-step')
    mp.add_timeout(0.06,function() show_toast(string.format('回退上一帧 · %.2fs',num('time-pos')),false,1.4) end)
end,{repeatable=true})
mp.add_forced_key_binding('h','avhub-hflip',function()
    ui.mirrored=not ui.mirrored
    mp.commandv('vf','toggle','hflip')
    show_toast(ui.mirrored and '画面水平镜像：已开启（无损）' or '画面水平镜像：已还原',false,1.6)
end)
mp.add_forced_key_binding('S','avhub-speed-cycle',function()
    local values={1,1.25,1.5,2};local index=1
    for i,v in ipairs(values) do if math.abs(v-num('speed',1))<.01 then index=i%#values+1 end end
    mp.set_property_number('speed',values[index])
    show_toast(string.format('播放倍速 %g×',values[index]),false,1.4)
end)
mp.add_forced_key_binding('Ctrl+z','avhub-audio-delay-down',function()
    local d=math.floor((clamp(num('audio-delay')-0.1,-5,5))*100+0.5)/100
    mp.set_property_number('audio-delay',d)
    show_toast(math.abs(d)<0.005 and '音频延迟已复位' or string.format('音频延迟 %+.1fs',d),false,1.5)
end,{repeatable=true})
mp.add_forced_key_binding('Ctrl+x','avhub-audio-delay-up',function()
    local d=math.floor((clamp(num('audio-delay')+0.1,-5,5))*100+0.5)/100
    mp.set_property_number('audio-delay',d)
    show_toast(math.abs(d)<0.005 and '音频延迟已复位' or string.format('音频延迟 %+.1fs',d),false,1.5)
end,{repeatable=true})
mp.add_forced_key_binding('A','avhub-aspect-cycle',function()
    local modes={{name='原比例',ar='-1',pan=0},{name='16:9',ar='16:9',pan=0},{name='4:3',ar='4:3',pan=0},{name='2.35:1 宽银幕',ar='2.35',pan=0},{name='铺满去黑边',ar='-1',pan=1}}
    ui.aspect_idx=((ui.aspect_idx or 0)%#modes)+1
    local m=modes[ui.aspect_idx]
    mp.set_property('video-aspect-override',m.ar)
    mp.set_property_number('panscan',m.pan)
    show_toast('画面比例 · '..m.name,false,1.6)
end)
mp.add_forced_key_binding('Ctrl+0','avhub-reset-all',function()
    mp.set_property_number('video-zoom',0);mp.set_property_number('video-pan-x',0);mp.set_property_number('video-pan-y',0)
    mp.set_property_number('video-rotate',0);mp.set_property('video-aspect-override','-1');mp.set_property_number('panscan',0)
    mp.set_property_number('brightness',0);mp.set_property_number('contrast',0);mp.set_property_number('saturation',0)
    mp.set_property_number('sub-pos',100)
    if ui.mirrored then mp.commandv('vf','toggle','hflip');ui.mirrored=false end
    ui.aspect_idx=1;ui.preset_idx=1
    show_toast('画面缩放/旋转/镜像/比例/色彩已全部还原',false,2.0)
end)
for _,item in ipairs({
    {'1','contrast',-5,'对比度'},{'2','contrast',5,'对比度'},
    {'3','brightness',-5,'亮度'},{'4','brightness',5,'亮度'},
    {'5','saturation',-5,'饱和度'},{'6','saturation',5,'饱和度'}
}) do
    mp.add_forced_key_binding(item[1],'avhub-eq-'..item[2]..(item[3]<0 and '-down' or '-up'),function()
        local v=math.floor(clamp(num(item[2],0)+item[3],-50,50)+0.5)
        mp.set_property_number(item[2],v)
        show_toast(v==0 and (item[4]..'已还原 · 0') or string.format('%s %+d（无损渲染）',item[4],v),false,1.5)
    end,{repeatable=true})
end
mp.add_forced_key_binding('i','avhub-info-osd',function() ui.info_open=not ui.info_open;request() end)
mp.add_forced_key_binding('M','avhub-marks-osd',function() ui.marks_open=not ui.marks_open;ui.marks_page=1;request() end)
mp.add_forced_key_binding('Alt+b','avhub-clip-mark',function()
    local cur=math.max(0,math.floor(num('time-pos',0)))
    if not ui.clip_start then
        ui.clip_start=cur
        show_toast('高光起点已标记 · '..time(cur)..'（再按 Alt+B 保存区间片段，Esc 取消）',false,2.8)
    else
        local s0=ui.clip_start
        ui.clip_start=nil
        if cur<=s0+1 then
            show_toast('终点需晚于起点至少 2 秒，已重置起点',true,2.2)
            return
        end
        mp.commandv('script-message','avhub','save-clip',tostring(s0),tostring(cur))
    end
end)
mp.add_forced_key_binding('Ctrl+t','avhub-sleep-timer',function()
    local modes={{label='15 分钟后关闭',sec=900},{label='30 分钟后关闭',sec=1800},{label='60 分钟后关闭',sec=3600},{label='播完本片后关闭',eof=true},{label='已关闭睡眠定时',off=true}}
    if ui.sleep_timer then ui.sleep_timer:kill();ui.sleep_timer=nil end
    ui.sleep_eof=false
    ui.sleep_idx=((ui.sleep_idx or 0)%#modes)+1
    local m=modes[ui.sleep_idx]
    if m.sec then
        ui.sleep_timer=mp.add_timeout(m.sec,function() ui.sleep_timer=nil;ui.sleep_idx=0;mp.commandv('script-message-to','avhub_ui','close') end)
    elseif m.eof then
        ui.sleep_eof=true
    end
    show_toast('睡眠定时 · '..m.label,false,2.2)
end)
mp.register_event('end-file',function(e)
    if ui.sleep_eof and e and e.reason=='eof' then
        ui.sleep_eof=false;ui.sleep_idx=0
        mp.commandv('script-message-to','avhub_ui','close')
    end
end)
mp.observe_property('mouse-pos','native',function(_,pos)
    if not pos or not pos.hover then drag=nil;pressed=nil end
    layout();update_drag();request()
end)
for _,name in ipairs({'time-pos','duration','pause','mute','volume','fullscreen','window-maximized','ontop','speed','aid','sid','sub-delay','sub-visibility','sub-scale','ab-loop-a','ab-loop-b','hwdec-current','video-rotate','video-zoom','video-pan-x','video-pan-y','brightness','contrast','saturation','chapter-list','video-params','osd-dimensions'}) do mp.observe_property(name,'native',request) end
mp.register_script_message('title',function(value) title=safe(value,180);ui.up_next_shown=false;request() end)
mp.register_script_message('up-next',function(value) ui.up_next=safe(value,140);ui.up_next_shown=false end)
mp.observe_property('time-remaining','number',function(_,rem)
    if type(rem)=='number' and rem<=15 and rem>1 and ui.up_next and ui.up_next~='' and not ui.up_next_shown and num('duration')>30 then
        ui.up_next_shown=true
        show_toast('即将播放下一部 · '..ui.up_next,false,4.5)
    end
end)
mp.register_script_message('bookmarks',function(value)
    if type(value)~='string' or #value>32768 then return end
    local parsed=utils.parse_json(value)
    local clean={}
    if type(parsed)=='table' then
        for i=1,math.min(#parsed,100) do
            local item=parsed[i]
            if type(item)=='table' then
                local pos=tonumber(item.pos)
                if pos and pos>=0 then clean[#clean+1]={pos=pos,label=safe(item.label or '',48)} end
            end
        end
    end
    bookmarks=clean
    request()
end)
mp.register_script_message('toast',function(value,duration,is_error)
    local msg=safe(value,180)
    if msg=='' then return end
    local sec=tonumber(duration)
    show_toast(msg,is_error=='error',sec and clamp(sec,.5,6) or 2.2)
end)
mp.register_script_message('theme',function(value)
    if type(value)~='string' or #value>1024 then return end
    apply_theme(utils.parse_json(value))
end)
mp.register_script_message('capture',function(status)
    local labels={pending='正在保存截图…',saved='截图已保存',error='截图未保存，请返回媒体库查看'}
    if not labels[status] then return end
    capturing=status=='pending';toast={text=labels[status],error=status=='error'}
    if toast_timer then toast_timer:kill() end
    if not capturing then toast_timer=mp.add_timeout(status=='error' and 4 or 2,function() toast=nil;request() end) end
    request()
end)
mp.register_script_message('hover-thumb',function(bucket_s,file_path,w_s,h_s)
    local b,w,h=tonumber(bucket_s),tonumber(w_s),tonumber(h_s)
    if not b or not w or not h or type(file_path)~='string' or file_path=='' or w<32 or h<32 or w>480 or h>480 then return end
    ui.thumb={bucket=b,path=file_path,w=math.floor(w),h=math.floor(h)}
    request()
end)
mp.register_event('shutdown',function() hide_thumb_overlay();if ui.sleep_timer then ui.sleep_timer:kill();ui.sleep_timer=nil end;if pending then pending:kill() end;if toast_timer then toast_timer:kill() end;if seek_timer then seek_timer:kill() end;overlay:remove() end)
mp.add_timeout(1.05,request)
request()
`;

/** Only validated HEX literals enter owned Lua, never titles or arbitrary settings. */
export function independentControllerForTheme(colors:NativeColors,seekPolicy:'exact'|'fast'|'smart'='fast'){
 if(!['exact','fast','smart'].includes(seekPolicy))throw new Error('跳播模式无效');
 const encoded=nativeColorsJson(colors);
 return independentController.replace("seek_observed,seek_smart='exact','exact',false,false",`seek_observed,seek_smart='${seekPolicy}','exact',false,false`).replace('local theme_rgb = nil -- AVHUB_INITIAL_THEME',`local theme_rgb = utils.parse_json('${encoded}') -- AVHUB_INITIAL_THEME`);
}

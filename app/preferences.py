"""Validated portable preferences. Video paths are never opened by this module."""
import math
import re
from fastapi import HTTPException

GLOBAL_KEYS = {'audio','playbackSpeed','subtitleAppearance','hoverPreview','queueOpen','autoNext','queueMode','queueScope','screenshots','appearance','privacyMode','nativePrepare','resumeBehavior','librarySort','mouseSeekSeconds','mouseSideAction','keyboardSeekSeconds','keyboardLongSeekSeconds','playerEngine','mpvWindowMode','mpvSeekPolicy','mpvEnhancePreset','mpvWheelAction','mpvStartWindow','playbackControllerEnabled','nativeRenderEnabled','playbackSessionCoordinatorEnabled','scanIgnoreDirs','autoScanOnStartup','autoScanIntervalMinutes','aiWhisperDir'}


def validate(key, value):
    valid = False
    if key in {'hoverPreview','queueOpen','autoNext','nativePrepare','privacyMode','playbackControllerEnabled','nativeRenderEnabled','playbackSessionCoordinatorEnabled','autoScanOnStartup'}:
        valid = isinstance(value,bool)
    elif key == 'autoScanIntervalMinutes':
        valid = type(value) is int and value in (0, 30, 60, 120, 360)
    elif key == 'scanIgnoreDirs':
        valid = (isinstance(value, list) and len(value) <= 64
                 and all(isinstance(v, str) and 1 <= len(v.strip()) <= 120
                         and '/' not in v and '\\' not in v and not re.search(r'[\x00-\x1f]', v) for v in value))
        if valid:
            dedup, seen = [], set()
            for v in value:
                clean = v.strip()
                low = clean.lower()
                if clean and low not in seen:
                    seen.add(low)
                    dedup.append(clean)
            return dedup
    elif key == 'queueMode':
        valid = value in ('sequential','random','repeat-one')
    elif key == 'playerEngine':
        valid = isinstance(value,str) and value in ('chromium','mpv')
    elif key == 'mpvSeekPolicy':
        valid = isinstance(value,str) and value in ('exact','fast','smart')
    elif key == 'mpvEnhancePreset':
        valid = isinstance(value,str) and value in ('none','night','vivid','shadow','warm')
    elif key == 'mpvWheelAction':
        valid = isinstance(value,str) and value in ('volume','seek')
    elif key == 'mpvStartWindow':
        valid = isinstance(value,str) and value in ('normal','fullscreen','ontop')
    elif key == 'mpvWindowMode':
        valid = isinstance(value,str) and value in ('embedded','independent')
    elif key == 'queueScope':
        valid = value in ('series','directory')
    elif key == 'resumeBehavior':
        valid = isinstance(value,str) and value in ('ask','resume','restart')
    elif key == 'mouseSeekSeconds':
        valid = type(value) is int and 1<=value<=120
    elif key == 'mouseSideAction':
        valid = isinstance(value,str) and value in ('seek','playlist','chapter','bookmark','speed')
    elif key == 'keyboardSeekSeconds':
        valid = type(value) is int and 1<=value<=60
    elif key == 'keyboardLongSeekSeconds':
        valid = type(value) is int and 5<=value<=120
    elif key == 'librarySort':
        from .media_order import ORDERS
        valid = isinstance(value,str) and value in ORDERS
    elif key == 'appearance' and isinstance(value,dict):
        valid = ({'theme','coverSize'}<=set(value)<= {'theme','coverSize','palette','accent','background','emphasis'}
                 and value.get('theme') in ('dark','light','system')
                 and value.get('coverSize') in ('compact','standard','comfortable','large')
                 and ('palette' not in value or value['palette'] in ('violet','blue','teal','amber','graphite','custom'))
                 and ('accent' not in value or isinstance(value['accent'],str) and re.fullmatch(r'#[0-9a-fA-F]{6}',value['accent']) is not None)
                 and ('background' not in value or value['background'] in ('neutral','cool','warm'))
                 and ('emphasis' not in value or value['emphasis'] in ('soft','standard')))
    elif key == 'playbackSpeed':
        valid = type(value) in (int,float) and value in (.5,.75,1,1.25,1.5,2)
    elif key == 'audio' and isinstance(value,dict):
        valid = set(value)=={'volume','muted'} and number(value.get('volume'),0,1) and isinstance(value.get('muted'),bool)
    elif key == 'subtitleAppearance' and isinstance(value,dict):
        valid = (set(value)=={'size','color','background'} and value.get('size') in (22,26,30,34,38)
                 and value.get('color') in ('#ffffff','#ffe38a','#9de7ff') and number(value.get('background'),0,.85))
    elif key == 'aiWhisperDir' and isinstance(value,str):
        from pathlib import Path
        directory = value.strip()
        valid = (len(directory)<=4096 and not re.search(r'[\x00-\x1f<>"|?*]',directory)
                 and not directory.startswith(('\\\\?\\','\\\\.\\')) and ':' not in directory[len(Path(directory).drive):]
                 and (not directory or Path(directory).is_absolute()))
        if valid: return directory
    elif key=='screenshots' and isinstance(value,dict):
        from pathlib import Path
        directory=value.get('directory')
        valid=(set(value)=={'directory','shortcut'} and value.get('shortcut') in ('F8','Shift+S','C')
               and isinstance(directory,str) and len(directory)<=4096 and not re.search(r'[\x00-\x1f<>"|?*]',directory)
               and not directory.startswith(('\\\\?\\','\\\\.\\')) and ':' not in directory[len(Path(directory).drive):]
               and (not directory or Path(directory).is_absolute()))
    elif re.fullmatch(r'playback\.[1-9]\d{0,15}',key) and isinstance(value,dict):
        valid=({'source','audio','subtitle','delay'}<=set(value)<={'source','audio','subtitle','delay','rotate'} and isinstance(value.get('source'),str)
               and re.fullmatch(r'[a-f0-9]{64}',value['source']) is not None
               and (value.get('audio') is None or type(value['audio']) is int and 0<=value['audio']<=65535)
               and (value.get('subtitle') is None or isinstance(value['subtitle'],str) and len(value['subtitle'])<=4096)
               and number(value.get('delay'),-10,10)
               and ('rotate' not in value or (type(value['rotate']) is int and value['rotate'] in (0,90,180,270))))
    elif re.fullmatch(r'subtitle\.[1-9]\d{0,15}',key) and isinstance(value,dict):
        valid = set(value)=={'id','delay'} and isinstance(value.get('id'),str) and len(value['id'])<=4096 and number(value.get('delay'),-10,10)
    if not valid: raise HTTPException(422,'设置名称或值无效')
    # Read/import old screenshot settings without discarding the saved directory.
    # Legacy shortcuts no longer activate; all reads and future writes use C.
    if key=='screenshots':return {**value,'shortcut':'C'}
    return value


def number(value, minimum, maximum):
    return type(value) in (int,float) and math.isfinite(value) and minimum<=value<=maximum

"""Owned index-only fixture. No user paths, video generation or original media."""
import json
import os
import subprocess
from pathlib import Path
from app import main

data=Path(os.environ['AVHUB_DATA_DIR']).resolve()
workspace=Path(__file__).resolve().parents[2]
if not data.is_relative_to(workspace/'build'/'cinema-os'):
    raise RuntimeError('Fixture data must stay in build/cinema-os')
media=data.parent/'indexed-samples'
(media/'nested').mkdir(parents=True,exist_ok=True)
# A tiny owned artwork fixture, not a video or a copy of user media.
subprocess.run([str(workspace/'bin/ffmpeg.exe'),'-v','error','-f','lavfi','-i','color=c=0x1b2632:s=64x96','-frames:v','1',str(main.THUMBS/'1.jpg')],check=True,creationflags=subprocess.CREATE_NO_WINDOW)
with main.connection() as db:
    db.execute('INSERT INTO roots(id,path,added_at) VALUES(1,?,1)',(str(media),))
    db.execute('INSERT INTO roots(id,path,added_at) VALUES(2,?,1)',(str(data.parent/'offline'),))
    for index in range(1,126):
        movie=index<=110
        name=f'Owned {index:03d}.mkv'
        filename=media/('nested' if index<=3 else '')/name
        db.execute('''INSERT INTO media(id,path,root_id,name,title,kind,season,episode,ext,size,modified,duration,width,height,video_codec,audio_tracks,tags,favorite,rating,progress,watched,last_played,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
            (index,str(filename),1,name,f'作品 {index:03d}' if movie else '隔离剧集','movie' if movie else 'episode',None if movie or index==125 else 0 if index==111 else 1,index-110 if not movie else None,'.mkv',index*1000000,1700000000+index,5400,1920,1080,'h264','[]',json.dumps(['隔离索引']),1 if index%2==0 else 0,4 if index==1 else None,1350 if index%3==0 else 0,0,1700000000 if index%3==0 else None,1700000000+index,1700000000+index))
    main.series_library.backfill(db)
    db.execute("UPDATE media SET thumbnail='1.jpg' WHERE id=1")
    before=[dict(row) for row in db.execute('SELECT id,path,title,kind,series_id,favorite,rating,progress,watched,last_played FROM media ORDER BY id')]
(data.parent/'before.json').write_text(json.dumps(before,ensure_ascii=False),encoding='utf8')
print(json.dumps({'records':len(before),'data':str(data)}))

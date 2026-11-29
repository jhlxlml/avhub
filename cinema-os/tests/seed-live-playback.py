import json
import os
import sys
import time
from pathlib import Path

os.environ['AVHUB_DATA_DIR'] = sys.argv[1]
from app import main as m, media_identity

m.bootstrap()
samples = [Path(p).resolve() for p in sys.argv[2:]]
now = time.time()
with m.connection() as db:
    db.execute('INSERT INTO roots(id, path, added_at) VALUES(1, ?, ?)', (str(samples[0].parent), now))
    for idx, sample in enumerate(samples, start=1):
        st = sample.stat()
        title = 'C7-1 Playback Sample' if len(samples) == 1 else f'C7-1 Playback Sample {idx}'
        db.execute(
            '''INSERT INTO media(id, path, root_id, name, title, kind, ext, size, modified, duration, width, height, video_codec,
               audio_tracks, favorite, progress, watched, created_at, updated_at, missing, source_identity)
               VALUES(?, ?, 1, ?, ?, 'movie', '.mp4', ?, ?, 24.0, 640, 360, 'h264', ?, 0, 0.0, 0, ?, ?, 0, ?)''',
            (idx, str(sample), sample.name, title, st.st_size, st.st_mtime, json.dumps([{'index': 1, 'codec': 'aac'}]), now, now, media_identity.encoded(st)),
        )
    db.execute('INSERT OR REPLACE INTO preferences(key, value, updated_at) VALUES(?, ?, ?)', ('playerEngine', json.dumps('mpv'), now))
    db.execute('INSERT OR REPLACE INTO preferences(key, value, updated_at) VALUES(?, ?, ?)', ('mpvWindowMode', json.dumps('independent'), now))

"""C7-3 additive catalog schema, pre-migration snapshot, explicit binding, and rollback."""
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import time
from fastapi import HTTPException
from pydantic import BaseModel, Field

C7_SCHEMA_VERSION = 1
C7_TABLES = ('media_actors', 'actors', 'media_source_records', 'media_catalog_meta')


class SourceRecordInput(BaseModel):
    provider: str = Field(min_length=1, max_length=64)
    external_id: str = Field(min_length=1, max_length=256)
    updated_at: str = Field(default='', max_length=64)
    fields: dict[str, str] = Field(default_factory=dict)
    raw: dict[str, str] = Field(default_factory=dict)


class ActorInput(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    category: str = Field(default='general', pattern=r'^(jav|general)$')
    aliases: list[str] = Field(default_factory=list, max_length=64)
    portrait: str = Field(default='', max_length=1024)
    biography: str = Field(default='', max_length=8000)


class CatalogBindInput(BaseModel):
    expected_source_identity: str | None = Field(default=None, max_length=256)
    media_type: str = Field(default='other', pattern=r'^(movie|series|anime|documentary|jav|other)$')
    metadata_status: str = Field(default='matched', pattern=r'^(matched|unmatched|conflict|failed)$')
    number: str = Field(default='', max_length=128)
    normalized_number: str = Field(default='', max_length=128)
    content_id: str = Field(default='', max_length=128)
    maker: str = Field(default='', max_length=160)
    label: str = Field(default='', max_length=160)
    studio: str = Field(default='', max_length=160)
    director: str = Field(default='', max_length=160)
    release_date: str = Field(default='', max_length=64)
    overview: str = Field(default='', max_length=16000)
    original_title: str = Field(default='', max_length=512)
    localized_title: str = Field(default='', max_length=512)
    year: int = Field(default=0, ge=0, le=3000)
    field_sources: dict[str, str] = Field(default_factory=dict)
    manual_edits: dict[str, str] = Field(default_factory=dict)
    source_records: list[SourceRecordInput] = Field(default_factory=list, max_length=32)
    actors: list[ActorInput] = Field(default_factory=list, max_length=128)


def create_consistency_snapshot(db: sqlite3.Connection, backup_dir: Path) -> Path:
    backup_dir.mkdir(parents=True, exist_ok=True)
    if db.in_transaction:
        db.commit()
    target = backup_dir / f'pre-c7-v{C7_SCHEMA_VERSION}-{int(time.time() * 1000)}.db'
    with closing(sqlite3.connect(target)) as dest:
        db.backup(dest)
        check = dest.execute('PRAGMA quick_check').fetchone()
        if not check or check[0] != 'ok':
            raise RuntimeError('迁移前数据库一致性快照校验失败')
    return target


def install(db: sqlite3.Connection, data_dir: Path | None = None) -> None:
    db.execute(
        '''CREATE TABLE IF NOT EXISTS schema_migrations(
            version INTEGER PRIMARY KEY,
            applied_at REAL NOT NULL,
            backup_path TEXT NOT NULL
        )'''
    )
    applied = db.execute('SELECT 1 FROM schema_migrations WHERE version=?', (C7_SCHEMA_VERSION,)).fetchone()
    backup_path = ''
    if not applied and data_dir is not None:
        has_media = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='media'").fetchone()
        if has_media and db.execute('SELECT 1 FROM media LIMIT 1').fetchone():
            backup_path = str(create_consistency_snapshot(db, data_dir / 'backups'))
    db.executescript(
        '''
        CREATE TABLE IF NOT EXISTS media_catalog_meta(
            media_id INTEGER PRIMARY KEY,
            media_type TEXT NOT NULL DEFAULT 'other',
            metadata_status TEXT NOT NULL DEFAULT 'unmatched',
            number TEXT NOT NULL DEFAULT '',
            normalized_number TEXT NOT NULL DEFAULT '',
            content_id TEXT NOT NULL DEFAULT '',
            maker TEXT NOT NULL DEFAULT '',
            label TEXT NOT NULL DEFAULT '',
            studio TEXT NOT NULL DEFAULT '',
            director TEXT NOT NULL DEFAULT '',
            release_date TEXT NOT NULL DEFAULT '',
            overview TEXT NOT NULL DEFAULT '',
            original_title TEXT NOT NULL DEFAULT '',
            localized_title TEXT NOT NULL DEFAULT '',
            year INTEGER NOT NULL DEFAULT 0,
            field_sources_json TEXT NOT NULL DEFAULT '{}',
            manual_edits_json TEXT NOT NULL DEFAULT '{}',
            bound_source_identity TEXT,
            updated_at REAL NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS media_source_records(
            id INTEGER PRIMARY KEY,
            media_id INTEGER NOT NULL,
            provider TEXT NOT NULL,
            external_id TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT '',
            fields_json TEXT NOT NULL DEFAULT '{}',
            raw_json TEXT NOT NULL DEFAULT '{}',
            UNIQUE(media_id, provider, external_id)
        );
        CREATE TABLE IF NOT EXISTS actors(
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'general',
            aliases_json TEXT NOT NULL DEFAULT '[]',
            portrait TEXT NOT NULL DEFAULT '',
            biography TEXT NOT NULL DEFAULT '',
            source_records_json TEXT NOT NULL DEFAULT '[]',
            updated_at REAL NOT NULL DEFAULT 0,
            UNIQUE(name, category)
        );
        CREATE TABLE IF NOT EXISTS media_actors(
            media_id INTEGER NOT NULL,
            actor_id INTEGER NOT NULL,
            position INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY(media_id, actor_id)
        );
        CREATE INDEX IF NOT EXISTS media_catalog_number ON media_catalog_meta(normalized_number);
        CREATE INDEX IF NOT EXISTS media_source_lookup ON media_source_records(media_id);
        '''
    )
    if not applied:
        db.execute(
            'INSERT INTO schema_migrations(version, applied_at, backup_path) VALUES(?,?,?)',
            (C7_SCHEMA_VERSION, time.time(), backup_path),
        )


def rollback(db: sqlite3.Connection) -> None:
    for table in C7_TABLES:
        db.execute(f'DROP TABLE IF EXISTS {table}')
    db.execute('DELETE FROM schema_migrations WHERE version=?', (C7_SCHEMA_VERSION,))


def restore_snapshot(snapshot_path: Path, target_db_path: Path) -> None:
    if not snapshot_path.is_file():
        raise FileNotFoundError(f'快照文件不存在: {snapshot_path}')
    with closing(sqlite3.connect(snapshot_path)) as src:
        check = src.execute('PRAGMA quick_check').fetchone()
        if not check or check[0] != 'ok':
            raise ValueError('快照文件完整性校验失败')
        with closing(sqlite3.connect(target_db_path)) as dst:
            src.backup(dst)


def migrations(db: sqlite3.Connection) -> list[dict]:
    rows = db.execute('SELECT version, applied_at, backup_path FROM schema_migrations ORDER BY version').fetchall()
    return [{'version': row[0], 'applied_at': row[1], 'backup_path': row[2]} for row in rows]


def get_catalog(db: sqlite3.Connection, media_id: int) -> dict:
    media = db.execute('SELECT id, source_identity, missing FROM media WHERE id=?', (media_id,)).fetchone()
    if not media:
        raise HTTPException(404, '视频不存在')
    meta_row = db.execute('SELECT * FROM media_catalog_meta WHERE media_id=?', (media_id,)).fetchone()
    sources = [
        {
            'provider': row['provider'],
            'externalId': row['external_id'],
            'updatedAt': row['updated_at'],
            'fields': json.loads(row['fields_json'] or '{}'),
            'raw': json.loads(row['raw_json'] or '{}'),
        }
        for row in db.execute(
            'SELECT provider, external_id, updated_at, fields_json, raw_json FROM media_source_records WHERE media_id=? ORDER BY id',
            (media_id,),
        )
    ]
    actor_rows = [
        {
            'id': f"actor:{row['id']}",
            'name': row['name'],
            'category': row['category'],
            'aliases': json.loads(row['aliases_json'] or '[]'),
            'portrait': row['portrait'],
            'biography': row['biography'],
        }
        for row in db.execute(
            '''SELECT a.id, a.name, a.category, a.aliases_json, a.portrait, a.biography
               FROM media_actors ma JOIN actors a ON a.id=ma.actor_id
               WHERE ma.media_id=? ORDER BY ma.position, a.id''',
            (media_id,),
        )
    ]
    if not meta_row:
        return {
            'media_id': media_id,
            'source_identity': media['source_identity'],
            'bound': False,
            'media_type': 'other',
            'metadata_status': 'unmatched',
            'field_sources': {},
            'manual_edits': {},
            'source_records': sources,
            'actors': actor_rows,
        }
    meta = dict(meta_row)
    return {
        'media_id': media_id,
        'source_identity': media['source_identity'],
        'bound': True,
        'media_type': meta['media_type'],
        'metadata_status': meta['metadata_status'],
        'number': meta['number'],
        'normalized_number': meta['normalized_number'],
        'content_id': meta['content_id'],
        'maker': meta['maker'],
        'label': meta['label'],
        'studio': meta['studio'],
        'director': meta['director'],
        'release_date': meta['release_date'],
        'overview': meta['overview'],
        'original_title': meta['original_title'],
        'localized_title': meta['localized_title'],
        'year': meta['year'],
        'field_sources': json.loads(meta['field_sources_json'] or '{}'),
        'manual_edits': json.loads(meta['manual_edits_json'] or '{}'),
        'bound_source_identity': meta['bound_source_identity'],
        'updated_at': meta['updated_at'],
        'source_records': sources,
        'actors': actor_rows,
    }


def bind_catalog(db: sqlite3.Connection, media_id: int, value: CatalogBindInput) -> dict:
    media = db.execute('SELECT id, source_identity, missing FROM media WHERE id=?', (media_id,)).fetchone()
    if not media:
        raise HTTPException(404, '视频不存在')
    if value.expected_source_identity is not None and media['source_identity'] != value.expected_source_identity:
        raise HTTPException(409, '媒体文件身份已变化，请先核对来源后再绑定元数据')
    existing_row = db.execute('SELECT * FROM media_catalog_meta WHERE media_id=?', (media_id,)).fetchone()
    existing = dict(existing_row) if existing_row else {}
    locked_edits = json.loads(existing.get('manual_edits_json') or '{}')
    merged_edits = {**locked_edits, **value.manual_edits}
    locked_keys = set(locked_edits.keys())
    def pick(field: str, incoming):
        if field in value.manual_edits:
            return value.manual_edits[field]
        if field in locked_keys and field in existing:
            return existing[field]
        return incoming

    field_sources = {**json.loads(existing.get('field_sources_json') or '{}'), **value.field_sources}
    for key in value.manual_edits:
        field_sources[key] = 'manual'

    now = time.time()
    db.execute(
        '''INSERT INTO media_catalog_meta(
            media_id, media_type, metadata_status, number, normalized_number, content_id,
            maker, label, studio, director, release_date, overview, original_title,
            localized_title, year, field_sources_json, manual_edits_json, bound_source_identity, updated_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(media_id) DO UPDATE SET
            media_type=excluded.media_type,
            metadata_status=excluded.metadata_status,
            number=excluded.number,
            normalized_number=excluded.normalized_number,
            content_id=excluded.content_id,
            maker=excluded.maker,
            label=excluded.label,
            studio=excluded.studio,
            director=excluded.director,
            release_date=excluded.release_date,
            overview=excluded.overview,
            original_title=excluded.original_title,
            localized_title=excluded.localized_title,
            year=excluded.year,
            field_sources_json=excluded.field_sources_json,
            manual_edits_json=excluded.manual_edits_json,
            bound_source_identity=excluded.bound_source_identity,
            updated_at=excluded.updated_at''',
        (
            media_id,
            value.media_type,
            value.metadata_status,
            pick('number', value.number),
            pick('normalized_number', value.normalized_number),
            pick('content_id', value.content_id),
            pick('maker', value.maker),
            pick('label', value.label),
            pick('studio', value.studio),
            pick('director', value.director),
            pick('release_date', value.release_date),
            pick('overview', value.overview),
            pick('original_title', value.original_title),
            pick('localized_title', value.localized_title),
            value.year,
            json.dumps(field_sources, ensure_ascii=False),
            json.dumps(merged_edits, ensure_ascii=False),
            media['source_identity'],
            now,
        ),
    )
    for record in value.source_records:
        db.execute(
            '''INSERT INTO media_source_records(media_id, provider, external_id, updated_at, fields_json, raw_json)
               VALUES(?,?,?,?,?,?)
               ON CONFLICT(media_id, provider, external_id) DO UPDATE SET
                   updated_at=excluded.updated_at,
                   fields_json=excluded.fields_json,
                   raw_json=excluded.raw_json''',
            (
                media_id,
                record.provider,
                record.external_id,
                record.updated_at,
                json.dumps(record.fields, ensure_ascii=False),
                json.dumps(record.raw, ensure_ascii=False),
            ),
        )
    if value.actors:
        db.execute('DELETE FROM media_actors WHERE media_id=?', (media_id,))
        for position, actor in enumerate(value.actors):
            db.execute(
                '''INSERT INTO actors(name, category, aliases_json, portrait, biography, updated_at)
                   VALUES(?,?,?,?,?,?)
                   ON CONFLICT(name, category) DO UPDATE SET
                       aliases_json=excluded.aliases_json,
                       portrait=CASE WHEN excluded.portrait<>'' THEN excluded.portrait ELSE actors.portrait END,
                       biography=CASE WHEN excluded.biography<>'' THEN excluded.biography ELSE actors.biography END,
                       updated_at=excluded.updated_at''',
                (actor.name, actor.category, json.dumps(actor.aliases, ensure_ascii=False), actor.portrait, actor.biography, now),
            )
            actor_id = db.execute('SELECT id FROM actors WHERE name=? AND category=?', (actor.name, actor.category)).fetchone()[0]
            db.execute('INSERT OR IGNORE INTO media_actors(media_id, actor_id, position) VALUES(?,?,?)', (media_id, actor_id, position))
    return get_catalog(db, media_id)

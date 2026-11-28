"""C7-3 catalog schema migration, pre-migration snapshot, explicit binding, and rollback tests."""
from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import unittest
from fastapi import HTTPException
from app import catalog_schema


def _seed_legacy_db(db_path: Path) -> None:
    with closing(sqlite3.connect(db_path)) as db:
        db.executescript(
            '''
            CREATE TABLE roots (id INTEGER PRIMARY KEY, path TEXT UNIQUE NOT NULL, added_at REAL NOT NULL);
            CREATE TABLE media (
                id INTEGER PRIMARY KEY, path TEXT UNIQUE NOT NULL, root_id INTEGER, name TEXT NOT NULL,
                title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'video', season INTEGER, episode INTEGER,
                ext TEXT, size INTEGER, modified REAL, duration REAL, width INTEGER, height INTEGER,
                video_codec TEXT, audio_tracks TEXT DEFAULT '[]', subtitles TEXT DEFAULT '[]',
                thumbnail TEXT, favorite INTEGER NOT NULL DEFAULT 0, rating INTEGER, tags TEXT DEFAULT '[]',
                progress REAL NOT NULL DEFAULT 0, watched INTEGER NOT NULL DEFAULT 0, last_played REAL,
                created_at REAL NOT NULL, updated_at REAL NOT NULL, missing INTEGER NOT NULL DEFAULT 0,
                source_identity TEXT
            );
            CREATE TABLE playlists (id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, created_at REAL NOT NULL, revision INTEGER NOT NULL DEFAULT 0);
            INSERT INTO roots(id, path, added_at) VALUES(1, 'D:/Media', 100.0);
            INSERT INTO media(id, path, root_id, name, title, favorite, rating, created_at, updated_at, source_identity)
                VALUES(1, 'D:/Media/Sample.mkv', 1, 'Sample.mkv', 'Sample', 1, 4, 100.0, 100.0, 'sha256:abc123');
            INSERT INTO playlists(id, name, created_at, revision) VALUES(1, 'Favs', 100.0, 0);
            '''
        )
        db.commit()


class C7CatalogMigrationTests(unittest.TestCase):
    def test_snapshot_install_bind_lock_and_rollback(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            data_dir = Path(tmp)
            db_path = data_dir / 'library.db'
            _seed_legacy_db(db_path)

            with closing(sqlite3.connect(db_path)) as db:
                db.row_factory = sqlite3.Row
                catalog_schema.install(db, data_dir)
                db.commit()

                # 1. Pre-migration snapshot was created and verified
                migs = catalog_schema.migrations(db)
                self.assertEqual(len(migs), 1)
                self.assertEqual(migs[0]['version'], 1)
                snapshot = Path(migs[0]['backup_path'])
                self.assertTrue(snapshot.is_file())

                # 2. Identity mismatch is rejected with 409
                with self.assertRaises(HTTPException) as ctx:
                    catalog_schema.bind_catalog(
                        db,
                        1,
                        catalog_schema.CatalogBindInput(
                            expected_source_identity='sha256:wrong',
                            media_type='jav',
                            number='ABC-123',
                        ),
                    )
                self.assertEqual(ctx.exception.status_code, 409)

                # 3. Valid bind with manual_edits lock + source_records + actors
                bound = catalog_schema.bind_catalog(
                    db,
                    1,
                    catalog_schema.CatalogBindInput(
                        expected_source_identity='sha256:abc123',
                        media_type='jav',
                        number='ABC-123',
                        normalized_number='ABC-123',
                        studio='TestStudio',
                        manual_edits={'studio': 'UserLockedStudio'},
                        source_records=[
                            catalog_schema.SourceRecordInput(
                                provider='javdb',
                                external_id='jdb-1',
                                fields={'studio': 'TestStudio'},
                                raw={'studio': 'TestStudio'},
                            )
                        ],
                        actors=[catalog_schema.ActorInput(name='Actor A', category='jav', aliases=['Alias A'])],
                    ),
                )
                db.commit()
                self.assertTrue(bound['bound'])
                self.assertEqual(bound['studio'], 'UserLockedStudio')
                self.assertEqual(len(bound['source_records']), 1)
                self.assertEqual(len(bound['actors']), 1)

                # 4. Subsequent scraper bind must NOT overwrite locked manual field
                rebound = catalog_schema.bind_catalog(
                    db,
                    1,
                    catalog_schema.CatalogBindInput(
                        expected_source_identity='sha256:abc123',
                        media_type='jav',
                        number='ABC-123',
                        studio='NewScraperStudio',
                    ),
                )
                db.commit()
                self.assertEqual(rebound['studio'], 'UserLockedStudio')

                # 5. Rollback drops C7-3 tables while keeping legacy media & playlists intact
                catalog_schema.rollback(db)
                db.commit()
                self.assertEqual(catalog_schema.migrations(db), [])
                tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
                self.assertNotIn('media_catalog_meta', tables)
                self.assertEqual(db.execute('SELECT title, favorite, rating FROM media WHERE id=1').fetchone()['title'], 'Sample')
                self.assertEqual(db.execute('SELECT name FROM playlists WHERE id=1').fetchone()['name'], 'Favs')

            # 6. Snapshot restore works cleanly
            catalog_schema.restore_snapshot(snapshot, db_path)
            with closing(sqlite3.connect(db_path)) as restored:
                tables = {r[0] for r in restored.execute("SELECT name FROM sqlite_master WHERE type='table'")}
                self.assertNotIn('media_catalog_meta', tables)
                self.assertEqual(restored.execute('SELECT title FROM media WHERE id=1').fetchone()[0], 'Sample')


if __name__ == '__main__':
    unittest.main()

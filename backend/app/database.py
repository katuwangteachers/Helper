import json
import os
import sqlite3
import sys
from pathlib import Path

from flask import current_app, g


# Stores with their own table (real columns). Anything else a record carries goes into the `extra` JSON column,
# so no field is ever lost. Stores not listed here (meta, profile, tests, scans, scores) use the generic
# `records` table until their screens are built.
TABLES = {
    "classes": {
        "table": "classes",
        "columns": {"schoolYear": "school_year", "grade": "grade", "section": "section", "adviser": "adviser"},
    },
    "learners": {
        "table": "learners",
        "columns": {
            "classId": "class_id", "lastName": "last_name", "firstName": "first_name",
            "middleName": "middle_name", "lrn": "lrn", "sex": "sex",
        },
    },
}

STORE_INDEXES = {
    "meta": {},
    "profile": {},
    "classes": {"byYear": "schoolYear"},
    "learners": {"byClass": "classId"},
    "tests": {"byClass": "classId"},
    "scans": {"byTest": "testId"},
    "scores": {"byTest": "testId", "byLearner": "learnerId"},
}


def default_database_path():
    """The legacy single file. Its folder is the data folder; the rule is in storage.choose_data_dir (accounts A9)."""
    from .storage import choose_data_dir
    return choose_data_dir()[0] / "katuwang.sqlite3"


def get_db():
    if "db" not in g:
        database_path = Path(current_app.config["DATABASE"])
        database_path.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(database_path, timeout=30)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA busy_timeout = 30000")
        g.db = db
    return g.db


def close_db(error=None):
    db = g.pop("db", None)
    if db is not None:
        if error is not None:
            db.rollback()
        db.close()



SCHEMA_VERSION = 2


def create_schema(db):
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS records (
            store TEXT NOT NULL,
            id TEXT NOT NULL,
            data TEXT NOT NULL CHECK (json_valid(data)),
            PRIMARY KEY (store, id)
        )
        """
    )
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS classes (
            id TEXT PRIMARY KEY NOT NULL,
            school_year TEXT,
            grade TEXT,
            section TEXT,
            adviser TEXT,
            extra TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra))
        )
        """
    )
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS learners (
            id TEXT PRIMARY KEY NOT NULL,
            class_id TEXT,
            last_name TEXT,
            first_name TEXT,
            middle_name TEXT,
            lrn TEXT,
            sex TEXT,
            extra TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra))
        )
        """
    )
    db.execute("CREATE INDEX IF NOT EXISTS idx_classes_school_year ON classes(school_year)")
    db.execute("CREATE INDEX IF NOT EXISTS idx_learners_class_id ON learners(class_id)")
    db.execute("CREATE INDEX IF NOT EXISTS idx_learners_lrn ON learners(lrn)")
    for store, indexes in STORE_INDEXES.items():
        if store in TABLES:
            continue
        for index_name, key_path in indexes.items():
            db.execute(
                f"CREATE INDEX IF NOT EXISTS idx_records_{store}_{index_name} "
                f"ON records(store, json_extract(data, '$.{key_path}'))"
            )


# ---- record <-> row ----
# A field goes into its column only when it is text (or missing). Numbers, true/false, lists and any field
# without a column stay in `extra`, so a record always comes back exactly as it was saved.

def split_record(store, record):
    spec = TABLES[store]
    values = {}
    extra = {}
    for key, value in record.items():
        column = spec["columns"].get(key)
        if key == "id":
            continue
        if column and isinstance(value, str):
            values[column] = value
        else:
            extra[key] = value
    return values, json.dumps(extra, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def join_record(store, row):
    spec = TABLES[store]
    record = {"id": row["id"]}
    for key, column in spec["columns"].items():
        if row[column] is not None:
            record[key] = row[column]
    record.update(json.loads(row["extra"]))
    return record


def save_record(db, store, record, merge=False):
    """Insert or replace one record. merge=True keeps an existing record untouched."""
    if store in TABLES:
        spec = TABLES[store]
        values, extra = split_record(store, record)
        names = ["id", *spec["columns"].values(), "extra"]
        params = [record["id"], *[values.get(c) for c in spec["columns"].values()], extra]
        marks = ", ".join("?" for _ in names)
        if merge:
            verb = "INSERT OR IGNORE"
            tail = ""
        else:
            verb = "INSERT"
            tail = " ON CONFLICT(id) DO UPDATE SET " + ", ".join(f"{n} = excluded.{n}" for n in names[1:])
        db.execute(f"{verb} INTO {spec['table']}({', '.join(names)}) VALUES ({marks}){tail}", params)
    else:
        data = json.dumps(record, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        if merge:
            db.execute("INSERT OR IGNORE INTO records(store, id, data) VALUES (?, ?, ?)", (store, record["id"], data))
        else:
            db.execute(
                "INSERT INTO records(store, id, data) VALUES (?, ?, ?) "
                "ON CONFLICT(store, id) DO UPDATE SET data = excluded.data",
                (store, record["id"], data),
            )


def list_records(db, store, index_name=None, value=None):
    if store in TABLES:
        spec = TABLES[store]
        where, params = "", []
        if index_name:
            key = STORE_INDEXES[store][index_name]
            where, params = f" WHERE {spec['columns'][key]} IS ?", [value]
        rows = db.execute(f"SELECT * FROM {spec['table']}{where} ORDER BY id", params).fetchall()
        return [join_record(store, r) for r in rows]
    if index_name:
        key = STORE_INDEXES[store][index_name]
        rows = db.execute(
            f"SELECT data FROM records WHERE store = ? AND json_extract(data, '$.{key}') IS ? ORDER BY id",
            (store, value),
        )
    else:
        rows = db.execute("SELECT data FROM records WHERE store = ? ORDER BY id", (store,))
    return [json.loads(r["data"]) for r in rows]


def upgrade_from_v1(db):
    """Version 1 kept everything as JSON in `records`. Move classes and learners into their own tables."""
    for store in TABLES:
        rows = db.execute("SELECT data FROM records WHERE store = ?", (store,)).fetchall()
        for row in rows:
            record = json.loads(row["data"])
            if isinstance(record, dict) and isinstance(record.get("id"), str) and record["id"]:
                save_record(db, store, record, merge=True)
        db.execute("DELETE FROM records WHERE store = ?", (store,))


def init_db(app):
    app.teardown_appcontext(close_db)
    with app.app_context():
        db = get_db()
        db.execute("PRAGMA journal_mode = WAL")
        db.execute("PRAGMA synchronous = FULL")  # a power cut must not lose what was just typed
        version = db.execute("PRAGMA user_version").fetchone()[0]
        db.execute("BEGIN IMMEDIATE")
        try:
            create_schema(db)
            if version < 2:
                upgrade_from_v1(db)
            db.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
            db.commit()
        except Exception:
            db.rollback()
            raise

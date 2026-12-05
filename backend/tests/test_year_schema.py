"""A5: the year schema, tested against the REAL migrations (not the draft in design/). Backend only.

Groups: delete cascades, UNIQUE and LRN rules, CHECK values, types (STRICT), JSON shape, same-class rules, the `pref` table,
the upgrade of a version-1 file that already holds data, and the read-only guarantee."""

import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from backend.app import create_app
from backend.app.appdb import connect, run_migrations
from backend.app.years import open_year_file
from backend.app.yearschema import YEAR_MIGRATIONS, YEAR_REBUILD_STEPS, YEAR_SCHEMA_VERSION

LRN = "123456789012"
INJECTION = "x'); DROP TABLE class;--"


def make_year(path, upto=None):
    db = connect(path)
    run_migrations(db, YEAR_MIGRATIONS, upto or YEAR_SCHEMA_VERSION, "t", None, YEAR_REBUILD_STEPS)
    db.execute("INSERT INTO teacher(id) VALUES (1)")
    return db


class Base(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name)
        self.db = make_year(self.folder / "y.db")
        self.addCleanup(self.temp.cleanup)
        self.addCleanup(self.db.close)

    def run_sql(self, sql, *args):
        return self.db.execute(sql, args)

    def refuses(self, sql, *args):
        with self.assertRaises(sqlite3.IntegrityError, msg=sql):
            self.db.execute(sql, args)

    def count(self, table, where="1", *args):
        return self.db.execute(f"SELECT count(*) FROM {table} WHERE {where}", args).fetchone()[0]

    def cls(self, id="c1", grade="7", section="A"):
        self.run_sql("INSERT INTO class(id, grade, section, adviser) VALUES (?, ?, ?, 'Ms. Cruz')", id, grade, section)

    def learner(self, id="l1", cls="c1", last="Santos", first="Ana", lrn=""):
        self.run_sql("INSERT INTO learner(id, class_id, last_name, first_name, lrn) VALUES (?, ?, ?, ?, ?)", id, cls, last, first, lrn)

    def mk_test(self, id="t1", cls="c1"):
        self.run_sql("INSERT INTO test(id, class_id, updated) VALUES (?, ?, 'now')", id, cls)

    def part(self, id="p1", test="t1", pos=0):
        self.run_sql("INSERT INTO test_part(id, test_id, pos, type, count, points) VALUES (?, ?, ?, 'mc', 5, 1)", id, test, pos)

    def score(self, id="s1", test="t1", learner="l1"):
        self.run_sql("INSERT INTO score(id, test_id, learner_id, updated) VALUES (?, ?, ?, 'now')", id, test, learner)

    def ecr(self, id="e1", cls="c1", subject="Math"):
        self.run_sql("INSERT INTO ecr_record(id, class_id, subject, weights, split, terms_used) VALUES (?, ?, ?, '[20,50,30]', '[30,30,40]', '[\"1\",\"2\",\"3\"]')", id, cls, subject)

    def desc(self, id="d1", cls="c1"):
        self.run_sql("INSERT INTO desc_record(id, class_id, subject, terms_used) VALUES (?, ?, 'Language', '[\"1\"]')", id, cls)
        self.run_sql("INSERT INTO desc_competency(desc_id, term, comp_id, pos, name) VALUES (?, '1', 'c1', 0, 'Names colors')", id)

    def everything(self):
        """One class with a full set of rows in every table."""
        self.cls(); self.learner(); self.learner("l2", last="Reyes", first="Ben", lrn=LRN)
        self.mk_test(); self.part()
        self.run_sql("INSERT INTO test_key VALUES ('t1', 1, 'A', NULL)")
        self.run_sql("INSERT INTO test_set_order VALUES ('t1', 'B', 'p1', '[2,1,0]')")
        self.run_sql("INSERT INTO test_competency(id, test_id, pos, name) VALUES ('k1', 't1', 0, 'Adds')")
        self.score(); self.run_sql("INSERT INTO score_page VALUES ('s1', 1, 4, 5, 'page1.jpg', 'now', 0)")
        self.run_sql("INSERT INTO score_answer VALUES ('s1', 1, 'A', 'ok', 1, 0)")
        self.run_sql("INSERT INTO scan VALUES ('sc1', 't1', '{}')")
        self.ecr(); self.run_sql("INSERT INTO ecr_column VALUES ('e1', '1', 'ww', 0, '10', 'Quiz 1', 't1')")
        self.run_sql("INSERT INTO ecr_score VALUES ('e1', '1', 'l1', 'ww', 0, '9')")
        self.desc(); self.run_sql("INSERT INTO desc_mark VALUES ('d1', '1', 'c1', 'l1', 'D')")
        self.run_sql("INSERT INTO pref VALUES ('lastClass', '\"c1\"')")


class Cascades(Base):
    TABLES = ["learner", "test", "test_part", "test_key", "test_set_order", "test_competency", "score", "score_page", "score_answer",
              "scan", "ecr_record", "ecr_column", "ecr_score", "desc_record", "desc_competency", "desc_mark"]

    def test_deleting_a_class_removes_everything_under_it(self):
        self.everything()
        for t in self.TABLES:
            self.assertGreater(self.count(t), 0, t)
        self.run_sql("DELETE FROM class WHERE id = 'c1'")
        for t in self.TABLES:
            self.assertEqual(self.count(t), 0, t)
        self.assertEqual(self.count("pref"), 1)       # pref points at nothing by key, it is not a child
        self.assertEqual(self.count("teacher"), 1)
        self.assertEqual(self.db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_other_classes_are_untouched(self):
        self.everything(); self.cls("c2", "8", "B"); self.learner("m1", "c2", "Lim", "Kai"); self.mk_test("t2", "c2")
        self.run_sql("DELETE FROM class WHERE id = 'c1'")
        self.assertEqual((self.count("learner"), self.count("test")), (1, 1))

    def test_deleting_a_learner_removes_their_marks_only(self):
        self.everything(); self.run_sql("DELETE FROM learner WHERE id = 'l1'")
        for t in ("score", "score_page", "score_answer", "ecr_score", "desc_mark"):
            self.assertEqual(self.count(t), 0, t)
        self.assertEqual((self.count("learner"), self.count("test"), self.count("ecr_column")), (1, 1, 1))

    def test_deleting_a_test_unlinks_the_ecr_column_and_keeps_it(self):
        self.everything(); self.run_sql("DELETE FROM test WHERE id = 't1'")
        self.assertEqual(self.count("ecr_column"), 1)
        self.assertIsNone(self.run_sql("SELECT test_id FROM ecr_column").fetchone()[0])
        for t in ("test_part", "test_key", "test_set_order", "test_competency", "score", "scan"):
            self.assertEqual(self.count(t), 0, t)
        self.assertEqual(self.count("ecr_score"), 1)  # typed scores are the teacher's own

    def test_deleting_a_part_removes_its_shuffle_rows(self):
        self.everything(); self.run_sql("DELETE FROM test_part WHERE id = 'p1'")
        self.assertEqual(self.count("test_set_order"), 0)
        self.assertEqual(self.count("test_key"), 1)

    def test_deleting_a_desc_competency_removes_its_marks(self):
        self.everything(); self.run_sql("DELETE FROM desc_competency WHERE comp_id = 'c1'")
        self.assertEqual(self.count("desc_mark"), 0)
        self.assertEqual(self.count("desc_record"), 1)

    def test_deleting_a_record_removes_columns_and_scores(self):
        self.everything(); self.run_sql("DELETE FROM ecr_record WHERE id = 'e1'")
        self.assertEqual((self.count("ecr_column"), self.count("ecr_score")), (0, 0))

    def test_children_need_a_parent(self):
        self.refuses("INSERT INTO learner(id, class_id, last_name, first_name) VALUES ('l1', 'nope', 'A', 'B')")
        self.cls(); self.refuses("INSERT INTO test(id, class_id, updated) VALUES ('t1', 'nope', 'now')")
        self.refuses("INSERT INTO score_page VALUES ('nope', 1, 1, 1, '', 'now', 0)")
        self.refuses("INSERT INTO desc_mark VALUES ('d9', '1', 'c1', 'l9', 'B')")

    def test_foreign_keys_are_on_for_every_connection(self):
        self.assertEqual(self.run_sql("PRAGMA foreign_keys").fetchone()[0], 1)
        opened = open_year_file(self.folder / "y.db")
        self.addCleanup(opened.close)
        self.assertEqual(opened.execute("PRAGMA foreign_keys").fetchone()[0], 1)


class UniqueAndLrn(Base):
    def test_class_unique_ignores_case(self):
        self.cls(); self.refuses("INSERT INTO class(id, grade, section) VALUES ('c2', '7', 'a')")
        self.run_sql("INSERT INTO class(id, grade, section) VALUES ('c2', '8', 'A')")   # another grade is fine

    def test_section_has_no_outer_spaces_and_is_not_empty(self):
        for bad in ("", " ", " A", "A ", "x" * 61):
            self.refuses("INSERT INTO class(id, grade, section) VALUES ('c9', '7', ?)", bad)

    def test_same_lrn_twice_in_a_class_is_refused_but_not_across_classes(self):
        self.cls(); self.cls("c2", "8", "B"); self.learner(lrn=LRN)
        self.refuses("INSERT INTO learner(id, class_id, last_name, first_name, lrn) VALUES ('l2', 'c1', 'A', 'B', ?)", LRN)
        self.learner("l3", "c2", lrn=LRN)

    def test_many_learners_may_have_no_lrn(self):
        self.cls()
        for i in range(5):
            self.learner(f"l{i}")
        self.assertEqual(self.count("learner"), 5)

    def test_lrn_shape(self):
        self.cls()
        for bad in ("12345", "12345678901", "1234567890123", "12345678901a", "12345678901 ", "12345678901\n", "١٢٣٤٥٦٧٨٩٠١٢", "１２３４５６７８９０１２"):
            self.refuses("INSERT INTO learner(id, class_id, last_name, first_name, lrn) VALUES ('x', 'c1', 'A', 'B', ?)", bad)
        self.learner("ok", lrn="000000000001")

    def test_test_part_position_unique(self):
        self.cls(); self.mk_test(); self.part()
        self.refuses("INSERT INTO test_part(id, test_id, pos, type, count, points) VALUES ('p2', 't1', 0, 'tf', 5, 1)")

    def test_one_score_per_learner_per_test(self):
        self.cls(); self.learner(); self.mk_test(); self.score()
        self.refuses("INSERT INTO score(id, test_id, learner_id, updated) VALUES ('s2', 't1', 'l1', 'now')")

    def test_record_subject_unique_per_class_ignoring_case(self):
        self.cls(); self.ecr(); self.refuses("INSERT INTO ecr_record(id, class_id, subject, weights, split, terms_used) VALUES ('e2', 'c1', 'MATH', '[1]', '[1]', '[]')")
        self.desc(); self.refuses("INSERT INTO desc_record(id, class_id, subject, terms_used) VALUES ('d2', 'c1', 'language', '[]')")

    def test_ids_cannot_be_null_empty_or_repeated(self):
        self.cls()
        self.refuses("INSERT INTO test(id, class_id, updated) VALUES (NULL, 'c1', 'now')")
        self.refuses("INSERT INTO test(id, class_id, updated) VALUES ('', 'c1', 'now')")
        self.refuses("INSERT INTO test(id, class_id, updated) VALUES (?, 'c1', 'now')", "x" * 101)
        self.mk_test(); self.refuses("INSERT INTO test(id, class_id, updated) VALUES ('t1', 'c1', 'now')")

    def test_one_teacher_row(self):
        self.refuses("INSERT INTO teacher(id) VALUES (2)")


class CheckValues(Base):
    def setUp(self):
        super().setUp(); self.cls(); self.learner(); self.mk_test(); self.part(); self.score()

    def test_class_and_learner_values(self):
        for g in ("0", "13", "k", "", "7 "):
            self.refuses("INSERT INTO class(id, grade, section) VALUES ('x', ?, 'Z')", g)
        for sex in ("m", "X", "Male"):
            self.refuses("INSERT INTO learner(id, class_id, last_name, first_name, sex) VALUES ('x', 'c1', 'A', 'B', ?)", sex)
        for bad in ("", "  ", "\t"):
            self.refuses("INSERT INTO learner(id, class_id, last_name, first_name) VALUES ('x', 'c1', ?, 'B')", bad)
            self.refuses("INSERT INTO learner(id, class_id, last_name, first_name) VALUES ('x', 'c1', 'A', ?)", bad)

    def test_test_values(self):
        for col, bad in (("term", "4"), ("term", ""), ("tos", "maybe"), ("sets", 0), ("sets", 5)):
            self.refuses(f"UPDATE test SET {col} = ? WHERE id = 't1'", bad)

    def test_part_values(self):
        for col, bad in (("type", "essay"), ("count", 0), ("count", 101), ("points", 0), ("points", -1), ("points", 100.5), ("choices", 1), ("choices", 5),
                         ("tag_style", "roman"), ("pool_size", 1), ("pool_size", 11), ("use_once", 2), ("pos", -1)):
            self.refuses(f"UPDATE test_part SET {col} = ? WHERE id = 'p1'", bad)

    def test_key_and_answer_values(self):
        self.refuses("INSERT INTO test_key VALUES ('t1', 0, 'A', NULL)")
        self.refuses("INSERT INTO test_key VALUES ('t1', 101, 'A', NULL)")
        self.refuses("INSERT INTO test_key VALUES ('t1', 1, 'ABC', NULL)")
        self.refuses("INSERT INTO test_key VALUES ('t1', 1, 'A', 'skip')")
        self.run_sql("INSERT INTO test_key VALUES ('t1', 1, 'A', 'bonus')")
        self.refuses("INSERT INTO score_answer VALUES ('s1', 1, ?, '', 1, 0)", "x" * 11)
        self.refuses("INSERT INTO score_answer VALUES ('s1', 1, 'A', '', 2, 0)")

    def test_score_values(self):
        for col, bad in (("score", -1), ("total", -0.5), ("set_no", "E"), ("complete", 2), ("status", "bad")):
            self.refuses(f"UPDATE score SET {col} = ? WHERE id = 's1'", bad)
        self.run_sql("UPDATE score SET score = NULL, total = 10 WHERE id = 's1'")        # not scored yet
        self.run_sql("UPDATE score SET score = 12, total = 10 WHERE id = 's1'")          # bonus items may go above the total: allowed on purpose
        self.refuses("INSERT INTO score_page VALUES ('s1', 0, 1, 1, '', 'now', 0)")
        self.refuses("INSERT INTO score_page VALUES ('s1', 1, -1, 1, '', 'now', 0)")
        self.refuses("INSERT INTO score_page VALUES ('s1', 1, 1, 1, ?, 'now', 0)", "f" * 256)

    def test_competency_level(self):
        self.refuses("INSERT INTO test_competency(id, test_id, pos, level) VALUES ('k', 't1', 0, 'Guessing')")
        self.refuses("INSERT INTO test_competency(id, test_id, pos, items) VALUES ('k', 't1', 0, ?)", "1," * 101)

    def test_ecr_values(self):
        self.ecr()
        self.refuses("INSERT INTO ecr_column VALUES ('e1', '4', 'ww', 0, '', '', NULL)")
        self.refuses("INSERT INTO ecr_column VALUES ('e1', '1', '', 0, '', '', NULL)")
        self.refuses("INSERT INTO ecr_column VALUES ('e1', '1', 'ww', -1, '', '', NULL)")
        self.refuses("INSERT INTO ecr_score VALUES ('e1', '1', 'l1', 'ww', 0, ?)", "9" * 13)
        self.refuses("INSERT INTO ecr_score VALUES ('e1', '9', 'l1', 'ww', 0, '9')")
        self.run_sql("INSERT INTO ecr_score VALUES ('e1', '1', 'l1', 'ww', 0, '17,5')")   # typed text is kept as typed

    def test_desc_values(self):
        self.desc()
        self.refuses("INSERT INTO desc_mark VALUES ('d1', '1', 'c1', 'l1', 'X')")
        self.refuses("INSERT INTO desc_mark VALUES ('d1', '1', 'zz', 'l1', 'B')")        # no such competency
        self.refuses("INSERT INTO desc_competency(desc_id, term, comp_id, pos, name) VALUES ('d1', '1', 'c2', 0, '  ')")
        self.refuses("INSERT INTO desc_competency(desc_id, term, comp_id, pos, name) VALUES ('d1', '5', 'c2', 0, 'x')")

    def test_blank_subjects(self):
        for bad in ("", "   "):
            self.refuses("INSERT INTO ecr_record(id, class_id, subject, weights, split, terms_used) VALUES ('x', 'c1', ?, '[1]', '[1]', '[]')", bad)
            self.refuses("INSERT INTO desc_record(id, class_id, subject, terms_used) VALUES ('x', 'c1', ?, '[]')", bad)


class Types(Base):
    """STRICT tables: SQLite no longer keeps 'abc' in a number column or 1.5 in a whole-number column."""

    def setUp(self):
        super().setUp(); self.cls(); self.learner(); self.mk_test(); self.part(); self.score()

    def test_text_in_number_columns(self):
        self.refuses("UPDATE score SET score = 'abc' WHERE id = 's1'")
        self.refuses("UPDATE score SET total = 'ten' WHERE id = 's1'")
        self.refuses("UPDATE test_part SET points = 'many' WHERE id = 'p1'")
        self.refuses("UPDATE test SET sets = 'two' WHERE id = 't1'")
        self.refuses("INSERT INTO score_page VALUES ('s1', 1, 'x', 1, '', 'now', 0)")

    def test_fractions_in_whole_number_columns(self):
        self.refuses("UPDATE test_part SET pos = 1.5 WHERE id = 'p1'")
        self.refuses("UPDATE test_part SET count = 2.5 WHERE id = 'p1'")
        self.refuses("INSERT INTO test_key VALUES ('t1', 1.5, 'A', NULL)")

    def test_numbers_in_text_columns_stay_text(self):
        self.run_sql("UPDATE test SET title = 12 WHERE id = 't1'")
        self.assertEqual(self.run_sql("SELECT typeof(title) FROM test").fetchone()[0], "text")

    def test_every_table_is_strict(self):
        names = [r[0] for r in self.run_sql("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")]
        strict = {r[1] for r in self.run_sql("PRAGMA table_list") if r[5] == 1}
        self.assertEqual(set(names) - strict, set())
        self.assertEqual(len(names), 21)


class JsonShape(Base):
    def setUp(self):
        super().setUp(); self.cls(); self.mk_test(); self.part()

    def test_shuffle_must_be_a_list(self):
        for bad in ("123", '"x"', "{}", "null", "not json", "[]"):
            self.refuses("INSERT INTO test_set_order VALUES ('t1', 'B', 'p1', ?)", bad)
        self.run_sql("INSERT INTO test_set_order VALUES ('t1', 'B', 'p1', '[3,1,2,0]')")

    def test_record_lists(self):
        base = "INSERT INTO ecr_record(id, class_id, subject, weights, split, terms_used, parts) VALUES ('x', 'c1', 'M', ?, ?, ?, ?)"
        self.run_sql(base, "[20,50,30]", "[30,30,40]", '["1","2","3"]', '["Music","Arts"]')
        self.run_sql("DELETE FROM ecr_record")
        for args in (("5", "[1]", "[]", "[]"), ("[1]", '"s"', "[]", "[]"), ("[1]", "[1]", "{}", "[]"), ("[1]", "[1]", "[]", "7"),
                     ("[]", "[1]", "[]", "[]"), ("[1]", "[1]", '["1","2","3","1"]', "[]")):
            self.refuses(base, *args)

    def test_desc_terms_and_scan_and_pref(self):
        self.refuses("INSERT INTO desc_record(id, class_id, subject, terms_used) VALUES ('x', 'c1', 'L', '3')")
        self.refuses("INSERT INTO scan VALUES ('x', 't1', 'not json')")
        self.refuses("INSERT INTO pref VALUES ('k', 'not json')")
        self.refuses("INSERT INTO pref VALUES ('', '1')")
        self.refuses("INSERT INTO pref VALUES (?, '1')", "k" * 61)


class SameClass(Base):
    def setUp(self):
        super().setUp()
        self.cls(); self.cls("c2", "8", "B")
        self.learner("l1", "c1"); self.learner("l2", "c2", "Lim", "Kai")
        self.mk_test("t1", "c1"); self.mk_test("t2", "c2"); self.part("p1", "t1")
        self.ecr("e1", "c1"); self.desc("d1", "c1")

    def test_score_needs_learner_and_test_of_one_class(self):
        self.refuses("INSERT INTO score(id, test_id, learner_id, updated) VALUES ('s', 't1', 'l2', 'now')")
        self.score("ok", "t1", "l1")
        self.refuses("UPDATE score SET learner_id = 'l2' WHERE id = 'ok'")
        self.refuses("UPDATE score SET test_id = 't2' WHERE id = 'ok'")

    def test_record_scores_and_marks(self):
        self.refuses("INSERT INTO ecr_score VALUES ('e1', '1', 'l2', 'ww', 0, '5')")
        self.run_sql("INSERT INTO ecr_score VALUES ('e1', '1', 'l1', 'ww', 0, '5')")
        self.refuses("UPDATE ecr_score SET learner_id = 'l2'")
        self.refuses("INSERT INTO desc_mark VALUES ('d1', '1', 'c1', 'l2', 'B')")
        self.run_sql("INSERT INTO desc_mark VALUES ('d1', '1', 'c1', 'l1', 'B')")
        self.refuses("UPDATE desc_mark SET learner_id = 'l2'")

    def test_column_link_to_a_test_of_another_class(self):
        self.refuses("INSERT INTO ecr_column VALUES ('e1', '1', 'ww', 0, '', '', 't2')")
        self.run_sql("INSERT INTO ecr_column VALUES ('e1', '1', 'ww', 0, '', '', 't1')")
        self.run_sql("INSERT INTO ecr_column VALUES ('e1', '1', 'ww', 1, '', '', NULL)")
        self.refuses("UPDATE ecr_column SET test_id = 't2' WHERE col_no = 0")

    def test_shuffle_row_needs_a_part_of_its_own_test(self):
        self.part("p2", "t2")
        self.refuses("INSERT INTO test_set_order VALUES ('t1', 'B', 'p2', '[1,0]')")
        self.run_sql("INSERT INTO test_set_order VALUES ('t1', 'B', 'p1', '[1,0]')")

    def test_moving_to_another_class_is_refused_only_when_rows_would_be_left_behind(self):
        self.run_sql("UPDATE learner SET class_id = 'c2' WHERE id = 'l1'")      # nothing hangs on it yet: allowed
        self.run_sql("UPDATE learner SET class_id = 'c1' WHERE id = 'l1'")
        self.score()
        self.refuses("UPDATE learner SET class_id = 'c2' WHERE id = 'l1'")
        self.refuses("UPDATE test SET class_id = 'c2' WHERE id = 't1'")
        self.run_sql("INSERT INTO ecr_score VALUES ('e1', '1', 'l1', 'ww', 0, '5')")
        self.refuses("UPDATE ecr_record SET class_id = 'c2' WHERE id = 'e1'")
        self.run_sql("INSERT INTO desc_mark VALUES ('d1', '1', 'c1', 'l1', 'B')")
        self.refuses("UPDATE desc_record SET class_id = 'c2' WHERE id = 'd1'")
        self.run_sql("UPDATE test SET title = 'renamed' WHERE id = 't1'")       # ordinary edits are not blocked


class PrefTable(Base):
    def test_values_round_trip(self):
        for key, value in (("lastClass", "\"c1\""), ("lastTerm", "\"2\""), ("printed", "{\"test\": \"t1\", \"sets\": [\"A\", \"B\"]}"), ("n", "3")):
            self.run_sql("INSERT INTO pref VALUES (?, ?)", key, value)
        self.assertEqual(json.loads(self.run_sql("SELECT value FROM pref WHERE key = 'printed'").fetchone()[0])["sets"], ["A", "B"])
        self.run_sql("INSERT INTO pref VALUES ('lastTerm', '\"3\"') ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        self.assertEqual(self.count("pref"), 4)

    def test_stale_ids_do_not_block_deleting_a_class(self):
        """pref holds the id of the last class as text, with no foreign key: deleting that class must still work."""
        self.cls(); self.run_sql("INSERT INTO pref VALUES ('lastClass', '\"c1\"')")
        self.run_sql("DELETE FROM class WHERE id = 'c1'")
        self.assertEqual(self.count("pref"), 1)


class TextIsData(Base):
    def test_injection_text_is_kept_as_text(self):
        self.cls(section=INJECTION[:50])
        self.learner(last=INJECTION, first="\u202e\x00evil" )
        self.run_sql("INSERT INTO pref VALUES (?, ?)", "k", json.dumps(INJECTION))
        self.assertEqual(self.run_sql("SELECT last_name FROM learner").fetchone()[0], INJECTION)
        self.assertEqual(self.count("class"), 1)
        self.assertEqual(json.loads(self.run_sql("SELECT value FROM pref").fetchone()[0]), INJECTION)

    def test_unicode_names(self):
        self.cls(); self.learner(last="Dela Peña", first="Niño 😀")
        self.assertEqual(self.run_sql("SELECT first_name FROM learner").fetchone()[0], "Niño 😀")


class Upgrade(unittest.TestCase):
    """A year file made by A4 (version 1) is brought to version 2 with its data, a backup is taken, and bad rows stop the upgrade."""

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.folder = Path(self.temp.name); self.path = self.folder / "y.db"
        self.app = create_app({"TESTING": True, "DATABASE": str(self.folder / "t.sqlite3"), "AUTH_SCRYPT_N": 16})
        ctx = self.app.app_context(); ctx.push(); self.addCleanup(ctx.pop)      # open_year_file finds the backups folder through the app
        self.db = make_year(self.path, upto=1); self.addCleanup(self.db.close)

    def fill(self):
        db = self.db
        db.execute("UPDATE teacher SET teacher_name = 'Maria Cruz', designation = 'Teacher III'")
        db.execute("INSERT INTO class(id, grade, section, adviser) VALUES ('c1', '7', 'A', 'Ms. Cruz')")
        db.execute("INSERT INTO learner(id, class_id, last_name, first_name, lrn, sex) VALUES ('l1', 'c1', 'Santos', 'Ana', ?, 'F')", (LRN,))
        db.execute("INSERT INTO test(id, class_id, title, updated) VALUES ('t1', 'c1', 'Quiz 1', 'now')")
        db.execute("INSERT INTO test_part(id, test_id, pos, type, count, points) VALUES ('p1', 't1', 0, 'mc', 5, 1.5)")
        db.execute("INSERT INTO test_set_order VALUES ('t1', 'B', 'p1', '[1,0]')")
        db.execute("INSERT INTO score(id, test_id, learner_id, score, total, updated) VALUES ('s1', 't1', 'l1', 4.5, 5, 'now')")
        db.execute("INSERT INTO score_answer VALUES ('s1', 1, 'A', 'ok', 1, 0)")
        db.execute("INSERT INTO ecr_record(id, class_id, subject, weights, split, terms_used) VALUES ('e1', 'c1', 'Math', '[20,50,30]', '[30,30,40]', '[\"1\"]')")
        db.execute("INSERT INTO ecr_column VALUES ('e1', '1', 'ww', 0, '10', 'Q1', 't1')")
        db.execute("INSERT INTO pref VALUES ('lastClass', '\"c1\"')")

    def test_migration_3_adds_ethnicity_and_keeps_learners(self):
        self.fill(); self.db.close()
        upgraded = open_year_file(self.path); self.addCleanup(upgraded.close)
        self.assertEqual(upgraded.execute("SELECT ethnicity FROM learner").fetchone()[0], "")
        upgraded.execute("UPDATE learner SET ethnicity = 'IP'")
        upgraded.execute("UPDATE learner SET ethnicity = 'Ata-Manobo'")   # migration 4: the ethnic group as written
        with self.assertRaises(sqlite3.IntegrityError):
            upgraded.execute("UPDATE learner SET ethnicity = ?", ("x" * 61,))

    def test_version_one_file_keeps_its_data(self):
        self.fill(); self.db.close()
        upgraded = open_year_file(self.path); self.addCleanup(upgraded.close)
        self.assertEqual(upgraded.execute("PRAGMA user_version").fetchone()[0], 5)
        self.assertEqual(upgraded.execute("SELECT teacher_name FROM teacher").fetchone()[0], "Maria Cruz")
        self.assertEqual(upgraded.execute("SELECT lrn, sex FROM learner").fetchone()[:], (LRN, "F"))
        self.assertEqual(upgraded.execute("SELECT points FROM test_part").fetchone()[0], 1.5)
        self.assertEqual(upgraded.execute("SELECT score FROM score").fetchone()[0], 4.5)
        self.assertEqual(upgraded.execute("SELECT test_id FROM ecr_column").fetchone()[0], "t1")
        for t in ("test_set_order", "score_answer", "pref"):
            self.assertEqual(upgraded.execute(f"SELECT count(*) FROM {t}").fetchone()[0], 1, t)
        self.assertEqual(upgraded.execute("PRAGMA foreign_key_check").fetchall(), [])
        self.assertEqual(upgraded.execute("PRAGMA foreign_keys").fetchone()[0], 1)
        self.assertEqual(upgraded.execute("PRAGMA integrity_check").fetchone()[0], "ok")

    def test_upgraded_file_has_the_new_rules_and_cascades(self):
        self.fill(); self.db.close()
        upgraded = open_year_file(self.path); self.addCleanup(upgraded.close)
        with self.assertRaises(sqlite3.IntegrityError):
            upgraded.execute("UPDATE score SET score = 'abc'")
        upgraded.execute("DELETE FROM class WHERE id = 'c1'")
        for t in ("learner", "test", "score", "ecr_record", "ecr_column", "test_set_order"):
            self.assertEqual(upgraded.execute(f"SELECT count(*) FROM {t}").fetchone()[0], 0, t)

    def test_fresh_and_upgraded_schemas_are_the_same(self):
        fresh = make_year(self.folder / "fresh.db"); self.addCleanup(fresh.close)
        self.db.close(); upgraded = open_year_file(self.path); self.addCleanup(upgraded.close)
        def shape(db):
            rows = db.execute("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").fetchall()
            return [tuple(" ".join((x or "").split()).replace('"', "") for x in r) for r in rows]
        self.assertEqual(shape(fresh), shape(upgraded))

    def test_a_row_that_breaks_a_new_rule_stops_the_upgrade_and_changes_nothing(self):
        self.fill()
        self.db.execute("UPDATE score SET score = 'abc'")      # allowed by version 1; version 2 cannot hold it
        self.db.close()
        with self.assertRaises(Exception):
            open_year_file(self.path)
        check = sqlite3.connect(self.path); self.addCleanup(check.close)
        self.assertEqual(check.execute("PRAGMA user_version").fetchone()[0], 1)
        self.assertEqual(check.execute("SELECT score FROM score").fetchone()[0], "abc")
        self.assertEqual(check.execute("SELECT count(*) FROM learner").fetchone()[0], 1)
        self.assertEqual(check.execute("SELECT count(*) FROM sqlite_master WHERE name LIKE 'new\\_%' ESCAPE '\\'").fetchone()[0], 0)

    def test_a_row_pointing_at_nothing_stops_the_upgrade(self):
        self.fill()
        self.db.execute("PRAGMA foreign_keys = OFF"); self.db.execute("INSERT INTO score_page VALUES ('ghost', 1, 1, 1, '', 'now', 0)"); self.db.close()
        with self.assertRaises(Exception):
            open_year_file(self.path)
        check = sqlite3.connect(self.path); self.addCleanup(check.close)
        self.assertEqual(check.execute("PRAGMA user_version").fetchone()[0], 1)

    def test_a_cross_class_row_from_version_one_is_kept_not_lost(self):
        """Version 1 let a score join a learner and a test of different classes. Triggers only judge NEW writes, so the old row is kept
        (data is never dropped by an upgrade); it only blocks moving that learner or test to another class."""
        self.fill()
        self.db.execute("INSERT INTO class(id, grade, section) VALUES ('c2', '8', 'B')")
        self.db.execute("INSERT INTO learner(id, class_id, last_name, first_name) VALUES ('l2', 'c2', 'Lim', 'Kai')")
        self.db.execute("INSERT INTO score(id, test_id, learner_id, updated) VALUES ('odd', 't1', 'l2', 'now')"); self.db.close()
        upgraded = open_year_file(self.path); self.addCleanup(upgraded.close)
        self.assertEqual(upgraded.execute("SELECT count(*) FROM score").fetchone()[0], 2)

    def test_upgrade_takes_a_backup_first_and_a_current_file_does_not(self):
        self.fill(); self.db.close()
        open_year_file(self.path).close()
        backups = list((self.folder / "backups").glob("y-before-v2-*.db"))
        self.assertEqual(len(backups), 1)
        old = sqlite3.connect(backups[0]); self.addCleanup(old.close)
        self.assertEqual(old.execute("PRAGMA user_version").fetchone()[0], 1)      # the copy is the version-1 file, with its data
        self.assertEqual(old.execute("SELECT count(*) FROM learner").fetchone()[0], 1)
        open_year_file(self.path).close()
        self.assertEqual(len(list((self.folder / "backups").glob("y-before-*.db"))), 1)   # no second copy when nothing changes


class OldSqlite(Base):
    def test_old_sqlite_is_refused_with_a_clear_message(self):
        from unittest import mock
        import sys
        years = sys.modules["backend.app.years"]      # `backend.app.years` as an attribute is the Blueprint
        with mock.patch.object(years.sqlite3, "sqlite_version_info", (3, 31, 1)), mock.patch.object(years.sqlite3, "sqlite_version", "3.31.1"):
            with self.assertRaises(years.YearError) as caught:
                years.open_year_file(self.folder / "y.db")
        self.assertEqual(caught.exception.code, "sqlite_too_old")
        self.assertIn("3.37", caught.exception.message)


class ReadOnly(Base):
    def test_read_only_open_cannot_write_or_delete(self):
        self.cls(); self.db.close()
        ro = open_year_file(self.folder / "y.db", write=False); self.addCleanup(ro.close)
        for sql in ("INSERT INTO class(id, grade, section) VALUES ('c2', '8', 'B')", "DELETE FROM class", "UPDATE teacher SET teacher_name = 'x'",
                    "CREATE TABLE evil (a)", "DROP TABLE class", "PRAGMA user_version = 9"):
            with self.assertRaises(sqlite3.Error, msg=sql):
                ro.execute(sql)
        self.assertEqual(ro.execute("SELECT count(*) FROM class").fetchone()[0], 1)
        self.db = connect(self.folder / "y.db")


class Indexes(Base):
    def test_every_foreign_key_column_has_an_index_or_is_a_key_prefix(self):
        """A delete of a parent must not scan a whole child table. A child column is covered if it leads an index or the primary key."""
        missing = []
        for (table,) in self.run_sql("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").fetchall():
            fks = self.run_sql(f"PRAGMA foreign_key_list({table})").fetchall()
            led = set()
            for idx in self.run_sql(f"PRAGMA index_list({table})").fetchall():
                led.add(self.run_sql(f"PRAGMA index_info({idx[1]})").fetchall()[0][2])
            pk = [r[1] for r in sorted(self.run_sql(f"PRAGMA table_info({table})").fetchall(), key=lambda r: r[5]) if r[5]]
            if pk:
                led.add(pk[0])
            for fk in fks:
                if fk[1] == 0 and fk[3] not in led:     # first column of each foreign key (a composite key is searched by its first column)
                    missing.append((table, fk[3]))
        self.assertEqual(missing, [])


if __name__ == "__main__":
    unittest.main()

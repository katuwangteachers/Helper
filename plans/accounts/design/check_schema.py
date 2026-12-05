"""A1: loads both draft schemas into SQLite and proves the rules (foreign keys, cascades, checks, uniques). Run: python3 -I check_schema.py"""
import sqlite3, pathlib
here = pathlib.Path(__file__).resolve().parent
def open_db(sql):
    db = sqlite3.connect(":memory:"); db.execute("PRAGMA foreign_keys=ON")
    db.executescript((here / sql).read_text()); return db
def bad(db, sql, args=()):
    try: db.execute(sql, args)
    except sqlite3.IntegrityError: return True
    return False
n = 0
def ok(cond, msg):
    global n; n += 1; assert cond, msg; print("ok", n, msg)

a = open_db("schema-app.sql")
ok(bad(a, "INSERT INTO account(id,username,pw_hash,pw_salt,pw_params,created_at,updated_at) VALUES (2,'katuwang',x'00',x'00','{}','t','t')"), "account: only row id 1")
ok(not bad(a, "INSERT INTO account(id,username,pw_hash,pw_salt,pw_params,created_at,updated_at) VALUES (1,'katuwang',x'00',x'00','{}','t','t')"), "account: factory row inserts (must_change=1)")
ok(bad(a, "UPDATE account SET must_change=0 WHERE id=1"), "account: cannot finish setup without locking the username")
ok(not bad(a, "UPDATE account SET must_change=0, username_locked=1, username='mrs.reyes' WHERE id=1"), "account: setup finishes with a locked username")
ok(bad(a, "INSERT INTO school_year(label,file,created_at) VALUES ('2026','sy-0001.db','t')"), "year: bad label rejected")
ok(bad(a, "INSERT INTO school_year(label,file,created_at) VALUES ('2026-2027','../../evil.db','t')"), "year: file name must be generated (path trick rejected)")
ok(not bad(a, "INSERT INTO school_year(label,file,created_at) VALUES ('2026-2027','sy-0001.db','t')"), "year: good row")
ok(bad(a, "INSERT INTO school_year(label,file,created_at) VALUES ('2026-2027','sy-0002.db','t')"), "year: label unique")
ok(bad(a, "INSERT INTO audit(at,action) VALUES ('t','drop table')"), "audit: only known actions")
ok(bad(a, "INSERT INTO setting(key,value) VALUES ('k','not json')"), "setting: value must be JSON")
a.execute("INSERT INTO school_year(label,file,carried_from,created_at) VALUES ('2027-2028','sy-0002.db',1,'t')")
a.execute("DELETE FROM school_year WHERE id=1")
ok(a.execute("SELECT carried_from FROM school_year WHERE id=2").fetchone()[0] is None, "year: deleting a year unlinks 'carried_from' only")

y = open_db("schema-year.sql")
y.execute("INSERT INTO class(id,grade,section) VALUES ('c1','6','Mabini')")
ok(bad(y, "INSERT INTO class(id,grade,section) VALUES ('c2','6','MABINI')"), "class: same grade+section in any case is refused")
ok(bad(y, "INSERT INTO class(id,grade,section) VALUES ('c3','13','X')"), "class: grade must be K or 1 to 12")
ok(bad(y, "INSERT INTO learner(id,class_id,last_name,first_name) VALUES ('l0','nope','A','B')"), "learner: needs a real class (foreign key)")
y.execute("INSERT INTO learner(id,class_id,last_name,first_name,lrn,sex) VALUES ('l1','c1','Cruz','Ana','123456789012','F')")
y.execute("INSERT INTO learner(id,class_id,last_name,first_name) VALUES ('l2','c1','Reyes','Ben')")
ok(bad(y, "INSERT INTO learner(id,class_id,last_name,first_name,lrn) VALUES ('l3','c1','X','Y','123456789012')"), "learner: LRN unique inside a class")
ok(bad(y, "INSERT INTO learner(id,class_id,last_name,first_name,lrn) VALUES ('l4','c1','X','Y','12345')"), "learner: LRN must be 12 digits")
ok(bad(y, "INSERT INTO learner(id,class_id,last_name,first_name,lrn) VALUES ('l5','c1','X','Y','12345678901a')"), "learner: LRN digits only")
y.execute("INSERT INTO learner(id,class_id,last_name,first_name) VALUES ('l6','c1','X','Y')")
y.execute("INSERT INTO learner(id,class_id,last_name,first_name) VALUES ('l7','c1','X2','Y2')")
ok(True, "learner: many learners without an LRN are fine")
ok(bad(y, "INSERT INTO learner(id,class_id,last_name,first_name,sex) VALUES ('l8','c1','X','Y','Z')"), "learner: sex is M, F or empty")
y.execute("INSERT INTO test(id,class_id,updated) VALUES ('t1','c1','t')")
ok(bad(y, "INSERT INTO test(id,class_id,term,updated) VALUES ('t2','c1','4','t')"), "test: term 1 to 3")
y.execute("INSERT INTO test_part(id,test_id,pos,type,count,points) VALUES ('p1','t1',0,'mc',10,1)")
ok(bad(y, "INSERT INTO test_part(id,test_id,pos,type,count,points) VALUES ('p2','t1',0,'tf',5,1)"), "part: position unique in a test")
ok(bad(y, "INSERT INTO test_part(id,test_id,pos,type,count,points) VALUES ('p3','t1',1,'essay',5,1)"), "part: type must be mc, tf or pool")
ok(bad(y, "INSERT INTO test_part(id,test_id,pos,type,count,points) VALUES ('p4','t1',1,'mc',0,1)"), "part: at least 1 item")
ok(bad(y, "INSERT INTO test_part(id,test_id,pos,type,count,points) VALUES ('p5','t1',1,'mc',5,0)"), "part: points above 0")
y.execute("INSERT INTO test_key(test_id,item_no,answer) VALUES ('t1',1,'A')")
y.execute("INSERT INTO test_set_order(test_id,set_no,part_id,perm) VALUES ('t1','B','p1','[2,1,3]')")
ok(bad(y, "INSERT INTO test_set_order(test_id,set_no,part_id,perm) VALUES ('t1','A','p1','[1]')"), "set order: only sets B to D")
y.execute("INSERT INTO score(id,test_id,learner_id,updated) VALUES ('s1','t1','l1','t')")
ok(bad(y, "INSERT INTO score(id,test_id,learner_id,updated) VALUES ('s2','t1','l1','t')"), "score: one per learner per test")
ok(bad(y, "INSERT INTO score(id,test_id,learner_id,score,updated) VALUES ('s3','t1','l2',-1,'t')"), "score: not negative")
y.execute("INSERT INTO score_page(score_id,page,total,at) VALUES ('s1',1,10,'t')")
y.execute("INSERT INTO score_answer(score_id,item_no,answer) VALUES ('s1',1,'A')")
y.execute("INSERT INTO ecr_record(id,class_id,subject,weights,split,terms_used) VALUES ('e1','c1','Math','[20,50,30]','[30,30,40]','[\"1\"]')")
y.execute("INSERT INTO ecr_column(ecr_id,term,comp_key,col_no,test_id) VALUES ('e1','1','ww',0,'t1')")
y.execute("INSERT INTO ecr_score(ecr_id,term,learner_id,comp_key,col_no,value) VALUES ('e1','1','l1','ww',0,'17.5')")
ok(bad(y, "INSERT INTO ecr_score(ecr_id,term,learner_id,comp_key,col_no,value) VALUES ('e1','1','ghost','ww',1,'1')"), "ecr score: learner must exist")
y.execute("INSERT INTO desc_record(id,class_id,subject,terms_used) VALUES ('d1','c1','Language','[\"1\"]')")
y.execute("INSERT INTO desc_competency(desc_id,term,comp_id,pos,name) VALUES ('d1','1','c1',0,'Listens')")
y.execute("INSERT INTO desc_mark(desc_id,term,comp_id,learner_id,level) VALUES ('d1','1','c1','l1','B')")
ok(bad(y, "INSERT INTO desc_mark(desc_id,term,comp_id,learner_id,level) VALUES ('d1','1','c1','l2','Z')"), "desc mark: level B, D or C")
ok(bad(y, "INSERT INTO desc_mark(desc_id,term,comp_id,learner_id,level) VALUES ('d1','1','nope','l2','B')"), "desc mark: competency must exist")

# injection-shaped text is only ever data
evil = "x'); DROP TABLE learner;--"
y.execute("INSERT INTO learner(id,class_id,last_name,first_name) VALUES (?,?,?,?)", ("l9", "c1", evil, "Q"))
ok(y.execute("SELECT last_name FROM learner WHERE id='l9'").fetchone()[0] == evil and y.execute("SELECT count(*) FROM learner").fetchone()[0] == 5, "parameters keep injection text as plain data")

# deleting a test unlinks the ECR column, deleting a learner removes their scores, deleting the class removes everything
y.execute("DELETE FROM test WHERE id='t1'")
ok(y.execute("SELECT count(*) FROM score").fetchone()[0] == 0 and y.execute("SELECT count(*) FROM test_part").fetchone()[0] == 0
   and y.execute("SELECT count(*) FROM score_page").fetchone()[0] == 0 and y.execute("SELECT count(*) FROM score_answer").fetchone()[0] == 0, "delete test: parts, key, scores, pages, answers go too")
ok(y.execute("SELECT test_id FROM ecr_column").fetchone()[0] is None, "delete test: the ECR column is only unlinked")
y.execute("DELETE FROM learner WHERE id='l1'")
ok(y.execute("SELECT count(*) FROM ecr_score").fetchone()[0] == 0 and y.execute("SELECT count(*) FROM desc_mark").fetchone()[0] == 0, "delete learner: their record scores and marks go too")
y.execute("DELETE FROM class WHERE id='c1'")
ok(all(y.execute(f"SELECT count(*) FROM {t}").fetchone()[0] == 0 for t in ("learner","test","ecr_record","ecr_column","desc_record","desc_competency")), "delete class: everything under it goes in one step")
ok(y.execute("PRAGMA foreign_key_check").fetchall() == [], "foreign_key_check is clean")
ok(bad(y, "INSERT INTO pref(key,value) VALUES ('lastTerm','oops')"), "pref: value must be JSON")
print(f"\nall {n} checks passed")

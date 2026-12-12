"""Local test only. Catalog updates must preserve owner edits and archives."""
from pathlib import Path
import sqlite3
import json
base = Path(__file__).resolve().parents[1] / "anything-co"
db = sqlite3.connect(":memory:")
db.executescript((base / "migrations/0001_site.sql").read_text())
sql = (base / "migrations/0005_anything_ai.sql").read_text()
db.executescript(sql)
assert not db.execute("SELECT * FROM site").fetchall()
content = json.loads((base / "src/default.json").read_text())
ai = content["products"].pop(0)
content["heading"] = "A custom site"
content["products"].append({"title":"Owner's project", "description":'“Plan”', "url":"https://example.org/"})
db.execute("INSERT INTO site VALUES(1,?,8)", (json.dumps(content),))
for _ in range(2):
    db.executescript(sql)
saved, rev = db.execute("SELECT content,revision FROM site").fetchone()
result = json.loads(saved)
assert result["products"].pop(0) == ai and result == content and rev == 9
print("Verified additive catalog migration, idempotence and owner edits.")

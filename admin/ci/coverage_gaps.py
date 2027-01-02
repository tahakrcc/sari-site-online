"""Match JaCoCo line and branch misses with the exact Java source under test."""
import json
from pathlib import Path
from xml.etree import ElementTree

TARGET = Path("backend/target")
SOURCE = Path("backend/src/main/java")

def inspect():
    xml = ElementTree.parse(TARGET / "site/jacoco/jacoco.xml")
    gaps = []
    for package in xml.iter("package"):
        for file in package.findall("sourcefile"):
            path = SOURCE / package.get("name") / file.get("name")
            lines = path.read_text(encoding="utf-8").splitlines()
            for row in file.findall("line"):
                number = int(row.get("nr"))
                missed = int(row.get("mb"))
                if missed or int(row.get("ci")) == 0:
                    gaps.append(dict(file=file.get("name"), line=number, branches=missed,
                                     code=lines[number-1].strip()))
    return gaps

if __name__ == "__main__":
    gaps = inspect()
    (TARGET/"coverage-gaps.json").write_text(json.dumps(gaps,indent=2,ensure_ascii=False))
    print(f"JaCoCo: {len(gaps)} eksik satır veya dal konumu.")

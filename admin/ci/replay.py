import json
import sys
from pathlib import Path

root=Path(sys.argv[1])
first,second=[json.loads((root/str(i)/"generation.json").read_text()) for i in (1,2)]
if not first["verified"] or not second["verified"] or first["commit"]!=second["commit"]:
    raise SystemExit("Çalışmalar doğrulanamadı.")
repeated=set(second["replayed"])
if not first["methods"] or not set(first["methods"]).issubset(repeated):
    raise SystemExit("İkinci birim aşamasında ajan testleri eksik.")
print("İkinci çalışmada geçen ajan testleri:",sorted(repeated))
(root/"replay.json").write_text(json.dumps(dict(commit=first["commit"],added=first["added"],
    replayed=sorted(repeated),passed=True),indent=2,ensure_ascii=False))

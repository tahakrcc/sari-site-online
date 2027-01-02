import base64
import csv
import json
import os
import sys
from html import escape
from pathlib import Path
from xml.etree import ElementTree

target = Path("backend/target")
target.mkdir(parents=True, exist_ok=True)
sha = os.getenv("GITHUB_SHA", "local")
phase = sys.argv[1] if len(sys.argv) > 1 else "local"
status = os.getenv("RESULT", "success")
run = os.getenv("GITHUB_RUN_ID")
url = "https://github.com/tahakrcc/sari-site-online/actions/runs/" + (run or "")
errors = []

def read(path):
    try:
        return json.loads(path.read_text()) if path.is_file() else {}
    except ValueError:
        errors.append(path.name + " okunamadı.")
        return {}

def suite(paths):
    results = []
    for path in paths:
        if not path.is_file():
            continue
        try:
            tests = ElementTree.parse(path).iter("testcase")
            for test in tests:
                passed = all(test.find(tag) is None for tag in ("skipped","error","failure"))
                results.append((test.get("name"),passed))
        except ElementTree.ParseError:
            errors.append(path.name + " eksik.")
    return results

folder = target / "surefire-reports"
agent = read(target / "agent.json")
diagnosis = read(target / "diagnosis.json")
stages = {
    "Web · Vitest": suite([target / "vitest.xml"]),
    "Java · JUnit": suite(folder.glob("TEST-*Test.xml")),
    "HTTP ve H2": suite(folder.glob("TEST-*ApiIT.xml")),
    "Chrome · Selenium": suite(folder.glob("TEST-*PanelE2E.xml")),
}
modules = {"campaigns":"Kampanya", "players":"Oyuncu", "support":"Destek", "market":"Pazar"}
for key, label in modules.items():
    stages["AI · " + label] = [(case["case"],case["passed"]) for case in agent.get("cases",[])
                              if case.get("module") == key]


def score(results):
    return f"{sum(ok for _,ok in results)}/{len(results)}" if results else "Çıktı yok"

def coverage(rows, field):
    covered = sum(int(row[field+"_COVERED"]) for row in rows)
    total = covered + sum(int(row[field+"_MISSED"]) for row in rows)
    return f"%{100*covered/total:.2f} ({covered}/{total})" if total else "—"

csv_path = target / "site/jacoco/jacoco.csv"
java = list(csv.DictReader(csv_path.read_text().splitlines())) if csv_path.exists() else []
web_files = read(Path("coverage/coverage-summary.json"))
web = web_files.get("total",{})
metrics = []
for label, rows in [("Java · tüm sınıflar",java),("Java · Rules",[r for r in java if r["CLASS"]=="Rules"])]:
    metrics.append((label,coverage(rows,"LINE"),coverage(rows,"BRANCH")))
def web_metric(values, key):
    if key not in values:
        return "—"
    item = values[key]
    return f"%{item['pct']} ({item['covered']}/{item['total']})"


metrics.append(("Web · Vitest V8", web_metric(web,"lines"), web_metric(web,"branches")))
web_keys = {"lines":"Satır", "branches":"Dal", "functions":"Fonksiyon", "statements":"İfade"}
web_metrics = [(label, web_metric(web, key)) for key,label in web_keys.items()]

for file,label in [("Login.tsx","Giriş"), ("BrokerageCampaigns.tsx","Kampanya"),
                   ("Community.tsx","Oyuncu ve destek"), ("demoSession.ts","Oturum"),
                   ("AddModel.tsx","Araç kataloğu"), ("TkCollectibles.tsx","Koleksiyonlar"),
                   ("TkChests.tsx","Sandık ayarları"), ("Moderation.tsx","Şikâyetler"),
                   ("Health.tsx","Operasyon sağlığı"), ("StorePurchases.tsx","Mağaza geçmişi")]:
    item = next((v for name,v in web_files.items() if Path(name).name == file), None)
    if item:
        metrics.append(("Web · " + label, web_metric(item,"lines"), web_metric(item,"branches")))

generated=read(target/"generation.json")
if not generated.get("verified") or generated.get("commit")!=sha:
    errors.append("Kalıcı ajan metotları doğrulanamadı.")
for key,minimum in [("Web · Vitest",150),("Java · JUnit",50),("HTTP ve H2",25),("Chrome · Selenium",35)]:
    if len(stages[key])<minimum:
        errors.append(key+" alt sınırın altında.")
if len(agent.get("cases",[]))<60:
    errors.append("60 AI senaryosu gerekli.")
checks = {}
if phase != "test":
    for key in (["deploy","container"] if phase == "deploy" else ["deploy"]):
        health = read(target / (key+"-health.json"))
        checks[key] = health == {"version":sha,"status":"ok","count":0}
    if not all(checks.values()):
        errors.append("Dağıtım sürümü doğrulanamadı.")
if not java or not web or not agent.get("passed") or agent.get("commit") != sha:
    errors.append("Kapsam veya AI doğrulaması eksik.")
if any(not results or not all(ok for _,ok in results) for results in stages.values()):
    errors.append("Eksik, atlanan veya başarısız test var.")
if status != "success":
    errors.append("İş akışı tamamlanamadı. İlk başarısız adımı inceleyin.")
title = "Kontrol gerekli" if errors else ("Testler geçti" if not checks else "Testler ve dağıtım doğrulandı")
all_tests = [item for group in stages.values() for item in group]

def table(headers,rows):
    head = "".join("<th>"+escape(label)+"</th>" for label in headers)
    body = "".join("<tr>"+"".join("<td>"+escape(str(value))+"</td>" for value in row)+"</tr>" for row in rows)
    return f"<div class=scroll><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>"

html = """<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sarı Araba · Test raporu</title><style>
*{box-sizing:border-box}body{margin:auto;padding:32px 18px;max-width:1010px;font:16px/1.55 system-ui;color:#1e293b;background:#f3f5f8}
header,section{background:white;border-radius:14px;padding:24px;margin-bottom:16px}header{background:#131a25;color:white;border-top:6px solid #ffd327}
h1,h2,p{margin:0 0 12px}h2{font-size:20px}h1{line-height:1.18}small,a{color:#ffd327}a{display:block}code,td{overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse;text-align:left}td,th{padding:10px;border-bottom:1px solid #dae0e6}th{background:#f5f7fa}
summary{cursor:pointer;font-weight:600}details{margin:12px 0}.scroll{overflow:auto}img{width:100%}strong{color:#a62116}
@media print{body{padding:0}header{color:#111}section{break-inside:avoid}details:not([open]){display:none}}
</style><header><small>SARI ARABA · YAZILIM DOĞRULAMA VE GEÇERLEME</small>"""
html += f"<h1>{title}</h1><p>{score(all_tests)} kontrol geçti · {escape(phase)}</p><code>{escape(sha)}</code>"
if run:
    html += f'<a href="{escape(url)}">GitHub Actions kaydını aç ↗</a>'
html += "</header>"
if errors:
    html += "<section><h2>Hata incelemesi</h2>"
    for item in errors + diagnosis.get("symptoms",[]) + diagnosis.get("suggestions",[]):
        html += "<p><strong>"+escape(item)+"</strong></p>"
    html += "</section>"
html += "<section><h2>Test sonuçları</h2>"
for name, results in stages.items():
    html += f"<details><summary>{name} · {score(results)}</summary>"
    html += table(["Senaryo","Sonuç"],[(n,"Geçti" if ok else "Başarısız veya atlandı") for n,ok in results])+"</details>"
html += "</section><section><h2>Kod kapsamı</h2>"+table(["Ölçüm","Satır","Dal"],metrics)
html += "<p>JaCoCo eşikleri tüm Java kodunda %85 ve %75, Rules birim testlerinde %85 ve %80. </p>"
html += "<h2>Web kapsamı · Vitest V8</h2>" + table(["Ölçüm","Kapsam"],web_metrics)
html += "<p>Her ölçümde en az %81 aranır. Oranlar Vitest ile çalıştırılan uygulama dosyalarını kapsar. Tarayıcı testleri ve test yardımcıları bu ölçüme dahil edilmez.</p></section>"
html += "<section><h2>AI ajanı</h2><p>"+escape(agent.get("assessment","Ajan çıktısı yok."))+"</p>"
if generated:
    html += "<h3>Kalıcı JUnit testleri</h3>"
    html += table(["Aşama","Metotlar"],[("Bu çalışmada eklendi",", ".join(generated.get("added",{})) or "—"),
        ("Birim aşamasında tekrar çalıştı",", ".join(generated.get("replayed",[])) or "—")])
    html += table(["Kaynak","Satır","Test"],[(g["file"],g["line"],k) for k,g in generated.get("evidence",{}).items()])
if agent.get("error"):
    html += "<strong>"+escape(agent["error"])+"</strong>"
if agent.get("generated"):
    html += "<p>Modelin seçtiği ek sınır alanı · <b>"+escape(agent["generated"]["focus"])+"</b></p>"
    plan = agent.get("communityPlan", {})
    if plan:
        html += "<p>Modelin seçtiği oyuncu ve destek girdileri</p>" + table(["Alan", "Değer"], plan.items())
    for key,label in modules.items():
        fields = ("HTTP kodu, uygunluk, çakışma sayısı" if key == "campaigns"
                  else "HTTP kodu, kayıt kontrolü" if key == "market" else "HTTP kodu, yanıt doğruluğu, kayıtların doğruluğu")
        rows = [(c["case"],c["expected"],c["actual"]) for c in agent["cases"] if c.get("module") == key]
        html += f"<details><summary>{label} · {fields}</summary>" + table(
            ["Senaryo","Beklenen","Gelen"], rows) + "</details>"
html += "</section><section><h2>Test ortamı</h2>"
if checks:
    html += table(["Servis","Sağlık ve commit eşleşmesi"],[(k,"Doğrulandı" if ok else "Doğrulanamadı") for k,ok in checks.items()])
    html += "<p>Geçici test ortamı çalışmanın sonunda kapanır.</p>"
else:
    html += "<p>Dağıtım bu aşamada çalıştırılmadı.</p>"
html += "</section>"
images = sorted(target.glob("*.png"))
if images:
    html += "<section><h2>Tarayıcı kanıtları</h2>"
    for path in images:
        data = base64.b64encode(path.read_bytes()).decode()
        html += f'<details><summary>{escape(path.stem)}</summary><img alt="{escape(path.stem)}" src="data:image/png;base64,{data}"></details>'
    html += "</section>"
(target / "report.html").write_text(html+"</html>",encoding="utf-8")
summary = f"## {title} · {score(all_tests)}\n\n" + "\n".join(f"- {n} · {score(v)}" for n,v in stages.items())
summary += "\n\n" + "\n".join(f"- {n} · Satır {line} · Dal {branch}" for n,line,branch in metrics)
summary += "\n\nWeb · " + " · ".join(f"{label} {value}" for label,value in web_metrics)
print(summary)
if os.getenv("GITHUB_STEP_SUMMARY"):
    with open(os.environ["GITHUB_STEP_SUMMARY"],"a") as f:
        print(summary, file=f)
if errors:
    sys.exit(1)

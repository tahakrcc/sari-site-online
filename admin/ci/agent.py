import json
import os
import sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen, build_opener, HTTPCookieProcessor

from xml.etree import ElementTree
import community, market_agent

client = build_opener(HTTPCookieProcessor())

MODEL = "qwen2.5:0.5b"
API = "http://127.0.0.1:18098/api/campaigns"
MODEL_API = "http://127.0.0.1:11571/api/generate"
TARGET = Path("backend/target")
REPORT = TARGET / "agent.json"
BASE = 1893456000000
MINUTE = 60000

def post(url, data, timeout=10):
    request = Request(url, json.dumps(data).encode(), {"Content-Type": "application/json"})
    try:
        send = urlopen if url == MODEL_API else client.open
        with send(request, timeout=timeout) as response:
            return response.status, json.load(response)
    except HTTPError as error:
        return error.code, json.load(error)

def inspect_sources():
    import re
    rules = Path("backend/src/main/java/tr/sari/Rules.java").read_text()
    api = Path("backend/src/test/java/tr/sari/ApiIT.java").read_text()
    unit = Path("backend/src/test/java/tr/sari/RulesTest.java").read_text()
    boundaries = {}
    for field, pattern, contract in [
        ("name", r"name\(\).length\(\) > (\d+)", 80),
        ("candidateIds", r"ids.size\(\) > (\d+)", 40),
        ("carId", r"\{1,(\d+)\}", 64)
    ]:
        limit = int(re.search(pattern, rules).group(1))
        def samples(source):
            return [n for n in range(contract-1, contract+2)
                    if re.search(r"(?:repeat\(|range\(0,\s*)" + str(n) + r"\)", source)]
        boundaries[field] = dict(codeLimit=limit, contract=contract,
                                 unitSamples=samples(unit), apiSamples=samples(api))
    return boundaries

def diagnose():
    import re
    TARGET.mkdir(parents=True, exist_ok=True)
    symptoms = []
    for path in TARGET.glob("surefire-reports/TEST-*.xml"):
        for case in ElementTree.parse(path).findall("testcase"):
            for failure in case:
                if failure.tag in ("failure", "error"):
                    symptoms.append(case.get("name") + " " + failure.get("type", failure.tag))
    for path in TARGET.glob("*.log"):
        errors = re.findall(r"\b[\w.]+(?:Exception|Error)\b", path.read_text(errors="replace")[-64000:])
        symptoms.extend(path.name + " " + e for e in sorted(set(errors))[:6])
    if REPORT.exists():
        data = json.loads(REPORT.read_text())
        symptoms.extend("API " + case["case"] for case in data["cases"] if not case["passed"])
        if data.get("error"):
            symptoms.append(data["error"][:160])
    hints = {"SQL": "H2 bağlantısı ve tablo şemasını kontrol et.",
             "Timeout": "Servis hazır olma süresini ve Selenium ekran görüntüsünü kontrol et.",
             "Assertion": "Beklenen değerle gerçek yanıtı karşılaştır.",
             "API": "İlgili sınır değerini ve HTTP durumunu incele.",
             "Model": "Ollama servisini ve model çıktısının şemasını kontrol et.",
             "Connect": "İlgili servisin portunu ve başlangıç kaydını incele."}
    result = {"symptoms": symptoms, "suggestions": [v for k,v in hints.items() if k in str(symptoms)]
              or ["İlk başarısız adımın Actions kaydını incele."]}
    (TARGET / "diagnosis.json").write_text(json.dumps(result, ensure_ascii=False, indent=2))

def generate(tests, evidence):
    gaps = [k for k,v in evidence.items() if len(v["apiSamples"]) < 3]
    choices = {
        "focus": gaps or list(evidence),
        "extra": [2, 3, 5, 8],
        "before": [-61, -30, -10, -2, -1],
        "inside": [0, 1, 29, 30, 58, 59],
        "after": [60, 61, 62, 90],
        "minutes": [1, 2, 30, 60, 61],
        "priority": [0, 1, 999, 1000],
        "invalidPriority": [-10, -1, 1001, 1002],
        "invalidDuration": [-60, -1, 0],
        "pool": ["shared", "all"]
    }
    prompt = ("You are a QA agent. The existing integration tests are " + ", ".join(tests) +
              ". Rule limits and samples inferred from Java tests: " + json.dumps(evidence) +
              ". Choose a focus with missing API samples and an extra overflow distance. Design additional boundary cases for a car campaign. A published car A "
              "occupies the half-open interval [0,60) minutes. Choose offsets before, inside "
              "and after the interval, a positive duration, shared or all cars, and valid "
              "and invalid priorities (allowed 0..1000). Choose a duration that violates "
              "end > start as invalidDuration. Prefer near misses and edge cases. Return JSON.")
    return ask(choices, prompt)


def ask(choices, prompt):
    fields = {k: {"type": "integer" if isinstance(values[0], int) else "string",
                  "enum": values} for k, values in choices.items()}
    schema = {"type": "object", "properties": fields, "required": list(fields),
              "additionalProperties": False}
    code, result = post(MODEL_API, {
        "model": MODEL, "prompt": prompt, "stream": False, "format": schema, "keep_alive": 0,
        "options": {"temperature": 0, "seed": 42, "num_predict": 220, "num_ctx": 2048}
    }, 150)
    if code != 200:
        raise RuntimeError("Model yanıt vermedi: " + str(code))
    values = json.loads(result["response"])
    if set(values) != set(choices) or any(
        type(values[k]) is not type(v[0]) or values[k] not in v for k, v in choices.items()
    ):
        raise ValueError("Modelin ürettiği değerler şemaya uymuyor.")
    return values

def draft(start, duration, priority, cars):
    return {"name": "AI senaryosu", "startsAt": BASE + start * MINUTE,
            "endsAt": BASE + (start + duration) * MINUTE, "priority": priority,
            "candidateIds": cars, "revision": 0}

def run(report):
    suite = ElementTree.parse(TARGET / "surefire-reports/TEST-tr.sari.ApiIT.xml")
    tests = [case.get("name") for case in suite.findall("testcase")]
    if not tests or suite.findall(".//failure") or suite.findall(".//error"):
        raise RuntimeError("Entegrasyon sonuçları eksik veya başarısız.")
    report["integrationTests"] = tests
    evidence = report["boundaries"] = inspect_sources()
    values = generate(tests, evidence)
    report["assessment"] = "API testlerinde açık sınır örneği eksik görünen alanlar: " + (
        ", ".join(k for k,v in evidence.items() if len(v["apiSamples"]) < 3) or "yok")
    report["generated"] = values
    selection = report["communityPlan"] = community.plan(ask, tests, report)
    if post("http://127.0.0.1:18098/api/login", {"username":"demo", "password":"demo"})[0] != 200:
        raise RuntimeError("Ajan oturumu açılamadı.")
    code, row = post(API, draft(0, 60, 1, ["A"]))
    if code != 200 or post(API + "/publish", {"id": row["id"], "revision": 0})[0] != 200:
        raise RuntimeError("Referans kampanya oluşturulamadı.")
    pool = [] if values["pool"] == "all" else ["A", "B"]
    duration, priority = values["minutes"], values["priority"]
    cases = [(k, values[k], duration, priority, pool) for k in ("before", "inside", "after")]
    cases.extend([
        ("differentCar", values["inside"], duration, priority, ["C"]),
        ("invalidPriority", values["after"], duration, values["invalidPriority"], pool),
        ("invalidDuration", values["before"], values["invalidDuration"], priority, pool),
        ("touching", values["before"], -values["before"], priority, pool),
    ])
    def check(name, body, expected):
        code, response = post(API + "/check", body)
        actual = [code, response.get("valid"),
                  len(response["overlaps"]) if "overlaps" in response else None]
        report["cases"].append(dict(module="campaigns", case=name, request=body, expected=expected,
                                    actual=actual, passed=actual == expected))
        print(name, expected, actual)

    for name, start, length, p, cars in cases:
        body = draft(start, length, p, cars)
        invalid = length <= 0 or not 0 <= p <= 1000
        common = max(0, min(start + length, 60) - max(start, 0))
        clash = common > 0 and (not cars or "A" in cars)
        expected = [422, None, None] if invalid else [200, not clash, int(clash)]
        check(name, body, expected)
    for field, rule in evidence.items():
        limit = rule["contract"]
        distances = [-1, 0, 1]
        if field == values["focus"]:
            distances.append(values["extra"])
        for distance in distances:
            size = limit + distance
            body = draft(values["after"], duration, priority, ["B"])
            if field == "name":
                body["name"] = "N" * size
            elif field == "candidateIds":
                body["candidateIds"] = ["C"+str(i) for i in range(size)]
            else:
                body["candidateIds"] = ["Z" * size]
            check(field + str(size), body, [422, None, None] if size > limit else [200, True, 0])
    community.exercise(report, selection, client, post)
    market_agent.exercise(report, ask, client, post)
    failures = [case["case"] for case in report["cases"] if not case["passed"]]
    if failures:
        raise RuntimeError("Beklenmeyen servis yanıtı: " + ", ".join(failures))
    report["assessment"] += f". {len(report['cases'])} senaryoda beklentiler karşılandı. Oyuncu ve destek işlemlerinde HTTP yanıtı ile kayıtların son durumu ayrı ayrı kontrol edildi."
    report["passed"] = True

if __name__ == "__main__":
    if sys.argv[1:] == ["--diagnose"]:
        diagnose()
        sys.exit(0)
    report = {"model": MODEL, "commit": os.getenv("GITHUB_SHA", "local"),
              "passed": False, "cases": []}
    try:
        run(report)
    except Exception as error:
        report["error"] = str(error)
        print(error, file=sys.stderr)
        sys.exit(1)
    finally:
        REPORT.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

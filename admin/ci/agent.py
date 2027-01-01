import json
import os
import sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from xml.etree import ElementTree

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
        with urlopen(request, timeout=timeout) as response:
            return response.status, json.load(response)
    except HTTPError as error:
        return error.code, json.load(error)

def generate(tests):
    choices = {
        "before": [-61, -30, -10, -2, -1],
        "inside": [0, 1, 29, 30, 58, 59],
        "after": [60, 61, 62, 90],
        "minutes": [1, 2, 30, 60, 61],
        "priority": [0, 1, 999, 1000],
        "invalidPriority": [-10, -1, 1001, 1002],
        "invalidDuration": [-60, -1, 0],
        "pool": ["shared", "all"]
    }
    fields = {k: {"type": "integer" if isinstance(values[0], int) else "string",
                  "enum": values} for k, values in choices.items()}
    schema = {"type": "object", "properties": fields, "required": list(fields),
              "additionalProperties": False}
    prompt = ("You are a QA agent. The existing integration tests are " + ", ".join(tests) +
              ". Design additional boundary cases for a car campaign. A published car A "
              "occupies the half-open interval [0,60) minutes. Choose offsets before, inside "
              "and after the interval, a positive duration, shared or all cars, and valid "
              "and invalid priorities (allowed 0..1000). Choose a duration that violates "
              "end > start as invalidDuration. Prefer near misses and edge cases. Return JSON.")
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
    values = generate(tests)
    report["generated"] = values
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
    for name, start, length, p, cars in cases:
        body = draft(start, length, p, cars)
        invalid = length <= 0 or not 0 <= p <= 1000
        common = max(0, min(start + length, 60) - max(start, 0))
        clash = common > 0 and (not cars or "A" in cars)
        expected = [422, None, None] if invalid else [200, not clash, int(clash)]
        code, response = post(API + "/check", body)
        actual = [code, response.get("valid"),
                  len(response["overlaps"]) if "overlaps" in response else None]
        result = {"case": name, "request": body, "expected": expected, "actual": actual,
                  "passed": actual == expected}
        report["cases"].append(result)
        print(name, expected, actual)
        if not result["passed"]:
            raise RuntimeError("Beklenmeyen servis yanıtı: " + name)
    report["passed"] = True

if __name__ == "__main__":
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

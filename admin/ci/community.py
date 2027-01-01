"""Player and ticket scenarios for a fresh, isolated homework server."""
import json
import re
from pathlib import Path

BASE = "http://127.0.0.1:18098/api/"


def plan(ask, tests, report):
    source = Path("backend/src/main/java/tr/sari/CommunityStore.java").read_text()
    checks = [line.strip() for line in source.splitlines()
              if any(key in line for key in ("edit.level() <", "text.strip().length()", "equals(action)"))]
    integration = Path("backend/src/test/java/tr/sari/ApiIT.java").read_text()
    samples = {
        "levels": sorted(set(map(int, re.findall(r'new CommunityStore.Edit\("[^"]+",\s*(\d+)', integration)))),
        "replySizes": sorted(set(map(int, re.findall(r'"reply",\s*"[^"]*".repeat\((\d+)\)', integration))))
    }
    report["communityRules"] = {"checks": checks, "apiSamples": samples}
    choices = {
        "player": ["demo-0", "demo-1"],
        "level": [2, 49, 50, 99],
        "outside": [-5, -1, 102, 110],
        "omitPlayer": ["id", "level", "suspended", "revision"],
        "ticket": [1, 2],
        "message": ["İlan incelendi", "Garaj güncellendi", "Destek kaydı alındı"],
        "padding": ["spaces", "tabs", "newline"],
        "overflow": [1, 2, 10],
        "omitTicket": ["action", "id", "revision"],
        "invalidAction": ["archive", "delete", "resolve"],
    }
    prompt = ("Design additional HTTP tests for a player and a support ticket. Java checks: "
              + json.dumps(checks) + ". Existing integration tests: " + ", ".join(tests)
              + ". Explicit API samples: " + json.dumps(samples)
              + ". Prefer uncovered values. Pick a player, an interior level, a level outside 1..100, "
              "a required player field to omit, a ticket, a reply, whitespace style, excess over 1000 "
              "characters, a required ticket field to omit and an unsupported ticket action. Return JSON.")
    return ask(choices, prompt)


def exercise(report, values, client, post):
    def read(path):
        with client.open(BASE + path, timeout=10) as response:
            return json.load(response)

    def scenario(path, label, payload, status, expected):
        code, response = post(BASE + path, payload)
        saved = read(path)
        # Compare the complete list, including the untouched sibling record.
        same = saved == expected
        body_ok = response == expected if status == 200 else (
            isinstance(response, dict) and bool(response.get("error")))
        wanted = [status, True, True]
        actual = [code, body_ok, same]
        result = dict(module=path, case=label, request=payload, expected=wanted,
                      actual=actual, passed=actual == wanted)
        if not result["passed"]:
            result.update(expectedRows=expected, storedRows=saved, response=response)
        report["cases"].append(result)
        print(path, label, wanted, actual)

    players = read("players")
    tickets = read("support")
    if len(players) != 2 or len(tickets) != 2:
        raise RuntimeError("Ajan için iki örnek oyuncu ve iki talep gerekli.")
    player = next(p for p in players if p["id"] == values["player"])
    ticket = next(t for t in tickets if t["id"] == values["ticket"])
    if player["revision"] or ticket["revision"] or ticket["closed"] or ticket["replies"]:
        raise RuntimeError("Ajan için temiz test veritabanı gerekli.")

    def edit(label, code, omit=None, **fields):
        payload = {k: player[k] for k in ("id", "level", "suspended", "revision")}
        payload.update(fields)
        if omit:
            del payload[omit]
        if code == 200:
            player.update(level=payload["level"], suspended=payload["suspended"],
                          revision=player["revision"] + 1)
        scenario("players", label, payload, code, players)

    edit("İç aralığa seviye değişimi", 200, level=values["level"])
    edit("Eski sürümle oyuncu güncelleme", 409, level=10, revision=0)
    edit("Alt sınırın bir altı", 422, level=0)
    edit("Üst sınırın bir üstü", 422, level=101)
    edit("Modelin seçtiği geçersiz seviye", 422, level=values["outside"])
    edit("Kesirli seviye", 400, level=values["level"] + 0.5)
    edit("Eksik oyuncu alanı", 422, omit=values["omitPlayer"])
    edit("Bilinmeyen oyuncu", 404, id="absent")
    edit("En yüksek seviye", 200, level=100)
    edit("Hesabı askıya alma", 200, suspended=True)
    edit("Askıdayken seviye güncelleme", 200, level=1)
    edit("Hesabı yeniden etkinleştirme", 200, suspended=False)

    def act(label, code, action, text=None, omit=None, **fields):
        payload = dict(id=ticket["id"], revision=ticket["revision"], action=action)
        payload.update(fields)
        if text is not None:
            payload["text"] = text
        if omit:
            del payload[omit]
        if code == 200:
            ticket["revision"] += 1
            if action == "reply":
                ticket["replies"].append(text.strip())
            else:
                ticket["closed"] = action == "close"
        scenario("support", label, payload, code, tickets)

    pad = {"spaces": "  ", "tabs": "\t", "newline": "\n"}[values["padding"]]
    msg = values["message"]
    act("Açık talebi yeniden açma", 409, "reopen")
    act("Desteklenmeyen talep işlemi", 409, values["invalidAction"])
    act("Eksik talep alanı", 422, "reply", msg, omit=values["omitTicket"])
    act("Bilinmeyen talep", 404, "reply", msg, id=999)
    act("Metinsiz yanıt", 422, "reply")
    act("Yalnızca boşluk içeren yanıt", 422, "reply", pad)
    act("Yanıt uzunluğu sınırını aşma", 422, "reply", "Ş" * (1000 + values["overflow"]))
    act("Tek karakterli yanıt", 200, "reply", msg[0])
    act("Eski sürümle yinelenen yanıt", 409, "reply", msg[0], revision=0)
    act("Yanıtın uçlarındaki boşlukları temizleme", 200, "reply", pad + msg + pad)
    act("Bin karakterli yanıt", 200, "reply", "Ş" * 1000)
    act("Yanıt geçmişini koruyarak kapatma", 200, "close")
    act("Kapalı talebi tekrar kapatma", 409, "close")
    act("Kapalı talebe yanıt yazma", 409, "reply", msg)
    act("Talebi yeniden açma", 200, "reopen")
    act("Yeniden açılan talebe yanıt ekleme", 200, "reply", msg + " ✓")

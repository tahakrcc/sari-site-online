"""Check sales, failed writes, atomic balances and role changes on the isolated API."""
import json

BASE = "http://127.0.0.1:18098/api/"

def exercise(report, ask, client, post):
    plan = report["marketPlan"] = ask(
        {"price":[50000,79000,100000], "offer":[1,7000,44000], "bad":[0,-1,100000001],
         "excess":[1,10,101], "limited":["mod","destek"]},
        "Design a listing for car B, a positive bid below the price, invalid amount outside "
        "1..100000000, excess over buyer balance, and a restricted account to test access. JSON.")
    def read(name):
        with client.open(BASE+name, timeout=10) as r:
            return json.load(r)

    def check(label, path, data, expected, verify=None):
        before = read("market") if expected not in (403,401) else None
        status, body = post(BASE+path, data)
        stored = read("market") if before is not None else None
        valid = verify(stored) and stored == body if verify else before == stored
        actual = [status, valid]
        wanted = [expected, True]
        report["cases"].append(dict(module="market", case=label, request=data,
                                    expected=wanted,actual=actual,passed=actual==wanted))
        if actual != wanted:
            raise RuntimeError(label + ": " + str(actual))

    listing = dict(vehicle="B",price=plan["price"])
    check("Geçersiz fiyat","listings",dict(listing,price=plan["bad"]),422)
    check("Araçsız ilan","listings",dict(price=1),422)
    check("Bilinmeyen araç","listings",dict(listing,vehicle="none"),409)
    check("İlan kaydı","listings",listing,200,lambda m:m["listings"][0]["vehicle_id"]=="B")
    check("İkinci aktif ilan","listings",listing,409)
    bid = dict(listing=2,buyer="demo-0",amount=plan["offer"])
    check("Satıcının kendi teklifi","offers",dict(bid,buyer="demo-1"),409)
    check("Geçersiz tutar","offers",dict(bid,amount=plan["bad"]),422)
    check("Eksik alıcı","offers",dict(bid,buyer=None),422)
    check("Bilinmeyen ilan","offers",dict(bid,listing=999),409)
    players=read("players")
    high=players[0]["balance"]+plan["excess"]
    check("Bakiyeyi aşan teklif","offers",dict(bid,amount=high),200,lambda m:m["offers"][0]["amount"]==high)
    check("Yetersiz bakiye ile devir engeli","sales",dict(offer=2),409)
    check("Geçerli teklif","offers",bid,200,lambda m:m["offers"][0]["amount"]==plan["offer"])
    def transferred(data):
        after=read("players")
        return (data["vehicles"][1]["owner"]==players[0]["name"] and
                data["transactions"][0]["amount"]==plan["offer"] and
                after[0]["balance"]==players[0]["balance"]-plan["offer"] and
                after[1]["balance"]==players[1]["balance"]+plan["offer"])
    check("Mülkiyet ve iki bakiye","sales",dict(offer=3),200,transferred)
    check("Tekrar devir","sales",dict(offer=3),404)
    check("Satılmış araca teklif","offers",bid,409)
    account=plan["limited"]
    if post(BASE+"login",dict(username=account,password=account))[0]!=200:
        raise RuntimeError("Kısıtlı hesap oturumu açılamadı")
    check("Yetkisiz ilan","listings",listing,403)
    check("Yetkisiz kampanya","campaigns",{},403)

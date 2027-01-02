"""Plan regression methods from actual misses. Only typed, validated data crosses the LLM boundary."""
import json
import os
import subprocess
import sys
from pathlib import Path
from xml.etree import ElementTree
from agent import ask, TARGET, MODEL
from coverage_gaps import inspect

FILE = Path("backend/src/test/java/tr/sari/AiGeneratedTest.java")
PLAN = Path("ci/regressions.json")
CACHE = Path(os.getenv("AI_MEMORY", ".agent-memory")) / "regressions.json"
REPORT = TARGET / "generation.json"

# Contract, source signal and permitted data domain for each test family.
RULES = {
    "nullUsername": ("Sessions.java","form.username()==null",["demo","mod","destek"]),
    "missingToken": ("Sessions.java","header.split",["lang=tr","theme=dark","view=list"]),
    "emptySale": ("Market.java","sale==null",["objectFirst","nullFirst"]),
    "twoReplies": ("CommunityStore.java","!rows.containsKey",["Yanıt","Kontrol","Bilgi"]),
    "unknownTicket": ("CommunityStore.java","action.id()).findFirst",[77,404,999]),
}

def load(path):
    data = json.loads(path.read_text()) if path.exists() else {}
    if not isinstance(data,dict) or any(k not in RULES or v not in RULES[k][2] for k,v in data.items()):
        raise ValueError("Geçersiz ajan belleği")
    return data

def java(name,value):
    arg = json.dumps(value,ensure_ascii=False)
    if name=="nullUsername":
        return f'''try (var sessions=new Sessions(url,null,false)) {{
            assertNull(sessions.login(new Sessions.Login(null,{arg}),1));
        }}'''
    if name=="missingToken":
        return f'''try (var sessions=new Sessions(url,null,false)) {{
            assertNull(sessions.token({arg}));
        }}'''
    if name=="emptySale":
        cases = ["null","new Market.Sale(null)"]
        if value=="objectFirst":
            cases.reverse()
        return """try (var market=new Market(url)) {
            """ + "\n            ".join("assertThrows(IllegalArgumentException.class,()->market.sell("+c+"));" for c in cases) + """
        }"""
    if name=="twoReplies":
        return f'''try (var store=new CommunityStore(url)) {{
            store.act(new CommunityStore.Action(1,"reply",{arg},0));
            var rows=store.act(new CommunityStore.Action(1,"reply","Son",1));
            assertEquals(2,rows.size());
            assertEquals(List.of({arg},"Son"),rows.getFirst().replies());
        }}'''
    if name=="unknownTicket":
        return f'''try (var store=new CommunityStore(url)) {{
            var before=store.tickets();
            assertThrows(NoSuchElementException.class,()->store.act(new CommunityStore.Action({arg},"close",null,0)));
            assertEquals(before,store.tickets());
        }}'''
    raise ValueError(name)

def render(spec):
    text = """package tr.sari;

import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class AiGeneratedTest {
    private final String url="jdbc:h2:mem:"+UUID.randomUUID();
"""
    for key,value in sorted(spec.items()):
        text+=f"""
    @Test void {key}() throws Exception {{
        {java(key,value)}
    }}
"""
    return text+"}\n"

def restore():
    spec = load(CACHE) | load(PLAN)
    if spec:
        FILE.write_text(render(spec))
    return spec

def executed():
    path=TARGET/"surefire-reports/TEST-tr.sari.AiGeneratedTest.xml"
    if not path.exists():
        return set()
    return {case.get("name") for case in ElementTree.parse(path).iter("testcase") if len(case)==0 or
            all(case.find(tag) is None for tag in ("failure","skipped","error"))}

def generate():
    previous = restore()
    already = executed()
    if not set(previous).issubset(already):
        raise RuntimeError("Önceki ajan testleri birim aşamasında çalışmadı")
    gaps = inspect()
    hits = {name:g for name,(file,needle,_) in RULES.items() for g in gaps
            if g["file"]==file and needle in g["code"] and name not in previous}
    choices={k:RULES[k][2] for k in hits}
    selected = ask(choices, "Design Java regression tests for these missed JaCoCo branches. "
        "Choose concrete inputs or invocation order for each named test. Use Turkish for support messages. "
        + json.dumps(hits)) if choices else {}
    spec=previous | selected
    info=dict(model=MODEL,missing=len(gaps),evidence=hits,added=selected,replayed=sorted(already),
              commit=os.getenv("GITHUB_SHA","local"),verified=False)
    REPORT.write_text(json.dumps(info,indent=2,ensure_ascii=False))
    if spec:
        original=FILE.read_bytes() if FILE.exists() else None
        try:
            FILE.write_text(render(spec))
            if selected:
                subprocess.run(["mvn","-B","-ntp","-f","backend/pom.xml","-Dtest=AiGeneratedTest",
                                "test-compile","jacoco:prepare-agent","surefire:test","jacoco:report","jacoco:check@overall"],check=True)
            if executed()!=set(spec):
                raise RuntimeError("Üretilen JUnit senaryoları doğrulanamadı")
            text=json.dumps(spec,indent=2,ensure_ascii=False,sort_keys=True)+"\n"
            CACHE.parent.mkdir(parents=True,exist_ok=True)
            pending=CACHE.with_suffix(".tmp")
            pending.write_text(text)
            pending.replace(CACHE)
            PLAN.write_text(text)
            (TARGET/FILE.name).write_text(render(spec))
        except BaseException:
            if original is None:
                FILE.unlink(missing_ok=True)
            else:
                FILE.write_bytes(original)
            raise
    info.update(verified=True,remaining=len(inspect()),methods=sorted(spec))
    REPORT.write_text(json.dumps(info,indent=2,ensure_ascii=False))
    print(json.dumps(info,ensure_ascii=False))

if __name__=="__main__":
    if sys.argv[1:]==["restore"]:
        print("Önceki JUnit metotları:",sorted(restore()))
    else:
        generate()

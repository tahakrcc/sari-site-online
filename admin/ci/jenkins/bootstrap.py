"""Fetch pinned Jenkins components into a private tools directory, verifying each download."""
import concurrent.futures
import hashlib
from pathlib import Path
import subprocess
import sys

def install(item):
    name,digest,url=item
    output=Path(sys.argv[1])/name
    output.parent.mkdir(parents=True,exist_ok=True)
    if output.is_file() and hashlib.sha256(output.read_bytes()).hexdigest()==digest:
        return
    temp=output.with_suffix('.pending')
    for src in dict.fromkeys((url,url.replace('updates.jenkins.io/download/','get.jenkins.io/'))):
        result=subprocess.run(["curl","-fsSL","--retry","2","--max-time","180",src,"-o",str(temp)])
        if result.returncode==0 and hashlib.sha256(temp.read_bytes()).hexdigest()==digest:
            temp.replace(output)
            return
    raise RuntimeError("Download or integrity failure: "+name)

plugins=[("plugins/"+name+".jpi",digest,url) for name,digest,url in
         (line.split() for line in Path(__file__).with_name("plugins.lock").read_text().splitlines())]
plugins.append(("jenkins.war","39f69dbd41d78b050183684f81e2eb581bf032ed1c529e5d8fa8884b5fd062e2",
                "https://get.jenkins.io/war-stable/2.580.3/jenkins.war"))
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
    list(pool.map(install,plugins))

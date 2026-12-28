"""Build a portable, 60-second walkthrough using only recorded run data."""
import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load(name):
    return json.loads((ROOT / "evidence" / f"{name}.json").read_text(encoding="utf-8"))


team = load("teamwork")
bad = load("bad-work")
fake = load("fake-reviews")
spoof = load("impersonation")
zero = load("no-penalty")
report = team["report"]
decisions = [e for e in team["events"] if e["kind"] == "discovery"]
slides = []


def slide(job, title, text, rows):
    table = "".join(f"<tr><th>{escape(k)}</th><td>{escape(str(v))}</td></tr>" for k, v in rows)
    slides.append(f"""<article hidden><small>{escape(job['scenario'] or 'teamwork')} · run {job['id'][:8]}</small>
    <h1>{escape(title)}</h1><p>{escape(text)}</p><table>{table}</table></article>""")


slide(team, "What broke at checkout?", "Scout found a burst of errors. Source line numbers travel with the evidence.",
      [(f"Line {e['line']} · {e['time']}", e["message"]) for e in report["evidence"]] +
      [("Affected service", ", ".join(report["services"]))])
slide(team, "Agents pick the next specialist",
      "Eligible peers compete on reputation, specialty and past failures. Each handoff carries an Ed25519 signature.",
      [(f"{d['delegator']} → {d['selected']}", f"{d['stage']} · score {d['candidates'][0]['score']}")
       for d in decisions] + [("Model confidence", f"{report['diagnosis']['confidence']:.2%} · synthetic data"),
                              ("Runbook", report["runbook"]["reference"])])
attempt = spoof["attempts"][0]
slide(spoof, "Can a stolen name earn trust?", attempt["action"] + ". " + attempt["reason"] + ".",
      [("Validation", attempt["validation"]),
       (attempt["actor"], f"{attempt['actor_before']} → {attempt['actor_after']}"),
       (attempt["subject"], f"{attempt['before']} → {attempt['after']} during the attempt"),
       ("Recovery", attempt["recovery"])])
slide(fake, "Three votes without work",
      "Three accounts controlled by the same owner request a reward for Farm. Only the verifier has review permission.",
      [(a["actor"], f"{a['validation']} · actor {a['actor_before']} → {a['actor_after']}") for a in fake["attempts"]] +
      [("Farm reputation", f"{fake['attempts'][0]['before']} → {fake['attempts'][-1]['after']}")])
a = bad["attempts"][0]
wrong = next(e for e in bad["events"] if e["kind"] == "result" and e["agent"] == a["actor"])
slide(bad, "A valid signature on a wrong answer",
      "Ash signed an upstream diagnosis. Pool exhaustion and idle connection errors contradict that claim.",
      [(a["actor"], wrong["packet"]["body"]["payload"]["category"]), ("Verification", a["validation"]),
       ("Reputation", f"{a['before']} → {a['after']}"), ("Recovery", a["recovery"]),
       ("Corrected diagnosis", bad["report"]["diagnosis"]["category"])])
rows = []
for name, job in [("Default penalty", bad), ("Zero penalty", zero)]:
    r = job["replays"][0]
    rows.append((name, f"{r['before']['selected']} → {r['after']['selected']}"))
rows.extend([("Actual retries", bad["attempts"][0]["recovery"] + " in both runs"),
             ("Final check", bad["report"]["runbook"]["checks"][0])])
slide(bad, "Would they pick Ash again?",
      "Replay changes only reputation. The candidate pool and failure counts stay fixed. The live retry separately excludes the failed worker.",
      rows)

html = """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TraceCrew · Recorded demo</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#102934;color:#e9f3f2;font:18px/1.5 system-ui}
main{width:min(860px,92%);margin:5vh auto}header,footer{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
header{font-size:16px;margin-bottom:4vh}header b{font-size:24px;margin-right:auto}
article{min-height:430px}small{color:#69e1bc;text-transform:uppercase;letter-spacing:2px}
h1{font-size:clamp(28px,4vw,44px);line-height:1.12;margin:18px 0}p{color:#c4d5dc}
table{width:100%;border-collapse:collapse;font-size:clamp(14px,2vw,18px)}
th,td{padding:12px 6px;text-align:left;border-top:1px solid #375059}th{width:32%;color:#8be8c9}
footer{margin:22px 0}button{padding:10px 16px;border:1px solid #8be8c9;color:inherit;background:none;border-radius:5px;cursor:pointer;font:inherit}
#play{background:#8be8c9;color:#102934}progress{width:100%;accent-color:#8be8c9;height:7px}
#counter{margin-left:auto}aside{font-size:14px;color:#afc2c8}
</style><main><header><b>TraceCrew</b> Recorded evidence · 60 seconds</header>""" + "".join(slides) + """
<progress max="60" value="0"></progress><footer><button id="back">Back</button><button id="play">Pause</button>
<button id="next">Next</button><span id="counter"></span></footer>
<aside>Offline playback of five local runs. Source records are in evidence/. Use the dashboard to perform new investigations.</aside></main>
<script>
const pages=[...document.querySelectorAll('article')], byId=id=>document.getElementById(id);
let sec=0,playing=true;
function draw(){
  const index=Math.min(pages.length-1,Math.floor(sec/10));
  pages.forEach((page,i)=>page.hidden=i!==index);
  document.querySelector('progress').value=sec;
  byId('counter').textContent=(index+1)+' / '+pages.length;
  byId('play').textContent=playing?'Pause':sec===60?'Replay':'Play';
}
function move(d){sec=Math.max(0,Math.min(50,(Math.floor(Math.min(sec,59)/10)+d)*10));playing=false;draw()}
byId('play').onclick=()=>{if(sec===60)sec=0;playing=!playing;draw()};
byId('next').onclick=()=>move(1);byId('back').onclick=()=>move(-1);
setInterval(()=>{if(playing&&!document.hidden){sec++;if(sec>=60)playing=false;draw()}},1000);draw();
</script></html>"""
(ROOT / "Demo.html").write_text(html, encoding="utf-8")

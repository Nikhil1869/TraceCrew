"use strict";
const $ = id => document.getElementById(id);
const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};
const pretty = obj => JSON.stringify(obj, null, 2);
const detail = (label, content) => {
  const box = el("details");
  box.append(el("summary", label), content instanceof Node ? content : el("pre", pretty(content)));
  return box;
};
function table(headers, rows) {
  const t = el("table");
  const head = el("tr");
  headers.forEach(h => head.append(el("th", h)));
  t.append(head);
  for (const row of rows) {
    const tr = el("tr");
    for (const data of row) {
      const cell = el("td");
      cell.append(data instanceof Node ? data : String(data));
      tr.append(cell);
    }
    t.append(tr);
  }
  return t;
}
async function api(path, post = false, data) {
  const response = await fetch("/api/" + path, post ? {
    method: "POST", headers: {"Content-Type": "application/json",
      "X-TraceCrew": "local", "Idempotency-Key": crypto.randomUUID()},
    body: JSON.stringify(data)
  } : {});
  const body = await response.json();
  if (!response.ok) throw Error(typeof body.detail === "string" ? body.detail : pretty(body.detail));
  return body;
}
let current = "", revision = 0, timer, rendered = "";
function registry(data) {
  $("scope").textContent = data.scenario ? "Isolated test network · select a name for details" :
    "Shared session · select a name for details";
  $("agents").replaceChildren(table(["Agent", "Score", "Passed", "Failed"],
    data.agents.map(a => [detail(a.name + (a.available ? "" : " · offline"),
      {...a, history: a.history ?? data.ledger.filter(r => r.agent === a.id)}),
      a.reputation, a.completed, a.failures])));
  $("policy").textContent = pretty(data.policy);
}
function timeline(event) {
  let title = event.reason || event.kind;
  if (event.kind === "start") title = "Started · " + (event.scenario || event.incident);
  if (event.kind === "discovery") title = event.delegator + " selects " + (event.selected || "no partner");
  if (event.kind === "assigned") title = event.packet.body.sender + " → " + event.agent + " · " + event.stage + " " + event.attempt;
  if (event.kind === "result") title = event.agent + " · signed result";
  if (event.kind === "verification") title = "Verifier · " + event.outcome;
  if (event.kind === "reputation") title = event.agent + " · " + event.previous + " → " + event.updated;
  if (event.kind === "probe") title = event.actor + " · " + event.validation;
  if (event.kind === "replay") title = "Decision replay recorded";
  const content = el("div");
  if (event.reason) content.append(el("p", event.reason));
  if (event.candidates) {
    content.className = "ranking";
    content.append(table(["Agent", "Score", "Calculation or rejection"], event.candidates.map(c =>
      [c.agent, c.score ?? "—", c.reasons.join(", ") || c.reputation + " + " + c.bonus + " − " + c.failure_cost])));
  } else content.append(el("pre", pretty(event.packet || event)));
  const item = detail(title, content);
  item.firstChild.prepend(el("time", new Date(event.time).toLocaleTimeString()));
  item.dataset.seq = event.seq;
  return item;
}
function render(j) {
  const a = j.assignment;
  $("status").textContent = j.status.replaceAll("_", " ");
  $("assignment").textContent = a ? a.delegator + " → " + a.agent + " · " + a.stage : j.reason;
  $("stop").disabled = j.status !== "running";
  $("export").hidden = j.status === "running";
  $("export").href = "/api/tasks/" + j.id + "/export";
  if (rendered !== j.id) $("timeline").replaceChildren(detail("Source logs", j.logs));
  rendered = j.id;
  for (const event of j.events) {
    if (!$("timeline").querySelector('[data-seq="' + event.seq + '"]')) $("timeline").append(timeline(event));
  }
  $("audit").hidden = !j.attempts.length;
  $("attempts").replaceChildren(...j.attempts.map(x => {
    const row = el("article");
    row.append(el("b", x.actor + " · " + x.validation), el("p", x.action + ". " + x.reason),
      el("p", "Actor " + x.actor_before + " → " + x.actor_after +
        (x.actor === x.subject ? "" : " · Target " + x.subject + " " + x.before + " → " + x.after)),
      el("small", x.recovery + " · " + (x.final_status || "in progress")));
    return row;
  }));
  $("replay").hidden = !j.replays.length;
  $("comparison").replaceChildren();
  for (const r of j.replays) {
    const rows = r.before.candidates.filter(c => c.score !== null).map((c,i) => {
      const k = r.after.candidates.findIndex(x => x.agent === c.agent);
      const after = r.after.candidates[k];
      return [c.agent, "#" + (i+1) + " · " + c.score, after.score === null ? "Excluded" : "#" + (k+1) + " · " + after.score];
    });
    $("comparison").append(el("strong", r.before.selected + " → " + (r.after.selected || "none")),
      el("p", r.agent + " reputation " + r.previous_reputation + " → " + r.updated_reputation),
      table(["Agent", "Before · score", "After · score"], rows), el("small", r.explanation));
  }
  const report = $("report");
  report.replaceChildren();
  if (j.report) {
    const {diagnosis:d, services, evidence, runbook:b} = j.report;
    report.append(el("strong", b.reference), el("p", services.join(", ") + " · " +
      (d.confidence * 100).toFixed(2) + "% model confidence"), el("p", b.confirm));
    const checks = el("ol");
    b.checks.forEach(c => checks.append(el("li", c)));
    report.append(checks, detail("Source evidence", evidence), detail("Model explanation", d));
  } else report.textContent = j.reason || "Waiting for verification.";
  if (j.scenario) registry(j);
}
async function refresh() {
  clearTimeout(timer);
  const ticket = ++revision;
  try {
    const all = await api("tasks");
    if (ticket !== revision) return;
    if (!all.some(t => t.id === current)) current = all[0]?.id || "";
    if (current) {
      const job = await api("tasks/" + current);
      if (ticket !== revision) return;
      $("tasks").disabled = false;
      $("tasks").replaceChildren(...all.map(t => new Option(
        (t.scenario || t.incident) + " · " + t.id.slice(0,6) + " · " + (t.id === current ? job.status : t.status), t.id)));
      $("tasks").value = current;
      const network = job.scenario ? null : await api("agents");
      if (ticket !== revision) return;
      render(job);
      if (network) registry(network);
      if (all.some(t => t.status === "running")) timer = setTimeout(refresh, 550);
    } else registry(await api("agents"));
    $("connection").textContent = "Local network connected";
  } catch (err) {
    $("connection").textContent = "Reconnecting…";
    $("error").textContent = err.message;
    timer = setTimeout(refresh, 2000);
  }
}
async function action(path, data) {
  $("error").textContent = "";
  try {
    const response = await api(path, true, data);
    current = response.id;
  } catch (err) { $("error").textContent = err.message; }
  await refresh();
}
$("run").onclick = () => action("tasks", {incident: $("incident").value});
$("stop").onclick = () => action("tasks/" + current + "/stop");
$("tasks").onchange = () => { current = $("tasks").value; refresh(); };
document.querySelectorAll("[data-case]").forEach(b => b.onclick = () => action("scenarios/" + b.dataset.case));
refresh();

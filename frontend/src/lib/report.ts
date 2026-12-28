import type { Report } from "@/api";

export function reportToMarkdown(r: Report, name: (id: string) => string): string {
  return [
    `# ${r.title}`, "",
    `- Report: ${r.id}`, `- Run: ${r.runId}`, `- Verdict: ${r.verdict}`, `- Severity: ${r.severity}`,
    `- Subject: ${name(r.subjectId)}`, `- Investigator: ${name(r.investigatorId)}`, `- Filed: ${r.createdAt}`, "",
    r.summary, "", "## Findings", "",
    ...r.findings.flatMap((f, i) => [`${i + 1}. **${f.title}.** ${f.detail}`]), "",
    "## Evidence", "", "| Item | Provided by | Digest |", "| --- | --- | --- |",
    ...r.evidence.map((e) => `| ${e.label} | ${e.source} | \`${e.digest}\` |`), "",
    "## Actions taken", "", ...r.actions.map((a) => `- ${a}`), "",
  ].join("\n");
}

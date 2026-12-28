# TraceCrew deployment verification

- Public service [TraceCrew on Render](https://tracecrew.onrender.com/)
- Source [Private GitHub repository](https://github.com/Nikhil1869/TraceCrew)
- Environment — Render Free Docker, one Python process, provider-managed TLS. Branch main.
- Verified runtime commit — `ad3171e`. The documentation and exports were committed after the live checks.
- Date — 28 December 2026, IST.

The initial workspace baseline reproduced 67 Python and eight frontend tests. The working release passed 71 Python and 11 frontend tests in a fresh ZIP extraction, a production Vite build, and the HTTPS smoke program below on the final Render release. Vite reported a large bundle and a third-party React compiler directive warning. [Baseline report](BASELINE.md)

| Requirement | Implementation | Test performed | Actual result | Status and limitation |
|---|---|---|---|---|
| Agent profiles | Public Ed25519 keys, registry, React Network inspector | Opened Atlas in the hosted Network view | Owner Cobalt Data, grants and key fingerprint displayed | Passed. Accounts are fictional. |
| Discovery | Signed delegation, ranked eligible partners | Expanded Scout's decision on Render | Atlas scored 62. Echo rejected as offline. | Passed. Fixed scoring policy. |
| Teamwork and classification | Scout, Atlas, Folio, local classifier and runbook | Browser run and signed export checked over HTTPS | Verified DB-01. Three expected workers recorded. | Passed. Small synthetic training set. |
| Trust | SQLite verification ledger and reputation adjustments | Compared two cookie jars, inspected normal and bad-work runs | Normal Atlas 50 → 55. Ash 50 → 30. Independent Atlas stayed at 50. | Passed. Browser-scoped and ephemeral. |
| Human control | Task and session cancellation | Clicked Emergency stop, polled terminal snapshot and started another run | Cancelled. Snapshot stayed identical after worker wake-up. | Passed. Earlier committed work is retained. |
| Impersonation | Ed25519 claimed-key check | Browser and hosted smoke | One rejection. Actor and Scout each stayed at 50 during the attempt. | Passed. Synthetic attribution. |
| Fake reviews | Review grant and work-verification checks | Browser and hosted smoke | Three rejections and audit entries. Farm stayed at 50. | Passed. Limited to the configured experiment. |
| Bad work | Independent verifier and retry | Browser and hosted smoke | Signed answer rejected. Ash fell to 30. Atlas recovered DB-01. | Passed. Fictional faulty analyst. |
| Decision replay | Same-candidate replay plus zero-penalty run | Compared both hosted runs | Default Ash → Atlas. Zero penalty Ash → Ash. Atlas retried in both. | Passed. Frozen candidate pool and failure counts. |
| Recovery playback | Supplied React player reads genuine signed events | Opened Play recovery on the final Render release | Playback shows Scout assigning Ash and later reassigning to Atlas. | Passed for completed bad-work runs. |
| Signed evidence | Signed terminal snapshot and offline verifier | Browser download and offline verification of HTTPS exports | Download triggered. Engine signatures and report verified. | Passed. External provenance needs a separate trust anchor. |
| Visitor isolation | Random host-only Secure, HttpOnly, SameSite cookie | Independent cookie jars for access, stop and export | Anonymous API 401. Other visitor received 404 for all three operations. | Passed. Browser cookie grants control over its own session. |
| API controls | Body cap, input validation, origin and header check, throttling | Invalid inputs, wrong origin, 9 KB POST, repeated writes | 422, 403, 413 and 429 as expected. Repeated idempotency key returned the same task. | Passed. Limits are stored in the single process. |
| HTTPS and SPA | Render TLS, FastAPI assets, route fallbacks | Opening and refreshing Network, direct cross-site navigation to Investigations, health and assets | React loaded. Health returned 200. Browser showed direct dashboard access. | Passed. Cold-start time is provider guidance. |
| Responsive frontend | Original React shell and graph | Responsive in-app browser at 390 px viewport | No horizontal overflow. Network and controls were accessible. | Passed for checked viewport. |
| Console | Runtime error handling | Browser run and subsequent deploy turnover | Normal first run showed no application errors. Old task URLs returned 404 after redeploy reset the session. | Explained. Open the dashboard root after a restart. |

Run the hosted check from the submission folder:

```text
python -m scripts.verify_hosted https://tracecrew.onrender.com --evidence-dir verified-runs
```

The verification creates synthetic sessions and writes no external data. It verifies signed terminal records with the project verifier. Render Free can spin down after 15 idle minutes. A wake can take about one minute according to Render. Session state is ephemeral, including during redeploys. [Render free service documentation](https://render.com/docs/free)

## Signed records recorded on Render

[Teamwork](../evidence/hosted-teamwork.json) · [Impersonation](../evidence/hosted-impersonation.json) · [Fake reviews](../evidence/hosted-fake-reviews.json) · [Bad work](../evidence/hosted-bad-work.json) · [Zero penalty](../evidence/hosted-no-penalty.json) · [Emergency stop](../evidence/hosted-cancelled.json)

## Screenshots

- [Verified incident investigation](screenshots/investigation.jpg)
- [Bad-work result and decision replay](screenshots/decision-replay.jpg)
- [Recovery playback](screenshots/recovery.jpg)
- [Hosted network](screenshots/network.jpg)
- [Mobile view](screenshots/mobile.jpg)

## Deployment AI usage log

Codex inspected the source, built API adapters, added public-demo controls, deployed the private repository and exercised the service. The available React source started in sample mode with a different API contract. The release connects same-origin to the actual engine. An early origin guard blocked judge links from another website. It now accepts document navigation while retaining API checks. A playback regression revealed that signed verdicts place their stage in the packet body. The adapter reads that field and the two archived bad-work records now render the expected sequence. The original one-page design and AI log remain in the submission as an updated single page.

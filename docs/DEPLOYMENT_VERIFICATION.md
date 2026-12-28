# Deployment verification

The original 67-test backend, eight-test React source and baseline ZIP were verified before deployment changes. See [baseline](BASELINE.md). Render is configured for the Free Docker instance and one worker. The [repository](https://github.com/Nikhil1869/TraceCrew) is private.

| Requirement | Implementation | Verification method | Result | Status and limitations |
|---|---|---|---|---|
| Five official features | Signed engine, operator controls, React network and investigations | Original suite and hosted smoke script | Local baseline passed | Hosted verification reported after rollout |
| Three synthetic attacks | Isolated sandboxes | Original suite, CLI and hosted smoke script | Local baseline passed | Hosted verification reported after rollout |
| Decision replay | Same candidate pool with verified penalty, plus zero-penalty run | Default and zero-penalty controls | Local baseline passed | Hosted verification reported after rollout |
| Visitor isolation and limits | Secure cookie, in-memory session registry, origin and body checks | Expiry/config tests and two hosted visitors | Smoke script included | A browser reset or server restart starts a new session |
| Render deploy | Docker build, health check, private repository | Render deploy status and HTTPS health check | Pending first rollout | Free-instance cold start applies |
| Packaging | Deployment ZIP, original ZIP preserved | Archive scan and SHA-256 | See final handoff | Excludes credentials and local dependencies |

## Deployment AI usage

Codex reviewed the separate frontend and backend, wrote adapters, added session protection, prepared Render configuration and ran checks. The brief described an integrated build. The extracted React source used sample data and a different API contract. The production frontend now reads the engine directly, and the build leaves the original sample mode available for frontend development. The initial public middleware reused local cross-site navigation rules. This would reject a judge's link from the submission portal. The deployment permits top-level navigation while leaving API origin checks in place.

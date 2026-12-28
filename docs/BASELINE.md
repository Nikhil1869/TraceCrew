# Baseline before deployment

Checked on 28 December 2026, around 16:54–16:56 IST, using CPython 3.12.10 and Node 24.19.0 on Windows. Both pages of the official Dumroo Problem 2 PDF were read again.

| Baseline | Command or evidence | Actual result |
|---|---|---|
| Backend | python -m pytest -q | 67 passed in 18.88s |
| React source | Unpacked tracecrew-frontend.zip from Downloads, excluding its local environment file | Source and lockfile available. No dist folder in the input. |
| Frontend | npm ci, npm test | 8 passed across one test file |
| Production build | npm run build | Success, with warnings about chunk size and a React compiler directive |
| Integration | Compared frontend/src/api with tracecrew/api.py | Separate packages. React defaulted to sample mode and expected a different API contract. |
| Fallback | TraceCrew.zip | Original SHA-256 f83e0bc4cebe93e76fa1d09897d57afa7eff5e92fef29d8600c31999a9f3e0cc |

The 69 backend and 16 frontend tests mentioned in the brief were not present in the source available here. The existing backend suite exercises three attacks, retry, decision replay, cancellation and evidence verification. The original backend ZIP and frontend download are recoverable independently.

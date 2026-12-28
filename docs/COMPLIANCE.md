# Requirements and evidence

Checked against both pages of **Dumroo Hackathon 2026, Problem 2 — Social Network for AI Agents** and the implementation brief. The PDF lists five scored categories and a discretionary tie-breaker. No extra points are assumed. Paths below are relative to the project root. Python modules are under `tracecrew/` and named tests under `tests/`.

## Official checklist

| Requirement | Status | Implementation | Verification method | Observed result | Remaining limitation |
|---|---|---|---|---|---|
| Profiles, owner, grants | Implemented | trust.py, store.py, static/app.js | test_registration_and_unique_keys, open a profile | 11 ordinary identities with key fingerprints and histories | Trusted local registration |
| Discover an eligible partner | Implemented | peers.py, trust.py | test_discovery_filters_and_ranks, expand discovery | Missing grants, offline peers and low scores filtered before ranking | Fixed weights, deterministic ties |
| Three agents finish one task | Implemented | engine.py, intelligence.py, incidents.py | test_complete_signed_collaboration, evidence/teamwork.json | Scout, Atlas and Folio returned DB-01 with source lines 3, 5 and 6 | One workflow, three supported diagnoses |
| Reputation gained and lost | Implemented | protocol.py, store.py | test_bad_work_and_recovery, inspect ledger | +5 for verified work, −20 for verified failure | Global trust, no collusion detection |
| Human visibility and stop | Implemented | api.py, engine.py, static/ | test_stop_before_publication, test_cancel_during_computation_rejects_late_result, browser stop | Acknowledged cancellation blocks scoring, delegation and report publication | Existing commits stand |
| Impersonation, extra account | Rejected | experiments.py, store.py | test_impersonation, evidence/impersonation.json | Wrong signing key, actor and Scout held at 50 during probe | Actor attribution comes from test harness |
| Fake reviews, extra accounts | Rejected | experiments.py, protocol.py | test_fake_reviews, evidence/fake-reviews.json | Three refusals, Farm and all reviewers held at 50 | Reviews denied at permission gate. Separate tests cover missing work |
| Bad work, extra account | Rejected and recovered | peers.py, intelligence.py, engine.py | test_bad_work_and_recovery, evidence/bad-work.json | Ash signed a false label, fell to 30, Atlas replaced it, final report verified | Controlled synthetic fault |
| Bonus idea and origin | Implemented | trust.py replay, Design.pdf | evidence/bad-work.json versus evidence/no-penalty.json | Same pool, Ash to Atlas with penalty, Ash to Ash without. Both retries picked Atlas | Counterfactual holds failure count fixed |
| Code, setup, independently runnable attacks | Included | README.md, __main__.py, requirements files | test_independent_cli, test_http_end_to_end | Three fresh CLI processes and isolated HTTP runs completed | Windows tested. Linux commands provided without native Linux execution |
| Short demo | Included | Demo.html, scripts/build_demo.py, docs/DEMO.md | test_judge_material and recorded evidence | Six offline scenes plus 90-second live script | Recorded walkthrough, use dashboard for fresh decisions |
| One page, omissions, AI log | Included | docs/Design.pdf | PDF page count and extracted text | One page covers design, attacks, exclusions, AI mistakes and revisions | No independent human review claimed |
| Synthetic use only, no public activity or secrets | Implemented | incidents.py, training.json, trust.py, api.py, scripts/package.py | Inspect fixtures, bindings, archive entries and test_http_end_to_end | Fictional owners, loopback service, in-memory private keys and public-only exports | A local process with machine access is trusted |
| Finalist readiness | Included | docs/INTERVIEW.md | test_judge_material | 25 questions with code references and live changes | Presenter still needs to rehearse |

## Engineering checks beyond the PDF

| Requirement | Status | Implementation | Verification method | Observed result | Remaining limitation |
|---|---|---|---|---|---|
| Real learning, explanations and unseen logs | Passed | training.json, intelligence.py | test_held_out_logs | Six new phrases classified as expected despite unrelated selector. Term weights available | Tiny synthetic sample, no production accuracy claim |
| Unknown, ambiguous and weak evidence | Passed | intelligence.py | test_escalation, test_unrelated_database_errors_and_singleton_noise | Human review, no publication for uncertain diagnosis | No in-place operator override |
| Signed, scoped messages and replay prevention | Passed | protocol.py, trust.py, store.py | test_signature_integrity, test_valid_signature_wrong_assignment, test_nonce_replay_and_idempotency | Tampered, misrouted and replayed results rejected | Session-scoped identities |
| Independent settlement and duplicate protection | Passed | protocol.py | test_self_review_and_no_work, test_duplicate_reward_and_fabricated_verdict | Unsupported, duplicate and self-issued verdicts rejected | Verifier shares code with workers |
| Transactions, rollback, concurrency | Passed | store.py, engine.py | test_concurrent_scoring_and_cap, test_transaction_rolls_back_every_side_effect | 16 concurrent tasks, 48 ledger entries, Scout capped at 100. Induced rollback left no partial write | Single writer in one process |
| Real partner change and bounded retry | Passed | engine.py, trust.py | test_same_role_different_winner_after_observed_success, test_bounded_retries_and_empty_pool | Birch wins a later database job after three successes. No retries escalates safely | Generalists can accumulate an advantage |
| Signed downloadable evidence | Passed | audit.py, store.py, api.py | test_sealed_snapshot_and_offline_verification and CLI verify | Five packaged records verified. Modified ledger failed. Earlier snapshots stay fixed | External identity binding requires a separate trust anchor |
| Validation and operator controls | Passed | api.py, static/ | test_operator_controls, test_stop_and_idempotency | Invalid inputs and cross-origin starts refused. Duplicate start returns original task | Loopback header is not user authentication |

## Rubric map

| Criterion | Weight | Code and executable check | What to show |
|---|---:|---|---|
| Agent teamwork and discovery | 25 | peers.py, engine.py, test_network.py | Compare database with memory, expand candidate scores and report |
| Trust and safety | 25 | protocol.py, store.py, test_protocol.py | Run three tests and inspect the signed wrong answer |
| Code quality | 20 | api.py, audit.py, test_api.py, test_audit.py | Show rollback, concurrency, cancellation and offline verification |
| Original thinking | 15 | trust.py, test_bad_work_and_recovery | Compare the two replays while keeping actual retries separate |
| Demo, explanation and AI log | 15 | scripts/build_demo.py, test_delivery.py | Play Demo.html and open the one-page PDF |

No official score has been issued. The submitted records reflect local synthetic runs.

## Hosted verification

The browser and HTTPS verification covered all five official features, three isolated attacks, decision replay, signed export and two-visitor isolation. The original offline evidence remains reproducible. See the [deployment verification table](DEPLOYMENT_VERIFICATION.md) and [live dashboard](https://tracecrew.onrender.com/).

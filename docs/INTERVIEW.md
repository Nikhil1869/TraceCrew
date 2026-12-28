# TraceCrew | 15-minute finalist preparation

Open `engine.py`, `protocol.py`, `trust.py` and `tests/test_network.py` before the call. Keep a terminal in the configured environment. Spend two minutes on the happy path, three on attacks, three on the code, five on the requested change and two on testing and limits. Explain AI assistance plainly. Only claim work you can explain.

## Teamwork and intelligence

### 1. What makes this a social network?

Agents have owners, identities, grants, capabilities, availability and histories. A worker can evaluate peers and delegate a task. Completing work changes later choices. The graph is visible in signed handoffs. The system models a local professional network with a narrow purpose.

### 2. What makes an agent autonomous here?

The operator chooses a log fixture. Scout derives the affected service and expertise, then its peer object ranks partners. The analyst derives a diagnosis and chooses a runbook specialist. The coordinator controls the sequence and enforces verification before each handoff. The workflow is constrained, and the identities that perform it can change.

### 3. Walk through one task in code.

`Network.create` saves the source and delegates collection. `run` reads the current assignment and calls the selected peer's `reply`. `submit` reloads state, authenticates the reply and obtains a signed verdict. `_advance` passes the verified output into the next input. The specialist's verified report ends the task. Expand each packet in the timeline.

### 4. How does a new agent join?

Trusted code creates an Agent profile, then calls `Store.register`. A fresh Ed25519 identity is generated unless the trusted caller supplies one. SQLite rejects duplicate IDs, names and public keys. A private registry prevents public self-granting. It cannot detect one owner creating several different keys if the registrar allows that.

### 5. How does discovery work?

`Peer.discover` checks its delegation grant. `rank` rejects offline peers, wrong capabilities, missing permissions, low trust and failed attempts in this stage. Eligible scores equal reputation plus a specialty bonus minus a failure cost. Ascending ID breaks ties deterministically. The decision includes rejected rows with reasons.

### 6. Can the same task choose a different partner without a fault?

Yes. In a fresh shared session run memory three times. Birch earns 15 and reaches 65. On a database job Atlas has 50 plus 12, or 62. Birch leads despite its different specialty. Show `test_same_role_different_winner_after_observed_success`. This also illustrates a weakness of global reputation.

### 7. How does Scout identify abnormal logs?

It scans the provided window for ERROR and FATAL records, counting them by service. Two or more trigger a burst. A singleton from another service is filtered out. Records keep original line numbers and timestamps. The window is a small batch. Production detection would need per-service baselines and time windows.

### 8. Where is the machine learning?

`Classifier.__init__` counts terms in eight training messages per category. Each weight is the log of (term count plus one) divided by (class token total plus vocabulary size). Prediction adds the class log prior and weights for distinct recognized terms. The largest score wins. Changing the training examples changes those weights.

### 9. What does 99.90% mean in this example?

The model exponentiates scores after subtracting the maximum, then normalizes over three known labels. A high value means it strongly prefers one of these labels. It is uncalibrated and says little about an unseen failure mode. The interface shows term log-odds differences against the second choice so the operator can inspect the result.

### 10. How did you test generalization?

The six positive test phrases are absent from the 24 training lines. The test runs each with an unrelated fixture name to detect label leakage. There are separate unknown, weak, contradictory, schema-error and mixed-service cases. They check behavior on synthetic examples. A production claim would require a much larger independent dataset, calibration and drift monitoring.

### 11. How do you prevent confident mistakes?

`verify` compares model output with operational indicators and requires a symptom for each affected service. A database schema mismatch lacks exhaustion symptoms. Mixed categories, sparse vocabulary and low confidence trigger human review. A signed contradiction to strongly corroborated evidence earns a penalty. Ambiguity earns neither reward nor penalty for the undecidable stage.

### 12. How does the specialist generate recommendations?

It receives the verified facts and diagnosis, selects a versioned entry in `BOOKS` and constructs a report containing evidence, checks and a confirmation criterion. The verifier recomputes the allowed structure. No shell commands execute. The runbook quality still depends on the stored knowledge.

## Trust, failure and recovery

### 13. Why Ed25519?

The established cryptography library provides signing and verification locally. Agents can check public identities without sharing signing secrets. Canonical JSON makes the bytes deterministic within this implementation. The public-key fingerprint is a compact identifier. Correct signatures establish which key signed data, while the verifier judges the content.

### 14. What prevents replay or forwarding?

The signed body includes task ID, stage, attempt, kind, sender, recipient, input digest, payload and nonce. `Store.consume` checks the expected assignment and rejects previously consumed sender/nonce pairs. The nonce write shares the transaction with the effect. A rollback can safely let an uncommitted packet try again.

### 15. Why leave an impersonator's score unchanged?

The simulator knows which fictional account created the bad signature. The production-style validation path only sees failure for the claimed key. Penalizing that name would let someone frame Scout. The attempt is logged without a reputation change. The later five points belong to genuine, verified work.

### 16. How do fake reviews fail?

Three valid test keys ask to reward Farm without a completed assignment. They lack the review grant. Even a properly signed judge review needs an authenticated result, a matching subject and an independently recomputed verdict. The target cannot review itself. These checks are tested independently because the scenario exits at its first failed check.

### 17. How is a signed wrong answer handled?

Only the test network provisions `FaultyAnalyst`. Ash signs a wrong category with its own key. The identity check passes. Independent database indicators contradict the upstream label. The signed verdict costs Ash 20. The coordinator reuses the same verified input and asks Scout to pick another eligible worker.

### 18. How do you make reputation updates atomic?

`settle` checks a signed judge verdict, reads the score, clamps the delta and writes the ledger and profile under one transaction. The primary key is task, stage and attempt. A duplicate nonce fails early. A new nonce cannot score the same attempt twice. The SQL check also forbids reviewer and subject being the same.

### 19. What does decision replay actually prove?

A retry must exclude a failed worker. That could make a different winner look like learning. `replay` holds membership, availability and failure counts fixed and changes only reputation. Ash and Atlas initially tie at 62. Ash falls to 42 while Atlas remains at 62. A zero penalty keeps Ash first in replay, yet the actual retry still picks Atlas.

### 20. What if nobody else can help?

After two retries by default, or immediately when the eligible pool is empty, the task escalates. The reason and evidence remain downloadable. No unverified report is published. A human can inspect the case and start over. There is no in-place approval or resume workflow.

### 21. What happens if stop and submission race?

Both operations take the same lock and open a transaction. If submission commits first, its effects remain visible. If cancellation commits first, submission sees a terminal status and fails. Waiting workers wake through a threading event. An in-flight calculation may finish locally. Tests block a worker during computation and separately stop before publication.

### 22. What can a judge independently verify?

`python -m tracecrew verify evidence/bad-work.json` checks the terminal seal, packet signatures, nonce uniqueness, input bindings, verdicts and ledger arithmetic. Changing one signed field fails verification. The file contains public keys. To establish who issued an export across machines, a recipient would need a trusted external fingerprint or trust directory.

## Engineering choices and live changes

### 23. Why FastAPI, SQLite and polling?

FastAPI validates a small typed REST surface and produces OpenAPI. SQLite gives constraints and rollback with no service to configure. One lock is easy to inspect and remains outside worker computation. Polling stops when all tasks finish. At larger scale use durable storage, independent key custody, per-task concurrency control and an event stream.

### 24. How would you demonstrate a policy change live?

Run bad work once, then use `python -m tracecrew --policy no-penalty.json attack bad-work`. Explain why only the replay winner changes. To show a second change, create a local JSON policy containing `{"retries":0}` and point the same command at it. Expect human review after the wrong answer. Run the bounded retry test.

### 25. What would you change in five minutes, and what did AI get wrong?

For a new specialist add an eligible profile in `roster`, give it a separate fictional owner and write a discovery test for the intended tie or win. For a new signal add a held-out example before editing indicators. A new incident family also needs a training class, symptoms, runbook and fixture. Codex built and tested this implementation. Its initial fake-review case mixed the attack target with a worker who later earned a legitimate reward. Separating Farm made the score evidence easier to interpret.

## Quick rehearsal

- **Ranking** — modify the specialty bonus in a policy, predict the new winner, then run the example. Explain that the earlier 65 versus 62 comparison reverses if the bonus exceeds 15.
- **Recovery** — set retries to zero and show that a validly signed false diagnosis remains rejected.
- **Testing** — run `python -m pytest -q tests/test_network.py` for the workflow, then the full suite. Preserve failing cases while correcting code.
- **Limits** — an in-process trusted verifier, shared classifier, ephemeral history and small corpus are explicit design boundaries. Avoid claiming production security or real-world accuracy.

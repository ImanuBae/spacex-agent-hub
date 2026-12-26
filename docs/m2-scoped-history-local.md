# M2 run-scoped history: local candidate, no live authority

## Corrected read boundary

The prior live reader selected the oldest 64 quiz rows for the entire
account/course, added fake milliseconds to siblings, and mapped unfamiliar
skills into synthetic Rasch buckets. It could therefore omit the 65th
submission and mix A with a later B retake (or late A with B). The new reader
requires a server-only authority for the exact account, course, learner,
enrollment, class, branch, entitlement edition and curriculum; the proof must
bind the entire grade, versioned render and attempt to that scope and an
artifact-specific question map. Legacy quiz events remain visible to existing
history and grade APIs. There is no backfill or inference from old rows.
A transfer may never union old results implicitly; an explicit reviewed
equivalence and owner-authorized scope would be a separate feature.

The SQL filters exact verified scope and excludes erased subjects before the
newest-first scan. A sentinel preserves the timestamp boundary; the output
returns complete batches chronologically, without invented times, up to 64
observations. Invalid proof, unmapped question/skill, absent authority, denied
consent or unknown target returns rule fallback. The Rasch compiler no longer
guesses skills by aliases, substrings or hashing and does not discard
same-time sibling observations solely for sharing a skill.

## Explicit missing writer/authority (production remains fallback)

No production authority is installed by the runtime loader. The existing
student-library route does not emit a run-bound grade proof, and this patch
does not change its POST/GET or grading/display. Current grade inputs are
strict (the M2 evidence envelope cannot be supplied by the ordinary writer);
synthetic test evidence is a fixture-only format for exercising the reader,
not a shipped issuer. Enrollment's owner response contains
currentEntitlement.version, but the BFF Enrollment/StudyGrant path drops that
version, can choose one of multiple active enrollments by package expiry, and
the current quizRenderRevision HMAC is only a bank digest, not bound to
account/course/learner/enrollment/branch/class/edition. Manual grants can skip
enrollment lookup entirely. Current CRM consent for B alone is not proof for
an old A grade. Do not attach a new current grant during an old quiz POST or
modify committed grade rows.

Before implementing the writer, add an authoritative unambiguous entitlement
selection and durable signed render receipt bound to the owner version,
account/course/learner/enrollment/class/branch/edition and current quiz bank;
validate at grade commit and retain the original scope on retries. Do not
label stale receipts as a new run. Obtain teacher-reviewed question/version
mapping with valid artifact provenance; the existing synthetic 12-item bank
is not evidence that the three real quiz IDs are equivalent. Couple any new
inference authority to fresh consent/erasure and scoped ownership. Only then
implement the authority resolver/verifier, and evaluate source quality on
independent target data. No new user data, training, flags, deployment or
production database operations are part of this patch.

Tests include an in-process synthetic service-entrypoint fixture and an
optional PostgreSQL WASM SQL check using an existing locally installed PGlite
module (M2_TEST_PGLITE_MODULE), not native production PostgreSQL, no network or
real identities. Use standard Vitest without that environment variable to
skip only the optional database check.


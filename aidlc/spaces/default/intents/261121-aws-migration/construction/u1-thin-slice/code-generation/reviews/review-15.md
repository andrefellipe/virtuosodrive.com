## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-11-28T10:40:22Z
**Iteration:** 5
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Minor | `docs/records/restore.md`, the bullet "The server's first call to the copy failed (503 after 2.3 seconds), and the smoke check passed only at its second attempt. A person opening the site in those seconds would have been shown an error." | Said more firmly than shown. Nobody opened the page in those seconds, and the 503 was the health check's answer. The site-information call answers a database failure with a 500 (`server/src/http/problem.ts`), which the page does not retry (`web/src/api/call-server.ts`), so an error is likely, but how long the window lasted is unknown (the next smoke attempt came about 10 s later). `docs/records/measured-speeds.md` is careful ("what a person would have seen at that moment was not tried in a browser"); this bullet and the sentence "For those seconds the site answers with an error" in `docs/operations.md` procedure 4 step 5 are not. | Reword both as an inference from the code and the log, for example "a person's call in those seconds would probably have failed; this was not tried". | Resolved (reviewer) |
| R-02 | Minor | `aidlc/spaces/default/intents/261121-aws-migration/construction/u1-thin-slice/code-generation/code-summary.md`, line 395 "The page is 75,321 bytes compressed" against the correction paragraph that says the page's size was corrected "as the pipeline printed it" | The earlier section still gives the maintainer's own build figure (75,321) without saying so, while the pipeline printed 75,302 for Release `1db1c19` (checked in run 45932874039: "page: 75302 bytes compressed"). The correction paragraph lists the size as corrected and the older figure stays unmarked, as it does for 33.5 and 6.5. | Add "(the maintainer's build; the pipeline printed 75,302)" there, or name this figure in the correction paragraph alongside 33.5 and 6.5. | Accepted risk |
| R-03 | Minor | `docs/operations.md`, the alarm rehearsal steps, step 2 "The email arrives within about 10 minutes" | The rehearsal's record now says the arrival times were not written down, so "about 10 minutes" has no measurement behind it. The only measured figure is the alarm's state change, about 1 to 2 minutes after the last failing request (05:16 and 05:17, raised 05:18:24). | Say "the alarm is raised within a few minutes; the email follows" or leave the time out. | Resolved (reviewer) |
| R-04 | Minor | `aidlc/spaces/default/intents/261121-aws-migration/construction/u1-thin-slice/code-generation/code-generation-plan.md`, Step 18 box | Step 18 ("The password page must work for a person") is still `[ ]`, though pull request 19 with that title was merged and deployed (run 45932874039). Steps 19 to 24 are ticked. | Tick it, or state why it stays open. | Accepted risk |
| R-05 | Minor | `docs/records/alarm-proofs.md`, rows "Requests made to the deliberately failing operation" (14 and 11 at 05:16 and 05:17) and "No email with fewer than 20 requests" (10 requests at 05:26) | New figures that I could not re-read: the AWS sign-in had expired. They rest on the server's log as cited in the file. | Nothing to change if the maintainer re-read the log. A reader cannot check them from the repository. | Accepted risk |
| R-06 | Minor | docs/operations.md > procedure 4 (restore) step 6 "Open the site. The answered view means the server read the copy."; and the failing-database-change rehearsal step 4 "It shows the same version as in step 1 and the answered view." | `web/src/App.tsx` no longer renders U1's status view, so a person following these two steps will not find an "answered view" or a version on the page. Step 7 (the database host) and the smoke check still prove what step 6 meant, but the text is no longer true of the page. | Reword both: for the restore, "the page lists the top folder (it read the copy)", and for the rehearsal, read the version from `/v1/site-information` or the smoke check's output. | Resolved (reviewer) |
| R-07 | Minor | e2e/tests/thin-slice.spec.ts > "the could-not-load view…" and "the page as it opens, and the password page, pass the accessibility scan"; web/src/status/SiteStatus.test.tsx | Beyond the owed request identifier and automatic focus (already decided), two other things U1 proved are no longer proved by any test. (1) The accessibility scan of U1's three status views (checking, answered, could not reach) is gone from the end-to-end tests, and `SiteStatus.test.tsx` has no scan, so the kept component is no longer checked for accessibility. (2) The page's own proof of the running Release (the version shown on the page equals `VD_EXPECTED_VERSION`) became a check of the server's `/v1/site-information` answer. The smoke check still checks that the page points at the Release's files. The "gives up after three tries" test now exercises the folder call, so U1's site-information retry count is proved by unit tests only. | Either add a component-level accessibility test of the three `SiteStatus` states, or record in `docs/examples.md` that the status view is an unscanned example. Nothing more needed for (2) and the retry count. | Accepted risk |

> R-01 Earlier decision: Accepted risk

> R-03 Earlier decision: Accepted risk

> R-06 Reviewer note: `docs/operations.md` restore step 6 now reads "The page lists the top folder: that means the server read the copy". Procedure 9 step 1 reads the version from `/v1/site-information` (pointing to restore step 8, which holds the command), and step 4 asks the same call again and then opens the page to see the top folder. Both match what `web/src/App.tsx` renders.

> R-06 Earlier decision: Accepted risk

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| `npm run check` | Exit 0 on the first run (lint, types, unit and integration tests with coverage, build, repository checks). Build: "Building Release dd43b9c", page 93,899 bytes compressed (budget 307,200), access gate 6,377 bytes (limit 10,240). "Repository checks passed (909 files)". `web/src/status/SiteStatus.test.tsx` did not fail in this run. | U1's files meet the checks as they stand. The flaky test did not fail, so it was not run again. |
| `terraform -chdir=infra/setup test` | 3 passed, 0 failed | Unchanged and sound. |
| `terraform -chdir=infra/environment test` | 26 passed, 0 failed | The header list is asserted (five names, `X-Accept-Gzip` in, and a new assertion that no `accept-encoding` is in the list). |

### Other checks

**1. `web/src/api/call-server.ts`.** The diff is small. `ReadOptions` gains `headers`. `attempt` takes `options` instead of `heldVersion`, and the caller's headers are spread first, then `Accept`, `X-Request-Id` and the held-version header. So the caller cannot replace `X-Request-Id` or a given `If-None-Match`; the known case of a caller replacing `If-None-Match` when none is held is not raised again. The 10-second limit, the retries (the same `RETRY_PAUSES_MS` loop, with `attempt` called the same way), the 503/429 retry, the 401 reload and never storing are untouched, because the diff does not reach them. `SiteStatus` reads site information without `headers`, so U1's own call is byte-for-byte what it was. Nothing else found. Coverage for the file is 96.6 percent.

**2. `infra/modules/edge/main.tf`.** Only the origin request policy changed: the comment, the policy's `comment` text and one list item (`Accept-Encoding` replaced by `X-Accept-Gzip`). The access gate's association, the behaviours, the cache policies for the page's files and the response headers policy are not in the diff. Nothing of U1 reads `Accept-Encoding`: `server/src/http/body.ts` says the server does not read it, and the two U1 operations answer with no compression logic of their own. The /v1 cache policy is "disabled", so nothing at the edge compresses on that header's account. The change was applied by Terraform on 2026-11-28 (run 46132421056) and the smoke check passed afterwards.

**3. `scripts/src/smoke-check.ts` and `.github/workflows/deliver.yml`.** The smoke check change is one optional `more` parameter on `get`, and the top-folder request now sends `X-Accept-Gzip: 1`. Every other request, the page checks, the password refusal, the retries and the limits are as they were. `go-back.yml` is not in the diff and uses the same smoke check, so it gets the extra header, which an older server ignores. `deliver.yml` changed one comment line (see the diff); the order of a deployment and the job dependencies are unchanged. During the deployment window, a server or page from before this change reads no compression header and answers plain; nothing fails.

**4. Documents.** `docs/operations.md`: restore step 6 and procedure 9 steps 1 and 4 are true as they now read (R-06 above). The new paragraph in section 6 on `X-Accept-Gzip` matches `server/src/http/body.ts`, `web/src/api/folder.ts` and the gates (value exactly `1`; plain answer for other callers; `answerBytes` as sent). The cross-reference "section 6" in `docs/examples.md` is the right section. `docs/records/measured-speeds.md`: the NFR9.2 row and its note are honest: 4.76 seconds at the caller is under 5, and the note says the target was met once in three observations and that the two failures were refusals, not slowness. `CONNECT_LIMIT_MS` is 2,000 in `server/src/db/deadline.ts`, as the note says. The numbers (1.42 s at the server, 1.02 s database sign-in) I could not check against the log.

**5. The flaky test.** `SiteStatus.test.tsx`, "shows the could-not-reach view with a focused Try again button...". The cause I can see, not reproduced: the test waits with `waitFor` for the status line's text to change, then asserts `document.activeElement` straight afterwards. In `SiteStatus.tsx` the focus is moved in a `useEffect` that depends on `view.kind`. That effect runs after the render has been committed, so the text can be on screen before the effect has run, and the assertion on focus then races with it. Under a loaded CI machine it loses now and then. It passed on my run. A fix on the test's side is to wait for the focus itself (`await waitFor(() => expect(document.activeElement).toBe(button))`); on the component's side, `useLayoutEffect` makes the focus part of the same commit as the text. Either closes the gap. This is U1's component, and the planned fix is in U3's next step.

### Summary

U1's behaviour is unchanged where it matters: the two operations, the call function's guarantees, the smoke check before the switch, go-back and the order of a deployment are as approved at `68c83e8`, and the edge changed in one list item with its comment and test. The restore and rehearsal text of R-06 is now true. READY, with no open finding.

What changed for a caller or a person since `68c83e8`:

- The edge no longer passes `Accept-Encoding` to the server; it passes `X-Accept-Gzip` in its place (`Accept`, `Content-Type`, `If-None-Match` and `X-Request-Id` as before). No U1 operation read the old header.
- A request made by hand to a folder comes back uncompressed unless it sends `X-Accept-Gzip: 1` (U3's operation; U1's site information was never compressed).
- `readFromServer` accepts a `headers` option; U1's own call does not use it.
- The smoke check sends `X-Accept-Gzip: 1` on its top-folder request.
- `docs/operations.md`: restore step 6 and rehearsal steps 1 and 4 no longer say the page shows a version or an answered view; a new paragraph in section 6 explains the header and why `Accept-Encoding` is not used.
- `docs/records/measured-speeds.md`: NFR9.2 now has one measurement (4.76 s) and a note of two refused first calls.
- A comment in `deliver.yml` and the same comment in `infra/modules/edge/main.tf` name the new header.

Not checked: the figures in the NFR9.2 note and the deployment run 46132421056 (I did not read the run or the log, only the repository); the end-to-end tests, as asked; the flaky test's cause was read from the code and not reproduced.

# Code Summary: U3, browsing and selecting

What was built from the approved code plan
(`aidlc/spaces/default/intents/261121-aws-migration/construction/u3-browsing/code-generation/code-generation-plan.md`),
on the branch `u3-browsing`, on 2026-11-27. All seventeen steps are done.
Nothing was deployed, committed or pushed, and no library was added.

The local checks pass. What only a deployment can show is written and has
not been run: the 19 end-to-end tests, the four gates against a real
environment, and the new steps of the pipeline. No browser was available on
this machine, so the page was never seen in one.

## Results of the checks

Run on 2026-11-27, after the last change of the repair that followed the
first review (see "Corrected after the first review"). The three commands
for `infra/setup` were run before that repair, which changed nothing there.

| Command | Result |
|---------|--------|
| `npm run check`, on the unchanged tree, before anything was edited | Passed: 28 test files, 223 tests; 91.78% of lines; page 75,323 bytes compressed |
| `npm run check`, at the end | Passed, exit 0: formatting clean; lint clean; type check clean; 56 test files, 760 tests, all passed; build succeeded; "Repository checks passed (902 files)" |
| Coverage, from that run | 93.79% of lines (1966 of 2096) against the floor of 80%; statements 93.65%, branches 91.87%, functions 93.06%. One figure over U1's and U3's code together; the threshold in `vitest.config.ts` was not touched |
| The page's size, from that run | 93,859 bytes compressed, against the limit of 307,200 |
| `terraform -chdir=infra/setup fmt -check -recursive` | Exit 0 |
| `terraform -chdir=infra/environment fmt -check -recursive` | Exit 0 |
| `terraform -chdir=infra/setup validate` | "Success! The configuration is valid." |
| `terraform -chdir=infra/environment validate` | "Success! The configuration is valid." |
| `terraform -chdir=infra/setup test` | "Success! 3 passed, 0 failed." |
| `terraform -chdir=infra/environment test` | "Success! 26 passed, 0 failed." Three of the 26 runs are new (`tests/browsing.tftest.hcl`) |

Not run here: Checkov, the dependency audit and the secrets scan (they run
in the pull request's checks); `npx playwright test` (it needs the deployed
test environment, and no browser is installed on this machine).

### Tests, by kind

537 tests are new: 760 at the end against 223 before. The plan estimated
about 230; the difference is tables run row by row (the name cases, the
listed icons, the refused identifiers and versions).

| Kind | New | Where |
|------|-----|-------|
| Unit | 381 | `server/src/drive` (97), `server/src/http` and `server/src/log` (37), `server/src/operations` (12 in `folder.test.ts`, 2 added to `index.test.ts`), `server/src/openapi.test.ts` (1 added), `db-migrate/src` (29), `scripts/src` (60), `web/src` (143) |
| Integration, against PostgreSQL 18.1 in a container | 152 | The `items` table (63), the change step and the name operations (41), reading folders and files (13), transactions on the server's access (8) and on the change runner's connection (4), the folder operation through the function's entry point (16), the sample loader (7) |
| Large integration (4,000 items) | 4 | `server/src/drive/folder-reading.large.integration.test.ts`, `server/src/operations/folder.large.integration.test.ts` |
| Terraform | 3 runs | `infra/environment/tests/browsing.tftest.hcl` |
| End-to-end, written and not run | 11 tests in 2 new files, in three engines at two widths | `e2e/tests/browsing.spec.ts` (8), `e2e/tests/selecting.spec.ts` (3); and of U1's 8, 6 changed and 2 only given a tag |

The quick command of the test instructions leaves the large tests out
because it leaves every `*.integration.test.ts` out; `npm run check` runs
them. No setting was needed for that.

## What was built, step by step

### Step 1: structure and configuration

- `server/src/drive/name-characters.json`: the one list of white-space characters (25) and invisible formatting characters (170), with the Unicode version it was taken from.
- `scripts/src/name-characters.ts`: generates from it the server's patterns (`server/src/drive/name-patterns.generated.ts`) and the text of the database's five checks on a name (`db-migrate/generated/items-name-checks.sql`), and puts those checks into the change file between two marker lines. `--check` fails when anything is out of date; the repository checks run the same comparison.
- The change runner imports the Drive module from the server's package; the build bundles it, with the sample set, into the change runner's package. Seen in the built file. The server's built package holds no statement that writes to `items`.

### Step 2: test runner

The unit-scoped command of the test instructions ran as the project stood,
before any test of this Unit existed: 24 files, 185 tests, passed.
Testcontainers started `postgres:18.1`. Nothing in `vitest.config.ts` was
changed.

### Steps 3 and 4: the `items` table

- `db-migrate/migrations/0002_items.sql`: one table for folders and files, every rule a named constraint or index, no trigger; the top folder "All" inserted with the table; `app` granted the right to read and no other.
- Tests in `db-migrate/src/items-table.integration.test.ts`, each breaking one rule by a direct write and expecting a refusal that names it: the fifteen name cases; every listed character; the rights of `app`; the change file applied to a database that has only U1's change, and applied again.
- `db-migrate/src/testing/items.ts`: direct writes for tests, shared with the server's tests.

### Steps 5 and 6: names, identifiers, the version tag

`server/src/drive/identifiers.ts`, `names.ts`, `version-tag.ts`: pure
functions, no database, no case folding. The name cases are one table
(`server/src/drive/testing/name-cases.ts`) used by the module's tests and by
the database's.

### Steps 7 and 8: data access

- `server/src/db/database.ts` (change 6): `transaction(...)`, under the same deadline; on any failure the transaction is rolled back where the connection still answers and the connection is discarded.
- `server/src/drive/walk.ts`, `folder-reading.ts`, `file-reading.ts`, `change-step.ts`, `store-errors.ts`. Two fixed statements answer a folder, "the walk" and "everything"; both open with the same recursive part, word for word. The change step is one transaction: lock, walk, name, position, write, raise the version.
- Tests cover every point Step 8 lists, including twenty additions at once, a held folder, twenty readers of a held folder, a change landing between the two statements, and the 65-level chain.

### Steps 9 and 10: the request steps and the folder operation

- Changes 1 to 5 in `server/src/http/operation.ts`, `request-steps.ts`, `problem.ts` and `server/src/log/entry.ts`; new `server/src/http/body.ts` (when compressing is worth it) and `server/src/log/fault.ts` (the four named faults).
- `server/src/operations/folder.ts`: `GET /v1/folders/{folderId}`. `server/openapi.yaml` and its test (change 9).
- U1's own tests of the request steps, the log entry and the application pass unchanged.

### Steps 11 and 12: the sample loader

- `db-migrate/src/mode.ts`, `client-transactions.ts`, `samples/sample-set.json` (570 items), `samples/sample-set.ts`, `samples/loader.ts`; `db-migrate/src/index.ts` takes the pipeline's instruction.
- Loading twice gives the same table as once; an interrupted load, repaired and run again, gives the same table as a clean one; production is refused before any connection.

### Steps 13 and 14: the page

- `web/src/api/call-server.ts` (change 7) and `web/src/api/folder.ts`.
- `web/src/folder/`: `address.ts`, `selection.ts`, `formatting.ts`, `icons.ts`, `FolderScreen.tsx`, `FileList.tsx`, `Breadcrumb.tsx`, `ActionBar.tsx`, `StatusLine.tsx`.
- Sixteen icons copied unchanged from `app/public/images/icons/` into `web/src/assets/icons/`, and one new `check.svg`. Nothing under `app/` was changed.
- `web/src/styles.css` carries the list, breadcrumb and action row, with changes 1, 3, 4, 6 and 7. `web/src/App.tsx` shows the folder screen; U1's status component and its tests stay.

### Step 15: infrastructure, pipeline, end-to-end tests

- `infra/modules/edge/main.tf`: the server's origin request policy passes five headers (change 8). `infra/modules/monitoring/main.tf`: two saved searches and one dashboard view drawn from the log.
- `.github/actions/deploy/action.yml`: the step "Sample content", only when the environment is `test`; the smoke check of the new version is told the Release has browsing.
- `scripts/src/smoke-check.ts`, `gates.ts`, `cli.ts` (`gate unchanged|compressed|speed|not-stored`), `repository-rules.ts` (the check of the deploy action's step), `earlier-release-tests.ts`.
- `.github/workflows/deliver.yml`: four gate steps, and the second half of the compatibility check. `.github/workflows/checks.yml`: one sentence of its note.
- `e2e/tests/browsing.spec.ts`, `selecting.spec.ts`, `folders.ts`; `e2e/tests/thin-slice.spec.ts` changed as listed below.

### Step 16: documentation and traceability

`docs/operations.md` (the sample loader, under "Things that happen by
themselves"), `docs/examples.md` (the patterns U4 to U8 copy), empty dated
rows in the four records, and this file with `source-manifest.json` and
`traceability.json`.

### Step 17: corrections from review 13 of U1's records

| Correction | Done |
|------------|------|
| `docs/records/restore.md`: "would have been shown an error" is an inference, and which smoke check | Reworded: inferred from the code and the log, not tried in a browser; the smoke check after the infrastructure change |
| `docs/operations.md`, procedure 4, step 5: the same | Reworded the same way |
| `docs/operations.md`: "arrives within about 10 minutes" | Removed; it now gives the one measured figure and says the arrival times were not written down |
| `docs/records/alarm-proofs.md`: the first `prove-identity-limits` run | A paragraph says its log is public and from before Step 21 |
| `docs/records/restore.md` no longer says the removal's result is owed | **Nothing to change.** The record already carries the removal's result (pull request 32's row), and no sentence in it says that result is owed |

## U1's tests that were changed

No test of U1's was removed. These were changed, each because what it
asserted is no longer so. All but one assert as strictly as before. The one
is the end-to-end test of the could-not-load view, which asserts less: two
things it used to assert are gone, and it now sets the focus by hand. It is
in the table below and under "For the maintainer to decide".

| File | Test | Change, and why |
|------|------|-----------------|
| `server/src/operations/index.test.ts` | "holds the health check and site information, and nothing else" | The list now holds the folder read as well; the test spells out all three |
| | "has a different name and address for every operation, all under /v1/ in kebab-case" | The pattern also allows a named part in braces; fixed parts must still be kebab-case |
| | "never adds the deliberately failing operation in production, even if asked" | The expected list gained `getFolder` |
| `web/src/status/SiteStatus.test.tsx` | "shows the site's name and logo around the status" | The App shows the folder screen; the test asserts that, and that the status view is no longer on the page |
| `e2e/tests/thin-slice.spec.ts` | "the page shows the answered view with the version and the environment" | The page no longer shows them; the test opens the page and asks the server for both |
| | "a person without the access cookie types the password..." | One line: the page a person gets into is the folder list |
| | "a wrong password shows the password page again..." | One line: asserts that neither Release's page is shown |
| | "the could-not-reach view appears when the server is blocked, and Try again works by keyboard" | Re-pointed at the list: three tries, then "Try again" by keyboard. No longer asserted: the request identifier shown to the visitor, and the focus moved to "Try again" by itself. The list's design asks for neither |
| | "each view of the page, and the password page, pass the accessibility scan" | Scans the page as it opens and the password page; the list's five views are scanned in `browsing.spec.ts` |
| | "the page contacts no address but the site's own" | Also opens the sample folder "One of each kind", so that the icons are covered |

Three of U1's end-to-end tests, and one new one, carry the tag
`@later-server` (see "The second half of the compatibility check"). For two
of U1's three, "without the access cookie the page and site information are
refused..." and "the entry document is never stored...", the tag is the only
change.

One text of U1's changed: the `detail` of the `notFound` Problem, from
"There is no such operation." to "There is nothing at this address.", because
a folder that is not found gets the same Problem and the answers must not
differ. No test read the old text.

## Where the code differs from the plan or the designs

1. **`name_key` is compared by code points.** The column is given the collation `pg_c_utf8` as well as being derived with it. With the database's default collation, the unique index on it took about 12 milliseconds for each name of 255 four-byte characters: filling the 4,000-item test folder took 100 seconds, and takes 0.07 now. The design names `pg_c_utf8` for the derivation only. What two names are "the same" is unchanged.
2. **Two rules more than the plan lists** in the table: an item is not its own parent; and the one item without a parent is a folder named "All" that is never deleted, which holds in the structure what `entities.md` says of the top folder.
3. **The lists are from Unicode 18.0**, as Node.js 24 carries it. PostgreSQL 18.1's own tables are Unicode 16.0. The checks list the characters themselves, so the difference changes nothing they refuse.
4. **`content_id` and the two account columns are of the type `uuid`.** The designs give no type. Neither stored contents (U4) nor accounts (U2) is designed yet.
5. **A deleted sample folder is created with what it holds in one change step.** The change step takes `contents` for a new folder. The reliability design asks for "created and marked deleted in that same transaction", and nothing can be added to a folder once it is hidden.
6. **The log's field for the time taken is `durationMs`**, U1's name; the designs say `duration`. The saved searches read `durationMs`.
7. **`Server-Timing` and `Vary` are sent only with a full answer**, so that the four not-found answers stay equal byte for byte.
8. **The focus ring is `#0454a0` for every control.** U1's `#f5a623` has a contrast of 2.03 to 1 on white, under the 3 to 1 that NFR6.23 asks for. U1's button ring changed with it. The contrasts are recorded in `web/src/styles.css`.
9. **The list is a native table with the role `grid`**, and every part's role written out. Rows that expose "selected" belong to a grid, and below 768 pixels the rows are laid out as blocks. A one-off scan inside jsdom found no violation in any of the five views; that is not the pipeline's scan in real browsers.
10. **A tap is told from a click by when a finger last touched the list**, within 800 milliseconds, not only by the kind of pointer the click reports.
11. **End-to-end "hidden items" cannot open the deleted sample folder's address**: nothing the site answers reveals its identifier. The test opens an identifier that belongs to nothing. That the two answers are identical is proved at the server (`server/src/operations/folder.integration.test.ts`).
12. **The touch journey is skipped in Firefox.** Whether Firefox's emulated tap behaves as a finger's does could not be tried here.
13. **One tag was added to Playwright tests** (`@later-server`), which the designs do not mention; see below.
14. **The page's title is the folder's name alone** ("All" for the top), as the design says; while no folder is shown it is "Virtuoso Drive".

## The second half of the compatibility check

Built as far as it can be built honestly, in `deliver`, after the gates.

- **What it does.** It checks out the Release running in production beside the new one and runs that Release's own end-to-end tests against the test environment, which now runs the new server. A failure blocks the Release.
- **What it covers.** The earlier Release's tests of the server's operations and of the access gate: for U1's Release, three of its eight end-to-end tests ("a wrong password...", "without the access cookie...", "the entry document is never stored..."). From this Release on, the tests that carry the tag `@later-server`.
- **What it does not cover.** The earlier Release's tests of what its own page shows. The test environment serves the new page, so those tests cannot pass, and they are not run. That an earlier page works against the new server is therefore still not tested anywhere.
- **Smallest alternative for the missing part, for the maintainer to decide.** Each Release's entry document is kept in the test environment at `/r/<version>/index.html`. The earlier Release's page tests could be run against that address, if the tests opened the page through one helper that takes the entry document's address. U1's tests do not, so this can start only with a later Release.

## Written and not run

| What | Why | First run |
|------|-----|-----------|
| The 19 end-to-end tests (11 new, 6 of U1's changed, 2 of U1's only given a tag), 114 with the six projects | They need the deployed test environment with its sample content, and no browser is installed here. They type-check, lint, and Playwright lists them | The pipeline, after U3's first deployment |
| The four gates against a real environment | The same. Each is unit-tested against a stand-in environment (30 tests) | The same |
| The step "Sample content" of the deploy action, and the smoke check's folder request | They run only in the pipeline | The same |
| The second half of the compatibility check in `deliver` | The same; its choice of tests is unit-tested | The same |
| The change to the edge's header rule, and the saved searches and dashboard view | Terraform validates and plans them against a stand-in; nothing was applied | The same |

## Not verified

- **That the version header and a compressed answer pass through the edge and the entry point** in both directions. The two gates exist for this.
- **That AWS accepts `Accept-Encoding` in the edge's rule.** If it refuses, Terraform fails in test before anything else changes. *Settled on 2026-11-28: AWS refused it, and Terraform failed in test before anything else changed. Step 18 replaced the header; see "The server is told by a header of our own that a caller accepts gzip (Step 18)". What is still not verified is that AWS accepts `If-None-Match` and `X-Accept-Gzip` in the same rule.*
- **How the page looks and behaves in a browser**: the layout at 320 pixels, the 44-pixel sizes, the colours, the focus ring, touch.
- **The dashboard's log view in AWS.** Its search is now a count grouped by outcome and by five minutes, shown as a table. Neither the search nor the view has been run against AWS; and whether the service would draw it as one line per outcome, as the monitoring design pictures it, has not been seen and is not relied on.
- **Case in letters newer than the database's tables** (the reviewer's residue). The character lists are from Unicode 18.0; PostgreSQL 18.1 folds case by its own tables, which are Unicode 16.0. A pair of letters that was given upper and lower case only in Unicode 17 or 18 is not folded by the database, so two names that differ only in the case of such a letter would count as two names, not one. No test covers this, and none can make the database fold what its tables do not hold; it ends when the database's tables catch up.
- **Speeds.** None was measured. The rows are in `docs/records/measured-speeds.md`.
- **That the 2 seconds the server allows for opening a connection suffice for a first folder request after a quiet period.** The plan leaves that question to a proposal of its own.

## For the maintainer to decide

1. **The rehearsal "a deployment whose sample loading fails" cannot be done as designed.** It needs a failing sample entry to be merged, and the pull request's checks refuse one twice: the test of the sample set, and the test that loads it into a real database. U1 met the same wall and built a switch. `docs/records/failing-deployment.md` says so.
2. **The page half of the compatibility check** is missing; an alternative is described above.
3. **The types of `content_id` and the account columns** (`uuid`) bind U4 and U2.
4. **Sample names are partly Portuguese, partly English** ("1º Período", "Twenty items"). The end-to-end tests find folders by these names.
5. **What a person is given when the list cannot be loaded, compared with U1's page.** U1's end-to-end test of this view was re-pointed at the list (`e2e/tests/thin-slice.spec.ts`, "the could-not-load view appears when the server is blocked, and Try again works by keyboard") and now asserts less. It no longer asserts that the request identifier is shown to the visitor, nor that the focus moves to "Try again" by itself; and the test now puts the focus on "Try again" by hand before it presses Enter. The designs of U3's list ask for neither, so the page was built without them and the test follows the page. What that means for a person on the page:
   - **Kept:** after three tries the page says "The list could not be loaded." and offers "Try again", which works with a mouse, by touch, and by keyboard once it has the focus.
   - **Gained:** the breadcrumb stays and its steps are links that work on their own, so a person can move to another folder without trying again.
   - **Lost, the request identifier.** U1's page showed "Request identifier: ..." under the message. The list shows none. A person who reports "the list could not be loaded" can no longer quote the one value that finds their request in the log (`docs/operations.md`, procedure 6); the maintainer has to search by time instead.
   - **Lost, the focus on "Try again".** On U1's page the keyboard was put on "Try again" when the failure appeared, so Enter tried again at once and a screen reader landed on the control. On the list the focus stays where it was; a keyboard user must move to "Try again" with Tab. The failure is also not said in the polite status line, which says nothing in this state.
   - **To decide:** whether the list's could-not-load view should show the request identifier, move the focus to "Try again", or both, as U1's page did. Either is a small change to `web/src/folder/FileList.tsx` and `FolderScreen.tsx` with its tests, and would let the end-to-end test assert again what it used to. Nothing was changed for this in the repair.

## Corrected after the first review

The first review of this Unit's code (NOT-READY: one Major, three Minor) was
answered by one repair on 2026-11-27. Only these four points were touched.

1. **Major: a transaction given up at its deadline could keep part of its work.** Found by the reviewer in `Database.transaction` (`server/src/db/database.ts`). When the deadline passed, the caller was answered with a failure, but the work was still running on the same connection. The rollback was queued behind the statement in flight, and any statement the work sent afterwards was queued behind the rollback, so it ran outside the transaction and was kept on its own. A change step could have lost its insert to the rollback while its version rise was kept, or the reverse.
   - **Changed:** from the moment a transaction is given up, because its deadline passed or its work failed, the connection handed to the work refuses every further statement by throwing `TransactionAbandonedError`. The mark is set before the rollback is sent; a statement sent after the deadline is refused even before that; and the commit is not sent for work that ends after its transaction was given up.
   - **New tests** in `server/src/db/transaction.integration.test.ts`, against PostgreSQL: "refuses every statement the work still sends after the deadline has passed, so that neither its earlier write nor its later one is kept" (the work writes a file, pauses past the deadline, then tries a second write and a version rise; asserted: the caller gets the deadline's failure, the work is refused at its next statement with `TransactionAbandonedError`, the folder holds neither file, and its version is unchanged), and "refuses a statement sent on a transaction whose work has already failed". The earlier deadline test, whose work ends with a pause, is kept.
   - **Seen without the change:** with the refusal switched off for one run, both new tests failed, at the assertion that the late statement is refused (the late statement had been sent to the connection and ended with it). That run stopped there, so whether the late write was kept in that run was not looked at.
   - **`db-migrate/src/client-transactions.ts`, checked as asked.** It has no deadline: it waits for the work to end before it sends the commit or the rollback, so it cannot give up on work that is still running, and the fault above could not arise from the change step, whose statements run one after another. The weaker form of the same shape was there all the same: work that failed, or ended, while a branch it had not waited for was still to send a statement, would have had that statement kept on its own. The same guard was added, and a new file `db-migrate/src/client-transactions.integration.test.ts` (4 tests) covers the two ordinary outcomes and a statement sent after a failure and after a commit.
2. **Minor: the dashboard view's search.** It counted each outcome with a comparison inside `sum()`, which was not verified to be accepted. It is now `filter operation = "getFolder" | stats count(*) by folderOutcome, bin(5m)`, shown as a table (`infra/modules/monitoring/main.tf`). The view's title is unchanged and Terraform's tests pass. A table, not a chart, is a step back from the monitoring design's "count over time for each of the four outcomes"; see "Not verified".
3. **Minor: the could-not-load end-to-end test.** Not changed, as asked. It is now listed under "For the maintainer to decide", point 5, with what a person gets and loses.
4. **Minor: this summary contradicted itself** about U1's changed tests. The sentence under "U1's tests that were changed" now says that one of them asserts less.

The reviewer's residue on the character lists is under "Not verified".

## The server is told by a header of our own that a caller accepts gzip (Step 18)

Built on 2026-11-28, on the branch `u3-compression-header`, started from
`aws-migration` after Steps 1 to 17 were merged. Nothing was deployed,
committed or pushed, and no library was added. Sections above this one
describe the code as it was before this step; where they name
`Accept-Encoding` as what the server reads, this section corrects them.

**The failed deployment.** The first deployment of this Unit to the test
environment (run 46099600748) stopped at the infrastructure step. AWS
refused the edge's rule for the headers passed to the server: "The parameter
Headers contains Accept-Encoding that is not allowed". Nothing was put in
place. This was the third item of "Not verified", and it ended as that item
said it would.

**What was changed.**

- *The header.* A caller says it can read gzip with `X-Accept-Gzip: 1`.
  Present with exactly that value, it can; absent or with any other value,
  it cannot. The other two conditions of performance design P22 are as they
  were: the answer is over 1 kilobyte, and the compressed form as handed
  over is the smaller. The server no longer reads `Accept-Encoding`.
- *Server.* `server/src/http/body.ts` holds the header's name and value and
  the check (`acceptsGzip` is now an exact comparison; the parsing of a list
  of encodings and weights is gone). `server/src/operations/folder.ts`
  declares `x-accept-gzip` in place of `accept-encoding`, and a full answer
  says `Vary: X-Accept-Gzip`. `Vary` and `Server-Timing` are still on the
  200 only; the code of the four "not found" answers was not touched.
  `server/openapi.yaml` describes the request header and the `Vary` header.
- *Edge.* `infra/modules/edge/main.tf`: the rule passes exactly
  `X-Request-Id`, `Accept`, `Content-Type`, `If-None-Match` and
  `X-Accept-Gzip`; a comment says why the standard header is not there.
- *Page.* `web/src/api/folder.ts` sends the header with every request for a
  folder, on every attempt. For that, `readFromServer` in
  `web/src/api/call-server.ts` takes headers of the call's own, which cannot
  replace the ones it sets itself. No other call sends it, and nothing else
  in the page changed. The call is to the page's own address, so the extra
  header causes no preflight request; the comment beside it says so.
- *Checks of a deployed environment.* In `scripts/src/gates.ts` every
  request for a folder sends the header, as the page does. The gate
  "compressed" now makes two requests for the 500-item folder: one with the
  header, one without. The smoke check's request for the top folder
  (`scripts/src/smoke-check.ts`) and the end-to-end tests that ask the
  server for a folder themselves (`e2e/tests/browsing.spec.ts`, with the
  constant in `e2e/tests/folders.ts`) send it too. A comment in
  `.github/workflows/deliver.yml` was corrected; no step changed.
- *Documents.* `docs/operations.md`, section 6, has the paragraph on the
  header and why the standard one could not be used; step 6 of the restore
  procedure now reads "the page lists the top folder"; in procedure 9 the
  version is taken from `/v1/site-information`. `docs/examples.md` points to
  it. `docs/records/measured-speeds.md` has the NFR9.2 measurement of
  2026-11-28 and the note that the target was met once in three
  observations.

**How the gate tells compressed from plain.** The runtime's `fetch` unpacks
a gzip answer by itself, so the bytes the gate reads are the same either
way. The gate asserts on what the answer says of how it travelled, which
`fetch` leaves as it came: the `Content-Encoding` response header must be
`gzip` for the request with the header and absent (or `identity`) for the
request without. When both answers also carry a `Content-Length`, the
compressed one must be the smaller, and the two sizes are printed; when
they do not, the gate says the sizes were not compared and does not fail
for that. Both answers must unpack to the 500 items with the right first
name. The request without the header also sends `Accept-Encoding: identity`
to the edge, so that nothing on the way has cause to compress its answer;
that header does not reach the server.

**Where `Accept-Encoding` still appears, and why.** None of these is an
input to the server.

| Where | Why |
|-------|-----|
| `infra/modules/edge/main.tf`, `enable_accept_encoding_gzip` and `enable_accept_encoding_brotli` | U1's rule for keeping the page's files at the edge: the edge's own compression of those files. Not about `/v1` |
| `infra/modules/edge/main.tf`, the comment on the server's rule; `infra/environment/tests/browsing.tftest.hcl`, a comment and one assertion | They say that the header must not be listed, and the assertion fails if it is |
| `scripts/src/gates.ts`, the plain request of the gate "compressed" (`identity`), and its test in `scripts/src/browsing-checks.test.ts` | Sent to the edge, as above |
| `server/src/http/request-steps.answers.test.ts`; `server/src/operations/folder.integration.test.ts`; `server/src/operations/folder.large.integration.test.ts` | Tests that send it to the server on purpose, to show that it is not handed to the operation and changes nothing |
| Comments in `server/src/http/body.ts`, `server/src/operations/folder.ts`, `scripts/src/gates.ts`; the paragraph in `docs/operations.md` | The reason for the header of our own |
| The designs and reviews under this Unit's record, the plan, the audit | Not edited; see below |

**What is tested.** 18 tests are new, 778 against 760, and the existing
ones that sent `Accept-Encoding` to the server send the new header.

| File | New or changed tests |
|------|----------------------|
| `server/src/http/body.test.ts` | Header present with `1`; absent; ten other values, one test each (empty, `0`, `true`, `yes`, `gzip`, a list of encodings, `1` with a space, `1,1`, `1.0`, `01`); the header's name and value |
| `server/src/operations/folder.integration.test.ts` | 500 items with the header (compressed, unpacks to the plain answer) and without (plain), both with `Vary: X-Accept-Gzip`; new: 500 items stay plain for a caller that sends only `Accept-Encoding`, or the header with `0`, `true`, empty or `gzip`; a small answer stays plain with the header |
| `server/src/operations/folder.large.integration.test.ts` | 4,000 items without the header (and with `Accept-Encoding: gzip`, which changes nothing) and with it, each under 5.5 megabytes |
| `server/src/http/request-steps.answers.test.ts`, `server/src/operations/folder.test.ts` | The declared headers are `if-none-match` and `x-accept-gzip`; an undeclared `accept-encoding` is not handed over |
| `web/src/api/folder.test.ts` | The header is sent with and without a version held; new: on every attempt of a retried request; new: not by another read, and a call's own headers cannot replace `Accept` or the request identifier |
| `scripts/src/browsing-checks.test.ts` | The gate "compressed": passes with gzip for the first request and plain for the second; fails when the first is not compressed; new: fails when the second is compressed; new: sizes reported, and a failure when the compressed one is not smaller; fails on a wrong list in either; new: fails when either request is not answered 200. New: every gate sends the header with every folder request but the one plain request. New: the smoke check sends it to the folder and to nothing else |
| `infra/environment/tests/browsing.tftest.hcl` | The rule lists exactly the five headers; a new assertion that `Accept-Encoding` is not among them |

**Results, 2026-11-28.**

| Command | Result |
|---------|--------|
| `npm run check` | Passed, exit 0: formatting, lint and type check clean; 56 test files, 778 tests, all passed; 93.9% of lines against the floor of 80% (statements 93.75%, branches 92.04%, functions 93.05%); page 93,900 bytes compressed against 307,200; "Repository checks passed (906 files)" |
| `terraform -chdir=infra/setup fmt -check -recursive` | Exit 0 |
| `terraform -chdir=infra/environment fmt -check -recursive` | Exit 0 |
| `terraform -chdir=infra/setup validate` | "Success! The configuration is valid." |
| `terraform -chdir=infra/environment validate` | "Success! The configuration is valid." |
| `terraform -chdir=infra/setup test` | "Success! 3 passed, 0 failed." |
| `terraform -chdir=infra/environment test` | "Success! 26 passed, 0 failed." |

No threshold was touched. The end-to-end tests were not run: they need the
deployed test environment.

**What only a deployment proves.**

- That AWS accepts `If-None-Match` in the same rule. The failed deployment
  named only `Accept-Encoding`; whether that was the only header it would
  refuse is not known. That it accepts a header of our own there is
  expected and equally unseen.
- That `X-Accept-Gzip` reaches the server through the edge and the entry
  point, and that a compressed answer and the version header come back out
  through both. The gates "compressed" and "unchanged" are what shows it.
- Whether the answers carry a `Content-Length` through the edge. If they do
  not, the gate "compressed" rests on `Content-Encoding` alone.

**The designs name `Accept-Encoding` and are to be read with this
correction.** They were not edited: `logical-components.md` (change 8),
the performance design (P22), the security design (S21),
`infrastructure-specification.md` and `cicd-pipeline.md`. Wherever they say
the edge passes `Accept-Encoding` or the server reads it, read
`X-Accept-Gzip` with the value `1`. S21's point stands: the header carries
no credential.

**Different from Step 18 as written.**

- Procedure 9 of `docs/operations.md`: step 1 was changed as well as step
  4, because step 4 compares with the version noted in step 1, and the page
  shows no version.
- The Terraform test has one assertion more than asked: that
  `Accept-Encoding` is not in the list.
- The gate also compares the two sizes when both are declared.
- `source-manifest.json` is unchanged: no file was added, and every file
  this step changed was already among its 117 paths.
- The diary (`memory.md`) was not written to in this step.

## The list keeps its place, and what the first end-to-end run found (Step 19)

Built on 2026-11-28, on the branch `u3-e2e-fixes`, started from
`aws-migration` at `dd43b9c`, the Release the test environment runs.
Nothing was deployed, committed or pushed, and no library was added. For
the first time the end-to-end tests were run on the developer's machine, in
real browsers.

**One thing is not done.** The whole end-to-end suite was to be run once
more against the test environment at the end. It was not: the AWS sign-in
on the machine expired before that run, and without it the access password
cannot be read. Late in the session the browsers also began to stall, in
tests that had passed earlier with the same code (see "What went wrong
with the browser runs"). The runs reported below were made before both.

### The failed run and its two faults

Run 46132421056 deployed this Unit to test for the first time, and the
end-to-end tests then failed in 27 of 114 runs. Run here against the same
Release before anything was changed: 27 failed, 83 passed, 4 skipped, the
same 27.

They are nine tests, not ten. At 320 pixels, in each of the three engines:
seven tests that open a folder by double-click (browse; the 500-item
folder; names as text; long names and a deep path; hidden items; select
with a mouse; and U1's "the page contacts no address but the site's own"),
and "the views of the list". At 1280 pixels, in each engine: "the views of
the list" alone.

- *Fault 1, in the page.* Below 768 pixels the list moved down when a row
  was selected, so the second click of a double-click landed on the row
  above.
- *Fault 2, in a test.* "The views of the list" took its holding function
  away while that function still held a request. The browser driver then
  let the request go itself, and the function tried to let it go again:
  "Route is already handled!". At 320 pixels this fault hid fault 1 in the
  same test.

### What was measured

On the test site as deployed, in chromium, firefox and webkit, the same
figures in all three to a tenth of a pixel. Tops of the first four rows, in
pixels from the top of the page:

| Width | Where | Nothing selected | One selected | Several selected | Cleared |
|-------|-------|------------------|--------------|------------------|---------|
| 320 | "All" (folders) | 338.6, 391.6, 444.6, 497.6 | 411.4, 464.4, 517.4, 570.4 | the same as one | 338.6, … |
| 320 | "Twenty items" (files) | 338.6, 400.6, 462.6, 524.6 | 472.1, 534.1, 596.1, 658.1 | 411.4, 473.4, 535.4, 597.4 | 338.6, … |
| 1280 | both | 367.1, 421.6, 475.6, 529.6 | the same | the same | the same |

What moved the rows at 320, measured part by part:

- The row of actions: 69.8 pixels high with two actions, 130.6 with four,
  191.3 with five. The first line is taller than the others because "New
  Folder" wraps to two lines of text.
- The status line: 32 pixels without "Clear", 44 with it, because "Clear"
  is at least 44 pixels high there.
- So one folder selected moves the list 72.8 pixels (60.8 and 12), and one
  file 133.5.

What did not move it: a row's own height is the same selected or not (53
pixels in "All", 62 in "Twenty items"), with the tick box or the check
mark; the focus rings are outlines and take no room; the page did not
scroll. At 1280 nothing moved in any state tried.

One more mover was found by reading the styles and then shown in a
browser: a status text too long for one line. "Folder <a 255-character
name>, 8 items." wraps to several lines at either width, and the list
moves up when the text becomes "1 item selected.". No sample folder has a
long name, so this needs a made-up answer to be seen.

With the fix, from a local build, the same in the three engines (firefox a
tenth of a pixel off):

| Width | Where | In every state |
|-------|-------|----------------|
| 320 | "All" | 472.1, 525.1, 578.1, 631.1 |
| 320 | "Twenty items" | 472.1, 534.1, 596.1, 658.1 |
| 1280 | both | 367.1, 421.6, 475.6, 529.6, as before |

The states tried: nothing selected; one row; several; an action saying it
is not available yet; a file double-clicked; cleared; a row selected with
the keyboard.

### What was changed

- *The row of actions* (`web/src/folder/ActionBar.tsx`,
  `web/src/styles.css`). It could not be done in the styles alone: the row's
  height depends on how the labels wrap, so a fixed height would be a guess
  that breaks with another font or larger text. After the actions that fit
  the selection, the row now holds one empty place for each action that
  does not. A place takes the room that action's button would take and is
  no button: a `span`, hidden from sight and from assistive technology,
  not reachable by the keyboard, with no icon fetched. Below 768 pixels it
  keeps its room; from 768 pixels the styles take it away, so nothing
  changes there. Rule BR4.4 holds: no action that does not fit is shown.
- *The status line* (`web/src/styles.css`). Where "Clear" is 44 pixels
  high (below 768 pixels, and on touch devices of any width) the line is
  always at least that high. Its text no longer makes it taller: from 768
  pixels the text stays on one line and a text too long ends in an
  ellipsis; below 768 pixels it may take two lines, set closer, inside the
  line's fixed room, and a longer text ends in an ellipsis.
- *The tests* (`e2e/tests/selecting.spec.ts`, `e2e/tests/folders.ts`,
  `e2e/tests/browsing.spec.ts`). Two new end-to-end tests of the rows'
  places, and the helper `rowTops`. "The views of the list" takes its
  holding function away only after the list is shown; what it asserts is
  unchanged. `openFolder` still double-clicks the row.
- *Correction (a)*, `web/src/status/SiteStatus.test.tsx`. The test waits
  for the focus itself. The test that replaces the browser's `fetch` puts
  it back, and a new test checks that. The component was not changed. The
  one failure of 2026-11-28 was not reproduced: 40 runs of the file, and
  one in shuffled order, all passed before the change.
- *Correction (b)*, `web/src/api/call-server.ts`. A call's own header named
  `Accept`, `X-Request-Id` or `If-None-Match`, in any letter case, is left
  out. Before, only the exact spelling was replaced; `accept` beside
  `Accept` would have been sent as one header with two values.
  `If-None-Match` is left out even when no version is held.
- *Correction (c)*, `server/src/operations/folder.ts`. The "unchanged"
  answer carries `Vary: X-Accept-Gzip`, as the full answer does.
  `server/openapi.yaml` says so.

### What the fix costs

At 320 pixels the list now starts 133.5 pixels lower with nothing selected
(472 pixels from the top, where it was 339), and an empty band shows under
"Upload" and "New Folder". On a screen 720 pixels high, five rows show
where seven and a half did. This is what the step asks for; it is said
here because a person will see it.

### How the page fix was shown in a browser

The test environment serves the page as merged, so the fix was shown from
a local build:

1. A configuration file `web/vite.local.config.ts`, made for this and
   deleted afterwards, took the project's own `web/vite.config.ts` and
   added two things: the build goes to `dist/web-local` (ignored), and
   Vite's preview server passes every call to `/v1` on to the test
   environment, adding the access cookie from the environment variable
   `VD_ACCESS_PASSWORD`. The file held no secret.
2. `npx vite build --config vite.local.config.ts`, then
   `npx vite preview --config vite.local.config.ts`, started with the
   password read from Parameter Store inside the command.
3. The end-to-end tests were run with `VD_BASE_URL` set to the preview
   server's address and a made-up value as the password: the browser never
   held the real one.

So what was in the browser was the fixed page, built as a Release's page is
built, talking to the real server and the real sample content. What it was
not: served by the edge. U1's tests of the edge (the password page, the
headers of the entry document) cannot run this way and were not counted.

### The end-to-end runs made here

| Against | What was run | Result |
|---------|--------------|--------|
| The deployed page, before any change | The whole suite, three engines, two widths | 27 failed, 83 passed, 4 skipped: the same 27 as the pipeline's run |
| The deployed page, with the corrected tests | "The views of the list" and the first new test | "The views" passed at 1280 in chromium and webkit and failed once in firefox, on another fault (below); at 320 it failed in all three, now on fault 1. The new test failed at 320 in all three, as it must, and passed at 1280 |
| The deployed page | "The views of the list" at 1280, four times in each engine | 12 of 12 passed |
| The local build of the fixed page | `browsing.spec.ts` and `selecting.spec.ts`, three engines, two widths | 74 passed, 4 skipped, none failed. By engine and width: 13 passed in chromium-320 and in webkit-320, 12 in each of the other four |
| The same, each test three times | | 220 passed, 2 failed, 12 skipped. Both failures were the test environment's request limit answering 429 to a direct request in "no session", in chromium: three copies of every test at once asked too fast. Not a fault of the page |
| The local build | U1's "the page contacts no address but the site's own" | Passed at both widths in chromium and firefox, twice each; in webkit it passed once at 320 and then stalled (below) |

The new test's failure on the deployed page, at 320 pixels in each engine:
"The first rows, in pixels from the top of the page, after one folder was
selected; before any selection they were at 338.6, 391.6, 444.6, 497.6,
550.6, 603.6", received 411.4, 464.4, 517.4, 570.4, 623.4, 676.4.

The 4 skipped are the touch test, which runs only at 320 pixels in the
engines that can emulate touch.

A third fault was found by these runs and corrected, though the step does
not list it: "the views of the list" counted the icons that had not loaded
at once after opening a folder, and once, in firefox, found eight not yet
loaded. It now asks until none is missing, within the usual wait.

### Which tests can pass only against the fixed page

Against the deployed Release `dd43b9c` these fail at 320 pixels in every
engine, and each was seen passing against the local build in every engine
(the last with the exception said above):

- browse: open "All", go four folders down, …
- the views of the list: …
- the 500-item folder is listed whole, in order
- names as text: …
- long names and a deep path never widen the page
- hidden items: …
- select with a mouse: …
- the rows keep their place when a selection is made, changed or cleared
  (new)
- the rows keep their place when the status line changes from a text too
  long for one line to a short one (new). Whether it fails on the deployed
  page at 1280 as well was not run; from the measurements it would
- U1's "the page contacts no address but the site's own"

### What went wrong with the browser runs

After about an hour of runs, tests began to stall with the list still
"loading": first webkit against the local build, later webkit and one
firefox test against the deployed site too, in tests that had passed
before with the same code. Requests made with `curl` at the same moments,
directly and through the local server, were answered in under 1.5 seconds.
Serving the local build under the numeric address, and taking the test
environment's `Strict-Transport-Security` and `Alt-Svc` headers off the
answers passed on, did not cure it. The cause was not found. It is
recorded so that it is not mistaken for a fault of the page, and so that
it is not ruled out as one either: the pipeline's run after the merge is
what settles it.

### The request limit, and the whole suite run three more times

Added after the first report of this step, the AWS sign-in renewed.

**The conductor's run.** The whole suite against Release `dd43b9c` with
the corrected tests, on a fresh start: 34 failed, 88 passed, 4 skipped, in
2.3 minutes, no stall. Thirty-three are expected against the unfixed page:
at 320 pixels in each engine the seven double-click tests, "the views of
the list" and the two new tests (30), and at 1280 in each engine the
second new test (3), which settles what was left open above. The one not
expected: "no session: a folder is read with no session, …" in
chromium-320.

**Its cause was not seen again, and is taken to be the request limit.**
Run alone in the six projects, the test passed six times. The whole suite
was then run three times here and it passed every time. What is known: in
the tripled run above the same test failed twice with "Expected: 404,
Received: 429"; it makes four direct requests to `/v1` one after another
with no pause, while the other tests' pages ask too; and the test
environment refuses above 10 requests a second, 20 in a burst. The
conductor's failure itself was not read here, so "a 429" is the likely
cause and not a seen one.

**What was changed, in the tests only.**

- A helper, `askServer` in `e2e/tests/environment.ts`. Every direct
  request of a test to `/v1` goes through it. An answer of 429 is asked
  again after 0.5, 1, 2 and 4 seconds; if the fifth try is refused too, it
  throws, saying that the request limit refused the request and that this
  is not an answer of the Release. A 429 is never handed back as an
  answer. Every other answer is handed back at once.
- The tests that make direct requests and now use it:
  `browsing.spec.ts`, "hidden items" (one request) and "no session"
  (four); `thin-slice.spec.ts`, "the page shows the folder list, and the
  server answers with the version and the environment" (one), "without the
  access cookie …" (three: two the edge refuses before the limit is
  reached, and health), and "the entry document is never stored …" (one).
  Requests for the page's own files in those tests do not go to `/v1` and
  were left as they were.
- Two assertions were added, none loosened: "hidden items" and "the entry
  document …" now also assert that the direct answer is 200. Before, a
  refusal's body would have passed "hidden items" unseen, since it holds
  none of the words looked for.
- "The views of the list", the not-found view. It counted the page's
  requests for the folder and expected one, to show that "not found" is
  not tried again. A request refused by the limit is tried again by the
  page, rightly, and would have made the count two. It now collects the
  server's answers to those requests, leaving out 429 and nothing else,
  and expects exactly one, a 404.
- `selecting.spec.ts`, the second new test, passes the page's own call on
  with `route.fetch`. A 429 there is handed to the page as it is, and the
  page asks again; nothing was changed.

**The page's own calls.** They can meet the limit: each page load asks
for a folder. The page tries a read again after 1 and after 3 seconds, so
the list is shown within about 4 seconds and three request times of the
first refusal. Every wait for the list in the suite is the default of 10
seconds or longer (two are 30 seconds, for the could-not-load view); none
is shorter. A page whose three tries are all refused shows the
could-not-load view, and the test fails; that needs the limit to refuse
the same page three times across 4 seconds, and was not seen.

**How many run at once.** `e2e/playwright.config.ts` does not set the
number of workers, so Playwright takes half the machine's processors:
seven on this machine, and on a hosted runner of four processors, two.
The number is not the same. It was not changed: the pipeline asks more
slowly than this machine did, the helper covers both, and pinning the
number is a choice for the maintainer (it would make a run here and a run
in the pipeline alike, at the price of speed here). The configuration also
tries a failed test once more (`retries: 1`), here and in the pipeline.

**The three runs made here**, the whole suite against Release `dd43b9c`,
three engines at two widths, 126 tests each: the first before the helper,
the other two with it. All three: 33 failed, 89 passed, 4 skipped, in 2.2
minutes; the 33 are exactly the expected ones; no test stalled.

| Project | Failed | Passed | Skipped |
|---------|--------|--------|---------|
| chromium-320 | 10 | 11 | 0 |
| firefox-320 | 10 | 10 | 1 |
| webkit-320 | 10 | 11 | 0 |
| chromium-1280 | 1 | 19 | 1 |
| firefox-1280 | 1 | 19 | 1 |
| webkit-1280 | 1 | 19 | 1 |

The stalls of the earlier session did not come back in these runs or in
the conductor's. Their cause is still not known.

**Found on the way, not changed: the traces hold the access password.**
Playwright keeps a trace of every failed test (`trace: "retain-on-failure"`),
and a trace records each request with its headers, the access cookie among
them. Counted here without printing it: all 66 traces of one run held the
password, and so did both trace files inside a `playwright-report/` folder
made with the configured reporters. `deliver.yml` uploads that folder as
an artifact, kept 14 days, when the job fails. The repository is public.
So each failed run of the end-to-end tests in the pipeline has very likely
left the test environment's access password in a downloadable artifact;
this was not checked on GitHub, where nothing was touched. For the
maintainer: delete those artifacts, replace the password (procedure 5 of
`docs/operations.md`), and decide how the pipeline keeps evidence of a
failure without the cookie (no trace in the uploaded report, or no
upload). Everything made here was deleted.

### Results of the checks, 2026-11-28

Run again after the changes of the section above; the Terraform commands
were run before them, and nothing they read was changed since.

| Command | Result |
|---------|--------|
| `npm run check` | Passed, exit 0: formatting, lint and type check clean; 56 test files, 790 tests, all passed; 93.92% of lines against the floor of 80% (statements 93.77%, branches 92.04%, functions 93.11%); page 94,121 bytes compressed against 307,200; "Repository checks passed (910 files)" |
| `terraform -chdir=infra/setup fmt -check -recursive` | Exit 0 |
| `terraform -chdir=infra/environment fmt -check -recursive` | Exit 0 |
| `terraform -chdir=infra/setup validate` | "Success! The configuration is valid." |
| `terraform -chdir=infra/environment validate` | "Success! The configuration is valid." |
| `terraform -chdir=infra/setup test` | "Success! 3 passed, 0 failed." |
| `terraform -chdir=infra/environment test` | "Success! 26 passed, 0 failed." |

12 unit tests are new, 790 against 778: nine for correction (b), one for
(a), two for the empty places of the row of actions; correction (c) is in
an existing integration test. No threshold was touched.

### What only the next deployment proves

- That the whole suite passes against the fixed page as the edge serves
  it: all 19 tests (17 before this step, and the two new ones) in three
  engines at two widths.
- The four gates (unchanged, compressed, speed, not stored) and the
  compatibility check. They have still never run: the end-to-end tests
  have failed before them every time.
- That "the page contacts no address but the site's own" passes in webkit
  at 320 pixels.

### Different from Step 19 as written

- The status line may hold two lines of text below 768 pixels, inside a
  fixed room, where the step says "the room of one line". Beside "Clear",
  320 pixels are too few for "Opening files is not available yet." on one
  line, and cutting the page's own text off was the worse choice. The room
  does not change, which is what the step is for.
- A status text too long for its room now ends in an ellipsis, at every
  width. The step does not ask for it; without it a long folder name moves
  the list, at 1280 pixels too.
- A second new end-to-end test, for that case.
- The third test fault, the icons counted too early, was corrected.
- `server/openapi.yaml` was changed for correction (c). The step does not
  list it.
- The final run of the whole suite against the test environment was not
  made, as said at the top.
- `source-manifest.json` is unchanged: no file was added.

### Left on disk, not to be committed

Nothing. `web/vite.local.config.ts`, `dist/web-local`, the scratch tests
used for measuring, the pictures, `playwright-report/` and `test-results/`
were deleted. Before they were deleted, the failure notes were searched
for the cookie's name: it appeared only as the test's own source line.
The traces were not opened; they were deleted with the rest.

## The access password is kept out of what a failed run uploads (Step 20)

Built on 2026-11-28, on the branch `u3-e2e-fixes`, in the same working
tree as Step 19. Nothing was deployed, committed or pushed; no library was
added; nothing on GitHub or in AWS was changed by the developer.

### What was found, and how it was confirmed

The end-to-end tests kept a trace of every failed test
(`trace: "retain-on-failure"`). A trace records each request with its
headers; the access cookie's value is the environment's access password;
`deliver.yml` uploaded the report folder, traces inside, as an artifact
kept 14 days when the job failed; and the repository is public.

- Counted by the conductor without printing the value: all 54 trace files
  in the artifact of run 46132421056 held the test environment's password.
- Counted here the same way, on this machine, before the change: all 66
  traces of one failed run held it, and so did both trace files inside a
  report folder made with the configured reporters.
- Production's password is not affected: the end-to-end tests never run
  against production. The runs' logs do not hold the password: it is
  masked from the moment the deployment reads it.

### Since when

Read from GitHub with read-only calls (`gh run list`, `gh run view`,
`gh api …/actions/artifacts`), on 2026-11-28.

| Run of `deliver` | What failed | Was a report uploaded |
|------------------|-------------|-----------------------|
| 45901035790, 45906034701 (2026-11-26) | The deployment to test | No: the end-to-end tests did not run, so there was no folder to upload |
| 46024500352 (2026-11-27) | The 100-call measurement, after the end-to-end tests had passed | Yes, at 15:27 UTC. The first. Its report held the traces of tests that failed once and passed when tried again |
| 46033316601, 46042786560, 46072880508 (2026-11-27), 46099600748 (2026-11-28) | The deployment to test | No, as above |
| 46132421056 (2026-11-28) | The end-to-end tests, 27 runs | Yes, at 09:59 UTC |

Runs that succeeded or were cancelled upload no report. So the password
was downloadable from 2026-11-27, 15:27 UTC, by anyone signed in to
GitHub, until the artifacts were deleted. That password dated from
2026-11-26 (version 2). Whether the first artifact's traces held the value
was not counted here before it was deleted; a trace of any test that had
the cookie would. Whether anyone downloaded either is not known.

**The two artifacts are deleted.** By the conductor, with the maintainer's
leave given for exactly that: artifact 15257953287 of run 46132421056 and
artifact 15210992060 of run 46024500352, on 2026-11-28; a listing
afterwards showed no artifact but the Release builds. The developer's own
listing on the same day agrees: 19 artifacts, every one named `release`,
none expired. Deleting them does not undo a download made before, which is
why the password is replaced.

### What a failed run writes, kind by kind

Found by failing tests on purpose against the test environment (scratch
tests, deleted afterwards) and searching what was written, counting and
never printing. Four ways to fail were tried: with the cookie set and the
list shown; with the real password in the password page's field; just
after it was sent; on a timed-out expectation while it was in the field.

| What Playwright writes | Could it hold the password | What was done |
|------------------------|----------------------------|---------------|
| A trace (`trace.zip`, and copies in the report's `data/`) | Yes, always: the cookie in every request | Off: `trace: "off"`. No archive is written any more |
| The page as text at the failure (`error-context.md`, "Page snapshot"; copied into the report's `data/` and into the report's own data) | Yes, when the real password was in the password field: the snapshot lists a field with its value, a password field too. Found in 24 of 48 such files. Never the cookie: it holds no request | Kept, because it is what replaces the trace for looking into a failure. The one test that puts the real password into the page does it inside `whileThePasswordIsTyped`, which empties the field and fails with plain text. After that: none of 48 held it |
| The names of a test's steps, in the report's own data, for tests that pass too | Yes: Playwright names a typing step with the text typed, `Fill "…"`. Found 48 times | The real password is set with `putThePasswordIn`: the step is named "Evaluate" and names no value |
| The message of a failed expectation (in `error-context.md`, the report, and the console) | Yes, if the expectation compares the password: the message quotes it | The six expectations that compared the password, its fingerprint or the address it was once written into are now asserted as yes or no, so the message holds neither. An expectation on the password field's own value would still quote it inside the report; no test has one, and the search before the upload is what would catch it |
| A picture of the page at the failure (`test-failed-1.png`) | No: no request, no header, and a password field shows as dots | Switched on (`screenshot: "only-on-failure"`); see "Different from Step 20" |
| A video | It would show the same as the picture | Off (`video: "off"`), as it was by default |
| `test-results/.last-run.json` | No: the run's status and the failed tests' identifiers | Nothing |
| The report's page, `playwright-report/index.html` | It carries an archive of the run's data inside its own text, in base64: the tests' names, steps, errors and snapshots. So it holds whatever the three rows above let through | The search opens that archive |
| Console and network logs | *Corrected after the review; this row said "none is written", which was not true of one case.* No log file is written. But the error of one of Playwright's own request functions that fails on the way carries a "Call log" listing every header sent, the access cookie among them, and Playwright keeps that error as the failed step's own in the report's data, even when the test catches it | See "Corrected after the review of Steps 19 and 20", point 2: no test uses those functions any more |

What a failed test still leaves: its error with the test's source around
it, the page as text, one picture, and its entry in the report.

### What was changed

- `e2e/playwright.config.ts`: `trace: "off"` with the reason;
  `screenshot: "only-on-failure"`; `video: "off"`.
- `e2e/tests/environment.ts`: `putThePasswordIn` and
  `whileThePasswordIsTyped`. `e2e/tests/thin-slice.spec.ts`: "a person
  without the access cookie …" uses both; six expectations in two tests
  are asserted as yes or no.
- `scripts/src/report-secret.ts`, new: the search, as a function and as a
  command for the pipeline and for a person's machine.
- `.github/workflows/deliver.yml`: the step "The report is searched for
  the access password before it is uploaded", and the upload now runs only
  if that step succeeded.
- `scripts/src/repository-rules.ts`, `repository-checks.ts`: the rule
  `no-trace`.
- `infra/environment/test.tfvars`: `access_password_version = 3`, with a
  dated comment.
- `docs/operations.md`: a section "The end-to-end tests" under "Working on
  the code", and this case in procedure 5.

### How the search works

`node scripts/src/report-secret.ts [--delete] <folder> …`, the password
read from `VD_ACCESS_PASSWORD`. It reads every file under the folders as
bytes and looks for the value in these forms:

- as it is: how a header, a cookie, a typed value or a page's text holds
  it;
- percent-encoded, as in an address or a form's body;
- as the content of a JSON string;
- in base64, at each of the three places a run of bytes can begin in
  base64 text.

The passwords are generated from letters and digits only, so the first
three forms are the same bytes today; they are kept apart so that the
search stays right if that changes. Compression is not a form to guess at:
archives are opened. A zip archive (told by its first bytes, whatever the
file is called), a gzip file, and an archive carried in base64 inside a
text, as the report's page carries one, are unpacked and searched, four
levels deep, with Node's own `zlib` and a reader of the zip format written
here. An archive or file that cannot be read counts as a finding: it may
hold anything.

It prints file names at most, and not even a name that itself holds the
value. It answers 0 only when nothing was found; 1 when something was,
and with `--delete` it then deletes every folder named and prints "The
report of the end-to-end tests held the access password and was not
uploaded: it was deleted."; 2 when no usable password was given (none, or
fewer than 16 characters), so that a missing secret can never read as
"clean", and with `--delete` it deletes the folders then too.

What it cannot see: a value drawn in a picture. The pictures are of pages
that never show the password.

### What the run of this pull request will do with the password

Read from `infra/environment/main.tf` and `.github/actions/deploy/action.yml`;
it is what the run of 2026-11-26 did for version 2.

1. Terraform's plan shows the stored password replaced (its version marker
   changed) and the access gate's function changed (the password's SHA-256
   is written into it).
2. Terraform's apply does both in one go: it generates a new password,
   stores it in Parameter Store, and publishes the gate with the new
   fingerprint. From the moment the gate's change has spread through the
   edge, which takes seconds to a few minutes, the old password is refused
   everywhere and every device is asked again.
3. The next step reads the new password from Parameter Store, masks it in
   the log, and keeps it for the rest of the job.
4. The smoke check, the end-to-end tests and the gates of the same run use
   the new one. If the gate's change has not yet spread when the smoke
   check starts, the smoke check tries again, as it does today.
5. The maintainer reads the new password with the command of procedure 5.

### Tests

37 unit tests are new, 827 against 790.

- `scripts/src/report-secret.test.ts` (22): the forms; the value found in
  base64 wherever it begins; an empty or too-short value refused; reading
  an archive; a folder that does not hold the value; one that does, in a
  page snapshot at any depth; one that holds it inside an archive (a zip,
  packed or stored, under any name; a gzip file; the archive inside a
  report's page, and an archive within that); an archive that cannot be
  read; a folder that does not exist; and the command's answers 0, 1 and
  2, with and without `--delete`, never printing the value.
- `scripts/src/no-trace.test.ts` (15): `trace: "off"` passes, in the
  repository's own configuration too; every other value fails; a missing
  setting fails, as does one that is only in a comment; one project
  setting it on fails; a test file that sets it or starts a trace fails.

### The end-to-end run after the change, and the search over it

The whole suite against Release `dd43b9c`, three engines at two widths,
run twice: both times 33 failed, 89 passed, 4 skipped, in 2.2 minutes; the
same 33 expected failures by project as in Step 19 (10 in each project at
320 pixels, 1 in each at 1280); none stalled. Nothing but the tracing
changed in what passes.

The second run's output was searched at once: 66 failure notes, 66
pictures, the report's page, 38 files in its `data/` and the last-run
file. "The access password is in none of the 172 files searched.", exit 0;
a plain search for the value over the same folders found no file either.
(The first run's report was not the one searched: listing the failed tests
afterwards with Playwright had written a new, empty report over it. The
search was then made before the listing.) That is also the check of a
local run: with traces off, `playwright-report/` and `test-results/` on a
person's machine do not hold the cookie. Git ignores both folders, at any
depth (`.gitignore`, lines 37 and 38).

### Results of the checks

| Command | Result |
|---------|--------|
| `npm run check` | Passed, exit 0: formatting, lint and type check clean; 58 test files, 827 tests, all passed; 93.82% of lines against the floor of 80% (statements 93.67%, branches 91.92%, functions 93.01%); page 94,121 bytes compressed against 307,200; "Repository checks passed (915 files)" |
| `terraform -chdir=infra/setup fmt -check -recursive` | Exit 0 |
| `terraform -chdir=infra/environment fmt -check -recursive` | Exit 0 |
| `terraform -chdir=infra/setup validate` | "Success! The configuration is valid." |
| `terraform -chdir=infra/environment validate` | "Success! The configuration is valid." |
| `terraform -chdir=infra/setup test` | "Success! 3 passed, 0 failed." |
| `terraform -chdir=infra/environment test` | "Success! 26 passed, 0 failed." |

No threshold was touched.

### Not proven until the pipeline runs

- The new step of `deliver.yml`: that it runs when the job fails, finds
  the folders, and that the upload is held back when it fails. Its script
  is tested; the step's wiring is not.
- That Terraform replaces the password and the gate as described, and that
  the same run's tests get in with the new one. It did on 2026-11-26.
- That a report made on the pipeline's machines holds the same kinds of
  file as one made here.

### Different from Step 20 as written

- **A picture is now taken of a failed test.** The step says a failed test
  "still leaves its error, its screenshot and its page snapshot", but no
  screenshot was configured: none was being written. It is switched on,
  since without a trace it is the one view of the page there is.
- **The page snapshot can hold the password**, which the step did not
  expect. It is kept and the one test that could put the password into it
  was changed, not the snapshot switched off; the reason is in the table.
- **The test that types the password no longer types it.** It sets the
  field's value and tells the page the field changed; the button is still
  pressed. Typing would name the step with the password.
- **The search also deletes and fails when it cannot search** (no
  password in the job, or a file it cannot read), not only when it finds
  the value.
- **The repository check also covers the test files**, not only the
  configuration: a test file may not set a trace or start one.
- **`source-manifest.json`**: three new paths, and three that this Unit
  had changed without listing (`e2e/playwright.config.ts`,
  `e2e/tests/environment.ts`, `infra/environment/test.tfvars`). The second
  was changed in Step 19, whose section says the manifest was unchanged;
  that was an oversight. 123 paths now.
- A scratch test file was edited once with `sed` and not with the file
  tools; it was deleted with the other scratch files.

### Left on disk, not to be committed

Nothing. The scratch tests, `playwright-report/`, `test-results/` and the
report folder under `e2e/` were deleted, and a search for folders of those
names found none.

## Corrected after the review of Steps 19 and 20

The review of the two steps (`reviews/review-04.md`: NOT-READY, two Major,
six Minor) was answered by one repair on 2026-11-28, on the same branch.
Nothing was deployed, committed or pushed; no library was added; no
threshold was touched. Where this section and the two sections above
disagree, this one is the later.

**Not done: the browser runs in webkit.** During this repair the machine's
screen was locked (read from the system: console locked, no key or pointer
for 46 minutes). In that state WebKit is sent no mouse click: asked of the
browser itself, the row is under the point clicked, and a click there
selects nothing, on the deployed page as on the local build; Playwright's
click then waits until the test's time is up. Chromium and firefox are not
affected, and webkit's tests that use the keyboard, touch or no page at all
passed. This is, very likely, also what the "stalls" of the first session
were, which began about an hour in. So every figure below is for chromium
and firefox unless it says otherwise, and the webkit runs remain to be
made with the screen unlocked: the whole suite against the test
environment, and the page-dependent tests against a local build.

### 1. Major: an answer whose body stalls left the page on "loading" for good

`web/src/api/call-server.ts`. The 10-second timer was stopped when the
answer's headers arrived; the body was then read with no limit.

- *Changed.* The 10 seconds now cover the whole attempt, from the request
  being sent to its body having arrived whole. The body is read as text,
  raced against the timer, and given up at that moment whatever it is
  doing. A body that stalled, or failed half-way, is an attempt that got no
  answer: tried again like one, after 1 and then 3 seconds, and a failure
  after the third. This function only reads; nothing that changes
  something is tried again by it. Unchanged: a whole body that is not what
  was asked for is final, as before; an answer whose status is a failure is
  final whatever its body does, and its body is now waited for no longer
  than the 10 seconds (a Problem whose body does not come has no code).
- *Tests* (`web/src/api/call-server.test.ts`, seven new): "gives up on a
  body that never ends when the attempt's 10 seconds are over, and tries
  the read again"; "counts the 10 seconds from when the request was sent,
  not from when the headers came"; "after the last try hands the caller a
  failure, with the last identifier, and not a promise that never
  settles"; "takes a body that fails half-way as an attempt that got no
  answer: tried again, and a failure if every try ends so"; "takes a slow
  body that finishes inside the 10 seconds as the answer, with no second
  try"; "does not wait without end for the body of a Problem either: the
  failure is final, reported at 10 seconds, without a code"; "still
  reports a whole body that is not JSON as final, without another try".
- *Seen in a browser.* A local build, served as in Step 19, with one
  addition to the scratch configuration: on request, every answer to
  `/v1/folders/` sent its headers and the first bytes of a body and then
  nothing. In chromium (1280) and firefox (320) the same: the list showed
  "loading"; the folder was asked for at 0, 11 and 24 seconds; at 34
  seconds the list showed "The list could not be loaded." with "Try
  again"; the stall was lifted, "Try again" was clicked, the folder was
  asked for once more and the list was shown. In webkit (1280) the same up
  to the could-not-load view at 34.1 seconds; the mouse click on "Try
  again" never arrived (the locked screen, above), and pressed by keyboard,
  and in another run by script, it asked again and the list was shown.
  The page before the fix was not run this way: that it stays on
  "loading" is shown by the unit tests, which do not end without the fix.

### 2. Major: a failed direct request could write the access cookie into the report

Confirmed here before anything was changed: a request made with
Playwright's own `page.request.get`, refused the connection, with the test
catching the error and throwing a clean one, still left the password in
the report's data (`index.html`, the archive inside), because Playwright
keeps the failed step's own error.

- *Changed.* No test makes a request with Playwright's request functions
  any more. `askServer` (`e2e/tests/environment.ts`) is the one place a
  test asks the environment directly, with or without the cookie, and it
  uses the runtime's own `fetch`: Playwright records no step for it, and
  that `fetch` never puts a request's headers into its errors. Whatever
  fails inside is thrown as a new, plain error whose message and stack
  have the password replaced in every form the search looks for
  (`withoutSecret` in `scripts/src/report-secret.ts`), with no `cause` and
  no other property. `whileThePasswordIsTyped` uses the same function. Now
  through `askServer`: the five tests named in Step 19, and also the
  requests for the page's own files in "the entry document is never
  stored …", the stranger's requests in "without the access cookie …", and
  the request inside the second new test of Step 19, which used
  `route.fetch`.
- *What else can carry a request's headers when something fails*, checked
  in the installed Playwright (1.65.1), and how each is closed:

  | Where | Closed by |
  |-------|-----------|
  | The message of an error thrown by `request.get` and the like, or by `route.fetch` ("Call log") | Not used: `askServer` |
  | The same error kept as the step's own in the report's data, and in the test's list of errors | Not used; catching it does not help, which is why the functions are not used at all |
  | `expect(response).toBeOK()` on one of Playwright's responses, whose failure prints the call log | There is no such response to hand to it |
  | A trace, a recording of the network (`recordHar`), a video | Off; the first by the repository's check |
  | A test's own code printing a request's headers | None does; the search before the upload is the fence |
  | The page's own navigation or `fetch` failing | Its message names the address and the reason, no header |

- *A check of the repository* keeps it so: the rule `direct-requests`
  fails if a file under `e2e/` calls one of those functions.
- *Tests.* `scripts/src/report-secret.test.ts`: "replaces the value in a
  message and in a stack, wherever and however often it stands";
  "replaces the value in every form the search looks for, so that a
  cleaned text is one the search finds nothing in"; "leaves a text without
  the value as it is, and looks for nothing when there is no value to
  hide". `scripts/src/report-upload.test.ts`: the rule passes for the
  repository's own tests, fails for six ways of calling Playwright's
  functions, and leaves alone what is not a request of the test's own.
- *End to end.* Two scratch tests, deleted afterwards, each with the
  cookie set: a request to an address that refuses the connection, and one
  to an address that never answers, given 1.5 seconds. In the six projects
  all 12 runs failed as meant ("The direct request for … got no answer:
  fetch failed: connect ECONNREFUSED …", "… The operation was aborted due
  to timeout"); the search over what the run wrote: "The access password
  is in none of the 66 files searched.", exit 0; no line of the console
  held it.
- `docs/operations.md` and the table of Step 20 above are corrected.

### 3. Minor: a check that the report is uploaded only after it was searched

`scripts/src/repository-rules.ts`, the rule `report-searched-before-upload`:
in every workflow and action, a step that uploads `playwright-report` or
`test-results` must have one condition holding
`steps.<id>.outcome == 'success'`, with no `||` in it; `<id>` must be a
step of the same job that comes before it, runs `report-secret.ts` with
`--delete` over every folder the upload names, and has no
`continue-on-error`. Tests (`scripts/src/report-upload.test.ts`, 10): the
file as it is passes, with the repository's other workflows; and it fails
for the upload moved before the search, the condition removed or changed,
a condition with another way in, `continue-on-error` on the search, a
second upload step without the condition, a named step that does not
search or does not search that folder, a search step in another job or an
id that belongs to none; a condition only in a comment does not count.

### 4. Minor: three gaps in the search

`scripts/src/report-secret.ts`.

- Names are searched: of the folder given, of every folder and file under
  it, and of an archive's entries. A name that holds the value is still
  never printed.
- Unpacking has a limit, 256 megabytes for one packed entry. One that
  would unpack to more is not unpacked to the end and counts as
  unreadable: exit 1, and with `--delete` the folders are deleted and the
  line says the report could not be searched.
- `--delete` refuses a path that is not inside the directory the command
  is run in: that directory itself, `.`, `..`, a path that climbs out, an
  absolute path elsewhere. It then answers 2 and neither searches nor
  deletes anything.
- Tests, 17 new beside the three of point 2: the value in the name of a
  file, a folder, an archive's entry and the folder given; the limit, for
  a zip entry and a gzip file; what `--delete` may delete (three tests,
  ten cases); and the command's answers for each.

### 5. Minor: the field must be one a person could type into

`putThePasswordIn` first asserts that the field is visible, enabled and
editable, and says in its comment that it is not key-by-key typing. Run in
the suite against the test environment: the test that uses it passes.

### 6. Minor: a trace switched on from outside the configuration

- The rule `no-trace` now also fails for `--trace` with any value but
  `off` in a script of any `package.json` or in any workflow or action
  under `.github/`. Tests (`scripts/src/no-trace.test.ts`, 10 new): the
  repository's own files pass; five package scripts and two workflow
  commands fail; `--trace off` is allowed; a comment, another flag and a
  file of another kind are left alone.
- *The compatibility step*, read in `deliver.yml` and
  `scripts/src/earlier-release-tests.ts`. It checks the Release running in
  production out beside the workspace (`../earlier-<release>`), and runs
  that Release's tests there with that Release's own configuration, which
  for a Release from before this one keeps traces. Everything it writes is
  in that folder, outside the workspace; the upload step names
  `playwright-report/` in the workspace, so nothing of it is uploaded.
  Playwright's command line does override the configuration, so the step
  now passes `--trace off`, and `--reporter list`, so that no report is
  written there either. What remains: a failed test of that step still
  writes its error and the page as text into that folder on the runner's
  disk, and an earlier Release's tests still use Playwright's own request
  functions; both stay on the runner and go with it, and what the step
  prints is masked in the log like the rest of the job.

### 7. Minor: the rows' places at more widths, and with larger text

Measured in chromium and firefox, the same in both to a tenth of a pixel,
in the folder "Twenty items": the top of the first row before any
selection, with one file selected, with several, and after clearing. Text
doubled means the root's text size set to 200%, which is what a browser's
larger default text size does to this page.

Before this repair (Step 19's fix as reviewed):

| Width | Text | Nothing | One file | Several | Cleared | |
|-------|------|---------|----------|---------|---------|---|
| 320 | normal | 472.1 | 472.1 | 472.1 | 472.1 | holds |
| 360, 414, 600, 767 | normal | 464.1 | 464.1 | 464.1 | 464.1 | holds |
| 768 | normal | 367.1 | 375.1 | 367.1 | 367.1 | moves 8 |
| 1280 | normal | 367.1 | 367.1 | 367.1 | 367.1 | holds |
| 320 | doubled | 861.0 | 861.0 | 861.0 | 861.0 | holds |
| 360 | doubled | 813.0 | 813.0 | 813.0 | 813.0 | holds |
| 414 | doubled | 755.4 | 755.4 | 755.4 | 755.4 | holds |
| 600, 767 | doubled | 707.4 | 707.4 | 707.4 | 707.4 | holds |
| 768 | doubled | 624.7 | 762.3 | 762.3 | 624.7 | moves 137.6 |
| 1280 | doubled | 624.7 | 672.7 | 624.7 | 624.7 | moves 48 |

So the reviewer was right: from 768 pixels the rows moved, at 768 even
with normal text, because "New Folder" wraps to two lines once its button
is a fifth of the row and not a half.

- *Changed* (`web/src/folder/ActionBar.tsx`, `web/src/styles.css`). The row
  of actions now has its five places at every width, and each action its
  own place: an action that does not fit the selection leaves its place
  empty, where before the empty places came after the actions and only
  below 768 pixels. The five places hold the same things in the same order
  whatever is selected, so the row is laid out the same way every time.
- After the change, every one of the fourteen cases holds:

| Width | Text | In every state |
|-------|------|----------------|
| 320 | normal | 472.1 |
| 360, 414, 600, 767 | normal | 464.1 |
| 768 | normal | 375.1 |
| 1280 | normal | 367.1 |
| 320 / 360 / 414 | doubled | 861.0 / 813.0 / 755.4 |
| 600, 767 | doubled | 707.4 |
| 768 / 1280 | doubled | 762.3 / 672.7 |

- *What it costs, for the maintainer to see.* From 768 pixels, with
  nothing selected, "Upload" and "New Folder" now stand in the first two
  fifths of the row and the rest of the row is empty, where before each
  took half of it. Below 768 pixels, with a folder or several items
  selected, "Rename"'s place is empty between "Download" and "Delete". At
  768 pixels with normal text the list starts 8 pixels lower with nothing
  selected than it did. In return no action changes place when the
  selection changes, at any width.
- *Tests.* The end-to-end test "the rows keep their place when a selection
  is made, changed or cleared" now also runs its file-folder part at 600
  and at 768 pixels, in every project. `FolderScreen.test.tsx`: "keeps
  each action's own place whatever is selected: an action that does not
  fit leaves its place empty, and no action changes place" (in place of
  the test of the places coming last).

### 8. Minor: the count of items was cut off after a long folder name

Chosen: the name is cut, not the end of the sentence. "Folder <name>, 8
items." is shown as two parts on one line; when the line is too narrow the
name ends in an ellipsis and ", 8 items." is shown whole. The text in the
page is the whole sentence, so assistive technology is told all of it
(`web/src/folder/StatusLine.tsx`, `FolderScreen.tsx`, `styles.css`).
Tests: `FolderScreen.test.tsx`, "shows a long folder name and its count as
two parts of the one status text, so that the name can be cut short and
the count cannot"; and the second end-to-end test of Step 19 now asserts,
at both widths, that the name is cut and the count is shown whole inside
the line.

### The end-to-end runs of this repair

All against Release `dd43b9c`'s server; chromium and firefox, four
projects of the six, for the reason at the top.

| Against | What | Result |
|---------|------|--------|
| The test environment (the unfixed page) | The whole suite, with the configured one further try | 24 failed, 57 passed, 3 skipped, in 1.7 minutes: 10 in each project at 320 pixels and 2 in each at 1280, every one a test that needs the fixed page. No other test failed and none stalled |
| The same run's output | The search | "The access password is in none of the 130 files searched.", exit 0 |
| A local build of the fixed page | `browsing.spec.ts` and `selecting.spec.ts` | 49 passed, 3 skipped, none failed |
| The same | U1's three tests that depend on what the page shows | 12 passed |
| The same, webkit, the tests that use no mouse (keyboard only; touch; no session; the placeholder rows) | | 7 passed, 1 skipped |

At 1280 pixels two tests now fail against the unfixed page where one did:
the first new test of Step 19 also measures at 768 pixels, where the
unfixed page moves the list. So against the unfixed page the expected
failures are now 12 for each engine, 36 in all, where they were 33.

### Results of the checks

| Command | Result |
|---------|--------|
| `npm run check` | Passed, exit 0: formatting, lint and type check clean; 59 test files, 883 tests, all passed; 94.16% of lines against the floor of 80% (statements 94.01%, branches 92.2%, functions 93.4%); page 94,445 bytes compressed against 307,200; "Repository checks passed (918 files)" |
| `terraform -chdir=infra/environment fmt -check -recursive` | Exit 0 |
| `terraform -chdir=infra/environment validate` | "Success! The configuration is valid." |
| `terraform -chdir=infra/environment test` | "Success! 26 passed, 0 failed." |

56 unit tests are new, 883 against 827.

### Still proven only by the pipeline's run

- Everything in webkit that needs a mouse, against the fixed page.
- The whole suite against the fixed page as the edge serves it; the four
  gates; the compatibility check with its new flags; the search step and
  the upload's condition; the replaced password.
- That a body really stalls in the test environment is not known. The fix
  is for what the page does if one does.

### Different from what was asked

- Point 2: the direct requests are made with the runtime's `fetch` and not
  wrapped Playwright requests, because wrapping does not keep the error
  out of the report. A repository rule was added for it, which was not
  asked.
- Point 7: the fix changes how the row of actions looks from 768 pixels
  with nothing selected, as said under "What it costs".
- Point 4: an archive over the limit answers 1, like any file that cannot
  be read, and not the code 2 of "no password given".
- `source-manifest.json`: two paths added, `scripts/src/report-upload.test.ts`
  (new) and `web/src/api/call-server.test.ts` (changed, and not listed
  before). 125 paths.
- A report folder (`.vitest/`) left by one of the developer's own commands
  was removed.

### Left on disk, not to be committed

Nothing: the scratch configuration and tests, the local build, the
reports and results were deleted, and a search for their names found none.

## Housekeeping

- The plan's seventeen boxes are ticked; nothing else in the plan file was changed.
- No file of `aidlc-state.md`, the audit, the memory or U1's record was edited.
- Two files were written through the shell and not the file tools: one early edit of `scripts/src/name-characters.ts`, and the sixteen icons, copied with `cp`. One stray report folder left by a command of mine (`.vitest/`) was removed.
- The diary is in `memory.md` beside this file.

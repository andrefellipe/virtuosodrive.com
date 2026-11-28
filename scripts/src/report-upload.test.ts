import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./files.ts";
import {
  findPlaywrightRequests,
  findUnsearchedUploads,
} from "./repository-rules.ts";

const WORKFLOW = ".github/workflows/deliver.yml";

const SEARCH = [
  "      - name: The report is searched for the access password before it is uploaded",
  "        id: report-check",
  "        if: failure()",
  "        run: |",
  "          node scripts/src/report-secret.ts --delete playwright-report test-results",
];
const UPLOAD = [
  "      - uses: actions/upload-artifact@0000000000000000000000000000000000000000 # v7",
  "        if: failure() && steps.report-check.outcome == 'success'",
  "        with:",
  "          name: playwright-report",
  "          path: playwright-report/",
];
const OTHER = ["      - name: Something else", "        run: echo done"];

const workflow = (
  ...steps: string[][]
): { path: string; content: string }[] => [
  {
    path: WORKFLOW,
    content: [
      "name: deliver",
      "on:",
      "  push:",
      "    branches:",
      "      - aws-migration",
      "jobs:",
      "  test:",
      "    runs-on: ubuntu-24.04",
      "    steps:",
      ...steps.flat(),
      "",
    ].join("\n"),
  },
];

const problems = (files: { path: string; content: string }[]): string[] =>
  findUnsearchedUploads(files).map((finding) => finding.detail);

/**
 * What the end-to-end tests write may hold the access password; it is
 * uploaded only after the search found it clean.
 */
describe("the check that a report is searched before it is uploaded", () => {
  it("finds nothing wrong when the upload comes after the search and runs only if the search succeeded", () => {
    expect(findUnsearchedUploads(workflow(OTHER, SEARCH, UPLOAD))).toEqual([]);
    expect(
      findUnsearchedUploads(workflow(SEARCH, OTHER, UPLOAD, OTHER)),
    ).toEqual([]);
  });

  it("finds nothing wrong in the repository's own workflows and actions", () => {
    const paths = [
      WORKFLOW,
      ".github/workflows/checks.yml",
      ".github/workflows/go-back.yml",
      ".github/actions/deploy/action.yml",
    ];
    const files = paths.map((path) => ({
      path,
      content: readFileSync(join(ROOT, path), "utf8"),
    }));

    expect(findUnsearchedUploads(files)).toEqual([]);
    // And the rule did find the upload it is about.
    expect(files[0]?.content).toContain("path: playwright-report/");
  });

  it("fails when the upload is moved before the search", () => {
    expect(problems(workflow(UPLOAD, SEARCH))).toEqual([
      expect.stringContaining('comes before the search step "report-check"'),
    ]);
  });

  it("fails when the condition is removed, or no longer names the search step's outcome", () => {
    const without = UPLOAD.filter((line) => !line.includes("if:"));
    const onlyFailure = UPLOAD.map((line) =>
      line.includes("if:") ? "        if: failure()" : line,
    );
    const always = UPLOAD.map((line) =>
      line.includes("if:") ? "        if: always()" : line,
    );

    for (const upload of [without, onlyFailure, always]) {
      expect(problems(workflow(SEARCH, upload))).toEqual([
        expect.stringContaining(
          "must run only when the search for the access password succeeded",
        ),
      ]);
    }
  });

  it("fails when the condition lets the upload run some other way", () => {
    const either = UPLOAD.map((line) =>
      line.includes("if:")
        ? "        if: always() || steps.report-check.outcome == 'success'"
        : line,
    );

    expect(problems(workflow(SEARCH, either))).toEqual([
      expect.stringContaining('has a condition with "||" in it'),
    ]);
  });

  it("fails when the search step may fail quietly", () => {
    const quiet = [...SEARCH, "        continue-on-error: true"];
    const notQuiet = [...SEARCH, "        continue-on-error: false"];

    expect(problems(workflow(quiet, UPLOAD))).toEqual([
      expect.stringContaining('has "continue-on-error"'),
    ]);
    expect(problems(workflow(notQuiet, UPLOAD))).toEqual([]);
  });

  it("fails for a second upload step without the condition, though the first has it", () => {
    const second = [
      "      - name: Keep the raw results too",
      "        uses: actions/upload-artifact@0000000000000000000000000000000000000000 # v7",
      "        if: failure()",
      "        with:",
      "          name: results",
      "          path: test-results/",
    ];

    expect(problems(workflow(SEARCH, UPLOAD, second))).toEqual([
      expect.stringContaining(
        "the step that uploads test-results must run only",
      ),
    ]);
  });

  it("fails when the step named does not run the search, does not delete, or does not search the folder uploaded", () => {
    const notTheSearch = [
      "      - name: Something else",
      "        id: report-check",
      "        run: echo done",
    ];
    const noDelete = SEARCH.map((line) => line.replace(" --delete", ""));
    const otherFolder = SEARCH.map((line) =>
      line.replace("playwright-report test-results", "test-results"),
    );

    expect(problems(workflow(notTheSearch, UPLOAD))).toEqual([
      expect.stringContaining("does not run report-secret.ts with --delete"),
    ]);
    expect(problems(workflow(noDelete, UPLOAD))).toEqual([
      expect.stringContaining("does not run report-secret.ts with --delete"),
    ]);
    expect(problems(workflow(otherFolder, UPLOAD))).toEqual([
      expect.stringContaining(
        'uploads playwright-report, which the search step "report-check" does not search',
      ),
    ]);
  });

  it("fails when the search step is in another job, or the id named belongs to no step", () => {
    const twoJobs = [
      {
        path: WORKFLOW,
        content: [
          "jobs:",
          "  one:",
          "    steps:",
          ...SEARCH,
          "  two:",
          "    steps:",
          ...UPLOAD,
          "",
        ].join("\n"),
      },
    ];
    const misnamed = UPLOAD.map((line) =>
      line.replace("steps.report-check.", "steps.report-chek."),
    );

    expect(problems(twoJobs)).toEqual([
      expect.stringContaining("no step of the same job has that id"),
    ]);
    expect(problems(workflow(SEARCH, misnamed))).toEqual([
      expect.stringContaining("no step of the same job has that id"),
    ]);
  });

  it("is not misled by a condition that is only in a comment, and leaves other uploads alone", () => {
    const commented = UPLOAD.map((line) =>
      line.includes("if:")
        ? "        # if: failure() && steps.report-check.outcome == 'success'"
        : line,
    );
    const release = [
      "      - uses: actions/upload-artifact@0000000000000000000000000000000000000000 # v7",
      "        with:",
      "          name: release",
      "          path: dist/server.zip",
    ];

    expect(problems(workflow(SEARCH, commented))).toHaveLength(1);
    expect(problems(workflow(release))).toEqual([]);
  });
});

/** A test's own request must not be able to put the access cookie into a failure. */
describe("the check that the end-to-end tests make no request with Playwright's own functions", () => {
  const test = (content: string) => [
    { path: "e2e/tests/one.spec.ts", content },
  ];

  it("finds nothing wrong in the repository's own end-to-end tests", () => {
    const files = [
      "e2e/tests/environment.ts",
      "e2e/tests/folders.ts",
      "e2e/tests/browsing.spec.ts",
      "e2e/tests/selecting.spec.ts",
      "e2e/tests/thin-slice.spec.ts",
      "e2e/playwright.config.ts",
    ].map((path) => ({
      path,
      content: readFileSync(join(ROOT, path), "utf8"),
    }));

    expect(findPlaywrightRequests(files)).toEqual([]);
  });

  it.each([
    'await page.request.get("/v1/folders/root");',
    'await context.request.post("/v1/folders", { data: {} });',
    "const reader = await playwright.request.newContext({ baseURL });",
    "const response = await route.fetch();",
    'await request.get("/v1/health");',
    'await page.request\n  .head("/");',
  ])("fails for %s", (line) => {
    expect(findPlaywrightRequests(test(line))).toEqual([
      expect.objectContaining({
        rule: "direct-requests",
        path: "e2e/tests/one.spec.ts",
      }),
    ]);
  });

  it("leaves alone what is not a request of the test's own, and files that are not end-to-end tests", () => {
    for (const line of [
      'page.on("request", (request) => seen.push(request.method()));',
      "const path = new URL(route.request().url()).pathname;",
      "response.request().isNavigationRequest();",
      'const answer = await askServer("/v1/health");',
      '// await page.request.get("/v1/health") is not used here.',
    ]) {
      expect(findPlaywrightRequests(test(line))).toEqual([]);
    }
    expect(
      findPlaywrightRequests([
        { path: "scripts/src/x.ts", content: 'await page.request.get("/");' },
      ]),
    ).toEqual([]);
  });
});

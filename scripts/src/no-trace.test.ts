import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./files.ts";
import { E2E_CONFIGURATION_FILE, findTracing } from "./repository-rules.ts";

const configuration = (use: string): { path: string; content: string }[] => [
  {
    path: E2E_CONFIGURATION_FILE,
    content: [
      'import { defineConfig } from "@playwright/test";',
      "export default defineConfig({",
      `  use: { baseURL: process.env.VD_BASE_URL, ${use} },`,
      "});",
    ].join("\n"),
  },
];

const details = (files: { path: string; content: string }[]): string[] =>
  findTracing(files).map((finding) => `${finding.path}: ${finding.detail}`);

/**
 * A trace of an end-to-end test holds the access password, and the report
 * of a failed run is uploaded from a public repository.
 */
describe("the check that the end-to-end tests keep no trace", () => {
  it('finds nothing wrong when the configuration sets trace to "off"', () => {
    expect(findTracing(configuration('trace: "off"'))).toEqual([]);
    expect(findTracing(configuration("trace: 'off'"))).toEqual([]);
    expect(findTracing(configuration('"trace": "off"'))).toEqual([]);
  });

  it("finds nothing wrong in the repository's own configuration", () => {
    const content = readFileSync(join(ROOT, E2E_CONFIGURATION_FILE), "utf8");

    expect(findTracing([{ path: E2E_CONFIGURATION_FILE, content }])).toEqual(
      [],
    );
  });

  it.each([
    '"retain-on-failure"',
    '"on"',
    '"on-first-retry"',
    '"on-all-retries"',
    '"retain-on-first-failure"',
    '{ mode: "on" }',
    'process.env.CI ? "on" : "off"',
    "traceSetting",
  ])("fails when the configuration sets trace to %s", (value) => {
    const found = findTracing(configuration(`trace: ${value}`));

    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      rule: "no-trace",
      path: E2E_CONFIGURATION_FILE,
    });
    expect(found[0]?.detail).toContain('it must be "off"');
  });

  it("fails when the configuration does not set trace at all, or only speaks of it in a comment", () => {
    expect(details(configuration('screenshot: "only-on-failure"'))).toEqual([
      expect.stringContaining('does not set "trace" at all'),
    ]);
    expect(
      details(
        configuration('// trace: "off"\n    screenshot: "only-on-failure"'),
      ),
    ).toEqual([expect.stringContaining('does not set "trace" at all')]);
    expect(
      details(configuration('/* trace: "off" */ screenshot: "off"')),
    ).toEqual([expect.stringContaining('does not set "trace" at all')]);
  });

  it("is not misled by a comment that names another setting beside the real one", () => {
    expect(
      findTracing(
        configuration(
          '// Was trace: "retain-on-failure" until 2026-11-28.\n    trace: "off"',
        ),
      ),
    ).toEqual([]);
  });

  it("fails when one project sets it on though the shared setting is off", () => {
    const files = configuration(
      'trace: "off" },\n  projects: [{ name: "one", use: { trace: "on" } }],\n  metadata: { a: 1',
    );

    expect(details(files)).toEqual([
      expect.stringContaining('sets trace to "on"'),
    ]);
  });

  it("fails when a test file sets a trace for itself, or starts one", () => {
    const files = [
      ...configuration('trace: "off"'),
      {
        path: "e2e/tests/one.spec.ts",
        content: 'test.use({ trace: "on" });',
      },
      {
        path: "e2e/tests/two.spec.ts",
        content: "await context.tracing.start({ snapshots: true });",
      },
      {
        path: "e2e/tests/three.spec.ts",
        content: "// context.tracing.start() is not used here.\nexport {};",
      },
      // Not a file of the end-to-end tests: not this rule's to judge.
      { path: "docs/notes.ts", content: 'const use = { trace: "on" };' },
    ];

    expect(details(files)).toEqual([
      expect.stringContaining('e2e/tests/one.spec.ts: sets trace to "on"'),
      expect.stringContaining("e2e/tests/two.spec.ts: starts a trace itself"),
    ]);
  });

  it("fails when the configuration is missing", () => {
    expect(details([])).toEqual([
      `${E2E_CONFIGURATION_FILE}: the end-to-end tests' configuration is missing`,
    ]);
  });

  describe("a trace switched on from outside the configuration", () => {
    const off = configuration('trace: "off"');
    const manifest = (
      scripts: Record<string, string>,
      path = "package.json",
    ) => ({
      path,
      content: JSON.stringify({ name: "x", scripts }),
    });
    const workflow = (
      command: string,
      path = ".github/workflows/deliver.yml",
    ) => ({
      path,
      content: [
        "jobs:",
        "  test:",
        "    steps:",
        "      - name: End-to-end tests",
        `        run: ${command}`,
        "",
      ].join("\n"),
    });

    it("finds nothing wrong in the repository's own package scripts, workflows and action", () => {
      const paths = [
        "package.json",
        "e2e/package.json",
        ".github/workflows/deliver.yml",
        ".github/workflows/checks.yml",
        ".github/workflows/go-back.yml",
        ".github/workflows/compare.yml",
        ".github/workflows/prove-identity-limits.yml",
        ".github/actions/deploy/action.yml",
      ];
      const files = paths.map((path) => ({
        path,
        content: readFileSync(join(ROOT, path), "utf8"),
      }));

      expect(findTracing([...off, ...files])).toEqual([]);
      // The one place that names the flag says "off".
      expect(files[2]?.content).toContain("--trace off");
    });

    it.each([
      "playwright test --config e2e/playwright.config.ts --trace on",
      "playwright test --trace=on",
      "playwright test --trace retain-on-failure --grep x",
      'playwright test --trace "on-first-retry"',
      "playwright test --trace",
    ])("fails for a package script that runs: %s", (command) => {
      expect(details([...off, manifest({ e2e: command })])).toEqual([
        expect.stringContaining("package.json: passes --trace"),
      ]);
      expect(
        details([...off, manifest({ e2e: command }, "e2e/package.json")]),
      ).toEqual([expect.stringContaining("e2e/package.json: passes --trace")]);
    });

    it.each([
      'VD_BASE_URL="${SITE_URL}" npx playwright test --trace on',
      "npm run e2e -- --trace=retain-on-failure",
    ])("fails for a workflow or an action that runs: %s", (command) => {
      expect(details([...off, workflow(command)])).toEqual([
        expect.stringContaining(
          ".github/workflows/deliver.yml: passes --trace",
        ),
      ]);
      expect(
        details([
          ...off,
          workflow(command, ".github/actions/deploy/action.yml"),
        ]),
      ).toEqual([
        expect.stringContaining(
          ".github/actions/deploy/action.yml: passes --trace",
        ),
      ]);
    });

    it('allows "--trace off", which only says again what the configuration says', () => {
      expect(
        findTracing([
          ...off,
          manifest({ e2e: "playwright test --trace off" }),
          manifest({ e2e: "playwright test --trace=off" }, "e2e/package.json"),
          workflow("npx playwright test --trace off --reporter list"),
        ]),
      ).toEqual([]);
    });

    it("is not misled by a comment in a workflow, by another flag, or by a file that is neither a package's nor under .github", () => {
      expect(
        findTracing([
          ...off,
          workflow("npm run e2e # never with --trace on"),
          workflow(
            "npx playwright show-trace --trace-viewer x",
            ".github/workflows/checks.yml",
          ),
          manifest({ e2e: "playwright test --traces-dir x" }),
          { path: "docs/notes.md", content: "Do not run with --trace on." },
          // A package's other fields are not commands.
          {
            path: "web/package.json",
            content: JSON.stringify({ description: "--trace on", scripts: {} }),
          },
        ]),
      ).toEqual([]);
    });
  });
});

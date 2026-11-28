/**
 * The repository checks (pipeline design, "checks"): things that must never
 * be in the repository, whatever the code does. Each rule is a plain function
 * of file names and contents, so it can be tested; repository-checks.ts reads
 * the files and reports.
 */

export interface RepositoryFile {
  /** Relative to the repository's root, with forward slashes. */
  path: string;
  content: string;
}

export interface Finding {
  rule: string;
  path: string;
  detail: string;
}

/** The old site and AI-DLC's own files are not this work's to check. */
const NOT_NEW =
  /^(app\/|aidlc\/|\.claude\/|README\.md$|vision\.md$|\.mcp\.json$|aidlc\.settings)/;

export function isNewFile(path: string): boolean {
  return !NOT_NEW.test(path);
}

// --- No Firebase or Google library --------------------------------------

const GOOGLE_PACKAGE =
  /^(firebase|firebase-[\w-]+|@firebase\/.+|@google-cloud\/.+|@google\/.+|googleapis|google-auth-library|gcp-metadata)$/;
const GOOGLE_IMPORT =
  /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["'](firebase|@firebase\/|@google-cloud\/|googleapis)[^"']*["']/;
const GOOGLE_ADDRESS =
  /\b[\w.-]*(firebaseio\.com|firebaseapp\.com|googleapis\.com|gstatic\.com|firebasestorage\.app)\b/;

export function findGoogleLibraries(
  files: readonly RepositoryFile[],
): Finding[] {
  const findings: Finding[] = [];
  for (const file of files.filter((candidate) => isNewFile(candidate.path))) {
    if (file.path.endsWith("package.json")) {
      const manifest = JSON.parse(file.content) as Record<string, unknown>;
      for (const group of [
        "dependencies",
        "devDependencies",
        "optionalDependencies",
        "peerDependencies",
      ]) {
        for (const name of Object.keys(
          (manifest[group] as object | undefined) ?? {},
        )) {
          if (GOOGLE_PACKAGE.test(name)) {
            findings.push({
              rule: "no-google-library",
              path: file.path,
              detail: `depends on ${name}`,
            });
          }
        }
      }
    } else if (
      /\.(ts|tsx|js|mjs|cjs|html)$/.test(file.path) &&
      !/\.test\.tsx?$/.test(file.path) &&
      !file.path.endsWith("repository-rules.ts")
    ) {
      const found =
        GOOGLE_IMPORT.exec(file.content) ?? GOOGLE_ADDRESS.exec(file.content);
      if (found !== null) {
        findings.push({
          rule: "no-google-library",
          path: file.path,
          detail: `refers to ${found[1] ?? found[0]}`,
        });
      }
    }
  }
  return findings;
}

// --- No new plain JavaScript source -------------------------------------

/** Tool configuration files are the one exception the project allows. */
const TOOL_CONFIGURATION = /(^|\/)[\w.-]+\.config\.(js|mjs|cjs)$/;

export function findPlainJavaScript(paths: readonly string[]): Finding[] {
  return paths
    .filter(isNewFile)
    .filter((path) => /\.(js|mjs|cjs|jsx)$/.test(path))
    .filter((path) => !TOOL_CONFIGURATION.test(path))
    .map((path) => ({
      rule: "no-plain-javascript",
      path,
      detail: "new source files are TypeScript",
    }));
}

// --- No committed dependency folder -------------------------------------

export function findCommittedDependencies(paths: readonly string[]): Finding[] {
  const folders = new Set<string>();
  for (const path of paths) {
    const at = `/${path}`.indexOf("/node_modules/");
    if (at !== -1) {
      folders.add(path.slice(0, at + "node_modules".length));
    }
  }
  return [...folders].map((folder) => ({
    rule: "no-committed-dependencies",
    path: folder,
    detail: "installed dependencies are never committed",
  }));
}

// --- No email-shaped text -----------------------------------------------

const EMAIL_SHAPED =
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

/** Addresses that are examples by definition, or belong to tools, not people. */
const ALLOWED_ADDRESS =
  /@((?:[\w-]+\.)*example\.(com|org|net)|users\.noreply\.github\.com|noreply\.github\.com)$|^git@github\.com$/;

const NOT_SEARCHED =
  /(^|\/)(package-lock\.json|\.terraform\.lock\.hcl)$|\.(png|ico|pem|ttf|woff2?)$/;

export function findEmailAddresses(
  files: readonly RepositoryFile[],
): Finding[] {
  const findings: Finding[] = [];
  for (const file of files) {
    if (!isNewFile(file.path) || NOT_SEARCHED.test(file.path)) {
      continue;
    }
    for (const found of file.content.match(EMAIL_SHAPED) ?? []) {
      if (!ALLOWED_ADDRESS.test(found)) {
        // The address itself is not repeated in the report.
        findings.push({
          rule: "no-email-address",
          path: file.path,
          detail: "holds email-shaped text",
        });
        break;
      }
    }
  }
  return findings;
}

// --- Pinning --------------------------------------------------------------

const EXACT_VERSION = /^\d+\.\d+\.\d+(-[\w.]+)?$/;
const COMMIT = /^[0-9a-f]{40}$/;

export function findUnpinned(files: readonly RepositoryFile[]): Finding[] {
  const findings: Finding[] = [];
  const add = (path: string, detail: string): void => {
    findings.push({ rule: "pinning", path, detail });
  };
  for (const file of files.filter((candidate) => isNewFile(candidate.path))) {
    if (file.path.endsWith("package.json")) {
      const manifest = JSON.parse(file.content) as Record<string, unknown>;
      for (const group of [
        "dependencies",
        "devDependencies",
        "optionalDependencies",
      ]) {
        for (const [name, version] of Object.entries(
          (manifest[group] as Record<string, string> | undefined) ?? {},
        )) {
          if (!EXACT_VERSION.test(version)) {
            add(file.path, `${name} is "${version}", not an exact version`);
          }
        }
      }
    } else if (/^\.github\/workflows\/.+\.ya?ml$/.test(file.path)) {
      for (const used of file.content.matchAll(
        /^\s*(?:-\s*)?uses:\s*(\S+)/gm,
      )) {
        const reference = used[1] as string;
        const at = reference.lastIndexOf("@");
        if (
          !reference.startsWith("./") &&
          (at === -1 || !COMMIT.test(reference.slice(at + 1)))
        ) {
          add(file.path, `${reference} is not referenced by commit`);
        }
      }
    } else if (/\.tf$/.test(file.path)) {
      for (const constraint of file.content.matchAll(
        /^\s*(required_version|version)\s*=\s*"([^"]*)"/gm,
      )) {
        const value = (constraint[2] as string).replace(/^=\s*/, "");
        if (!EXACT_VERSION.test(value)) {
          add(
            file.path,
            `${constraint[1]} "${constraint[2]}" is not an exact version`,
          );
        }
      }
    }
  }
  return findings;
}

/** A Terraform root configuration must commit the lock file that pins its providers. */
export function findMissingLockFiles(
  paths: readonly string[],
  required: readonly string[],
): Finding[] {
  const present = new Set(paths);
  return required
    .filter((path) => !present.has(path))
    .map((path) => ({
      rule: "pinning",
      path,
      detail: "the lock file is missing",
    }));
}

// --- The sample content step of a deployment ------------------------------

/** The shared deploy action, whose steps every deployment runs. */
export const DEPLOY_ACTION_FILE = ".github/actions/deploy/action.yml";

const SAMPLE_STEP = "Sample content";
const SAMPLE_CONDITION = "inputs.environment == 'test'";
const LOAD_SAMPLES_INSTRUCTION = "load-samples";

interface ActionStep {
  name: string;
  text: string;
}

/** The steps of a composite action, read by the indentation the file is written in. */
function actionSteps(text: string): ActionStep[] {
  const steps: ActionStep[] = [];
  for (const line of text.split("\n")) {
    const start = /^ {4}- name:\s*(.+?)\s*$/.exec(line);
    if (start?.[1] !== undefined) {
      steps.push({ name: start[1].replace(/^["']|["']$/g, ""), text: "" });
    }
    const current = steps.at(-1);
    if (current !== undefined) {
      current.text += `${line}\n`;
    }
  }
  return steps;
}

/**
 * Sample content must never be loaded in production (security design S31).
 * It is fenced twice: the loader refuses production itself, and the deploy
 * action's step runs only when the environment is `test`. This checks the
 * second fence: the step exists, has exactly that condition, sits between
 * the database changes and the switch, and is the only step that gives the
 * instruction to load samples.
 */
export function findSampleStepProblems(
  files: readonly RepositoryFile[],
): Finding[] {
  const problem = (detail: string): Finding[] => [
    { rule: "sample-content-step", path: DEPLOY_ACTION_FILE, detail },
  ];
  const file = files.find((candidate) => candidate.path === DEPLOY_ACTION_FILE);
  if (file === undefined) {
    return problem("the deploy action is missing");
  }
  const steps = actionSteps(file.content);
  const at = steps.findIndex((step) => step.name === SAMPLE_STEP);
  const step = steps[at];
  if (step === undefined) {
    return problem(`there is no step named "${SAMPLE_STEP}"`);
  }
  const conditions = [...step.text.matchAll(/^ {6}if:\s*(.+?)\s*$/gm)].map(
    (found) => found[1],
  );
  if (conditions.length !== 1 || conditions[0] !== SAMPLE_CONDITION) {
    return problem(
      `the step "${SAMPLE_STEP}" must run only when the environment is test: its condition must be exactly "if: ${SAMPLE_CONDITION}"`,
    );
  }
  if (!step.text.includes(LOAD_SAMPLES_INSTRUCTION)) {
    return problem(
      `the step "${SAMPLE_STEP}" does not give the instruction "${LOAD_SAMPLES_INSTRUCTION}"`,
    );
  }
  const database = steps.findIndex(
    (other) => other.name === "Database changes",
  );
  const theSwitch = steps.findIndex((other) => other.name.startsWith("Switch"));
  if (database === -1 || theSwitch === -1 || at < database || at > theSwitch) {
    return problem(
      `the step "${SAMPLE_STEP}" must come after the database changes and before the switch`,
    );
  }
  const others = steps.filter(
    (other, index) =>
      index !== at && other.text.includes(LOAD_SAMPLES_INSTRUCTION),
  );
  if (others.length > 0) {
    return problem(
      `only the step "${SAMPLE_STEP}" may give the instruction "${LOAD_SAMPLES_INSTRUCTION}"; "${others[0]?.name}" gives it too`,
    );
  }
  return [];
}

// --- No trace of an end-to-end test ---------------------------------------

/** The end-to-end tests' configuration. */
export const E2E_CONFIGURATION_FILE = "e2e/playwright.config.ts";

/** Code without its comments, so that a comment about a setting is not read as the setting. */
function withoutComments(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

/**
 * The end-to-end tests must keep no trace. A trace records every request
 * with its headers; the access cookie's value is the environment's access
 * password; and the pipeline uploads the report of a failed run from a
 * public repository. Until 2026-11-28 that put the test environment's
 * password into a file anyone signed in to GitHub could download.
 *
 * So: the configuration sets `trace` and sets it to "off", and nothing under
 * `e2e/` sets it to anything else or starts a trace itself.
 */
export function findTracing(files: readonly RepositoryFile[]): Finding[] {
  const findings: Finding[] = [];
  const configuration = files.find(
    (file) => file.path === E2E_CONFIGURATION_FILE,
  );
  if (configuration === undefined) {
    return [
      {
        rule: "no-trace",
        path: E2E_CONFIGURATION_FILE,
        detail: "the end-to-end tests' configuration is missing",
      },
    ];
  }
  for (const file of files.filter(
    (candidate) =>
      candidate.path.startsWith("e2e/") && /\.tsx?$/.test(candidate.path),
  )) {
    const code = withoutComments(file.content);
    const settings = [
      ...code.matchAll(/(?:\btrace|["'`]trace["'`])\s*:\s*([^,\n}]*)/g),
    ].map((found) => (found[1] ?? "").trim());
    if (file.path === E2E_CONFIGURATION_FILE && settings.length === 0) {
      findings.push({
        rule: "no-trace",
        path: file.path,
        detail:
          'does not set "trace" at all; it must say trace: "off", so that the setting cannot come from anywhere else',
      });
    }
    for (const setting of settings) {
      if (!/^(["'`])off\1$/.test(setting)) {
        findings.push({
          rule: "no-trace",
          path: file.path,
          detail: `sets trace to ${setting === "" ? "something other than a plain text" : setting}; it must be "off": a trace holds the access password, and the report of a failed run is uploaded`,
        });
      }
    }
    if (/\btracing\s*\.\s*(start|startChunk)\s*\(/.test(code)) {
      findings.push({
        rule: "no-trace",
        path: file.path,
        detail:
          "starts a trace itself; a trace holds the access password, and the report of a failed run is uploaded",
      });
    }
  }
  // A trace can also be switched on from outside the configuration: the
  // command line's "--trace" overrides it. So no script of a package and no
  // workflow or action may pass it, except to say "off".
  for (const file of files.filter(
    (candidate) =>
      isNewFile(candidate.path) &&
      (/(^|\/)package\.json$/.test(candidate.path) ||
        (candidate.path.startsWith(".github/") &&
          /\.ya?ml$/.test(candidate.path))),
  )) {
    const text = file.path.endsWith(".json")
      ? packageScripts(file.content)
      : withoutYamlComments(file.content);
    for (const found of text.matchAll(
      /--trace(?![\w-])(?:\s*=\s*|\s+)?(\S*)/g,
    )) {
      const value = (found[1] ?? "").replace(/^["']|["',;)]+$/g, "");
      if (value !== "off") {
        findings.push({
          rule: "no-trace",
          path: file.path,
          detail: `passes --trace${value === "" ? "" : ` ${value}`} on a command line; the only value allowed is "off": a trace holds the access password`,
        });
      }
    }
  }
  return findings;
}

/** The commands of a package's scripts, one a line; nothing else of the file. */
function packageScripts(content: string): string {
  const manifest = JSON.parse(content) as { scripts?: Record<string, unknown> };
  return Object.values(manifest.scripts ?? {})
    .filter((command) => typeof command === "string")
    .join("\n");
}

/** A workflow or action without its comments (a "#" that starts a line, or follows a space). */
function withoutYamlComments(text: string): string {
  return text.replace(/(^|\s)#.*$/gm, "$1");
}

// --- A report is uploaded only after it was searched ----------------------

/** The folders the end-to-end tests write, which may hold the access password. */
const REPORT_FOLDERS = ["playwright-report", "test-results"] as const;
const SEARCH_SCRIPT = "report-secret.ts";

interface WorkflowStep {
  /** The job the step belongs to; empty in an action, which has one list of steps. */
  job: string;
  text: string;
}

/** The steps of a workflow or an action, in order, read by their indentation. */
function workflowSteps(content: string): WorkflowStep[] {
  const steps: WorkflowStep[] = [];
  let job = "";
  let indent = -1;
  let current: WorkflowStep | undefined;
  for (const line of withoutYamlComments(content).split("\n")) {
    const jobStart = /^ {2}([\w-]+):\s*$/.exec(line);
    if (jobStart?.[1] !== undefined) {
      job = jobStart[1];
      current = undefined;
      indent = -1;
      continue;
    }
    const stepStart = /^(\s+)- [\w-]+:/.exec(line);
    const depth = stepStart?.[1]?.length ?? -1;
    if (
      stepStart !== null &&
      (indent === -1 || depth === indent) &&
      (depth === 4 || depth === 6)
    ) {
      indent = depth;
      current = { job, text: "" };
      steps.push(current);
    } else if (
      current !== undefined &&
      line.trim() !== "" &&
      line.length - line.trimStart().length <= indent
    ) {
      // Something that is not part of the step, and not a step: the list ended.
      current = undefined;
      indent = -1;
    }
    if (current !== undefined) {
      current.text += `${line}\n`;
    }
  }
  return steps;
}

/**
 * What the end-to-end tests write is uploaded only after it was searched
 * for the access password and found clean (scripts/src/report-secret.ts).
 * In every workflow and action: a step that uploads `playwright-report` or
 * `test-results` must run only when a step before it, in the same job,
 * succeeded; that step must run the search with `--delete` over every
 * folder the upload names; and it must not be allowed to fail quietly
 * (`continue-on-error`). Without this, a later edit could move the upload
 * ahead of the search or drop its condition, and every other check would
 * still pass.
 */
export function findUnsearchedUploads(
  files: readonly RepositoryFile[],
): Finding[] {
  const findings: Finding[] = [];
  for (const file of files.filter(
    (candidate) =>
      candidate.path.startsWith(".github/") && /\.ya?ml$/.test(candidate.path),
  )) {
    const steps = workflowSteps(file.content);
    steps.forEach((step, at) => {
      if (!/\bupload-artifact\b/.test(step.text)) {
        return;
      }
      const uploaded = REPORT_FOLDERS.filter((folder) =>
        step.text.includes(folder),
      );
      if (uploaded.length === 0) {
        return;
      }
      const problem = (detail: string): void => {
        findings.push({
          rule: "report-searched-before-upload",
          path: file.path,
          detail: `the step that uploads ${uploaded.join(" and ")} ${detail}`,
        });
      };
      const conditions = [
        ...step.text.matchAll(/^\s+(?:- )?if:\s*(.+?)\s*$/gm),
      ];
      const named = /steps\.([\w-]+)\.outcome\s*==\s*'success'/.exec(
        conditions.map((found) => found[1]).join(" "),
      );
      if (conditions.length !== 1 || named?.[1] === undefined) {
        problem(
          `must run only when the search for the access password succeeded: it needs one condition holding "steps.<the search step's id>.outcome == 'success'"`,
        );
        return;
      }
      if (/\|\|/.test(conditions[0]?.[1] ?? "")) {
        problem(
          `has a condition with "||" in it, which could let it run without the search having succeeded`,
        );
        return;
      }
      const searchAt = steps.findIndex(
        (other) =>
          other.job === step.job &&
          new RegExp(`^\\s+(?:- )?id:\\s*${named[1]}\\s*$`, "m").test(
            other.text,
          ),
      );
      const search = steps[searchAt];
      if (search === undefined) {
        problem(
          `names the step "${named[1]}" in its condition, and no step of the same job has that id`,
        );
        return;
      }
      if (searchAt > at) {
        problem(
          `comes before the search step "${named[1]}"; it must come after it`,
        );
        return;
      }
      if (
        !search.text.includes(SEARCH_SCRIPT) ||
        !/(^|\s)--delete(\s|$)/m.test(search.text)
      ) {
        problem(
          `depends on the step "${named[1]}", which does not run ${SEARCH_SCRIPT} with --delete`,
        );
        return;
      }
      const notSearched = uploaded.filter(
        (folder) => !search.text.includes(folder),
      );
      if (notSearched.length > 0) {
        problem(
          `uploads ${notSearched.join(" and ")}, which the search step "${named[1]}" does not search`,
        );
        return;
      }
      if (
        /^\s+(?:- )?continue-on-error:\s*(?!false\s*$)\S/m.test(search.text)
      ) {
        problem(
          `depends on the search step "${named[1]}", which has "continue-on-error": a search that fails must stop the upload`,
        );
      }
    });
  }
  return findings;
}

// --- Direct requests of the end-to-end tests ------------------------------

/**
 * A test's own request to the environment goes through `askServer`
 * (e2e/tests/environment.ts) and never through Playwright's request
 * functions. When one of Playwright's requests fails on the way, its error
 * lists every header sent, the access cookie among them, and Playwright
 * writes that error into the report before a test can catch it.
 */
export function findPlaywrightRequests(
  files: readonly RepositoryFile[],
): Finding[] {
  const findings: Finding[] = [];
  for (const file of files.filter(
    (candidate) =>
      candidate.path.startsWith("e2e/") && /\.tsx?$/.test(candidate.path),
  )) {
    const found =
      /\b(request\s*\.\s*(?:get|post|put|patch|delete|head|fetch|newContext|storageState)|route\s*\.\s*fetch)\s*\(/.exec(
        withoutComments(file.content),
      );
    if (found !== null) {
      findings.push({
        rule: "direct-requests",
        path: file.path,
        detail: `makes a request with Playwright's own ${(found[1] ?? "").replace(/\s+/g, "")}(); a test's own request goes through askServer, so that the access cookie cannot reach a failure's message`,
      });
    }
  }
  return findings;
}

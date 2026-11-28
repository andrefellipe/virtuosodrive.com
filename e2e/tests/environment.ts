import { expect } from "@playwright/test";
import type { BrowserContext, Locator, Page } from "@playwright/test";
import { withoutSecret } from "../../scripts/src/report-secret.ts";

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(
      `${name} is not set. The end-to-end tests need a deployed environment.`,
    );
  }
  return value;
}

export const baseUrl = (): string => required("VD_BASE_URL");
export const expectedEnvironment = (): string => required("VD_ENVIRONMENT");
export const expectedVersion = (): string | undefined =>
  process.env.VD_EXPECTED_VERSION === ""
    ? undefined
    : process.env.VD_EXPECTED_VERSION;

/** The environment's access password, for the tests that type it as a person would. */
export const accessPassword = (): string => required("VD_ACCESS_PASSWORD");

export const SITE_INFORMATION = "**/v1/site-information";

/** The cookie the password page stores what was typed in. */
export const ACCESS_COOKIE = "vd_access";

/** Where the access gate answers the password page's script and style. */
export const PASSWORD_PAGE_SCRIPT = "/access-password.js";
export const PASSWORD_PAGE_STYLE = "/access-password.css";

/** Gives the browser the access password, as a device that was given it has it. */
export async function giveAccess(context: BrowserContext): Promise<void> {
  await context.addCookies([
    {
      name: ACCESS_COOKIE,
      value: accessPassword(),
      url: baseUrl(),
      secure: true,
      sameSite: "Strict",
    },
  ]);
}

/** The answer of the environment's request limit: asked too fast. */
const REFUSED_BY_THE_REQUEST_LIMIT = 429;

/**
 * The pauses before each further try of a request the limit refused: four
 * more tries, 7.5 seconds in all. The limit refills many times in that
 * time (in test, 10 requests a second).
 */
export const LIMIT_PAUSES_MS = [500, 1_000, 2_000, 4_000] as const;

/** The text with the access password taken out, in every form the report's search looks for. */
export function hideThePassword(text: string): string {
  return withoutSecret(text, process.env.VD_ACCESS_PASSWORD ?? "");
}

/**
 * A new, plain error that says what the given one said, with the access
 * password taken out of its message and its stack. Nothing of the original
 * is kept on it: no `cause`, no property a reporter might print.
 */
export function withoutThePassword(error: unknown): Error {
  const told =
    error instanceof Error
      ? [error.message, ...causesOf(error)].join(": ")
      : String(error);
  const plain = new Error(hideThePassword(told));
  plain.stack =
    error instanceof Error && error.stack !== undefined
      ? hideThePassword(error.stack)
      : plain.stack;
  return plain;
}

/** What the errors behind an error say (Node's fetch tells the reason there). */
function causesOf(error: Error): string[] {
  const told: string[] = [];
  let cause: unknown = error.cause;
  for (let depth = 0; depth < 5 && cause instanceof Error; depth += 1) {
    told.push(cause.message);
    cause = cause.cause;
  }
  return told;
}

/** What a test is handed of an answer to a direct request. */
export interface DirectAnswer {
  status(): number;
  /** The answer's headers, their names in lower case. */
  headers(): Record<string, string>;
  text(): Promise<string>;
  json(): Promise<unknown>;
}

export interface DirectRequest {
  /**
   * Whether the request carries the access cookie, as a device that was
   * given the password has it ("password", the usual case), or none, as a
   * stranger's.
   */
  access?: "password" | "none";
  headers?: Record<string, string>;
  /** How long the whole request may take; 30 seconds if not said. */
  timeoutMs?: number;
}

const DIRECT_REQUEST_LIMIT_MS = 30_000;

/**
 * One direct request, sent with the runtime's own `fetch` and not with
 * Playwright's request functions.
 *
 * Why not Playwright's: when one of its requests fails on the way (the
 * connection refused or reset, a timeout), the error it throws carries a
 * "Call log" that lists every header sent, `cookie: vd_access=<the access
 * password>` among them, and Playwright writes that error into the report
 * as the failed step's own, before any code of a test can catch it. So a
 * request that carries the cookie is never given to Playwright: it writes
 * down no step for this one, and the runtime's `fetch` never puts a
 * request's headers into its errors. Whatever goes wrong here is thrown as
 * a new, plain error with the password taken out, should it be there.
 */
async function sendDirectly(
  path: string,
  request: DirectRequest,
): Promise<DirectAnswer> {
  try {
    const response = await fetch(new URL(path, baseUrl()), {
      method: "GET",
      headers: {
        ...(request.access === "none"
          ? {}
          : { Cookie: `${ACCESS_COOKIE}=${accessPassword()}` }),
        ...request.headers,
      },
      signal: AbortSignal.timeout(request.timeoutMs ?? DIRECT_REQUEST_LIMIT_MS),
    });
    // Read to the end here, so that a body that fails on the way fails
    // inside this function too.
    const body = await response.text();
    const headers = Object.fromEntries(response.headers.entries());
    return {
      status: () => response.status,
      headers: () => headers,
      text: () => Promise.resolve(body),
      json: () =>
        new Promise((resolve) => {
          resolve(JSON.parse(body) as unknown);
        }),
    };
  } catch (error) {
    const plain = withoutThePassword(error);
    plain.message = `The direct request for ${hideThePassword(path)} got no answer: ${plain.message}`;
    throw plain;
  }
}

/**
 * Asks the environment directly, as a test does that needs an answer
 * itself and not through the page. Every direct request of a test goes
 * through here, whether or not it carries the access cookie: there is one
 * place where such a request is made, and it is this.
 *
 * The tests run several at once, in three engines at two widths, against
 * an environment that refuses requests above its limit with 429. The page
 * tries a read again by itself when that happens; a test's own request did
 * not, and so a test could fail for how fast the whole suite was asking and
 * not for anything the Release does. A 429 is therefore asked again after a
 * short, growing pause. It is never handed back as an answer: if the last
 * try is refused too, this throws, and the test fails saying so. Every other
 * answer, whatever its status, is handed back at once for the test to judge.
 *
 * A request that fails on the way is not tried again: the test fails, with
 * a message that holds no header (see `sendDirectly`).
 */
export async function askServer(
  path: string,
  request: DirectRequest = {},
): Promise<DirectAnswer> {
  for (let tries = 0; ; tries += 1) {
    const answer = await sendDirectly(path, request);
    if (answer.status() !== REFUSED_BY_THE_REQUEST_LIMIT) {
      return answer;
    }
    const pause = LIMIT_PAUSES_MS[tries];
    if (pause === undefined) {
      throw new Error(
        `${path} was refused by the environment's request limit (429) ${tries + 1} times in a row, the last after pauses of ${LIMIT_PAUSES_MS.join(", ")} milliseconds. This is not an answer of the Release: either the tests ask faster than the limit allows, or something else is calling the environment.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, pause));
  }
}

/**
 * Puts the environment's real access password into the password page's
 * field, and tells the page that the field changed, as typing does.
 *
 * Not with `fill()` or by typing: Playwright names each of those steps with
 * the text typed ('Fill "..."'), and the report lists every test's steps,
 * of the tests that pass too. Set this way, the step is named "Evaluate"
 * and the value is written nowhere. The button is still pressed as a person
 * presses it, and what the password page then does with the field's value
 * is what the test is about.
 */
export async function putThePasswordIn(field: Locator): Promise<void> {
  // This is not key-by-key typing, so what typing would have shown is
  // asserted first: a person could type into this field. A field that is
  // hidden, disabled or read-only still fails the test.
  await expect(field).toBeVisible();
  await expect(field).toBeEnabled();
  await expect(field).toBeEditable();
  await field.evaluate((element, value) => {
    const input = element as HTMLInputElement;
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, accessPassword());
}

/**
 * Runs the steps of a test during which the environment's real access
 * password sits in the password page's field. Every test that puts the
 * real password into the page does it inside this.
 *
 * When a test fails, Playwright writes down what was on the page: every
 * field with its value, a password field included; and the message of a
 * failed expectation quotes what it compared. A failure here would therefore
 * put the password into the report, and the pipeline uploads the report of
 * a failed run. So a failure during these steps is caught: every field on
 * the page is emptied, and the test fails with the same message as plain
 * text, without the snapshot Playwright took of the page at that moment and
 * with the password, should the message quote it, replaced. What is lost is
 * the page's snapshot at the moment of a failure of these steps; the
 * message, where it happened, and the page as it is afterwards are kept.
 */
export async function whileThePasswordIsTyped(
  page: Page,
  steps: () => Promise<void>,
): Promise<void> {
  try {
    await steps();
  } catch (error) {
    await page
      .evaluate(() => {
        for (const field of document.querySelectorAll("input")) {
          field.value = "";
        }
      })
      .catch(() => undefined);
    throw withoutThePassword(error);
  }
}

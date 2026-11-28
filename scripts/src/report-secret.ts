import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { gunzipSync, inflateRawSync } from "node:zlib";

/**
 * Searches what a run of the end-to-end tests wrote for the environment's
 * access password, before any of it is uploaded or passed on.
 *
 * Why it exists: until 2026-11-28 the tests kept a trace of every failed
 * test, a trace records each request's headers, the access cookie's value is
 * the access password, and the pipeline uploaded the report with its traces
 * as an artifact of a public repository. Traces are off now
 * (e2e/playwright.config.ts). This is the second fence: whatever a later
 * change makes Playwright write, a report that holds the password is not
 * uploaded.
 *
 *   node scripts/src/report-secret.ts [--delete] <folder> [<folder> ...]
 *
 * Reads the password from VD_ACCESS_PASSWORD and never prints it: what is
 * printed is the names of the files that hold it, at most. A folder that
 * does not exist holds nothing and is passed over.
 *
 * It is looked for in what the files hold, in the names of the files and
 * folders, and inside archives, their entries' names included.
 *
 *   exit 0   the password is in none of the folders
 *   exit 1   it was found, or something could not be read to tell (a file,
 *            or an archive that unpacks to more than the limit); with
 *            --delete, every folder named was deleted
 *   exit 2   it could not be searched for: no password given, or one too
 *            short to be one, or no folder named; or --delete was given a
 *            path it will not delete (see below), and then nothing was
 *            searched and nothing deleted. Never taken for "clean".
 *
 * --delete deletes only folders inside the directory the command is run
 * in: never that directory itself, "." or "..", or a path outside it.
 */

/**
 * A value shorter than this is refused. An empty value would be "found" in
 * nothing and a short one in everything; either would make the check say
 * something untrue. The environments' passwords have 32 characters.
 */
export const SHORTEST_SECRET = 16;

/** Archives inside archives are opened this many levels down, and no further. */
const DEEPEST_ARCHIVE = 4;

/**
 * The most one packed entry may unpack to. A report's own archives are a
 * few megabytes. One that unpacks to more is not unpacked to the end: it
 * counts as unreadable, so that a file made to swell cannot stop the search
 * by exhausting the machine's memory.
 */
export const LARGEST_UNPACKED_BYTES = 256 * 1024 * 1024;

export interface SearchLimits {
  /** In place of LARGEST_UNPACKED_BYTES, for the tests. */
  largestUnpackedBytes?: number;
}

export class UnusableSecretError extends Error {
  constructor() {
    super(
      `The access password is not set, or is shorter than ${SHORTEST_SECRET} characters: it cannot be searched for, and nothing was searched.`,
    );
    this.name = "UnusableSecretError";
  }
}

/**
 * The forms in which the value is looked for, as bytes.
 *
 *   - as it is: how a header, a cookie, a typed value or a page's text
 *     holds it;
 *   - percent-encoded, as in an address or a form's body;
 *   - as a JSON string's content, as in a report's data;
 *   - in base64, at each of the three places a run of bytes can begin
 *     inside base64 text, for a value carried inside encoded text.
 *
 * The passwords are generated from letters and digits only, so the first
 * three are the same bytes today; they are told apart here so that the
 * check stays right if a password ever holds another character. Compressed
 * data is not a "form": archives are opened and their contents searched.
 */
export function formsOf(secret: string): Buffer[] {
  if (secret.length < SHORTEST_SECRET) {
    throw new UnusableSecretError();
  }
  const texts = new Set([
    secret,
    encodeURIComponent(secret),
    JSON.stringify(secret).slice(1, -1),
  ]);
  const forms = [...texts].map((text) => Buffer.from(text, "utf8"));
  const bytes = Buffer.from(secret, "utf8");
  for (let lead = 0; lead < 3; lead += 1) {
    // With `lead` unknown bytes before it, the value's own bytes fill whole
    // base64 characters only between these two places.
    const encoded = Buffer.concat([Buffer.alloc(lead), bytes]).toString(
      "base64",
    );
    const from = Math.ceil((lead * 8) / 6);
    const to = Math.floor(((lead + bytes.length) * 8) / 6);
    forms.push(Buffer.from(encoded.slice(from, to), "latin1"));
  }
  return forms;
}

/** What stands in a text where the value was. */
export const IN_PLACE_OF_THE_SECRET = "(the access password)";

/**
 * The text with the value taken out, in every form `formsOf` looks for.
 * For a message that is about to be written where others can read it, such
 * as the message of a failed test. A value too short to be searched for is
 * not looked for, and the text is handed back as it is: there is then no
 * password to hide.
 */
export function withoutSecret(text: string, secret: string): string {
  if (secret.length < SHORTEST_SECRET) {
    return text;
  }
  // Longest first, so that a form which holds another is replaced whole.
  const forms = [...new Set(formsOf(secret).map((form) => form.toString()))]
    .filter((form) => form !== "")
    .sort((one, other) => other.length - one.length);
  return forms.reduce(
    (cleaned, form) => cleaned.split(form).join(IN_PLACE_OF_THE_SECRET),
    text,
  );
}

const ZIP_ENTRY = 0x04034b50;
const ZIP_DIRECTORY_ENTRY = 0x02014b50;
const ZIP_END = 0x06054b50;
const STORED = 0;
const DEFLATED = 8;

/**
 * The contents of a zip archive's entries, read from its directory at the
 * end, as the format says to. An entry that cannot be read (encrypted, or
 * packed in a way not known here) is handed back as "unreadable": it may
 * hold anything.
 */
export function zipEntries(
  archive: Buffer,
  largestUnpackedBytes: number = LARGEST_UNPACKED_BYTES,
): { name: string; content: Buffer | "unreadable" }[] | undefined {
  // The end record is in the last 22 bytes, or before a comment of up to 64 KB.
  let end = -1;
  for (
    let at = archive.length - 22;
    at >= Math.max(0, archive.length - 22 - 0xffff);
    at -= 1
  ) {
    if (archive.readUInt32LE(at) === ZIP_END) {
      end = at;
      break;
    }
  }
  if (end === -1) {
    return undefined;
  }
  const count = archive.readUInt16LE(end + 10);
  let at = archive.readUInt32LE(end + 16);
  const entries: { name: string; content: Buffer | "unreadable" }[] = [];
  for (let read = 0; read < count; read += 1) {
    if (
      at + 46 > archive.length ||
      archive.readUInt32LE(at) !== ZIP_DIRECTORY_ENTRY
    ) {
      return undefined;
    }
    const flags = archive.readUInt16LE(at + 8);
    const method = archive.readUInt16LE(at + 10);
    const packedSize = archive.readUInt32LE(at + 20);
    const nameLength = archive.readUInt16LE(at + 28);
    const extraLength = archive.readUInt16LE(at + 30);
    const commentLength = archive.readUInt16LE(at + 32);
    const entryAt = archive.readUInt32LE(at + 42);
    const name = archive
      .subarray(at + 46, at + 46 + nameLength)
      .toString("utf8");
    at += 46 + nameLength + extraLength + commentLength;

    let content: Buffer | "unreadable" = "unreadable";
    const encrypted = (flags & 1) === 1;
    if (
      !encrypted &&
      entryAt + 30 <= archive.length &&
      archive.readUInt32LE(entryAt) === ZIP_ENTRY
    ) {
      const dataAt =
        entryAt +
        30 +
        archive.readUInt16LE(entryAt + 26) +
        archive.readUInt16LE(entryAt + 28);
      const packed = archive.subarray(dataAt, dataAt + packedSize);
      try {
        if (method === STORED) {
          content = packed;
        } else if (method === DEFLATED) {
          // Throws when the entry would unpack to more than the limit.
          content = inflateRawSync(packed, {
            maxOutputLength: largestUnpackedBytes,
          });
        }
      } catch {
        content = "unreadable";
      }
    }
    entries.push({ name, content });
  }
  return entries;
}

/** Text of a page that carries an archive inside itself, as Playwright's report does. */
const EMBEDDED_ARCHIVE =
  /data:application\/(?:zip|gzip);base64,([A-Za-z0-9+/=]+)/g;

export interface SecretFinding {
  /** The file, and inside an archive the entry, with " > " between. */
  where: string;
  /** Why it is listed: it holds the value, or could not be read to tell. */
  why: "holds the access password" | "could not be read";
}

/** Whether a name, of a file, a folder or an archive's entry, holds the value. */
function nameHolds(name: string, forms: readonly Buffer[]): boolean {
  const bytes = Buffer.from(name, "utf8");
  return forms.some((form) => bytes.includes(form));
}

function searchBytes(
  where: string,
  content: Buffer,
  forms: readonly Buffer[],
  depth: number,
  largestUnpackedBytes: number,
): SecretFinding[] {
  const findings: SecretFinding[] = [];
  if (forms.some((form) => content.includes(form))) {
    findings.push({ where, why: "holds the access password" });
  }
  if (depth >= DEEPEST_ARCHIVE) {
    return findings;
  }
  const inside: { name: string; content: Buffer | "unreadable" }[] = [];
  // A zip archive, whatever the file is called.
  if (content.length >= 22 && content.readUInt32LE(0) === ZIP_ENTRY) {
    const entries = zipEntries(content, largestUnpackedBytes);
    if (entries === undefined) {
      findings.push({ where, why: "could not be read" });
    } else {
      inside.push(...entries);
    }
  }
  // A gzip file.
  if (content.length >= 18 && content[0] === 0x1f && content[1] === 0x8b) {
    try {
      inside.push({
        name: "(unpacked)",
        // Throws when it would unpack to more than the limit.
        content: gunzipSync(content, { maxOutputLength: largestUnpackedBytes }),
      });
    } catch {
      findings.push({ where, why: "could not be read" });
    }
  }
  // Archives carried as base64 inside text.
  if (content.includes("data:application/")) {
    let number = 0;
    for (const found of content.toString("latin1").matchAll(EMBEDDED_ARCHIVE)) {
      number += 1;
      inside.push({
        name: `(archive ${number} inside the text)`,
        content: Buffer.from(found[1] as string, "base64"),
      });
    }
  }
  for (const entry of inside) {
    const place = `${where} > ${entry.name}`;
    // An entry's name is searched as well as what it holds.
    if (nameHolds(entry.name, forms)) {
      findings.push({ where: place, why: "holds the access password" });
    }
    if (entry.content === "unreadable") {
      findings.push({ where: place, why: "could not be read" });
    } else {
      findings.push(
        ...searchBytes(
          place,
          entry.content,
          forms,
          depth + 1,
          largestUnpackedBytes,
        ),
      );
    }
  }
  return findings;
}

/** Searches one file's bytes, and every archive inside them. */
export function searchContent(
  where: string,
  content: Buffer,
  secret: string,
  limits: SearchLimits = {},
): SecretFinding[] {
  return searchBytes(
    where,
    content,
    formsOf(secret),
    0,
    limits.largestUnpackedBytes ?? LARGEST_UNPACKED_BYTES,
  );
}

/** Everything under a folder: the files, and the folders themselves. */
function under(folder: string): { files: string[]; folders: string[] } {
  const files: string[] = [];
  const folders: string[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      folders.push(path);
      const below = under(path);
      files.push(...below.files);
      folders.push(...below.folders);
    } else {
      // A link or anything else that is not a plain file is listed too, so
      // that it is not passed over in silence.
      files.push(path);
    }
  }
  return { files, folders };
}

export interface FolderSearch {
  findings: SecretFinding[];
  filesSearched: number;
}

/**
 * Searches every file under the folders. A folder that does not exist is
 * passed over. Throws UnusableSecretError, before reading anything, when
 * the value cannot be searched for.
 */
export function searchFolders(
  folders: readonly string[],
  secret: string,
  limits: SearchLimits = {},
): FolderSearch {
  const forms = formsOf(secret);
  const largest = limits.largestUnpackedBytes ?? LARGEST_UNPACKED_BYTES;
  const findings: SecretFinding[] = [];
  let filesSearched = 0;
  for (const folder of folders.filter((candidate) => existsSync(candidate))) {
    const inside = under(folder);
    // The names are searched as well as what the files hold: of the folder
    // given, of every folder under it, and of every file.
    for (const path of [folder, ...inside.folders, ...inside.files]) {
      if (nameHolds(path, forms)) {
        findings.push({ where: path, why: "holds the access password" });
      }
    }
    for (const path of inside.files) {
      filesSearched += 1;
      let content: Buffer;
      try {
        if (!statSync(path).isFile()) {
          findings.push({ where: path, why: "could not be read" });
          continue;
        }
        content = readFileSync(path);
      } catch {
        findings.push({ where: path, why: "could not be read" });
        continue;
      }
      findings.push(...searchBytes(path, content, forms, 0, largest));
    }
  }
  return { findings, filesSearched };
}

/**
 * Whether --delete may delete this path: only something inside the
 * directory the command is run in. Not that directory itself (so not "."),
 * not a parent of it (so not ".."), not anything outside it. A slip on a
 * person's machine must not be able to delete their work.
 */
export function mayDelete(path: string, workingDirectory: string): boolean {
  const from = resolve(workingDirectory);
  const inside = relative(from, resolve(from, path));
  return inside !== "" && !inside.startsWith("..") && !isAbsolute(inside);
}

export interface ReportCheckTools {
  out: (line: string) => void;
  err: (line: string) => void;
}

/** The one line a job fails with when a report held the password. */
export const NOT_UPLOADED =
  "The report of the end-to-end tests held the access password and was not uploaded: it was deleted.";

/** The line when a file could not be read, so that nothing could be said of it. */
export const NOT_SEARCHED =
  "A file of the end-to-end tests' report could not be read to search it for the access password, so the report was not uploaded: it was deleted.";

/**
 * The command. Returns the exit code. Nothing it prints holds the value: a
 * finding is a file's name, and a name that itself holds the value is not
 * printed either.
 */
export function runReportCheck(
  args: readonly string[],
  secret: string | undefined,
  tools: ReportCheckTools,
  workingDirectory: string = process.cwd(),
  limits: SearchLimits = {},
): number {
  const remove = args.includes("--delete");
  const folders = args.filter((arg) => arg !== "--delete");
  if (
    folders.length === 0 ||
    folders.some((folder) => folder.startsWith("-"))
  ) {
    tools.err(
      "Usage: node scripts/src/report-secret.ts [--delete] <folder> [<folder> ...]",
    );
    return 2;
  }
  if (
    remove &&
    !folders.every((folder) => mayDelete(folder, workingDirectory))
  ) {
    tools.err(
      'With --delete, every folder must be inside the directory the command is run in: not that directory itself, not "." or "..", not a path outside it. Nothing was searched and nothing was deleted.',
    );
    return 2;
  }
  let search: FolderSearch;
  try {
    search = searchFolders(folders, secret ?? "", limits);
  } catch (error) {
    if (error instanceof UnusableSecretError) {
      tools.err(error.message);
      if (remove) {
        // What cannot be shown to be clean is not kept for an upload.
        for (const folder of folders) {
          rmSync(folder, { recursive: true, force: true });
        }
        tools.err("The folders were deleted, since they could not be checked.");
      }
      return 2;
    }
    throw error;
  }
  if (search.findings.length === 0) {
    tools.out(
      `The access password is in none of the ${search.filesSearched} files searched.`,
    );
    return 0;
  }
  const forms = formsOf(secret as string);
  for (const finding of search.findings) {
    const named = Buffer.from(finding.where, "utf8");
    const shown = forms.some((form) => named.includes(form))
      ? "(a file whose name holds the value)"
      : finding.where;
    tools.err(`  ${finding.why}: ${shown}`);
  }
  if (remove) {
    for (const folder of folders) {
      rmSync(folder, { recursive: true, force: true });
    }
    tools.err(
      search.findings.some(
        (finding) => finding.why === "holds the access password",
      )
        ? NOT_UPLOADED
        : NOT_SEARCHED,
    );
  } else {
    tools.err(
      "The access password was found in what the end-to-end tests wrote, or a file could not be read to tell. Delete these folders, and do not pass them on.",
    );
  }
  return 1;
}

if (process.argv[1] === import.meta.filename) {
  process.exitCode = runReportCheck(
    process.argv.slice(2),
    process.env.VD_ACCESS_PASSWORD,
    { out: (line) => console.log(line), err: (line) => console.error(line) },
  );
}

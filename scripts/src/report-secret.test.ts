import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  formsOf,
  IN_PLACE_OF_THE_SECRET,
  mayDelete,
  withoutSecret,
  NOT_SEARCHED,
  NOT_UPLOADED,
  runReportCheck,
  searchContent,
  searchFolders,
  SHORTEST_SECRET,
  UnusableSecretError,
  zipEntries,
} from "./report-secret.ts";

// Made up for the tests; not a password of any environment.
const SECRET = "Example0Password0For0Tests0Only0";
const OTHER = "Another0Made0Up0Value0Of0No0Use0";

/** A zip archive of these entries, built by hand: no library reads or writes one here. */
function zip(
  entries: { name: string; content: Buffer | string; stored?: boolean }[],
  options: { encrypted?: boolean; method?: number } = {},
): Buffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let at = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const plain = Buffer.from(entry.content);
    const packed = entry.stored === true ? plain : deflateRawSync(plain);
    const method = options.method ?? (entry.stored === true ? 0 : 8);
    const flags = options.encrypted === true ? 1 : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(plain.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(plain.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(at, 42);
    parts.push(local, name, packed);
    directory.push(central, name);
    at += local.length + name.length + packed.length;
  }
  const directoryBytes = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directoryBytes.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, directoryBytes, end]);
}

/** A page that carries an archive inside itself, as Playwright's report does. */
const pageWith = (archive: Buffer): string =>
  `<html><body><template id="report">data:application/zip;base64,${archive.toString("base64")}</template></body></html>`;

describe("the forms the access password is looked for in", () => {
  it("looks for the value as it is, percent-encoded, as a JSON string's content, and in base64 at each of its three places", () => {
    const withMarks = 'p@ss "word"/with+marks&more=1';

    const forms = formsOf(withMarks).map((form) => form.toString("latin1"));

    expect(forms).toContain(withMarks);
    expect(forms).toContain(encodeURIComponent(withMarks));
    expect(forms).toContain('p@ss \\"word\\"/with+marks&more=1');
    expect(forms).toHaveLength(6);
  });

  it("finds the value inside base64 text wherever it begins", () => {
    for (const before of ["", "a", "ab", "abc", "Cookie: vd_access="]) {
      const encoded = Buffer.from(`${before}${SECRET}; and after`).toString(
        "base64",
      );

      expect(searchContent("file", Buffer.from(encoded), SECRET)).toEqual([
        { where: "file", why: "holds the access password" },
      ]);
      expect(searchContent("file", Buffer.from(encoded), OTHER)).toEqual([]);
    }
  });

  it("finds a value with marks in it in an address and in JSON", () => {
    const withMarks = 'p@ss "word"/with+marks&more=1';

    for (const text of [
      `https://example.com/?access-password=${encodeURIComponent(withMarks)}`,
      JSON.stringify({ headers: { cookie: `vd_access=${withMarks}` } }),
    ]) {
      expect(text).not.toContain(withMarks);
      expect(searchContent("file", Buffer.from(text), withMarks)).toHaveLength(
        1,
      );
    }
  });

  it.each([
    ["an empty value", ""],
    ["a value too short to be a password", "a".repeat(SHORTEST_SECRET - 1)],
  ])("refuses %s, so that nothing is searched for nothing", (_what, value) => {
    expect(() => formsOf(value)).toThrow(UnusableSecretError);
    expect(() => searchContent("file", Buffer.from("text"), value)).toThrow(
      UnusableSecretError,
    );
  });
});

describe("taking the access password out of a text", () => {
  // The message Playwright writes when a direct request fails on the way:
  // its "Call log" lists every header that was sent.
  const callLog = (value: string): string =>
    [
      "apiRequestContext.get: connect ECONNREFUSED 127.0.0.1:9",
      "Call log:",
      "  - → GET http://127.0.0.1:9/v1/folders/root",
      "    - user-agent: Playwright/1.65.1",
      `    - cookie: vd_access=${value}`,
      "    - x-accept-gzip: 1",
    ].join("\n");

  it("replaces the value in a message and in a stack, wherever and however often it stands", () => {
    const message = callLog(SECRET);
    const stack = `Error: ${message}\n    at askServer (environment.ts:1:1)\n    at ${SECRET} (x.ts:2:2)`;

    const cleanMessage = withoutSecret(message, SECRET);
    const cleanStack = withoutSecret(stack, SECRET);

    expect(cleanMessage).toBe(callLog(IN_PLACE_OF_THE_SECRET));
    expect(cleanStack).not.toContain(SECRET);
    expect(cleanStack.split(IN_PLACE_OF_THE_SECRET)).toHaveLength(3);
    // Everything else is kept: what failed, and where.
    expect(cleanStack).toContain("connect ECONNREFUSED 127.0.0.1:9");
    expect(cleanStack).toContain("at askServer (environment.ts:1:1)");
  });

  it("replaces the value in every form the search looks for, so that a cleaned text is one the search finds nothing in", () => {
    const withMarks = 'p@ss "word"/with+marks&more=1';
    for (const secret of [SECRET, withMarks]) {
      const text = [
        `plain ${secret}`,
        `in an address ?access-password=${encodeURIComponent(secret)}`,
        `in JSON ${JSON.stringify({ cookie: `vd_access=${secret}` })}`,
        `in base64 ${Buffer.from(`Cookie: vd_access=${secret}; more`).toString("base64")}`,
        `in base64 ${Buffer.from(`a${secret}`).toString("base64")}`,
        `in base64 ${Buffer.from(secret).toString("base64")}`,
      ].join("\n");
      expect(searchContent("text", Buffer.from(text), secret)).toHaveLength(1);

      const cleaned = withoutSecret(text, secret);

      expect(searchContent("text", Buffer.from(cleaned), secret)).toEqual([]);
      expect(cleaned).toContain(`plain ${IN_PLACE_OF_THE_SECRET}`);
    }
  });

  it("leaves a text without the value as it is, and looks for nothing when there is no value to hide", () => {
    const text = callLog(OTHER);

    expect(withoutSecret(text, SECRET)).toBe(text);
    expect(withoutSecret(text, "")).toBe(text);
    expect(withoutSecret("a short one: abc", "abc")).toBe("a short one: abc");
  });
});

describe("reading an archive", () => {
  it("reads packed and unpacked entries by the archive's own directory", () => {
    const archive = zip([
      { name: "a.json", content: '{"a":1}' },
      { name: "folder/b.txt", content: "plain", stored: true },
    ]);

    expect(
      zipEntries(archive)?.map((entry) => [
        entry.name,
        entry.content.toString(),
      ]),
    ).toEqual([
      ["a.json", '{"a":1}'],
      ["folder/b.txt", "plain"],
    ]);
  });

  it("hands back an entry it cannot read as unreadable, and bytes that are no archive as nothing", () => {
    const entries = [{ name: "a.json", content: SECRET }];

    expect(zipEntries(zip(entries, { encrypted: true }))?.[0]?.content).toBe(
      "unreadable",
    );
    expect(zipEntries(zip(entries, { method: 99 }))?.[0]?.content).toBe(
      "unreadable",
    );
    expect(zipEntries(Buffer.from("not an archive at all, only text"))).toBe(
      undefined,
    );
  });
});

describe("searching what the end-to-end tests wrote", () => {
  /** A directory the command is "run in", and the report folder inside it. */
  let work: string;
  let folder: string;
  const write = (path: string, content: Buffer | string): void => {
    const full = join(folder, path);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, content);
  };
  const found = () =>
    searchFolders([folder], SECRET).findings.map((finding) => [
      finding.where.slice(folder.length + 1),
      finding.why,
    ]);

  beforeEach(() => {
    work = mkdtempSync(join(tmpdir(), "vd-report-"));
    folder = join(work, "playwright-report");
    mkdirSync(folder);
  });
  afterEach(() => {
    rmSync(work, { recursive: true, force: true });
  });

  it("finds nothing in a folder that does not hold the value, and says how many files it searched", () => {
    write("index.html", "<html>the report</html>");
    write("data/a.md", `- textbox "Access password": ${OTHER}`);
    write("data/b.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]));
    write("data/c.zip", zip([{ name: "trace.network", content: OTHER }]));

    expect(searchFolders([folder], SECRET)).toEqual({
      findings: [],
      filesSearched: 4,
    });
  });

  it("finds the value in a page snapshot, in a file of any name, at any depth", () => {
    write("index.html", "<html>the report</html>");
    write("data/a.md", `- textbox "Access password": ${SECRET}`);
    write("one/two/three/noted", `Cookie: vd_access=${SECRET}`);

    expect(found()).toEqual([
      ["data/a.md", "holds the access password"],
      ["one/two/three/noted", "holds the access password"],
    ]);
  });

  it("finds the value inside an archive, packed or not, whatever the archive is called", () => {
    write(
      "data/trace.zip",
      zip([
        { name: "trace.trace", content: "nothing here" },
        { name: "trace.network", content: `cookie: vd_access=${SECRET}` },
      ]),
    );
    write(
      "data/renamed.bin",
      zip([{ name: "kept.txt", content: SECRET, stored: false }]),
    );
    write("data/log.gz", gzipSync(`typed ${SECRET}`));

    expect(found()).toEqual([
      ["data/log.gz > (unpacked)", "holds the access password"],
      ["data/renamed.bin > kept.txt", "holds the access password"],
      ["data/trace.zip > trace.network", "holds the access password"],
    ]);
  });

  it("finds the value inside the archive a report's page carries within its own text, and inside an archive within that", () => {
    const inner = zip([{ name: "trace.network", content: SECRET }]);
    write(
      "index.html",
      pageWith(
        zip([
          { name: "report.json", content: '{"tests":[]}' },
          { name: "attachment.zip", content: inner, stored: true },
        ]),
      ),
    );

    expect(found()).toEqual([
      [
        "index.html > (archive 1 inside the text) > attachment.zip > trace.network",
        "holds the access password",
      ],
    ]);
  });

  it("lists an archive it cannot read, since it may hold anything", () => {
    write(
      "data/locked.zip",
      zip([{ name: "kept.txt", content: "x" }], { encrypted: true }),
    );

    expect(found()).toEqual([
      ["data/locked.zip > kept.txt", "could not be read"],
    ]);
  });

  it("passes over a folder that does not exist, and refuses an empty value before reading anything", () => {
    expect(searchFolders([join(folder, "never-written")], SECRET)).toEqual({
      findings: [],
      filesSearched: 0,
    });
    expect(() => searchFolders([folder], "")).toThrow(UnusableSecretError);
  });

  it("finds the value in the name of a file, of a folder and of an archive's entry, though no file holds it", () => {
    write(`a-${SECRET}.txt`, "nothing here");
    write(`kept-${SECRET}/inside.txt`, "nothing here");
    write(`empty-${encodeURIComponent(SECRET)}/.keep`, "");
    write("data/a.zip", zip([{ name: `${SECRET}.json`, content: "{}" }]));

    const places = found();

    expect(places).toContainEqual([
      `a-${SECRET}.txt`,
      "holds the access password",
    ]);
    // The folder itself, and so every file under it.
    expect(places).toContainEqual([
      `kept-${SECRET}`,
      "holds the access password",
    ]);
    expect(places).toContainEqual([
      `kept-${SECRET}/inside.txt`,
      "holds the access password",
    ]);
    expect(places).toContainEqual([
      `data/a.zip > ${SECRET}.json`,
      "holds the access password",
    ]);
    expect(places.every(([, why]) => why === "holds the access password")).toBe(
      true,
    );
  });

  it("finds the value in the name of the folder it was given", () => {
    const named = join(work, `report-${SECRET}`);
    mkdirSync(named);
    writeFileSync(join(named, "index.html"), "nothing here");

    expect(searchFolders([named], SECRET).findings).toContainEqual({
      where: named,
      why: "holds the access password",
    });
  });

  it("does not unpack an archive past the limit: one that would swell beyond it counts as unreadable", () => {
    const swollen = "a".repeat(200_000);
    write("data/big.zip", zip([{ name: "big.txt", content: swollen }]));
    write("data/big.gz", gzipSync(swollen));
    write("data/small.zip", zip([{ name: "small.txt", content: "small" }]));
    const limits = { largestUnpackedBytes: 100_000 };

    expect(
      searchFolders([folder], SECRET, limits).findings.map((finding) => [
        finding.where.slice(folder.length + 1),
        finding.why,
      ]),
    ).toEqual([
      ["data/big.gz", "could not be read"],
      ["data/big.zip > big.txt", "could not be read"],
    ]);
    // Under the limit, the same files are read to the end and hold nothing.
    expect(searchFolders([folder], SECRET).findings).toEqual([]);
    expect(searchContent("x", gzipSync(swollen), SECRET, limits)).toEqual([
      { where: "x", why: "could not be read" },
    ]);
  });

  describe("what --delete may delete", () => {
    it("allows only a path inside the directory the command is run in", () => {
      expect(mayDelete("playwright-report", work)).toBe(true);
      expect(mayDelete("./test-results", work)).toBe(true);
      expect(mayDelete("a/b/../c", work)).toBe(true);
      expect(mayDelete(folder, work)).toBe(true);
    });

    it.each([
      ["the directory itself, as a dot", "."],
      ["the directory itself, written in a longer way", "./a/.."],
      ["its parent", ".."],
      ["a path that climbs out of it", "a/../../elsewhere"],
      ["an absolute path outside it", tmpdir()],
      ["the root", "/"],
    ])("refuses %s", (_what, path) => {
      expect(mayDelete(path, work)).toBe(false);
    });

    it("refuses the directory itself given by its full path", () => {
      expect(mayDelete(work, work)).toBe(false);
      expect(mayDelete(`${work}/`, work)).toBe(false);
    });
  });

  describe("the command", () => {
    const run = (
      args: string[],
      secret: string | undefined,
      limits: { largestUnpackedBytes?: number } = {},
    ) => {
      const out: string[] = [];
      const err: string[] = [];
      const code = runReportCheck(
        args,
        secret,
        {
          out: (line) => out.push(line),
          err: (line) => err.push(line),
        },
        work,
        limits,
      );
      return { code, out, err, printed: [...out, ...err].join("\n") };
    };

    it.each([
      ["the working directory, as a dot", "."],
      ["its parent", ".."],
      ["a path outside it", tmpdir()],
    ])(
      "with --delete answers 2 for %s, and neither searches nor deletes anything, even when another folder named holds the value",
      (_what, path) => {
        write("data/a.md", SECRET);

        const result = run(["--delete", folder, path], SECRET);

        expect(result.code).toBe(2);
        expect(result.out).toEqual([]);
        expect(result.err).toHaveLength(1);
        expect(result.err[0]).toContain(
          "Nothing was searched and nothing was deleted.",
        );
        expect(existsSync(join(folder, "data", "a.md"))).toBe(true);
        expect(existsSync(work)).toBe(true);
      },
    );

    it("without --delete searches a folder wherever it is, and deletes nothing", () => {
      const elsewhere = mkdtempSync(join(tmpdir(), "vd-elsewhere-"));
      try {
        writeFileSync(join(elsewhere, "a.md"), SECRET);

        const result = run([elsewhere], SECRET);

        expect(result.code).toBe(1);
        expect(existsSync(join(elsewhere, "a.md"))).toBe(true);
      } finally {
        rmSync(elsewhere, { recursive: true, force: true });
      }
    });

    it("with --delete answers 1, deletes, and says the report could not be searched, when an archive would unpack past the limit", () => {
      write("data/big.gz", gzipSync("a".repeat(200_000)));

      const result = run(["--delete", folder], SECRET, {
        largestUnpackedBytes: 100_000,
      });

      expect(result.code).toBe(1);
      expect(result.err.at(-1)).toBe(NOT_SEARCHED);
      expect(existsSync(folder)).toBe(false);
    });

    it("never prints the value when it is in the name of a folder or of an archive's entry", () => {
      write(`kept-${SECRET}/inside.txt`, "nothing here");
      write("data/a.zip", zip([{ name: `${SECRET}.json`, content: "{}" }]));

      const result = run(["--delete", folder], SECRET);

      expect(result.code).toBe(1);
      expect(result.printed).not.toContain(SECRET);
      expect(result.err.at(-1)).toBe(NOT_UPLOADED);
      expect(existsSync(folder)).toBe(false);
    });

    it("answers 0 and keeps the folder when the value is nowhere in it", () => {
      write("index.html", "<html>the report</html>");

      const result = run(["--delete", folder], SECRET);

      expect(result.code).toBe(0);
      expect(result.out).toEqual([
        "The access password is in none of the 1 files searched.",
      ]);
      expect(existsSync(folder)).toBe(true);
    });

    it("answers 1, names the file and never the value, and with --delete deletes every folder named and says the report was not uploaded", () => {
      const second = join(work, "test-results");
      mkdirSync(second);
      write("data/a.md", `- textbox "Access password": ${SECRET}`);
      writeFileSync(join(second, "clean.txt"), "nothing here");

      const result = run(["--delete", folder, second], SECRET);

      expect(result.code).toBe(1);
      expect(result.err[0]).toContain("holds the access password: ");
      expect(result.err[0]).toContain(join("data", "a.md"));
      expect(result.err.at(-1)).toBe(NOT_UPLOADED);
      expect(result.printed).not.toContain(SECRET);
      expect(existsSync(folder)).toBe(false);
      expect(existsSync(second)).toBe(false);
    });

    it("answers 1 and deletes nothing without --delete", () => {
      write("data/a.md", SECRET);

      const result = run([folder], SECRET);

      expect(result.code).toBe(1);
      expect(result.printed).not.toContain(SECRET);
      expect(result.err.at(-1)).toContain("Delete these folders");
      expect(existsSync(folder)).toBe(true);
    });

    it("does not print a file's name that itself holds the value", () => {
      write(`${SECRET}.txt`, SECRET);

      const result = run([folder], SECRET);

      expect(result.code).toBe(1);
      expect(result.printed).not.toContain(SECRET);
      expect(result.err[0]).toContain("(a file whose name holds the value)");
    });

    it("answers 1 and says the report could not be searched when a file in it cannot be read", () => {
      write(
        "data/locked.zip",
        zip([{ name: "kept.txt", content: "x" }], { encrypted: true }),
      );

      const result = run(["--delete", folder], SECRET);

      expect(result.code).toBe(1);
      expect(result.err.at(-1)).toBe(NOT_SEARCHED);
      expect(existsSync(folder)).toBe(false);
    });

    it.each([
      ["no value", undefined],
      ["an empty value", ""],
      ["a value too short to be a password", "short"],
    ])(
      "answers 2 for %s, never 0, and with --delete does not keep what it could not check",
      (_what, secret) => {
        write("index.html", "<html>the report</html>");

        const kept = run([folder], secret);
        expect(kept.code).toBe(2);
        expect(kept.out).toEqual([]);
        expect(existsSync(folder)).toBe(true);

        const removed = run(["--delete", folder], secret);
        expect(removed.code).toBe(2);
        expect(existsSync(folder)).toBe(false);
      },
    );

    it("answers 2 when no folder is named, or an instruction it does not know is given", () => {
      expect(run([], SECRET).code).toBe(2);
      expect(run(["--delete"], SECRET).code).toBe(2);
      expect(run(["--remove", folder], SECRET).code).toBe(2);
      expect(existsSync(folder)).toBe(true);
    });
  });
});

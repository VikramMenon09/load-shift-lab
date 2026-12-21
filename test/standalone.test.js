const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, readFileSync, writeFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { standalone } = require("../scripts/standalone.js");
const files = require("../src/files.js");
const fixture = require("../examples/shift.json");

test("single-file edition uses the same example and dependency-free browser code", () => {
  const page = standalone();
  assert.equal(page, standalone());
  assert.ok(page.includes(readFileSync(path.join(__dirname, "..", "LICENSE"), "utf8")));
  assert.doesNotMatch(page, /<script [^>]*src=|rel="stylesheet"|https?:\/\//);
  const embedded = page.match(/<script type="application\/json" id="sample">([^<]+)<\/script>/)[1];
  assert.deepEqual(files.parse(embedded).input, fixture);
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.equal(scripts.length, 3);
  const context = vm.createContext({ TextDecoder, TextEncoder });
  for (const source of scripts.slice(0, 2)) vm.runInContext(source, context);
  const api = context.LoadShiftFiles;
  const input = api.parse(embedded).input;
  assert.equal(api.analysis(input), files.analysis(fixture));
  assert.equal(api.asCSV(input), files.asCSV(fixture));
  assert.doesNotThrow(() => new vm.Script(scripts[2]));
});

test("packaging from another directory leaves an existing document untouched", t => {
  const cwd = mkdtempSync(path.join(tmpdir(), "load-shift-build-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const file = path.join(cwd, "load-shift-lab.html");
  const run = () => spawnSync(process.execPath, [path.join(__dirname, "..", "scripts", "standalone.js")],
    { cwd, encoding: "utf8", timeout: 10000 });
  assert.equal(run().status, 0);
  assert.equal(readFileSync(file, "utf8"), standalone());
  writeFileSync(file, "existing work");
  const retry = run();
  assert.equal(retry.status, 1);
  assert.match(retry.stderr, /EEXIST/);
  assert.equal(readFileSync(file, "utf8"), "existing work");
});

test("the CLI rejects a named pipe without waiting for a writer", { skip: process.platform === "win32" }, t => {
  const cwd = mkdtempSync(path.join(tmpdir(), "load-shift-pipe-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  assert.equal(spawnSync("mkfifo", ["input"], { cwd }).status, 0);
  const proc = spawnSync(process.execPath, [path.join(__dirname, "..", "cli.js"), "input"],
    { cwd, encoding: "utf8", timeout: 5000 });
  assert.ifError(proc.error);
  assert.equal(proc.status, 1);
  assert.equal(proc.stdout, "");
  assert.match(proc.stderr, /regular scenario file/);
});

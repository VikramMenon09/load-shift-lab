const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const files = require("../src/files.js");
const example = require("../examples/shift.json");

// A synthetic user input, including a source note with JSON-like punctuation.
const scenario = {
  data_kind: "user-supplied",
  source: '=Énergie, "job_kw": a label \\ path',
  recorded_at_utc: "2024-06-03T12:45Z",
  job_kw: "2.500",
  duration_hours: "1",
  outside_peak_kw: "3",
  demand_usd_per_kw: "7.5",
  reference_utc: "2024-06-01T23:00Z",
  hours: [{ utc: "2024-06-01T23:00Z", base_kw: "0.5", usd_per_kwh: "-0.025", g_co2e_per_kwh: "27.123" }],
};
const raw = JSON.stringify(scenario);
const duplicate = raw.replace('"job_kw":', '"\\u006aob_kw":"4","job_kw":');

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), "load-shift-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function run(cwd, ...args) {
  const cli = join(__dirname, "..", "cli.js");
  const proc = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8", timeout: 10000 });
  assert.ifError(proc.error);
  return proc;
}

function failure(proc, pattern) {
  assert.equal(proc.status, 1);
  assert.equal(proc.stdout, "");
  assert.match(proc.stderr, pattern);
}

test("parser distinguishes literal text from repeated names at both object levels", () => {
  assert.deepEqual(files.parse(raw).input, scenario);
  // Each repeated key would otherwise have a valid, last-value-wins interpretation.
  for (const text of [
    duplicate,
    raw.replace('"job_kw":', '"job_kw":"4","job_kw":'),
    raw.replace('"base_kw":', '"base_\\u006bw" : "1","base_kw":'),
    raw.replace('"hours":', '"hours": [], "hours":'),
    raw.replace('"job_kw":"2.500"', '"job_kw":"5","job_kw":"0"'),
    raw.replace('"hours":', '"hours":[{"x":[{"a":1}]}],"hours":'),
    raw.replace('"source":', '"source":null,"source":'),
  ]) {
    assert.throws(() => files.parse(text), /duplicate/i);
  }
  assert.throws(() => files.parse(raw.slice(0, -1)), /JSON/i);
  assert.throws(() => files.parse(files.decode(Buffer.from("\uFEFF" + raw))), /JSON/i);
});

test("a malformed deeply nested file fails without recursive key traversal", () => {
  const deep = "[".repeat(10000) + "null" + "]".repeat(10000);
  assert.throws(() => files.parse(deep), { name: "TypeError", message: /^scenario:/ });
});

test("byte limits count UTF-8 bytes, allow the exact boundary and reject damaged input", () => {
  assert.equal(files.MAX_BYTES, 128 * 1024);
  const full = raw + " ".repeat(files.MAX_BYTES - Buffer.byteLength(raw));
  assert.deepEqual(files.parse(files.decode(Buffer.from(full))).input, scenario);
  const oversized = full + " ";
  assert.equal(oversized.length, files.MAX_BYTES);
  assert.throws(() => files.parse(oversized), /128 KiB/);
  assert.throws(() => files.decode(Buffer.from(oversized)), /128 KiB/);
  const damaged = Buffer.from(raw);
  damaged[damaged.indexOf("=")] = 0xff;
  assert.throws(() => files.decode(damaged), /UTF-8/);
});

test("report JSON retains the source, units and exact negative price calculation", () => {
  const report = JSON.parse(files.analysis(scenario));
  assert.equal(report.model, "load-shift-lab");
  assert.equal(report.version, require("../package.json").version);
  assert.deepEqual(report.input, scenario);
  assert.deepEqual(JSON.parse(files.asJSON(report.input)), scenario);
  assert.deepEqual(report.units, {
    time: "UTC, one-hour intervals, exclusive end",
    power: "kW", energy: "kWh", money: "USD", emissions: "kg CO2e",
    delta: "candidate minus reference",
  });
  assert.equal(report.job_kwh, "2.5");
  assert.equal(report.rows[0].cost_usd, "-0.0625");
  assert.equal(report.rows[0].emissions_kg, "0.0678075");
  assert.equal(report.rows[0].end_utc, "2024-06-02T00:00Z");
});

test("the CLI can find its example outside the project and emits JSON by default", (t) => {
  const dir = workspace(t);
  const result = run(dir);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.input, example);
  assert.equal(report.rows.length, 7);
  assert.equal(report.rows[2].cost_usd, "3.8");
  assert.equal(report.rows[6].demand_usd, "52");
  assert.equal(result.stdout, files.analysis(example));
});

test("CSV labels units, protects free text, keeps numeric credits and leaves the source unchanged", (t) => {
  const dir = workspace(t);
  const filename = "shift example.json";
  writeFileSync(join(dir, filename), raw);
  const result = run(dir, "--csv", filename);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout, files.asCSV(scenario));
  assert.equal(readFileSync(join(dir, filename), "utf8"), raw);
  const lines = result.stdout.split("\r\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[2], "");
  const header = lines[0].split(",");
  // Only the note contains delimiters. Check its exact quoted form separately.
  const note = '"Source — =Énergie, ""job_kw"": a label \\ path"';
  assert.ok(lines[1].includes(note));
  const cells = lines[1].replace(note, "NOTE").split(",");
  assert.equal(cells.length, header.length);
  const row = Object.fromEntries(header.map((key, i) => [key, cells[i]]));
  assert.equal(row.source_note, "NOTE");
  assert.equal(row.data_kind, "user-supplied");
  assert.equal(row.recorded_at_utc, scenario.recorded_at_utc);
  assert.equal(row.job_kw, "2.500");
  assert.equal(row.job_kwh, "2.5");
  assert.equal(row.emissions_kg_co2e, "0.0678075");
  assert.equal(row.cost_usd, "-0.0625");
  assert.equal(row.delta_usd, "0");
  assert.equal(row.delta_kg_co2e, "0");
});

test("CLI input errors leave stdout empty for both output formats", (t) => {
  const dir = workspace(t);
  failure(run(dir, "missing.json"), /ENOENT|not found/i);
  failure(run(dir, "--wrong"), /Usage/);
  const damaged = Buffer.from(raw);
  damaged[damaged.indexOf("=")] = 0xff;
  for (const [content, pattern, format] of [
    [duplicate, /duplicate/i, []],
    [damaged, /UTF-8/, ["--csv"]],
    [raw + " ".repeat(files.MAX_BYTES), /128 KiB/, []],
    [JSON.stringify({ ...scenario, duration_hours: "2" }), /duration_hours/, ["--csv"]],
    [raw.slice(1), /JSON/, []],
  ]) {
    writeFileSync(join(dir, "bad.json"), content);
    failure(run(dir, ...format, "bad.json"), pattern);
  }
});

test("browser CSV signals UTF-8 and preserves every CLI field after decoding", () => {
  const bytes = Buffer.from(files.spreadsheetCSV(scenario), "utf8");
  assert.deepEqual([...bytes.subarray(0, 3)], [239, 187, 191]);
  assert.equal(new TextDecoder("utf-8", { fatal: true }).decode(bytes), files.asCSV(scenario));
  assert.throws(() => files.parse(files.analysis(scenario)), /Save inputs/);
});

test("command accepts a literal leading dash after the option separator", t => {
  const dir = workspace(t);
  writeFileSync(join(dir, "--csv"), raw);
  assert.match(run(dir, "-h").stdout, /Usage/);
  assert.equal(run(dir, "--", "--csv").stdout, files.analysis(scenario));
  assert.equal(run(dir, "--csv", "--", "--csv").stdout, files.asCSV(scenario));
  failure(run(dir, "--"), /Usage/);
});

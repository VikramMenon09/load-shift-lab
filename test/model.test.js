const test = require("node:test");
const assert = require("node:assert/strict");
const { compare } = require("../src/model.js");
const example = require("../examples/shift.json");

// Invented overnight case. The last base load sets the starting demand bill,
// even when the job finishes before the last hour.
function overnight() {
  return {
    data_kind: "hypothetical",
    source: "Overnight test fixture",
    recorded_at_utc: "2024-03-01T09:35Z",
    job_kw: "10.000",
    duration_hours: "2",
    outside_peak_kw: "22",
    demand_usd_per_kw: "1.5",
    reference_utc: "2024-02-28T23:00Z",
    hours: [
      { utc: "2024-02-28T22:00Z", base_kw: "8", usd_per_kwh: "0.120", g_co2e_per_kwh: "500" },
      { utc: "2024-02-28T23:00Z", base_kw: "12", usd_per_kwh: "-0.02", g_co2e_per_kwh: "300" },
      { utc: "2024-02-29T00:00Z", base_kw: "16", usd_per_kwh: "0.22", g_co2e_per_kwh: "200" },
      { utc: "2024-02-29T01:00Z", base_kw: "24", usd_per_kwh: "0.08", g_co2e_per_kwh: "100" },
    ],
  };
}

test("the sample's lowest energy bill produces a higher peak charge", () => {
  const report = compare(example);
  assert.equal(report.job_kwh, "40");
  assert.equal(report.baseline_peak_kw, "100");
  assert.equal(report.rows.length, 7);
  const cheap = report.rows.filter((r) => r.lowest_cost);
  assert.deepEqual(cheap.map((r) => [r.start_utc, r.cost_usd, r.emissions_kg]),
    [["2026-12-01T10:00Z", "3.8", "20.4"]]);
  const late = report.rows.at(-1);
  assert.equal(late.start_utc, "2026-12-01T14:00Z");
  assert.equal(late.energy_usd, "3");
  assert.equal(late.peak_kw, "113");
  assert.equal(late.demand_usd, "52");
  assert.equal(late.cost_usd, "55");
  assert.equal(late.emissions_kg, "4.8");
  assert.equal(late.lowest_emissions, true);
  const freePeak = compare({ ...example, demand_usd_per_kw: "0" });
  assert.deepEqual(freePeak.rows.filter((r) => r.efficient).map((r) => r.start_utc), [late.start_utc]);
  assert.equal(freePeak.rows.at(-1).lowest_cost, true);
  assert.equal(freePeak.rows.at(-1).lowest_emissions, true);
});

test("all consecutive starts span leap midnight with one incremental peak charge per job", () => {
  const { baseline_peak_kw, job_kwh, rows } = compare(overnight());
  assert.equal(baseline_peak_kw, "24");
  assert.equal(job_kwh, "20");
  assert.deepEqual(rows.map((r) => [r.start_utc, r.end_utc]), [
    ["2024-02-28T22:00Z", "2024-02-29T00:00Z"],
    ["2024-02-28T23:00Z", "2024-02-29T01:00Z"],
    ["2024-02-29T00:00Z", "2024-02-29T02:00Z"],
  ]);
  // The second start adds 2 kW at $1.50/kW. The last adds 10 kW,
  // despite both of its hours exceeding the original peak.
  assert.deepEqual(rows.map((r) => [r.peak_kw, r.energy_usd, r.demand_usd, r.cost_usd,
    r.emissions_kg, r.delta_usd, r.delta_kg, r.efficient]), [
    ["24", "1", "0", "1", "8", "-4", "3", true],
    ["26", "2", "3", "5", "5", "0", "0", true],
    ["34", "3", "15", "18", "3", "13", "-2", true],
  ]);
});

test("a peak established elsewhere can absorb every job and a different reference only rebases changes", () => {
  const scenario = { ...overnight(), outside_peak_kw: "34" };
  const first = compare(scenario);
  assert.equal(first.baseline_peak_kw, "34");
  assert.deepEqual(first.rows.map((r) => [r.demand_usd, r.cost_usd]), [["0", "1"], ["0", "2"], ["0", "3"]]);
  const last = compare({ ...scenario, reference_utc: scenario.hours[2].utc });
  const outcomes = ({ delta_usd, delta_kg, ...row }) => row;
  assert.deepEqual(first.rows.map(outcomes), last.rows.map(outcomes));
  assert.deepEqual(last.rows.map((r) => [r.delta_usd, r.delta_kg]), [["-2", "5"], ["-1", "2"], ["0", "0"]]);
});

test("identical ties stay efficient while a worse value on either axis breaks a tie", () => {
  const input = { ...overnight(), duration_hours: "1", outside_peak_kw: "100" };
  input.hours.push({ utc: "2024-02-29T02:00Z", base_kw: "0" });
  const prices = ["-0.2", "-0.200", "-0.2", "-0.1", "0"];
  const factors = ["200", "200", "300", "100", "100"];
  input.hours.forEach((h, i) => Object.assign(h, { usd_per_kwh: prices[i], g_co2e_per_kwh: factors[i] }));
  const { rows } = compare(input);
  assert.deepEqual(rows.map((r) => r.cost_usd), ["-2", "-2", "-2", "-1", "0"]);
  assert.deepEqual(rows.map((r) => r.lowest_cost), [true, true, true, false, false]);
  assert.deepEqual(rows.map((r) => r.lowest_emissions), [false, false, false, true, true]);
  assert.deepEqual(rows.map((r) => r.efficient), [true, true, false, true, false]);
});

test("a one-watt job preserves a microdollar credit and a nanokilogram of emissions", () => {
  const input = { ...overnight(), job_kw: "0.001", duration_hours: "1", outside_peak_kw: "0", demand_usd_per_kw: "0.001" };
  input.hours = [
    { utc: "2024-02-28T22:00Z", base_kw: "0", usd_per_kwh: "-0.001", g_co2e_per_kwh: "0.001" },
    { utc: "2024-02-28T23:00Z", base_kw: "0", usd_per_kwh: "-0.002", g_co2e_per_kwh: "0.002" },
  ];
  const { rows } = compare(input);
  assert.deepEqual(rows.map((r) => [r.cost_usd, r.emissions_kg, r.delta_usd, r.delta_kg]), [
    ["0", "0.000000001", "0.000001", "-0.000000001"],
    ["-0.000001", "0.000000002", "0", "0"],
  ]);
});

test("a full week at configured upper bounds has one feasible start", () => {
  const hours = Array.from({ length: 168 }, (_, i) => ({
    utc: new Date(Date.UTC(2025, 11, 31, i)).toISOString().slice(0, 16) + "Z",
    base_kw: "1000000", usd_per_kwh: "100", g_co2e_per_kwh: "10000",
  }));
  const input = { ...overnight(), hours, job_kw: "1000000", duration_hours: "168",
    outside_peak_kw: "1000000", demand_usd_per_kw: "1000", reference_utc: hours[0].utc };
  const report = compare(input);
  assert.equal(report.job_kwh, "168000000");
  assert.deepEqual(report.rows, [{
    start_utc: "2025-12-31T00:00Z", end_utc: "2026-01-07T00:00Z", peak_kw: "2000000",
    energy_usd: "16800000000", demand_usd: "1000000000", cost_usd: "17800000000",
    emissions_kg: "1680000000", delta_usd: "0", delta_kg: "0",
    lowest_cost: true, lowest_emissions: true, efficient: true,
  }]);

  // Losing one watt for 168 hours, then lowering the last hour's price
  // and factor by 0.001, leaves fractions beyond Number's precision.
  hours.at(-1).usd_per_kwh = "99.999";
  hours.at(-1).g_co2e_per_kwh = "9999.999";
  const [trial] = compare({ ...input, job_kw: "999999.999" }).rows;
  assert.equal(trial.cost_usd, "17799998982.200001");
  assert.equal(trial.emissions_kg, "1679999997.320000001");
});

test("a single zero-factor hour at the lower price bound can have negative cost", () => {
  const hours = [{ utc: "2000-02-29T23:00Z", base_kw: "0", usd_per_kwh: "-100", g_co2e_per_kwh: "0" }];
  const { rows } = compare({ ...overnight(), hours, duration_hours: "1", reference_utc: hours[0].utc });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].end_utc, "2000-03-01T00:00Z");
  assert.equal(rows[0].cost_usd, "-1000");
  assert.equal(rows[0].emissions_kg, "0");
});

test("a report is JSON-safe and snapshots the original precision and provenance", () => {
  const input = { ...overnight(), data_kind: "user-supplied" };
  const before = structuredClone(input);
  const result = compare(input);
  assert.deepEqual(input, before);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  input.hours[0].base_kw = "999";
  input.source = "Replaced";
  assert.deepEqual(result.input, before);
});

function rejectsField(input, field) {
  assert.throws(
    () => compare(input),
    (error) => error instanceof TypeError && error.message.startsWith(`${field}: `),
    `expected a TypeError naming ${field}`,
  );
}

test("missing, extra and ambiguous data fail closed", () => {
  for (const bad of [undefined, null, [], "data", { ...overnight(), extra: 1 }]) {
    rejectsField(bad, "scenario");
  }
  for (const key of Object.keys(overnight())) {
    const input = overnight();
    delete input[key];
    rejectsField(input, key);
  }
  for (const key of Object.keys(overnight().hours[0])) {
    const input = overnight();
    delete input.hours[0][key];
    rejectsField(input, `hours[0].${key}`);
  }
  const input = overnight();
  input.hours[0].unexpected = "1";
  rejectsField(input, "hours[0]");
});

test("invalid numeric spellings, impossible dates, missing sources and infeasible starts fail", () => {
  const invalid = {
    data_kind: ["observed", "user"],
    source: ["", " ", " new", "old ", "a\nb", "x".repeat(241)],
    recorded_at_utc: ["2025-02-29T10:00Z", "1999-01-01T10:00Z", "2100-01-01T10:00Z", "2025-01-01T24:00Z"],
    job_kw: [null, false, 1, "", "0", "-0.1", "01", " 1", "1 ", "+1", "1.", ".5", "1e2", "0.0001", "1000000.001"],
    duration_hours: ["0", "01", "1.0", "5", 1],
    outside_peak_kw: ["-1", "1000000.001"],
    demand_usd_per_kw: ["-1", "1000.001"],
    reference_utc: ["2024-02-28T20:00Z", "2024-02-29T01:00Z"],
    hours: [[], null, Array(169).fill(overnight().hours[0])],
  };
  for (const [key, values] of Object.entries(invalid)) {
    for (const value of values) rejectsField({ ...overnight(), [key]: value }, key);
  }
});

test("hourly gaps, duplicate times, shifted boundaries and out-of-range measurements fail", () => {
  const invalid = {
    utc: ["2024-02-29T00:00Z", "2024-02-29T02:00Z", "2024-02-29T01:30Z", "2024-02-29T01:00+00:00"],
    base_kw: ["-1", "1000000.001"],
    usd_per_kwh: ["-100.001", "100.001", "1.0001", "NaN"],
    g_co2e_per_kwh: ["-0.001", "10000.001", "Infinity"],
  };
  for (const [key, values] of Object.entries(invalid)) {
    for (const value of values) {
      const input = overnight();
      input.hours[3][key] = value;
      rejectsField(input, `hours[3].${key}`);
    }
  }
});

test("the price sign is reserved for a genuinely negative rate", () => {
  const input = overnight();
  for (const price of ["-0", "-0.0", "-0.00", "-0.000"]) {
    input.hours[1].usd_per_kwh = price;
    rejectsField(input, "hours[1].usd_per_kwh");
  }
  input.hours[1].usd_per_kwh = "-0.001";
  assert.equal(compare(input).rows[0].energy_usd, "1.19");
});

test("a missing hour record fails without invoking an accessor", () => {
  const input = overnight();
  input.hours[1] = null;
  rejectsField(input, "hours[1]");
  Object.defineProperty(input.hours, 1, { get() { throw new Error("unexpected read"); } });
  rejectsField(input, "hours[1]");
});

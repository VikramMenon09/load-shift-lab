// Text I/O shared between the file-only browser app and the Node command.
(function () {
  "use strict";

  const node = typeof module !== "undefined" && module.exports;
  const { compare } = node ? require("./model.js") : globalThis.LoadShiftModel;
  const MAX_BYTES = 128 * 1024;
  const VERSION = "0.1.0";

  function decode(bytes) {
    if (bytes.byteLength > MAX_BYTES) throw new Error("Choose a file of at most 128 KiB.");
    try {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      throw new Error("Use UTF-8 text.");
    }
  }

  function parse(text) {
    if (typeof text !== "string" || text.length > MAX_BYTES ||
        new TextEncoder().encode(text).length > MAX_BYTES) {
      throw new Error("Choose a JSON file of at most 128 KiB.");
    }
    let input;
    try {
      input = JSON.parse(text);
    } catch {
      throw new Error("Expected a JSON scenario in UTF-8 without a byte order mark.");
    }
    // JSON.parse keeps the last value of a repeated key. Match complete string
    // tokens, including escapes, so a colon inside a source note is harmless.
    let keyCount = 0;
    for (const token of text.matchAll(/"(?:\\.|[^"\\])*"\s*(:?)/g)) {
      if (token[1]) keyCount++;
    }
    // Check before model validation so a duplicate whose final value is
    // invalid is still reported as a duplicate. Avoid recursion on bad files.
    let distinctKeys = 0;
    const pending = [input];
    while (pending.length) {
      const item = pending.pop();
      if (item === null || typeof item !== "object") continue;
      if (!Array.isArray(item)) distinctKeys += Object.keys(item).length;
      for (const child of Object.values(item)) pending.push(child);
    }
    if (keyCount !== distinctKeys) throw new Error("Remove duplicate JSON keys.");
    if (input?.model === "load-shift-lab" && input.input) {
      throw new Error("This is an analysis. Import the file from Save inputs or extract its input object.");
    }
    return compare(input);
  }

  function asJSON(document) {
    return JSON.stringify(document, null, 2) + "\n";
  }

  function analysis(input) {
    return asJSON({
      model: "load-shift-lab",
      version: VERSION,
      scope: "One hypothetical fixed-power job in one billing period. Hourly average factors attribute electricity emissions. No avoided-emissions estimate.",
      units: {
        time: "UTC, one-hour intervals, exclusive end",
        power: "kW", energy: "kWh", money: "USD", emissions: "kg CO2e",
        delta: "candidate minus reference",
      },
      ...compare(input),
    });
  }

  function cell(value) {
    const text = String(value);
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  }

  function asCSV(input) {
    const { input: data, job_kwh, baseline_peak_kw, rows } = compare(input);
    // Keep the free-form source in a fixed text context in spreadsheet programs.
    const metadata = {
      model_version: VERSION, data_kind: data.data_kind, source_note: "Source — " + data.source,
      recorded_at_utc: data.recorded_at_utc, first_hour_utc: data.hours[0].utc,
      last_hour_utc: data.hours.at(-1).utc, reference_utc: data.reference_utc,
      job_kw: data.job_kw, duration_hours: data.duration_hours, job_kwh,
      outside_peak_kw: data.outside_peak_kw, baseline_peak_kw,
      demand_usd_per_kw: data.demand_usd_per_kw,
    };
    const columns = Object.keys(rows[0]);
    const header = columns.map(key => key.replace(/_kg$/, "_kg_co2e")).concat(Object.keys(metadata));
    const body = rows.map(row => columns.map(key => row[key]).concat(Object.values(metadata)));
    return [header, ...body].map(record => record.map(cell).join(",")).join("\r\n") + "\r\n";
  }

  // A UTF-8 signature helps spreadsheet programs recognize non-ASCII notes.
  // The CLI emits plain UTF-8 for streaming into CSV parsers.
  const spreadsheetCSV = input => "\uFEFF" + asCSV(input);
  const api = Object.freeze({ parse, analysis, asCSV, spreadsheetCSV, asJSON, decode, MAX_BYTES, VERSION });
  if (node) module.exports = api;
  else globalThis.LoadShiftFiles = api;
})();

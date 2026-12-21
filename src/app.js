(function () {
  "use strict";

  const $ = id => document.getElementById(id);
  const files = globalThis.LoadShiftFiles;
  const { compare } = globalThis.LoadShiftModel;
  const sample = files.parse($("sample").textContent).input;
  const body = $("starts").tBodies[0];
  const fields = ["job_kw", "duration_hours", "outside_peak_kw", "demand_usd_per_kw"];
  const descriptions = new Map(fields.map(key => [key, $(key).getAttribute("aria-describedby")]));
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  let original, report, reference, multipleDays, differences = false, generation = 0;
  let feedbackTimer, reading = false;

  const time = utc => utc.slice(11, 16);
  const stamp = utc => date.format(new Date(utc)) + " " + time(utc);
  const short = utc => (multipleDays ? day.format(new Date(utc)) + " " : "") + time(utc);
  const text = (id, value) => { $(id).textContent = value; };

  // Keep the exact decimal string, adding cents for money. Only bar widths
  // use approximate Numbers. They never determine labels, ties or exports.
  function display(value, money, signed = false) {
    const negative = value.startsWith("-");
    const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
    const sign = negative ? "−" : signed && value !== "0" ? "+" : "";
    const digits = money ? fraction.padEnd(2, "0") : fraction;
    return sign + (money ? "$" : "") + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
      (digits ? "." + digits : "");
  }

  function highlight(id, flag, key, money) {
    const best = report.rows.filter(row => row[flag]);
    const count = best.length;
    const value = document.createElement("strong");
    value.textContent = display(best[0][key], money) + (money ? "" : " kg");
    const label = document.createElement("span");
    label.textContent = count === 1 ? "at " + short(best[0].start_utc) + " UTC" :
      count < 4 ? "tied at " + best.map(row => short(row.start_utc)).join(", ") + " UTC" :
        count + " starts tied (in bold)";
    $(id).replaceChildren(value, label);
  }

  function scale(key) {
    const values = report.rows.map(row => Number(row[key]));
    const low = Math.min(0, ...values);
    const high = Math.max(0, ...values);
    const span = high - low || 1;
    return { zero: -100 * low / span, width: value => 100 * Math.abs(Number(value)) / span };
  }

  function measure(value, money, axis, minimum) {
    const width = axis.width(value);
    const left = axis.zero - (value.startsWith("-") ? width : 0);
    const zero = axis.zero > 0 ? '<b style="left:' + axis.zero + '%"></b>' : "";
    const marker = minimum ? '<span class="sr-only">Lowest ' + (money ? "cost" : "emissions") + '</span>' : "";
    return '<td class="' + (money ? "cost" : "emissions") + (minimum ? " minimum" : "") + '">' +
      '<div class="measure"><span aria-hidden="true" class="track"><i style="left:' + left +
      '%;width:' + width + '%"></i>' + zero + '</span><span class="amount">' + marker +
      display(value, money, differences) + '</span></div></td>';
  }

  // Only validated UTC dates, numeric strings and fixed labels enter this
  // markup. User-supplied notes and file status are always text nodes.
  function renderChart() {
    const { rows, job_kwh, baseline_peak_kw } = report;
    const costKey = differences ? "delta_usd" : "cost_usd";
    const carbonKey = differences ? "delta_kg" : "emissions_kg";
    const costs = scale(costKey);
    const carbon = scale(carbonKey);
    const ref = rows.find(row => row.start_utc === reference);

    // Give every bar in a column the same scale, even with long decimals.
    $("starts").classList.toggle("precise", rows.some(row =>
      display(row[costKey], true, differences).length > 7 ||
      display(row[carbonKey], false, differences).length > 7));
    if (rows.length > 8) $("chart").tabIndex = 0;
    else $("chart").removeAttribute("tabindex");
    text("job-summary", rows.length + (rows.length === 1 ? " start" : " starts") + "  ·  " +
      display(job_kwh, false) + " kWh per run");
    $("totals").setAttribute("aria-pressed", String(!differences));
    $("changes").setAttribute("aria-pressed", String(differences));
    $("cost-head").innerHTML = (differences ? "Δ Cost" : "Cost") + ' <span>USD</span>';
    $("emissions-head").innerHTML = (differences ? "Δ Emissions" : "Emissions") + ' <span>kg CO₂e</span>';
    body.innerHTML = rows.map(row => {
      const start = row.start_utc;
      const datePart = multipleDays ? "<small>" + day.format(new Date(start)) + "</small>" : "";
      return '<tr><th scope="row"><label><input name="reference" type="radio" value="' + start +
        '" aria-label="Use ' + short(start) + ' UTC as reference"' + (start === reference ? " checked" : "") +
        '><span>' + datePart + time(start) + '</span></label></th>' +
        measure(row[costKey], true, costs, row.lowest_cost) +
        measure(row[carbonKey], false, carbon, row.lowest_emissions) + '</tr>';
    }).join("");
    text("chart-help", differences
      ? "Each start minus " + short(reference) + " UTC. Negative values are lower. Each column has its own scale."
      : "Select a start as the reference for differences. Each column has its own scale. Bold values mark the minimum.");
    const end = ref.end_utc.slice(0, 10) === reference.slice(0, 10) ? time(ref.end_utc) : shortDate(ref.end_utc);
    $("selection").innerHTML = "<strong>" + short(reference) + "–" + end + " UTC</strong> · " +
      display(ref.energy_usd, true) + " energy + " + display(ref.demand_usd, true) +
      " demand = " + display(ref.cost_usd, true) + ". Peak demand " +
      (ref.peak_kw === baseline_peak_kw ? "stays at " + ref.peak_kw :
        "rises from " + baseline_peak_kw + " to " + ref.peak_kw) + " kW.";
  }

  function shortDate(utc) {
    return day.format(new Date(utc)) + " " + time(utc);
  }

  function tableRow(first, values) {
    return '<tr><th scope="row">' + first + "</th>" +
      values.map(value => "<td>" + value + "</td>").join("") + "</tr>";
  }

  function render() {
    highlight("best-cost", "lowest_cost", "cost_usd", true);
    highlight("best-emissions", "lowest_emissions", "emissions_kg", false);
    renderChart();
    $("full").innerHTML = report.rows.map(row => tableRow(stamp(row.start_utc), [
      stamp(row.end_utc), row.peak_kw, row.energy_usd, row.demand_usd, row.cost_usd,
      row.emissions_kg, row.delta_usd, row.delta_kg, row.efficient ? "Yes" : "No",
    ])).join("");
  }

  function notice(message = "", failed = false) {
    if ($("notice").textContent !== message) text("notice", message);
    $("notice").classList.toggle("failure", failed);
  }

  // Update calculations and disable stale exports immediately. Announce once
  // after typing settles instead of reading out every intermediate draft.
  function queueFeedback() {
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      const summary = report
        ? "Lowest cost " + $("best-cost").innerText + ". Lowest attributed emissions " +
          $("best-emissions").innerText + ". Reference " + $("selection").innerText
        : $("error").textContent;
      if ($("feedback").textContent !== summary) text("feedback", summary);
    }, 550);
  }

  function edit() {
    generation++;
    const messages = reading ? ["Import canceled."] : [];
    reading = false;
    const values = Object.fromEntries(fields.map(key => [key, $(key).value.trim()]));
    const hours = original.hours;
    const index = hours.findIndex(hour => hour.utc === reference);
    const length = Number(values.duration_hours);
    const newRef = index + length > hours.length ? hours[0].utc : reference;
    for (const key of fields) {
      $(key).removeAttribute("aria-invalid");
      if (descriptions.get(key)) $(key).setAttribute("aria-describedby", descriptions.get(key));
      else $(key).removeAttribute("aria-describedby");
    }
    text("error", "");
    try {
      report = compare({ ...original, ...values, reference_utc: newRef });
      if (newRef !== reference) messages.push("The previous start no longer fits. The first hour is now the reference.");
      reference = newRef;
    } catch (error) {
      report = null;
      const field = error.message.split(":")[0];
      if (fields.includes(field)) {
        $(field).setAttribute("aria-invalid", "true");
        $(field).setAttribute("aria-describedby", ["error", descriptions.get(field)].filter(Boolean).join(" "));
      }
      const explanations = {
        job_kw: "Power must be above 0 and at most 1,000,000 kW.",
        duration_hours: "Choose a whole run length from 1 to " + hours.length + " hours.",
        outside_peak_kw: "Enter an outside peak from 0 to 1,000,000 kW.",
        demand_usd_per_kw: "Enter a demand charge from 0 to 1,000 $/kW.",
      };
      text("error", (explanations[field] ?? error.message) +
        (field === "duration_hours" ? "" : " Use plain numbers with up to three decimal places."));
    }
    notice(messages.join(" "));
    for (const id of ["csv", "save", "report"]) $(id).disabled = !report;
    $("results").hidden = $("ledger").hidden = !report;
    $("invalid").hidden = !!report;
    if (report) render();
    if (generation > 1) queueFeedback();
  }

  function load(input, example) {
    original = input;
    reference = input.reference_utc;
    differences = false;
    for (const field of fields) $(field).value = input[field];
    const first = input.hours[0].utc;
    const last = input.hours.at(-1).utc;
    multipleDays = first.slice(0, 10) !== last.slice(0, 10);
    text("kind", example ? "Workshop example · hypothetical" :
      (input.data_kind === "hypothetical" ? "Hypothetical inputs" : "User-supplied inputs"));
    text("dates", date.format(new Date(first)) + (multipleDays ? " – " + date.format(new Date(last)) : "") + " UTC");
    text("source", input.source);
    text("recorded", "Profile recorded " + stamp(input.recorded_at_utc) + " UTC. The job and demand terms are scenario assumptions.");
    $("raw").innerHTML = input.hours.map(hour => tableRow(stamp(hour.utc),
      [hour.base_kw, hour.usd_per_kwh, hour.g_co2e_per_kwh])).join("");
    $("example").hidden = example;
    edit();
  }

  function download(name, content, mime) {
    const a = document.createElement("a");
    const url = URL.createObjectURL(new Blob([content], { type: mime + ";charset=utf-8" }));
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  $("form").addEventListener("submit", event => event.preventDefault());
  $("form").addEventListener("input", edit);
  $("reset").onclick = () => load(original, original === sample);
  $("example").onclick = () => load(sample, true);
  $("method-link").onclick = () => { $("method").open = true; };
  if (location.hash === "#method") $("method").open = true;
  body.addEventListener("change", event => {
    if (!report || event.target.name !== "reference") return;
    reference = event.target.value;
    edit();
    const selected = body.querySelector("input:checked");
    selected.focus({ preventScroll: true });
    selected.scrollIntoView({ block: "nearest" });
  });
  for (const id of ["totals", "changes"]) $(id).onclick = () => {
    if (!report) return;
    differences = id === "changes";
    renderChart();
  };
  $("csv").onclick = () => report && download("load-shift.csv", files.spreadsheetCSV(report.input), "text/csv");
  $("save").onclick = () => report && download("load-shift-inputs.json", files.asJSON(report.input), "application/json");
  $("report").onclick = () => report && download("load-shift-analysis.json", files.analysis(report.input), "application/json");
  $("import").onclick = () => $("file").click();
  $("file").onchange = async () => {
    const file = $("file").files[0];
    if (!file) return;
    $("file").value = "";
    const attempt = ++generation;
    reading = true;
    notice("Reading inputs…");
    try {
      if (file.size > files.MAX_BYTES) throw new Error("Choose a file of at most 128 KiB.");
      const bytes = await file.arrayBuffer();
      if (attempt !== generation) return;
      reading = false;
      const { input } = files.parse(files.decode(bytes));
      load(input, false);
      notice("Loaded " + file.name + ". Reset restores this file’s settings.");
    } catch (error) {
      if (attempt === generation) {
        reading = false;
        notice("Could not import the file. " + error.message + " Current inputs are unchanged.", true);
      }
    }
  };
  text("version", files.VERSION);
  load(sample, true);
})();

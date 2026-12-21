// This file is shared by the offline browser lab and the Node command.
(function () {
  "use strict";

  const HOUR_MS = 3_600_000;
  const SCENARIO_KEYS = [
    "data_kind", "source", "recorded_at_utc", "job_kw", "duration_hours",
    "outside_peak_kw", "demand_usd_per_kw", "reference_utc", "hours",
  ];
  const HOUR_KEYS = ["utc", "base_kw", "usd_per_kwh", "g_co2e_per_kwh"];

  function invalid(field, message) {
    throw new TypeError(`${field}: ${message}`);
  }

  // Every field is required. Accept only data properties, never inherited
  // values or accessors which could change when the inputs are copied.
  function record(value, keys, name = "") {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      invalid(name || "scenario", "expected an object.");
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== null && Object.getPrototypeOf(proto) !== null) {
      invalid(name || "scenario", "expected a plain JSON object.");
    }
    for (const key of keys) {
      const field = Object.getOwnPropertyDescriptor(value, key);
      if (!field?.enumerable || !Object.hasOwn(field, "value")) {
        invalid(name ? `${name}.${key}` : key, "required field is missing or invalid.");
      }
    }
    if (Reflect.ownKeys(value).length !== keys.length) {
      invalid(name || "scenario", `unexpected field. Allowed fields are ${keys.join(", ")}.`);
    }
  }

  // All physical quantities and rates enter as thousandths. No floating
  // point conversion is involved in totals, rankings or differences.
  function milli(value, field, max, min = 0) {
    if (typeof value !== "string" || !/^-?(?:0|[1-9]\d{0,6})(?:\.\d{1,3})?$/.test(value)
        || (min >= 0 && value.startsWith("-"))) {
      invalid(field, "expected a plain decimal string with at most three decimal places.");
    }
    const [whole, fraction = ""] = value.split(".");
    const amount = BigInt(whole + fraction.padEnd(3, "0"));
    if (amount === 0n && value.startsWith("-")) invalid(field, "write zero without a minus sign.");
    if (amount < BigInt(min) * 1000n || amount > BigInt(max) * 1000n) {
      invalid(field, `must be between ${min} and ${max}.`);
    }
    return amount;
  }

  function decimal(value, places) {
    const digits = String(value < 0n ? -value : value).padStart(places + 1, "0");
    const fraction = digits.slice(-places).replace(/0+$/, "");
    return (value < 0n ? "-" : "") + digits.slice(0, -places) + (fraction ? "." + fraction : "");
  }

  function utc(ms) {
    return new Date(ms).toISOString().slice(0, 16) + "Z";
  }

  function timestamp(value, field, onHour = false) {
    const ms = typeof value === "string" && /^20\d\d-\d\d-\d\dT\d\d:\d\dZ$/.test(value)
      ? Date.parse(value) : NaN;
    // Round-trip to catch impossible dates normalized by Date.parse.
    if (!Number.isFinite(ms) || utc(ms) !== value || (onHour && ms % HOUR_MS !== 0)) {
      invalid(field, `expected a valid UTC time in 2000–2099 (YYYY-MM-DDTHH:${onHour ? "00" : "mm"}Z).`);
    }
    return ms;
  }

  function validate(input) {
    record(input, SCENARIO_KEYS);
    if (!["hypothetical", "user-supplied"].includes(input.data_kind)) {
      invalid("data_kind", "choose hypothetical or user-supplied.");
    }
    const { source, hours } = input;
    if (typeof source !== "string" || !source || source !== source.trim()
        || [...source].length > 240 || /[\p{Cc}\p{Cs}\u2028\u2029]/u.test(source)) {
      invalid("source", "provide a single trimmed line of 1 to 240 characters.");
    }
    timestamp(input.recorded_at_utc, "recorded_at_utc");
    const power = milli(input.job_kw, "job_kw", 1_000_000);
    if (power === 0n) invalid("job_kw", "must be positive.");
    let baseline = milli(input.outside_peak_kw, "outside_peak_kw", 1_000_000);
    const rate = milli(input.demand_usd_per_kw, "demand_usd_per_kw", 1000);
    if (!Array.isArray(hours) || hours.length < 1 || hours.length > 168
        || Reflect.ownKeys(hours).length !== hours.length + 1) {
      invalid("hours", "provide 1 to 168 consecutive hourly records.");
    }
    if (typeof input.duration_hours !== "string" || !/^[1-9]\d{0,2}$/.test(input.duration_hours)
        || Number(input.duration_hours) > hours.length) {
      invalid("duration_hours", `expected a whole number string from 1 to ${hours.length}.`);
    }
    const duration = Number(input.duration_hours);
    const series = [];
    for (let i = 0; i < hours.length; i++) {
      const field = `hours[${i}]`;
      const row = Object.getOwnPropertyDescriptor(hours, i)?.value;
      record(row, HOUR_KEYS, field);
      const time = timestamp(row.utc, field + ".utc", true);
      if (i && time !== series[i - 1].time + HOUR_MS) {
        invalid(field + ".utc", `expected the next hour, ${utc(series[i - 1].time + HOUR_MS)}.`);
      }
      const base = milli(row.base_kw, field + ".base_kw", 1_000_000);
      const price = milli(row.usd_per_kwh, field + ".usd_per_kwh", 100, -100);
      const factor = milli(row.g_co2e_per_kwh, field + ".g_co2e_per_kwh", 10_000);
      if (base > baseline) baseline = base;
      series.push({ time, base, price, factor });
    }
    const reference = hours.findIndex(row => row.utc === input.reference_utc);
    if (reference < 0 || reference + duration > hours.length) {
      invalid("reference_utc", "choose an hourly start with room for the complete job.");
    }
    return { power, baseline, rate, duration, series, reference };
  }

  function compare(input) {
    const { power, baseline, rate, duration, series, reference } = validate(input);
    const trials = [];
    for (let start = 0; start + duration <= series.length; start++) {
      // Charge only the increase over the highest load anywhere in the
      // billing period, including the hours outside this scheduling window.
      let peak = baseline;
      let energy = 0n;
      let emissions = 0n;
      for (let i = start; i < start + duration; i++) {
        const { base, price, factor } = series[i];
        if (base + power > peak) peak = base + power;
        energy += power * price; // 1-hour intervals, millionths of USD
        emissions += power * factor; // millionths of a gram, billionths of a kg
      }
      const demand = (peak - baseline) * rate;
      trials.push({ peak, energy, demand, cost: energy + demand, emissions });
    }

    const ref = trials[reference];
    const rows = trials.map((trial, i) => {
      const { peak, energy, demand, cost, emissions } = trial;
      return {
        start_utc: input.hours[i].utc,
        end_utc: utc(series[i].time + duration * HOUR_MS),
        peak_kw: decimal(peak, 3),
        energy_usd: decimal(energy, 6),
        demand_usd: decimal(demand, 6),
        cost_usd: decimal(cost, 6),
        emissions_kg: decimal(emissions, 9),
        delta_usd: decimal(cost - ref.cost, 6),
        delta_kg: decimal(emissions - ref.emissions, 9),
        lowest_cost: trials.every(other => cost <= other.cost),
        lowest_emissions: trials.every(other => emissions <= other.emissions),
        efficient: !trials.some(other => other.cost <= cost && other.emissions <= emissions
          && (other.cost < cost || other.emissions < emissions)),
      };
    });
    return {
      input: { ...input, hours: input.hours.map(row => ({ ...row })) },
      baseline_peak_kw: decimal(baseline, 3),
      job_kwh: decimal(power * BigInt(duration), 3),
      rows,
    };
  }

  const api = Object.freeze({ compare });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.LoadShiftModel = api;
})();

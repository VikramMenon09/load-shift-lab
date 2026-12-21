# Scenario files and results

Start with [shift.json](../examples/shift.json). Import **inputs** using the browser or `node cli.js path/to/inputs.json`. Save the original source separately if you need a byte-for-byte archive.

## Scenario

Supply exactly one UTF-8 JSON object without a byte order mark, at most 128 KiB. Every key is required. Duplicate or extra keys, missing values and nulls fail validation. All numbers in the input are **strings**. Include a digit before the decimal point and at most three after it. Omit exponents, separators, padding, plus signs and redundant leading zeroes. Only a strictly negative energy price may have a minus sign. Write zero as `"0"` or an unsigned decimal such as `"0.00"`. The form trims surrounding spaces on manual edits. Imported fields must already be unpadded.

| Key | Meaning |
| --- | --- |
| `data_kind` | `hypothetical` for an invented profile or `user-supplied` for external inputs. The latter label carries no independent verification. |
| `source` | One trimmed line, 1–240 Unicode characters. Identify the source, site or region, price basis, grid factor boundary, time coverage and adjustments. Avoid confidential identifiers. |
| `recorded_at_utc` | When the profile was recorded or assembled, as YYYY-MM-DDTHH:mmZ. This field stays with the profile when settings change. |
| `job_kw` | Job power, above zero and at most 1,000,000 kW. |
| `duration_hours` | Positive whole-hour count as a string, no decimal point, at most the number of supplied rows. |
| `outside_peak_kw` | Maximum site demand in the rest of the same billing period, 0–1,000,000 kW. |
| `demand_usd_per_kw` | 0–1,000 USD per incremental peak kW for that period. |
| `reference_utc` | The exact UTC start of one complete feasible run, used for comparisons. |
| `hours` | An ordered array of 1–168 consecutive hourly records within one billing period. |

Dates must be real UTC dates from 2000 through 2099. Each hourly entry covers the interval starting at the given time, up to but excluding the next hour. The last end time can fall in 2100. Convert local timestamps to UTC before importing. A duplicate or gap fails validation. The user is responsible for making sure all hours belong to the same billing period.

| Hour key | Meaning |
| --- | --- |
| `utc` | Start on the hour, as YYYY-MM-DDTHH:00Z. |
| `base_kw` | Average demand without the flexible job, 0–1,000,000 kW. |
| `usd_per_kwh` | Incremental electricity price, −100 to 100 USD/kWh. |
| `g_co2e_per_kwh` | Average grid factor on a consistent basis, 0–10,000 g CO₂e/kWh. |

These limits bound the calculation. They do not describe typical rates or loads. Zero means zero. Unknown prices, meter readings and emissions factors must be resolved before running the model.

## Outputs

- **Save inputs** preserves all profile fields and the current settings as reusable JSON. Decimal strings keep the precision you entered. The file normalizes JSON whitespace and escaping.
- **Analysis JSON** contains the model name, version, scope, units, `input`, the no-job `baseline_peak_kw`, fixed `job_kwh` and chronological `rows`. Each row reports start and exclusive end, resulting peak, energy and demand charges, added cost, attributed emissions and differences. Computed values are decimal strings. The three flags `lowest_cost`, `lowest_emissions` and `efficient` are booleans. To rerun an analysis, import the value of `input` by itself.
- **CSV** has one row per feasible start. Headers identify USD, kW, kWh, kg CO₂e and UTC. Each row repeats the data label, source note, recording timestamp, first and last hour starts, version and job assumptions. The source text has a fixed “Source — ” prefix. Use a CSV parser that honors double quotes. Spreadsheet programs may round long values. Keep the inputs or analysis JSON for the complete hourly evidence.

The browser adds a UTF-8 byte order mark to CSV downloads for [spreadsheet compatibility](https://support.microsoft.com/en-us/excel/opening-csv-utf-8-files-correctly-in-excel). The command writes the same CSV without that marker. Decode with `utf-8-sig` in Python to read either version.

Differences use candidate minus reference. Positive values mean more cost or more attributed emissions. The display never fills in missing hours. If the job grows too long for the selected reference, the browser changes the reference to the first available hour and shows a notice. An infeasible reference in an imported file is an error.

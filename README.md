# Load Shift Lab

A workshop has one job to schedule. Its cheapest electricity arrives at 14:00, but running then would set a new demand peak. **Is the lower energy price worth the extra demand charge?** Compare every possible start, the cost of moving the job and the emissions attributed to its electricity use.

[Download the project](https://github.com/VikramMenon09/load-shift-lab/archive/refs/heads/main.zip) · [Worked example](docs/MODEL.md) · [Input format](docs/FORMAT.md) · [Roadmap](docs/ROADMAP.md)

## Try it offline

Extract the project and open **index.html** in a modern browser. It works directly from disk, with no account, installation or network connection. Keep the `src` directory beside the page.

1. Select **14:00** to see how $3 of energy and $52 of peak demand produce a $55 bill increase.
2. Select **10:00** and switch to **Differences**. Starting at 14:00 instead would add $51.20 and attribute 15.6 kg less CO₂e to the same 40 kWh job.
3. Set **Demand charge** to **0**. Now 14:00 costs $3 and has the lowest attributed emissions. **Reset** restores the original settings.

| Start, UTC | Energy charge | Added demand charge | Added cost | Attributed emissions |
| --- | ---: | ---: | ---: | ---: |
| 08:00 | $8.00 | $40.00 | $48.00 | 18 kg CO₂e |
| 10:00 | $3.80 | $0.00 | $3.80 | 20.4 kg CO₂e |
| 12:00 | $6.40 | $8.00 | $14.40 | 9.2 kg CO₂e |
| 14:00 | $3.00 | $52.00 | $55.00 | 4.8 kg CO₂e |

These four starts illustrate the seven options in the [invented workshop profile](examples/shift.json). All prices, loads and grid factors are hypothetical. Differences in attributed emissions do not establish how generators would respond to a schedule change.

## Use your own profile

**Save inputs** downloads an editable JSON scenario. Replace the example hours with 1–168 consecutive UTC hours in the same billing period. Set the source, collection time and data label, then **Import JSON**. The [format guide](docs/FORMAT.md) describes the required units and checks. Missing hours or values cause an error. An unsuccessful import preserves your current settings.

**Download CSV** saves all starts and their differences from the selected reference. For a self-contained record, expand **Full results and trade-offs** and download the analysis JSON. It includes every hourly input and the model version. Inputs stay in memory until you close or refresh the page. Save them first if you want to return to the same case.

## Reproduce from the terminal

Use Node.js 22 or newer. The model and command use only built-in modules. No package installation is needed.

```sh
node cli.js
node cli.js examples/shift.json > analysis.json
node cli.js --csv examples/shift.json > starts.csv
npm run check
npm test
```

The command writes only the requested data to standard output. An invalid scenario produces an error on standard error and exits with status 1. Use new filenames for shell redirection, which truncates an existing file before the command runs.

For a portable copy of the app, run `npm run standalone`. It builds **load-shift-lab.html** in the project root and refuses to replace an existing copy. The portable version contains the bundled example. Share your exported inputs separately if you want someone to repeat a custom scenario.

## What the comparison covers

The job runs once at constant power for consecutive whole hours. The model charges only the increase over the existing billing peak. It uses a single rate per extra kW and the supplied hourly prices. It excludes standby and startup loads, subhourly peaks, demand ratchets and taxes. Confirm the actual tariff, operating constraints and data boundaries before interpreting a real case.

[Model and sources](docs/MODEL.md) · [Verification guide](docs/VERIFY.md) · [MIT license](LICENSE)

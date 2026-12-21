# Verifying a change

Use Node.js 22 or newer from the repository root. Tests and the app need no installed packages.

```sh
npm run check
npm test
node cli.js examples/shift.json
node cli.js --csv examples/shift.json
```

The tests cover fixed job energy, peak accounting, exact arithmetic, midnight and year boundaries, ties, negative prices, bad timestamps and missing data. They exercise the real command, the browser build of the model, the bundled example, CSV and JSON, and preservation of existing output files.

## Browser checks

Run these checks in **index.html** and again in the single-file build from `npm run standalone`. Generate the latter only in a working directory without an existing output. Browser interactions and layout need separate checks beyond the Node tests.

1. Open the lab offline. Check the seven starts against the [worked example](MODEL.md). At 320 and 1,280 pixels, all settings and both chart columns should fit. Detailed tables can scroll horizontally.
2. Tab to the reference radio buttons. Move the reference to 10:00 using arrow keys. With **Differences** active the 14:00 option adds $51.20 and attributes 15.6 kg less CO₂e than the reference.
3. Set the demand rate to zero. At 14:00, verify a $3 total and 4.8 kg CO₂e. Select that start, save inputs and download the CSV and analysis JSON. Check them against the command using the saved inputs.
4. Increase the run length to eight hours. Only one start remains and a notice explains the reference change. Clear the power field. Results and exports must be unavailable until the form is valid.
5. Import the saved file, then try an invalid file with a duplicate key or a missing hour. The invalid import must preserve the current case. Check **Reset** restores the imported settings and **Use example** returns to the workshop.
6. For a large case, confirm keyboard navigation in the scrollable schedule. For a tie, confirm every minimum is marked. Check that the app makes no remote requests.

When changing the built-in fixture, update both `examples/shift.json` and the `sample` JSON block in `index.html`. The packaging test checks parity so the browser can open directly from disk without fetching a file.

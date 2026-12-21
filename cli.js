#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const files = require("./src/files.js");

const help = "Usage: node cli.js [--csv] [--] [scenario.json]\n" +
  "Compare contiguous starts. Defaults to the hypothetical workshop and JSON output.\n";

function readScenario(filename) {
  // Bound the actual read, even if an input file grows after it is opened.
  // On Unix opening a named pipe for an ordinary read could wait for a writer.
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0));
  try {
    if (!fs.fstatSync(fd).isFile()) throw new Error("Choose a regular scenario file.");
    const bytes = Buffer.alloc(files.MAX_BYTES + 1);
    let size = 0;
    while (size < bytes.length) {
      const n = fs.readSync(fd, bytes, size, bytes.length - size, null);
      if (n === 0) break;
      size += n;
    }
    return files.parse(files.decode(bytes.subarray(0, size))).input;
  } finally {
    fs.closeSync(fd);
  }
}

function run(args) {
  if (args.length === 1 && ["--help", "-h"].includes(args[0])) return help;
  const csv = args[0] === "--csv";
  if (csv) args.shift();
  if (args[0] === "--" && args.length === 2) args.shift();
  else if (args.length > 1 || args[0]?.startsWith("-")) throw new Error(help.trim());
  const input = readScenario(args[0] ?? path.join(__dirname, "examples", "shift.json"));
  return csv ? files.asCSV(input) : files.analysis(input);
}

try {
  process.stdout.write(run(process.argv.slice(2)));
} catch (error) {
  process.stderr.write("Load Shift Lab — " + error.message + "\n");
  process.exitCode = 1;
}

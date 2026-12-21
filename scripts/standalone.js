"use strict";

// Build a shareable copy from the very same files used in the source checkout.
// Never overwrite an existing file and never include a user's loaded scenario.
const fs = require("node:fs");
const path = require("node:path");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

function standalone() {
  let page = read("index.html");
  const css = '<link rel="stylesheet" href="src/style.css">';
  if (!page.includes(css)) throw new Error("Missing stylesheet slot.");
  page = page.replace(css, () => "<style>\n" + read("src/style.css") + "</style>");
  for (const name of ["model", "files", "app"]) {
    const file = "src/" + name + ".js";
    const link = '<script src="' + file + '"></script>';
    const js = read(file);
    if (!page.includes(link) || /<\/script/i.test(js)) throw new Error("Cannot inline " + file);
    page = page.replace(link, () => "<script>\n" + js + "</script>");
  }
  return page.replace("<html", () => "<!--\n" + read("LICENSE") + "-->\n<html");
}

if (require.main === module) {
  try {
    const target = "load-shift-lab.html";
    fs.writeFileSync(target, standalone(), { flag: "wx" });
    console.log("Open " + target + " in a browser.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { standalone };

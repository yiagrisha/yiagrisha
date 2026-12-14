#!/usr/bin/env node
// Rewrites every `?v=` cache-busting tag in index.html and js/*.js to a short
// hash of the referenced file, so a changed file always gets a new URL and an
// unchanged one keeps its cached copy. Run before committing:
//
//   node tools/stamp-versions.mjs
//
// Only references that already carry `?v=` are touched. js/lib (three.js) is
// left alone: its modules import each other without tags, and tagging them
// would load a second copy of the library.
import {createHash} from "node:crypto";
import {readFileSync, writeFileSync, readdirSync, existsSync} from "node:fs";
import {dirname, join, relative, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sources = [
  join(root, "index.html"),
  ...readdirSync(join(root, "js")).filter((name) => name.endsWith(".js")).map((name) => join(root, "js", name)),
];
const reference = /(["'])([^"'\s?#:]+\.(?:js|css|json|mp4|jpe?g|png|webp|svg|woff2?))\?v=[^"'\s#]*\1/g;
const hash = (file) => createHash("sha1").update(readFileSync(file)).digest("hex").slice(0, 8);

const changed = new Set();
// A file's tag depends on the tags inside it, so repeat until nothing moves.
for (let pass = 0; pass < 10; pass++) {
  let moved = false;
  for (const source of sources) {
    const text = readFileSync(source, "utf8");
    const next = text.replace(reference, (match, quote, path) => {
      const target = resolve(dirname(source), path);
      if (!existsSync(target) || target.includes(`${join(root, "js", "lib")}`)) return match;
      return `${quote}${path}?v=${hash(target)}${quote}`;
    });
    if (next !== text) {
      writeFileSync(source, next);
      changed.add(relative(root, source));
      moved = true;
    }
  }
  if (!moved) break;
}
console.log(changed.size ? `Updated tags in: ${[...changed].join(", ")}` : "All version tags are current.");

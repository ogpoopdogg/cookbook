// Builds app/library-index.json: the list of recipe titles in the free, openly licensed recipe collections
// on GitHub. The app searches this list on the phone and downloads a recipe's Markdown file from
// raw.githubusercontent.com (which allows browser requests) only when it's opened.
//
// Usage: node tools/build-library.mjs <download folder>
// The folder holds the collections' files as downloaded (see LIBRARY in app/sources.js):
//   based/<slug>.md, pdr/<slug>.md, chow/<slug>.md, hadley/recipes_<category>_<slug>.md, sand/<Name>.md,
//   ora-<collection>.jsonl (the Open Recipe Archive's recipes.jsonl for each collection).
// Only recipes with at least two ingredients and one cooking step are kept.
import fs from "node:fs";
import path from "node:path";
import { recipeFromMarkdown } from "../app/parse.js";

const dir = process.argv[2];
if (!dir) { console.error("usage: node tools/build-library.mjs <download folder>"); process.exit(1); }
const ORA = ["canadian-kitchen", "ye-old-american", "louisiana-creole", "victorian-britain", "australian-table", "jewish-kitchen",
    "indian-kitchen", "filipino-kitchen", "ottoman-turkish", "chinese-kitchen", "japanese-kitchen", "west-indies"];
const items = [], seen = new Set(), counts = {};
const good = r => r && r.ingredients.length >= 2 && r.steps.length >= 1;
function add(title, src, p, col) {
    const key = title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (src !== 2 && seen.has(key)) return;           // same recipe in based.cooking and Public Domain Recipes
    if (src !== 2) seen.add(key);
    items.push(col === undefined ? [title, src, p] : [title, src, p, col]);
    counts[src] = (counts[src] || 0) + 1;
}
function mdFolder(sub, src, toPath) {
    const d = path.join(dir, sub);
    if (!fs.existsSync(d)) return;
    fs.readdirSync(d).filter(f => f.endsWith(".md")).sort().forEach(f => {
        const r = recipeFromMarkdown(fs.readFileSync(path.join(d, f), "utf8"), f.replace(/\.md$/, "").replace(/[-_]/g, " "));
        if (good(r)) add(r.title, src, toPath(f.replace(/\.md$/, "")));
    });
}
mdFolder("based", 0, f => f);
mdFolder("pdr", 1, f => f);
mdFolder("chow", 3, f => f);
mdFolder("hadley", 4, f => f.replace(/^recipes_/, "").replace("_", "/"));
mdFolder("sand", 5, f => f);
ORA.forEach((c, ci) => {
    const f = path.join(dir, "ora-" + c + ".jsonl");
    if (!fs.existsSync(f)) return;
    fs.readFileSync(f, "utf8").split("\n").filter(Boolean).forEach(line => {
        const o = JSON.parse(line);
        if (o.license && o.license !== "public-domain") return;
        if (good(recipeFromMarkdown(o.body, o.title))) add(String(o.title).trim(), 2, o.slug, ci);
    });
});
const out = { built: new Date().toISOString().slice(0, 10), ora: ORA, items };
fs.writeFileSync(new URL("../app/library-index.json", import.meta.url), JSON.stringify(out));
console.log("recipes by source", counts, "total", items.length);

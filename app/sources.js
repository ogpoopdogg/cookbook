// Recipe ideas from free recipe libraries, searched together:
//   TheMealDB  (free test key "1"): by name, each word, category, cuisine and main ingredient
//   Wikibooks Cookbook (no key; CORS with origin=*): thousands of community recipes, CC BY-SA
//   spoonacular (free key, 50 points a day)
//   USDA MyPlate Kitchen via myplate.food (no key, public domain, ~1,000 recipes; 20 a minute and 100 recipe
//     opens a day for each phone): https://myplate.food/api
//   Cooklang Federation (no key, ~8,000 community recipes): https://recipes.cooklang.org/about
//   TheCocktailDB (free test key "1", drinks; same makers as TheMealDB)
//   The free recipe library: about 20,000 public-domain and openly licensed recipes kept as Markdown on
//     GitHub (see LIBRARY below and tools/build-library.mjs). Their titles are in app/library-index.json.
import { recipeFromMeal, recipeFromWikitext, recipeFromSpoon, recipeFromMyPlate, recipeFromCooklang, recipeFromDrink, recipeFromMarkdown, titleHasWord } from "./parse.js";
import { normalize } from "./store.js";

export const MEALDB = "https://www.themealdb.com/api/json/v1/1/";
const WIKI = "https://en.wikibooks.org/w/api.php";
const cache = {};          // recipes already downloaded, by id ("meal-123", "wiki-Title")

async function getJson(url, ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms || 10000);
    try {
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error("HTTP " + res.status);
        return await res.json();
    } finally { clearTimeout(t); }
}
export const mealdb = path => getJson(MEALDB + path);

let lists = null;
function mealLists() {
    if (!lists) lists = Promise.all([
        mealdb("list.php?c=list").then(d => (d.meals || []).map(x => x.strCategory).filter(Boolean)).catch(() => []),
        mealdb("list.php?a=list").then(d => (d.meals || []).map(x => x.strArea).filter(Boolean)).catch(() => [])
    ]);
    return lists;
}

const ADJ = { italian: "Italian", mexican: "Mexican", chinese: "Chinese", indian: "Indian", japanese: "Japanese", french: "French", thai: "Thai", greek: "Greek", british: "British", american: "American", canadian: "Canadian", spanish: "Spanish", irish: "Irish", jamaican: "Jamaican", vietnamese: "Vietnamese", moroccan: "Moroccan", turkish: "Turkish", polish: "Polish" };
const singular = w => w.replace(/(ies)$/, "y").replace(/(es|s)$/, "");

function mealItem(m) {
    return { id: "meal-" + m.idMeal, title: m.strMeal, image: m.strMealThumb ? m.strMealThumb + "/preview" : "", source: "TheMealDB", href: "#/meal/" + m.idMeal };
}

export async function searchMealDb(q) {
    const words = q.toLowerCase().split(/\s+/).filter(w => w.length >= 3);
    const [cats, areas] = await mealLists();
    const jobs = [mealdb("search.php?s=" + encodeURIComponent(q)).then(d => ({ rank: 0, meals: d.meals || [] }))];
    words.forEach(w => {
        if (words.length > 1) jobs.push(mealdb("search.php?s=" + encodeURIComponent(w)).then(d => ({ rank: 2, meals: d.meals || [] })));
        const cat = cats.find(c => singular(c.toLowerCase()) === singular(w));
        if (cat) jobs.push(mealdb("filter.php?c=" + encodeURIComponent(cat)).then(d => ({ rank: 1, meals: d.meals || [] })));
        const area = areas.find(a => a.toLowerCase() === w) || ADJ[w];
        if (area) jobs.push(mealdb("filter.php?a=" + encodeURIComponent(area)).then(d => ({ rank: 1, meals: d.meals || [] })));
        jobs.push(mealdb("filter.php?i=" + encodeURIComponent(singular(w))).then(d => ({ rank: 1, meals: d.meals || [] })));
        if (singular(w) !== w) jobs.push(mealdb("filter.php?i=" + encodeURIComponent(w)).then(d => ({ rank: 1, meals: d.meals || [] })));
    });
    const results = await Promise.allSettled(jobs);
    if (results.every(r => r.status === "rejected")) throw new Error("TheMealDB unreachable");
    const seen = new Map();
    results.filter(r => r.status === "fulfilled").sort((a, b) => a.value.rank - b.value.rank).forEach(r => r.value.meals.forEach(m => {
        if (seen.has(m.idMeal)) return;
        if (m.strInstructions) cache["meal-" + m.idMeal] = normalize(Object.assign(recipeFromMeal(m), { id: "meal-" + m.idMeal }));
        seen.set(m.idMeal, mealItem(m));
    }));
    // titles that contain the words first
    return [...seen.values()].sort((a, b) => score(b.title, words) - score(a.title, words));
}

function score(title, words) {
    const t = title.toLowerCase();
    return words.reduce((n, w) => n + (titleHasWord(t, w) ? 1 : 0), 0);
}

export async function searchWikibooks(q) {
    const base = WIKI + "?action=query&format=json&origin=*&generator=search&gsrnamespace=102&gsrlimit=30&prop=pageimages&piprop=thumbnail&pithumbsize=240&gsrsearch=";
    let d = await getJson(base + encodeURIComponent(q + ' hastemplate:"Recipe summary"'));
    if (!d.query) d = await getJson(base + encodeURIComponent(q));
    const pages = Object.values((d.query && d.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    return pages
        .filter(p => /^Cookbook:/.test(p.title) && !/\//.test(p.title.slice(9)))
        .map(p => ({
            id: wikiId(p.title.slice(9)), title: p.title.slice(9), image: (p.thumbnail && p.thumbnail.source) || "",
            source: "Wikibooks", href: "#/wiki/" + encodeURIComponent(p.title.slice(9))
        }));
}

// ---------- spoonacular (free plan: 50 points a day, "powered by spoonacular" link required) ----------
// Justin chose to keep the free key in the app (anyone could read it here; the worst case is the day's
// free points being used up).
const SPOON = "https://api.spoonacular.com/";
const SPOON_KEY = "1ca96a100d434dbb82482145977c612c";
let spoonOutUntil = 0;     // after "out of free points for today", skip it for a while
let spoonUsed = false;

async function spoon(params) {
    const res = await fetch(SPOON + params + (params.includes("?") ? "&" : "?") + "apiKey=" + SPOON_KEY);
    if (res.status === 402 || res.status === 429) { const e = new Error("out of points"); e.outOfPoints = true; throw e; }
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
}

export async function searchSpoonacular(q) {
    if (Date.now() < spoonOutUntil) return [];
    try {
        const d = await spoon("recipes/complexSearch?number=20&instructionsRequired=true&query=" + encodeURIComponent(q));
        const list = d.results || [];
        spoonUsed = true;
        return list.map(r => ({ id: "spoon-" + r.id, title: r.title, image: r.image || "", source: "spoonacular", href: "#/spoon/" + r.id }));
    } catch (e) {
        if (e.outOfPoints) spoonOutUntil = Date.now() + 6 * 3600 * 1000;
        throw e;
    }
}

export async function spoonRecipe(id) {
    const key = "spoon-" + id;
    if (cache[key]) return cache[key];
    const d = await spoon("recipes/" + encodeURIComponent(id) + "/information?includeNutrition=false");
    cache[key] = normalize(Object.assign(recipeFromSpoon(d), { id: key }));
    return cache[key];
}

// ---------- USDA MyPlate Kitchen, Cooklang Federation, TheCocktailDB ----------
const PLATE = "https://myplate.food/api/v1/recipes";
const COOKLANG = "https://recipes.cooklang.org/api/";
const DRINKS = "https://www.thecocktaildb.com/api/json/v1/1/";

export async function searchMyPlate(q) {
    const d = await getJson(PLATE + "?limit=40&q=" + encodeURIComponent(q));
    return (d.results || []).map(r => ({ id: "plate-" + r.slug, title: r.name, image: r.image_url || "", source: "MyPlate Kitchen", href: "#/x/plate-" + r.slug }));
}

export async function searchCooklang(q) {
    const d = await getJson(COOKLANG + "search?limit=40&q=" + encodeURIComponent(q));
    return (d.results || []).filter(r => !r.locale || r.locale === "en")
        .map(r => ({ id: "cl-" + r.id, title: r.title, image: r.image_url || "", source: "Cooklang", href: "#/x/cl-" + r.id }));
}

const drinkItem = dr => ({ id: "drink-" + dr.idDrink, title: dr.strDrink, image: dr.strDrinkThumb ? dr.strDrinkThumb + "/preview" : "", source: "TheCocktailDB", href: "#/x/drink-" + dr.idDrink });
export async function searchDrinks(q) {
    const d = await getJson(DRINKS + "search.php?s=" + encodeURIComponent(q));
    const list = (d.drinks || []).filter(Boolean);
    list.forEach(dr => { if (dr.strInstructions) cache["drink-" + dr.idDrink] = normalize(Object.assign(recipeFromDrink(dr), { id: "drink-" + dr.idDrink })); });
    let out = list.map(drinkItem);
    // "vodka" or "lemon": drinks made with it
    if (out.length < 5 && !/\s/.test(q.trim())) {
        try {
            const f = await getJson(DRINKS + "filter.php?i=" + encodeURIComponent(q.trim()));
            const more = (Array.isArray(f.drinks) ? f.drinks : []).map(drinkItem).filter(x => !out.some(o => o.id === x.id));
            out = out.concat(more);
        } catch (e) { /* none */ }
    }
    return out;
}

// ---------- Tasty (BuzzFeed), through RapidAPI's free BASIC plan ----------
// Needs Justin's free RapidAPI key here. Until it's filled in, Tasty is skipped. Videos and collections
// without written steps are left out.
const TASTY_KEY = "";
const TASTY = "https://tasty.p.rapidapi.com/";
let tastyOutUntil = 0;
async function tasty(path) {
    const res = await fetch(TASTY + path, { headers: { "X-RapidAPI-Key": TASTY_KEY, "X-RapidAPI-Host": "tasty.p.rapidapi.com" } });
    if (res.status === 429 || res.status === 403) { tastyOutUntil = Date.now() + 6 * 3600 * 1000; throw new Error("Tasty limit"); }
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
}
function recipeFromTasty(t) {
    const steps = (t.instructions || []).map(i => String(i.display_text || "").trim()).filter(Boolean);
    const ingredients = [];
    (t.sections || []).forEach(sec => (sec.components || []).forEach(c => { if (c.raw_text && c.raw_text !== "n/a") ingredients.push(String(c.raw_text).trim()); }));
    return {
        title: t.name || "Recipe", ingredients, steps, notes: t.description || "", image: t.thumbnail_url || "",
        source: t.slug ? "https://tasty.co/recipe/" + t.slug : "",
        servings: t.num_servings ? String(t.num_servings) : "",
        totalTime: t.total_time_minutes ? t.total_time_minutes + " min" : ""
    };
}
export async function searchTasty(q) {
    if (!TASTY_KEY || Date.now() < tastyOutUntil) return [];
    const d = await tasty("recipes/list?from=0&size=40&q=" + encodeURIComponent(q));
    return (d.results || []).filter(t => Array.isArray(t.instructions) && t.instructions.length).map(t => {
        cache["tasty-" + t.id] = normalize(Object.assign(recipeFromTasty(t), { id: "tasty-" + t.id }));
        return { id: "tasty-" + t.id, title: t.name, image: t.thumbnail_url || "", source: "Tasty", href: "#/x/tasty-" + t.id };
    });
}

// ---------- free recipe library (openly licensed collections on GitHub) ----------
const GH = "https://raw.githubusercontent.com/";
const ORA_NAMES = {
    "canadian-kitchen": "Canadian Kitchen, 1911–1915", "ye-old-american": "Old American cookbooks, 1796–1896",
    "louisiana-creole": "Louisiana Creole Kitchen", "victorian-britain": "Mrs Beeton, 1861", "australian-table": "Australian Table, 1864–1930",
    "jewish-kitchen": "Jewish Kitchen", "indian-kitchen": "Indian Kitchen, 1880–1900", "filipino-kitchen": "Manila Cook Book, 1919",
    "ottoman-turkish": "Turkish Cookery Book, 1864", "chinese-kitchen": "Chinese Kitchen, 1911–1917", "japanese-kitchen": "Japanese Kitchen, 1914",
    "west-indies": "West Indies Kitchen, 1900"
};
export const LIBRARY = [
    { name: "Based Cooking", raw: GH + "lukesmithxyz/based.cooking/master/content/", page: "https://github.com/lukesmithxyz/based.cooking/blob/master/content/",
      credit: "Recipe from <a href='https://based.cooking' target='_blank' rel='noopener'>Based Cooking</a> (public domain)." },
    { name: "Public Domain Recipes", raw: GH + "ronaldl29/public-domain-recipes/main/content/", page: "https://github.com/ronaldl29/public-domain-recipes/blob/main/content/",
      credit: "Recipe from <a href='https://publicdomainrecipes.com' target='_blank' rel='noopener'>Public Domain Recipes</a> (public domain)." },
    { name: "Open Recipe Archive", raw: GH + "AdamBouhmad/open-recipe-archive/main/collections/", page: "https://github.com/AdamBouhmad/open-recipe-archive/blob/main/collections/",
      credit: "Old-time recipe from a public-domain cookbook, through the <a href='https://github.com/AdamBouhmad/open-recipe-archive' target='_blank' rel='noopener'>Open Recipe Archive</a>. Old recipes can use old measures, so read it through first." },
    { name: "Chowdown", raw: GH + "clarklab/chowdown/master/_recipes/", page: "https://github.com/clarklab/chowdown/blob/master/_recipes/",
      credit: "Recipe from <a href='https://github.com/clarklab/chowdown' target='_blank' rel='noopener'>Chowdown</a> (public domain)." },
    { name: "Wickham family recipes", raw: GH + "hadley/recipes/master/recipes/", page: "https://github.com/hadley/recipes/blob/master/recipes/",
      credit: "Recipe from the <a href='https://github.com/hadley/recipes' target='_blank' rel='noopener'>Wickham family recipes</a> (CC BY 4.0)." },
    { name: "Sandwich Zone", raw: GH + "Sandwich-Zone/sandwiches/master/", page: "https://github.com/Sandwich-Zone/sandwiches/blob/master/",
      credit: "Recipe from <a href='https://github.com/Sandwich-Zone/sandwiches' target='_blank' rel='noopener'>Sandwich Zone</a> (CC0)." }
];
let libIndex = null;
function loadLibrary() {
    if (!libIndex) libIndex = getJson(new URL("library-index.json", import.meta.url).href, 20000)
        .then(d => { d.items.forEach(it => { it.low = it[0].toLowerCase(); }); return d; })
        .catch(e => { libIndex = null; throw e; });
    return libIndex;
}
// "lib-<source>-<path>", with "~" for "/" and the Open Recipe Archive's collection number first.
function libId(it) { return "lib-" + it[1] + "-" + (it[1] === 2 ? it[3] + "-" : "") + it[2].replace(/\//g, "~"); }

// A cuisine word finds that old cookbook's recipes, whose titles rarely say "Canadian" or "Creole".
const CUISINE_BOOKS = {
    canadian: "canadian-kitchen", canada: "canadian-kitchen", american: "ye-old-american", creole: "louisiana-creole",
    cajun: "louisiana-creole", british: "victorian-britain", english: "victorian-britain", australian: "australian-table",
    jewish: "jewish-kitchen", indian: "indian-kitchen", filipino: "filipino-kitchen", turkish: "ottoman-turkish",
    chinese: "chinese-kitchen", japanese: "japanese-kitchen", caribbean: "west-indies", jamaican: "west-indies"
};
const STOP = new Set(["and", "with", "the", "of", "a", "in", "recipe", "recipes"]);

export async function searchLibrary(q) {
    const d = await loadLibrary();
    const words = q.toLowerCase().split(/[^a-z0-9']+/).filter(w => w.length >= 2 && !STOP.has(w));
    if (!words.length) return [];
    const phrase = q.toLowerCase().trim();
    let hits = d.items.filter(it => words.every(w => titleHasWord(it.low, w)));
    const book = words.length === 1 && CUISINE_BOOKS[words[0]];
    if (book) {
        // a spread of that cookbook's recipes (every nth one), not just the ones starting with "A"
        const ci = d.ora.indexOf(book);
        const inBook = d.items.filter(it => it[1] === 2 && it[3] === ci && !hits.includes(it));
        const step = Math.max(1, Math.floor(inBook.length / 30));
        hits = hits.concat(inBook.filter((it, i) => i % step === 0).slice(0, 30));
    }
    // modern collections first, then titles that start with or contain the whole search
    const rank = it => (it[1] === 2 ? 4 : 0) + (it.low.startsWith(phrase) ? 0 : it.low.includes(phrase) ? 1 : 2) + it.low.length / 1000;
    return hits.sort((a, b) => rank(a) - rank(b)).slice(0, 40).map(it => ({
        id: libId(it), title: it[0], image: "",
        source: it[1] === 2 ? ORA_NAMES[d.ora[it[3]]] || "Old cookbook" : LIBRARY[it[1]].name,
        href: "#/x/" + libId(it)
    }));
}

async function libRecipe(id) {
    const m = /^lib-(\d+)-(.+)$/.exec(id);
    if (!m || !LIBRARY[+m[1]]) throw new Error("not found");
    const src = LIBRARY[+m[1]];
    let p = m[2];
    if (+m[1] === 2) {
        const d = await loadLibrary();
        const k = p.indexOf("-");
        p = d.ora[+p.slice(0, k)] + "/recipes/" + p.slice(k + 1);
    }
    p = p.replace(/~/g, "/");
    const res = await fetch(src.raw + p.split("/").map(encodeURIComponent).join("/") + ".md");
    if (!res.ok) throw new Error("HTTP " + res.status);
    const md = await res.text();
    const r = recipeFromMarkdown(md, p.split("/").pop().replace(/[-_]/g, " "));
    const img = /!\[[^\]]*\]\((\/pix\/[^)\s]+)\)/.exec(md);   // based.cooking pictures
    if (img && +m[1] <= 1) r.image = src.raw.replace(/content\/$/, "static") + img[1];
    r.source = src.page + p.split("/").map(encodeURIComponent).join("/") + ".md";
    return r;
}

// One recipe from any of these, by its id ("plate-slug", "cl-123", "drink-123").
export async function extRecipe(id) {
    if (cache[id]) return cache[id];
    let r;
    if (id.startsWith("plate-")) r = recipeFromMyPlate(await getJson(PLATE + "/" + encodeURIComponent(id.slice(6))));
    else if (id.startsWith("cl-")) r = recipeFromCooklang(await getJson(COOKLANG + "recipes/" + encodeURIComponent(id.slice(3))));
    else if (id.startsWith("drink-")) {
        const d = await getJson(DRINKS + "lookup.php?i=" + encodeURIComponent(id.slice(6)));
        r = recipeFromDrink(d.drinks && d.drinks[0]);
    }
    else if (id.startsWith("lib-")) r = await libRecipe(id);
    else if (id.startsWith("tasty-")) r = recipeFromTasty(await tasty("recipes/get-more-info?id=" + encodeURIComponent(id.slice(6))));
    if (!r) throw new Error("not found");
    cache[id] = normalize(Object.assign(r, { id }));
    return cache[id];
}

export const EXT_CREDITS = {
    plate: "Recipe from the USDA MyPlate Kitchen (public domain), via <a href='https://myplate.food' target='_blank' rel='noopener'>myplate.food</a>.",
    cl: "Recipe shared by a home cook through the <a href='https://recipes.cooklang.org' target='_blank' rel='noopener'>Cooklang Federation</a>.",
    tasty: "Recipe from <a href='https://tasty.co' target='_blank' rel='noopener'>Tasty</a>.",
    drink: "Drink from <a href='https://www.thecocktaildb.com' target='_blank' rel='noopener'>TheCocktailDB</a>."
};

export const hasSpoonacular = () => spoonUsed;

// Everything at once. Each source that answers adds its results; one failing doesn't stop the rest.
export async function searchAll(q) {
    const results = await Promise.allSettled([searchMealDb(q), searchWikibooks(q), searchSpoonacular(q), searchMyPlate(q), searchCooklang(q), searchDrinks(q), searchTasty(q), searchLibrary(q)]);
    if (results.every(r => r.status === "rejected")) return null;
    const lists = results.map(r => r.status === "fulfilled" ? r.value : []);
    // take turns between sources so each shows near the top
    const out = [];
    const longest = Math.max(...lists.map(l => l.length));
    for (let i = 0; i < longest; i++) lists.forEach(l => { if (l[i]) out.push(l[i]); });
    return out;
}

export function cached(id) { return cache[id] || null; }

// Safe in a web address and as a database key.
export function wikiId(name) { return "wiki-" + String(name).replace(/[^A-Za-z0-9]+/g, "_"); }

export async function wikiRecipe(name) {
    const id = wikiId(name);
    if (cache[id]) return cache[id];
    const d = await getJson(WIKI + "?action=parse&format=json&origin=*&redirects=1&prop=wikitext&page=" + encodeURIComponent("Cookbook:" + name));
    if (!d.parse) throw new Error("not found");
    const url = "https://en.wikibooks.org/wiki/" + encodeURIComponent(("Cookbook:" + name).replace(/ /g, "_"));
    const r = recipeFromWikitext(d.parse.title, d.parse.wikitext && d.parse.wikitext["*"], url);
    try {
        const img = await getJson(WIKI + "?action=query&format=json&origin=*&prop=pageimages&piprop=thumbnail&pithumbsize=800&titles=" + encodeURIComponent(d.parse.title));
        const p = Object.values((img.query && img.query.pages) || {})[0];
        if (p && p.thumbnail) r.image = p.thumbnail.source;
    } catch (e) { /* no picture */ }
    cache[id] = normalize(Object.assign(r, { id }));
    return cache[id];
}

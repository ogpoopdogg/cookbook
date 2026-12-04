// Recipe ideas from free recipe libraries, searched together:
//   TheMealDB  (free test key "1"): by name, each word, category, cuisine and main ingredient
//   Wikibooks Cookbook (no key; CORS with origin=*): thousands of community recipes, CC BY-SA
//   spoonacular (free key, 50 points a day)
//   forkify (no key, about 100 requests an hour): recipes from food blogs and big recipe sites, with
//     ingredients and the original web page. The steps are read from that page when it can be reached.
import { recipeFromMeal, recipeFromWikitext, recipeFromSpoon } from "./parse.js";
import { normalize } from "./store.js";
import { fetchRecipe } from "./fetcher.js";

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
    return words.reduce((n, w) => n + (t.includes(singular(w)) ? 1 : 0), 0);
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

// ---------- forkify ----------
const FORK = "https://forkify-api.jonas.io/api/v2/recipes";
const FRACTIONS = { 0.25: "¼", 0.5: "½", 0.75: "¾", 0.33: "⅓", 0.67: "⅔" };
function amount(n) {
    if (typeof n !== "number" || !n) return "";
    const whole = Math.floor(n), part = Math.round((n - whole) * 100) / 100;
    if (!part) return String(whole);
    if (!FRACTIONS[part]) return String(Math.round(n * 100) / 100);
    return (whole ? whole + " " : "") + FRACTIONS[part];
}

export async function searchForkify(q) {
    const get = term => getJson(FORK + "?search=" + encodeURIComponent(term), 8000).then(d => (d.data && d.data.recipes) || []);
    let list = await get(q);
    // It only knows single words like "pizza" or "chicken", so try the main word too.
    if (!list.length) {
        const words = q.toLowerCase().split(/\s+/).filter(w => w.length >= 3);
        if (words.length > 1) list = await get(words[words.length - 1]);
    }
    return list.map(r => ({ id: "fork-" + r.id, title: r.title, image: r.image_url || "", source: r.publisher || "forkify", href: "#/fork/" + r.id }));
}

export async function forkRecipe(id) {
    const key = "fork-" + id;
    if (cache[key]) return cache[key];
    const d = await getJson(FORK + "/" + encodeURIComponent(id));
    const f = (d.data && d.data.recipe) || {};
    let r = {
        title: f.title || "", image: f.image_url || "", source: f.source_url || "",
        servings: f.servings ? String(f.servings) : "", totalTime: f.cooking_time ? f.cooking_time + " min" : "",
        ingredients: (f.ingredients || []).map(i => [amount(i.quantity), i.unit, i.description].filter(Boolean).join(" ")).filter(Boolean),
        steps: [], notes: ""
    };
    // Steps aren't in forkify, so read them from the recipe's own page.
    if (r.source) {
        try {
            const page = await fetchRecipe(r.source);
            if (page && page.steps && page.steps.length) {
                r.steps = page.steps;
                if (page.ingredients && page.ingredients.length >= r.ingredients.length) r.ingredients = page.ingredients;
            }
        } catch (e) { /* page couldn't be read */ }
    }
    if (!r.steps.length && r.source) r.notes = "The cooking steps are on the original website: " + r.source;
    cache[key] = normalize(Object.assign(r, { id: key }));
    return cache[key];
}

export const hasSpoonacular = () => spoonUsed;

// Everything at once. Each source that answers adds its results; one failing doesn't stop the rest.
export async function searchAll(q) {
    const results = await Promise.allSettled([searchMealDb(q), searchWikibooks(q), searchSpoonacular(q), searchForkify(q)]);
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

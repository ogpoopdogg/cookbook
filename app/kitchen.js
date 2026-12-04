// Ingredient amounts: reading them ("1 1/2 cups flour"), scaling them for more or fewer servings,
// and adding them up for the shopping list ("2 onions" + "1 onion" = "3 onions").
// Also matching recipes to the ingredients someone has ("What can I make?").
import { titleHasWord } from "./parse.js";

const GLYPH = { "½": 1 / 2, "¼": 1 / 4, "¾": 3 / 4, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8, "⅕": 1 / 5, "⅖": 2 / 5, "⅗": 3 / 5, "⅘": 4 / 5, "⅙": 1 / 6, "⅚": 5 / 6 };
const G = Object.keys(GLYPH).join("");
const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12, half: 0.5 };
const NUM = "(?:\\d+\\s+\\d+\\s*/\\s*\\d+|\\d+\\s*/\\s*\\d+|\\d*\\.\\d+|\\d+\\s*[" + G + "]|\\d+|[" + G + "]|(?:" + Object.keys(WORDNUM).join("|") + ")(?![a-z]))";
const LEAD = new RegExp("^\\s*(" + NUM + ")(?:\\s*(?:-|–|—|to|or)\\s*(" + NUM + "))?", "i");

export function parseNumber(s) {
    s = String(s || "").trim().toLowerCase();
    if (WORDNUM[s] != null) return WORDNUM[s];
    let m;
    if ((m = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(s))) return +m[1] + m[2] / m[3];
    if ((m = /^(\d+)\s*\/\s*(\d+)$/.exec(s))) return m[2] > 0 ? m[1] / m[2] : NaN;
    if ((m = new RegExp("^(\\d+)\\s*([" + G + "])$").exec(s))) return +m[1] + GLYPH[m[2]];
    if (GLYPH[s] != null) return GLYPH[s];
    return parseFloat(s);
}

// unit name → [family, size in that family's base unit, system]
// volume base: teaspoon; mass base: gram
const UNITS = {
    tsp: ["vol", 1, "us"], tbsp: ["vol", 3, "us"], cup: ["vol", 48, "us"], floz: ["vol", 6, "us"],
    pint: ["vol", 96, "us"], quart: ["vol", 192, "us"], gallon: ["vol", 768, "us"],
    ml: ["vol", 0.2029, "metric"], l: ["vol", 202.88, "metric"],
    g: ["mass", 1, "metric"], kg: ["mass", 1000, "metric"], oz: ["mass", 28.35, "us"], lb: ["mass", 453.6, "us"]
};
const UNIT_WORDS = [
    [/^(teaspoons?|tsps?\.?|t\.?)(?![a-z])/, "tsp"],
    [/^(tablespoons?|tbsps?\.?|tbls?\.?|tbs\.?)(?![a-z])/i, "tbsp"],
    [/^(fluid ounces?|fl\.? ?oz\.?)(?![a-z])/, "floz"],
    [/^(cups?|c\.)(?![a-z])/, "cup"],
    [/^(pints?|pts?\.?)(?![a-z])/, "pint"],
    [/^(quarts?|qts?\.?)(?![a-z])/, "quart"],
    [/^(gallons?|gals?\.?)(?![a-z])/, "gallon"],
    [/^(millilit(?:er|re)s?|mls?\.?)(?![a-z])/, "ml"],
    [/^(lit(?:er|re)s?|l\.?)(?![a-z])/, "l"],
    [/^(kilograms?|kilos?|kgs?\.?)(?![a-z])/, "kg"],
    [/^(grams?|gr\.?|g\.?)(?![a-z])/, "g"],
    [/^(ounces?|oz\.?)(?![a-z])/, "oz"],
    [/^(pounds?|lbs?\.?)(?![a-z])/, "lb"]
];
// Things counted in pieces of something: kept as their own word ("2 cloves garlic").
const COUNT_UNITS = ["clove", "can", "tin", "jar", "slice", "stick", "package", "packet", "pack", "bag", "box", "bottle", "bunch",
    "sprig", "piece", "head", "stalk", "handful", "pinch", "dash", "sheet", "fillet", "rasher", "strip", "cube", "drop", "loaf", "envelope", "container"];
const COUNT_RE = new RegExp("^(" + COUNT_UNITS.join("|") + ")(s|es)?(?![a-z])", "i");

const PLURAL_UNIT = { tsp: ["teaspoon", "teaspoons"], tbsp: ["tablespoon", "tablespoons"], cup: ["cup", "cups"], floz: ["fl oz", "fl oz"],
    pint: ["pint", "pints"], quart: ["quart", "quarts"], gallon: ["gallon", "gallons"], ml: ["ml", "ml"], l: ["L", "L"],
    g: ["g", "g"], kg: ["kg", "kg"], oz: ["oz", "oz"], lb: ["lb", "lb"] };
const SHORT = { tsp: "tsp", tbsp: "tbsp" };

// "1 1/2 cups flour, sifted" → { qty: 1.5, qty2: null, unit: "cup", unitText: "cups", rest: "flour, sifted", numText: "1 1/2" }
export function parseAmount(line) {
    const s = String(line || "").replace(/\s+/g, " ").trim();
    const out = { qty: null, qty2: null, unit: "", unitText: "", rest: s, numText: "" };
    const m = LEAD.exec(s);
    if (!m) return out;
    const q = parseNumber(m[1]);
    if (!isFinite(q)) return out;
    out.qty = q;
    out.qty2 = m[2] ? parseNumber(m[2]) : null;
    if (!isFinite(out.qty2)) out.qty2 = null;
    out.numText = m[0].trim();
    let rest = s.slice(m[0].length).replace(/^\s*[-–]?\s*/, "");
    // "1 (14 oz) can tomatoes": the part in brackets stays with the unit
    let pre = "";
    const br = /^(\([^)]*\)\s*)/.exec(rest);
    if (br) { pre = br[1]; rest = rest.slice(br[1].length); }
    let um = null, unit = "";
    for (const [re, u] of UNIT_WORDS) {
        // a capital T alone means tablespoon, small t teaspoon
        if (u === "tsp" && /^T\.?(?![a-z])/.test(rest)) continue;
        if ((um = re.exec(u === "tbsp" ? rest : rest.toLowerCase()) || (u === "tbsp" && /^T\.?(?![a-z])/.exec(rest)))) { unit = u; break; }
    }
    if (!um) { const cm = COUNT_RE.exec(rest); if (cm) { um = cm; unit = cm[1].toLowerCase(); } }
    if (um) {
        out.unit = unit;
        out.unitText = pre + rest.slice(0, um[0].length);
        rest = rest.slice(um[0].length);
    } else if (pre) rest = pre + rest;
    out.rest = rest.replace(/^\s*(of\s+)?/i, "").trim();
    return out;
}

// 1.5 → "1½", 0.333 → "⅓", 2.4 → "2.4", 250 → "250"
const NICE = [[0, ""], [1 / 8, "⅛"], [1 / 4, "¼"], [1 / 3, "⅓"], [3 / 8, "⅜"], [1 / 2, "½"], [5 / 8, "⅝"], [2 / 3, "⅔"], [3 / 4, "¾"], [7 / 8, "⅞"], [1, ""]];
export function formatQty(n, unit) {
    if (!isFinite(n) || n <= 0) return "";
    if (unit === "g" || unit === "ml" || n >= 20) return String(Math.round(n));
    let whole = Math.floor(n), frac = n - whole, best = NICE[0];
    NICE.forEach(f => { if (Math.abs(frac - f[0]) < Math.abs(frac - best[0])) best = f; });
    if (Math.abs(frac - best[0]) > 0.04) return String(Math.round(n * 10) / 10);
    if (best[0] === 1) { whole += 1; best = NICE[0]; }
    return whole ? whole + best[1] : best[1] || "0";
}

function unitLabel(unit, unitText, qty) {
    if (!unit) return "";
    const many = qty > 1;
    if (PLURAL_UNIT[unit]) {
        // keep the cook's own short form (tsp, Tbsp) when they used one
        if (SHORT[unit] && unitText && !/spoon/i.test(unitText)) return unitText.replace(/\.$/, "").replace(/s$/, "");
        return PLURAL_UNIT[unit][many ? 1 : 0];
    }
    const pre = (/^\([^)]*\)\s*/.exec(unitText || "") || [""])[0];
    return pre + (many ? plural(unit) : unit);
}

// Scale one ingredient line: scaleLine("1 1/2 cups flour", 2) → "3 cups flour"
export function scaleLine(line, factor) {
    if (!factor || factor === 1) return line;
    const a = parseAmount(line);
    if (a.qty == null) return line;
    // things counted whole (eggs, onions, cans) go to the nearest half: "2½ eggs", never "2.2 eggs"
    const whole = v => UNITS[a.unit] ? v : Math.max(0.5, Math.round(v * 2) / 2);
    const q = whole(a.qty * factor), q2 = a.qty2 != null ? whole(a.qty2 * factor) : null;
    const num = formatQty(q, a.unit) + (q2 != null ? "–" + formatQty(q2, a.unit) : "");
    const u = a.unit ? unitLabel(a.unit, a.unitText, q2 || q) : "";
    let rest = a.rest;
    if (!a.unit && (q2 || q) > 1 && (a.qty2 || a.qty) <= 1) rest = changeFirstNoun(rest, plural);
    if (!a.unit && (q2 || q) <= 1 && (a.qty2 || a.qty) > 1) rest = changeFirstNoun(rest, singular);
    return [num, u, rest].filter(Boolean).join(" ");
}

// ---------- words ----------
export function singular(w) {
    w = String(w || "");
    if (/(ss|us|is)$/i.test(w)) return w;
    if (/ies$/i.test(w) && w.length > 4) return w.slice(0, -3) + "y";
    if (/(tomato|potato|mango|hero)es$/i.test(w)) return w.slice(0, -2);
    if (/(ch|sh|x|z)es$/i.test(w)) return w.slice(0, -2);
    if (/leaves$/i.test(w)) return w.slice(0, -6) + "leaf";
    if (/s$/i.test(w) && w.length > 3) return w.slice(0, -1);
    return w;
}
export function plural(w) {
    w = String(w || "");
    if (!w || /s$/i.test(w)) return w;
    if (/[^aeiou]y$/i.test(w)) return w.slice(0, -1) + "ies";
    if (/(tomato|potato|mango)$/i.test(w)) return w + "es";
    if (/(ch|sh|x|z)$/i.test(w)) return w + "es";
    if (/leaf$/i.test(w)) return w.slice(0, -4) + "leaves";
    return w + "s";
}
// "onion, chopped" → "onions, chopped"; "egg" → "eggs" (or back again with singular)
function changeFirstNoun(rest, fn) {
    const m = /^([a-z][a-z\s-]*?)([,(]|\s+(?:to|for|or|and)\s|$)/i.exec(rest);
    if (!m) return rest;
    const words = m[1].trim().split(" ");
    if (words.length > 3 || /^(salt|pepper|water|oil|flour|sugar|butter|milk|rice|garlic)$/i.test(words[words.length - 1])) return rest;
    words[words.length - 1] = fn(words[words.length - 1]);
    return words.join(" ") + rest.slice(m[1].trim().length);
}

const PREP = /\b(chopped|diced|minced|sliced|finely|roughly|coarsely|thinly|thickly|fresh|freshly|large|small|medium|extra[- ]large|peeled|crushed|softened|melted|beaten|divided|packed|heaping|level|halved|quartered|trimmed|rinsed|drained|cubed|grated|shredded|whole|boneless|skinless|ripe|cold|warm|hot|room temperature|lightly|well|about|approximately|optional|organic|plus more|or more|to taste|for serving|for garnish)\b/gi;

// "2 large onions, finely chopped" → "onions"
export function ingredientName(text) {
    let s = String(text || "").toLowerCase();
    s = s.replace(/\([^)]*\)/g, " ").split(/,|;| - | – /)[0];
    s = s.replace(PREP, " ").replace(/[^a-z\s'-]/g, " ").replace(/\s+/g, " ").trim();
    s = s.replace(/^(of|a|an|the)\s+/, "").replace(/\s+(of|and|or)$/, "").trim();
    return s;
}
const keyName = name => name.split(" ").map(singular).join(" ");

// ---------- shopping list ----------
// An item: { id, name, qty, unit, done, from: [recipe titles], at }
// name is the singular form ("onion"); the list shows "3 onions".
export function itemFromLine(line, factor) {
    const a = parseAmount(line);
    const name = ingredientName(a.rest) || ingredientName(line) || String(line).trim().toLowerCase();
    let qty = a.qty != null ? (a.qty2 != null ? a.qty2 : a.qty) * (factor || 1) : null;
    let unit = a.unit;
    if (!unit && qty == null && /\b(to taste|pinch|dash)\b/i.test(line)) qty = null;
    return { name: keyName(name), label: name, qty, unit };
}
function family(unit) { return UNITS[unit] ? UNITS[unit][0] : unit || ""; }
const itemKey = it => family(it.unit) + "|" + it.name;

// Put the total in a sensible unit: 6 tsp → 2 tbsp, 1200 g → 1.2 kg, 20 oz → 1¼ lb.
function tidyUnit(qty, unit) {
    const u = UNITS[unit];
    if (!u || qty == null) return [qty, unit];
    const base = qty * u[1];
    let pick;
    if (u[0] === "vol" && u[2] === "us") pick = base >= 12 ? "cup" : base >= 3 ? "tbsp" : "tsp";
    else if (u[0] === "vol") pick = base >= 1000 * 0.2029 ? "l" : "ml";
    else if (u[2] === "us") pick = base >= 453.6 ? "lb" : "oz";
    else pick = base >= 1000 ? "kg" : "g";
    // don't turn 1½ tbsp into ⅛ cup and the like: only move up when it reads as a nice amount
    const q = base / UNITS[pick][1];
    if (pick !== unit && UNITS[pick][1] > u[1] && formatQty(q, pick).includes(".")) return [qty, unit];
    return [q, pick];
}

// Add recipe lines into the list, combining with what's there. Returns the new items map.
export function addToList(items, lines, from, factor) {
    const out = Object.assign({}, items);
    const byKey = {};
    Object.values(out).forEach(it => { if (!it.done) byKey[itemKey(it)] = it.id; });
    let added = 0;
    lines.forEach(line => {
        if (!String(line).trim() || /:$/.test(String(line).trim())) return;  // a heading like "For the sauce:"
        const it = itemFromLine(line, factor);
        if (!it.name) return;
        const k = itemKey(it), have = byKey[k] && out[byKey[k]];
        added++;
        if (have) {
            const next = Object.assign({}, have, { from: uniq((have.from || []).concat(from ? [from] : [])) });
            if (it.qty != null) {
                if (have.qty == null) { next.qty = it.qty; next.unit = it.unit; }
                else if (have.unit === it.unit) next.qty = have.qty + it.qty;
                else if (UNITS[have.unit] && UNITS[it.unit]) next.qty = have.qty + it.qty * UNITS[it.unit][1] / UNITS[have.unit][1];
                [next.qty, next.unit] = tidyUnit(next.qty, next.unit);
            }
            out[have.id] = next;
        } else {
            const id = "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            out[id] = { id, name: it.name, label: it.label, qty: it.qty, unit: it.unit, done: false, from: from ? [from] : [], at: Date.now() + added };
            byKey[k] = id;
        }
    });
    return out;
}
const uniq = a => [...new Set(a)];

export function itemText(it) {
    if (it.text) return it.text;   // typed in by hand
    if (it.qty == null) return it.label || it.name;
    const q = formatQty(it.qty, it.unit);
    if (it.unit) return q + " " + unitLabel(it.unit, "", it.qty) + " " + (it.label || it.name);
    return q + " " + (it.qty > 1 ? it.name.replace(/[a-z]+$/i, plural) : it.name);
}

// ---------- tidying data from storage / Firebase (Firebase drops empty lists and nulls) ----------
const vals = v => Array.isArray(v) ? v.filter(x => x != null) : v && typeof v === "object" ? Object.values(v) : [];
export function cleanShop(v) {
    const items = {};
    vals(v && v.items).forEach(it => {
        if (!it || !it.id) return;
        items[it.id] = { id: String(it.id), name: String(it.name || ""), label: String(it.label || ""), text: String(it.text || ""), qty: typeof it.qty === "number" && isFinite(it.qty) ? it.qty : null,
            unit: String(it.unit || ""), done: !!it.done, from: vals(it.from).map(String), at: Number(it.at) || 0 };
    });
    return { items };
}
export function cleanPlan(v) {
    const days = {};
    const cutoff = dayKey(new Date(Date.now() - 21 * 864e5));
    Object.entries((v && v.days) || {}).forEach(([d, ids]) => {
        const list = vals(ids).map(String).filter(Boolean);
        if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d >= cutoff && list.length) days[d] = list;
    });
    return { days };
}
export function cleanPantry(v) {
    return { have: uniq(vals(v && v.have).map(x => String(x).toLowerCase().trim()).filter(Boolean)).slice(0, 60) };
}
export function dayKey(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// ---------- what can I make? ----------
const STAPLES = /^(salt|kosher salt|sea salt|pepper|black pepper|salt and pepper|salt and black pepper|water|ice|oil|olive oil|vegetable oil|canola oil|cooking spray|ice cube)$/;

// How well a recipe fits what she has: { have, total, missing: [names] }
export function matchRecipe(ingredients, have) {
    let got = 0, total = 0;
    const missing = [];
    (ingredients || []).forEach(line => {
        if (/:$/.test(String(line).trim())) return;
        const name = ingredientName(parseAmount(line).rest);
        if (!name || STAPLES.test(name)) return;
        total++;
        if (have.some(h => titleHasWord(name, h) || titleHasWord(h, name))) got++;
        else missing.push(name);
    });
    return { have: got, total, missing };
}

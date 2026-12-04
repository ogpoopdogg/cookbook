// Turning web pages, pasted text and TheMealDB meals into our recipe shape.
// No browser-only APIs here, so the same file runs in the app and in the Node tests.
//
// A recipe: { id, title, ingredients: [string], steps: [string], notes, image, source, servings,
//             totalTime, favorite, createdAt, updatedAt }

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", deg: "°", frac12: "½", frac14: "¼", frac34: "¾", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…", eacute: "é", egrave: "è", ntilde: "ñ", reg: "®", trade: "™", copy: "©" };

export function decodeEntities(s) {
    return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, function (m, code) {
        if (code[0] === "#") {
            const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
            return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
        }
        const v = ENTITIES[code.toLowerCase()];
        return v === undefined ? m : v;
    });
}

// Plain text from a bit of HTML: tags out, entities decoded, spaces tidied.
export function cleanText(s) {
    if (s == null) return "";
    let t = String(s)
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|li|div|h\d)>/gi, "\n")
        .replace(/<[^>]*>/g, "");
    t = decodeEntities(decodeEntities(t)); // some sites encode twice (&amp;frac12;)
    return t.replace(/[ \t\u00a0]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

function oneLine(s) {
    return cleanText(s).replace(/\s*\n\s*/g, " ").trim();
}

function asArray(v) {
    if (v == null) return [];
    return Array.isArray(v) ? v : [v];
}

function hasType(node, type) {
    if (!node || typeof node !== "object") return false;
    return asArray(node["@type"]).some(function (t) { return String(t).toLowerCase() === type.toLowerCase() || String(t).toLowerCase().endsWith("/" + type.toLowerCase()); });
}

// Every object in a JSON-LD blob, following @graph, arrays and nested values.
function walk(node, out, depth) {
    if (depth > 12 || node == null || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach(function (n) { walk(n, out, depth + 1); }); return; }
    out.push(node);
    Object.keys(node).forEach(function (k) {
        const v = node[k];
        if (v && typeof v === "object") walk(v, out, depth + 1);
    });
}

// The JSON-LD script blocks in a page's HTML.
export function jsonLdBlocks(html) {
    const blocks = [];
    const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = re.exec(html))) {
        let raw = m[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, "").replace(/^\/\*[\s\S]*?\*\//, "");
        try { blocks.push(JSON.parse(raw)); continue; } catch (e) { /* try a gentler parse */ }
        try { blocks.push(JSON.parse(raw.replace(/[\u0000-\u001f]+/g, " "))); } catch (e) { /* skip a broken block */ }
    }
    return blocks;
}

export function findRecipeNode(html) {
    const nodes = [];
    jsonLdBlocks(html).forEach(function (b) { walk(b, nodes, 0); });
    return nodes.find(function (n) { return hasType(n, "Recipe"); }) || null;
}

// recipeInstructions can be a string, a list of strings, HowToStep objects, or HowToSection objects
// holding steps. Section names become their own line ("For the sauce:").
export function instructionSteps(v) {
    const steps = [];
    function add(item) {
        if (item == null) return;
        if (typeof item === "string") {
            splitSteps(cleanText(item)).forEach(function (s) { steps.push(s); });
            return;
        }
        if (Array.isArray(item)) { item.forEach(add); return; }
        if (typeof item === "object") {
            if (hasType(item, "HowToSection") || (item.itemListElement && !item.text)) {
                const name = oneLine(item.name || "");
                if (name) steps.push(name.replace(/:?$/, ":"));
                add(item.itemListElement);
                return;
            }
            const text = item.text || item.description || item.name;
            if (text) add(String(text));
            else if (item.itemListElement) add(item.itemListElement);
        }
    }
    add(v);
    return steps.filter(Boolean);
}

// One block of instruction text into steps: by line, or by numbers ("1. ... 2. ..."),
// or by sentences when a site crammed it all into one paragraph.
export function splitSteps(text) {
    let t = String(text || "").replace(/\r/g, "").trim();
    if (!t) return [];
    let parts = t.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length === 1) {
        const numbered = t.split(/\s*(?:^|\s)(?:step\s*)?\d{1,2}[.)]\s+(?=[A-Z])/i).map(function (s) { return s.trim(); }).filter(Boolean);
        if (numbered.length > 1) parts = numbered;
    }
    if (parts.length === 1 && t.length > 260) {
        const sentences = t.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) || [t];
        parts = [];
        let cur = "";
        sentences.forEach(function (s) {
            s = s.trim();
            if (!s) return;
            if (cur && (cur + " " + s).length > 180) { parts.push(cur); cur = s; }
            else cur = cur ? cur + " " + s : s;
        });
        if (cur) parts.push(cur);
    }
    return parts
        .map(function (s) { return s.replace(/^(?:step\s*)?\d{1,2}[.):]\s*/i, "").replace(/^[-•*▢☐]\s*/, "").trim(); })
        .filter(function (s) { return s && !/^step\s*\d+$/i.test(s); });
}

// ISO 8601 durations like PT1H30M into "1 hr 30 min".
export function isoDuration(v) {
    const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:[\d.]+S)?)?$/i.exec(String(v || "").trim());
    if (!m) return "";
    let mins = (parseInt(m[1] || 0, 10) * 24 + parseInt(m[2] || 0, 10)) * 60 + parseInt(m[3] || 0, 10);
    if (!mins) return "";
    const h = Math.floor(mins / 60), mm = mins % 60;
    return [h ? h + " hr" : "", mm ? mm + " min" : ""].filter(Boolean).join(" ");
}

function imageUrl(v) {
    for (const item of asArray(v)) {
        if (typeof item === "string" && item) return item;
        if (item && typeof item === "object") {
            const u = item.url || item.contentUrl || item["@id"];
            if (typeof u === "string" && /^https?:/.test(u)) return u;
        }
    }
    return "";
}

function yieldText(v) {
    const list = asArray(v).map(function (x) { return oneLine(x); }).filter(Boolean);
    if (!list.length) return "";
    const words = list.find(function (x) { return /\D/.test(x); });
    return words || list[0] + " servings";
}

export function recipeFromNode(node, sourceUrl) {
    if (!node) return null;
    const title = oneLine(node.name || node.headline || "");
    const ingredients = asArray(node.recipeIngredient || node.ingredients).map(oneLine).filter(Boolean);
    const steps = instructionSteps(node.recipeInstructions);
    if (!title && !ingredients.length && !steps.length) return null;
    return {
        title: title || "Saved recipe",
        ingredients,
        steps,
        notes: "",
        image: imageUrl(node.image),
        source: sourceUrl || "",
        servings: yieldText(node.recipeYield),
        totalTime: isoDuration(node.totalTime) || isoDuration(node.cookTime)
    };
}

// The best recipe we can find in a page's HTML: JSON-LD first, then the page's own title and
// its ingredient and instruction lists as a last try.
export function recipeFromHtml(html, sourceUrl) {
    const fromLd = recipeFromNode(findRecipeNode(html), sourceUrl);
    if (fromLd && (fromLd.ingredients.length || fromLd.steps.length)) return fromLd;
    const micro = recipeFromMicrodata(html, sourceUrl);
    if (micro) return micro;
    return null;
}

// Older sites mark recipes up with itemprop attributes instead of JSON-LD.
function recipeFromMicrodata(html, sourceUrl) {
    if (!/itemprop\s*=\s*["']?(recipeIngredient|ingredients)/i.test(html)) return null;
    function all(prop) {
        const re = new RegExp("<([a-z0-9]+)[^>]*itemprop\\s*=\\s*[\"']?" + prop + "[\"']?[^>]*>([\\s\\S]*?)</\\1>", "gi");
        const out = [];
        let m;
        while ((m = re.exec(html))) out.push(m[2]);
        return out;
    }
    const title = oneLine((all("name")[0]) || (/<title>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || "");
    const ingredients = all("recipeIngredient").concat(all("ingredients")).map(oneLine).filter(Boolean);
    const steps = [];
    all("recipeInstructions").forEach(function (block) { splitSteps(cleanText(block)).forEach(function (s) { steps.push(s); }); });
    if (!ingredients.length && !steps.length) return null;
    return { title: title || "Saved recipe", ingredients, steps, notes: "", image: "", source: sourceUrl || "", servings: "", totalTime: "" };
}

// The first web link in some shared or pasted text.
export function findUrl(text) {
    const m = /https?:\/\/[^\s<>"'”’)]+/i.exec(String(text || ""));
    return m ? m[0].replace(/[.,;!?]+$/, "") : "";
}

// Recipe text pasted or typed in one go. Finds the title, an "Ingredients" part and a
// "Directions/Instructions/Method/Steps" part. Without headings, short lines that start with an
// amount count as ingredients and the rest as steps.
export function recipeFromText(text) {
    const lines = String(text || "").replace(/\r/g, "").split("\n").map(function (s) { return s.trim(); });
    const nonEmpty = lines.filter(Boolean);
    if (!nonEmpty.length) return null;
    const ING = /^(ingredients?|what you(?:'|’)ll need|you will need)\s*:?$/i;
    const DIR = /^(directions?|instructions?|method|steps|preparation|how to make it)\s*:?$/i;
    const NOTE = /^(notes?|tips?)\s*:?$/i;
    let title = "", section = "", ingredients = [], steps = [], notes = [], loose = [];
    nonEmpty.forEach(function (line, i) {
        if (ING.test(line)) { section = "ing"; return; }
        if (DIR.test(line)) { section = "dir"; return; }
        if (NOTE.test(line)) { section = "note"; return; }
        if (!title && !section && i === 0) { title = line.replace(/^#+\s*/, ""); return; }
        const clean = line.replace(/^[-•*▢☐]\s*/, "");
        if (section === "ing") ingredients.push(clean);
        else if (section === "dir") splitSteps(clean).forEach(function (s) { steps.push(s); });
        else if (section === "note") notes.push(clean);
        else loose.push(clean);
    });
    if (!ingredients.length && !steps.length) {
        const AMOUNT = /^([\d½¼¾⅓⅔⅛]|a\s|an\s|one\s|two\s|three\s|pinch|dash|salt|pepper)/i;
        loose.forEach(function (l) {
            if (l.length <= 60 && AMOUNT.test(l) && !/[.!?]$/.test(l)) ingredients.push(l);
            else splitSteps(l).forEach(function (s) { steps.push(s); });
        });
    } else if (loose.length) {
        notes = loose.concat(notes);
    }
    return { title: title || "My recipe", ingredients, steps, notes: notes.join("\n"), image: "", source: "", servings: "", totalTime: "" };
}

// A TheMealDB meal (strMeal, strInstructions, strIngredient1..20, strMeasure1..20).
export function recipeFromMeal(meal) {
    if (!meal) return null;
    const ingredients = [];
    for (let i = 1; i <= 20; i++) {
        const ing = (meal["strIngredient" + i] || "").trim();
        const mea = (meal["strMeasure" + i] || "").trim();
        if (ing) ingredients.push((mea ? mea + " " : "") + ing);
    }
    return {
        title: (meal.strMeal || "Recipe").trim(),
        ingredients,
        steps: splitSteps(meal.strInstructions || ""),
        notes: "",
        image: meal.strMealThumb || "",
        source: meal.strSource || ("https://www.themealdb.com/meal/" + meal.idMeal),
        servings: "",
        totalTime: ""
    };
}

// Times mentioned in a step, for a "start timer" button: "bake 25 to 30 minutes" → 25 min.
export function findDurations(step) {
    const out = [];
    const re = /(\d+(?:\.\d+)?|an?|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|forty-five|sixty|half an?)\s*(?:(?:-|–|to|or)\s*\d+(?:\.\d+)?\s*)?(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi;
    const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty-five": 45, sixty: 60, "half a": 0.5, "half an": 0.5 };
    let m;
    while ((m = re.exec(String(step || "")))) {
        const nWord = m[1].toLowerCase();
        const n = WORDS[nWord] !== undefined ? WORDS[nWord] : parseFloat(nWord);
        if (!n) continue;
        const unit = m[2].toLowerCase();
        const secs = /^h/.test(unit) ? n * 3600 : /^m/.test(unit) ? n * 60 : n;
        if (secs >= 10 && secs <= 24 * 3600 && !out.some(function (d) { return d.seconds === secs; })) {
            out.push({ seconds: Math.round(secs), label: m[0].trim() });
        }
    }
    return out.slice(0, 3);
}

// A spoken timer request: "set timer for 10 minutes", "timer 1 hour 30 minutes", "set a timer five minutes".
export function spokenTimer(said) {
    const s = String(said || "").toLowerCase();
    if (!/timer/.test(s)) return 0;
    const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };
    let total = 0;
    const re = /(\d+|[a-z]+)\s*(hours?|minutes?|mins?|seconds?)/g;
    let m;
    while ((m = re.exec(s))) {
        const n = /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : NUM[m[1]];
        if (!n) continue;
        total += /^h/.test(m[2]) ? n * 3600 : /^m/.test(m[2]) ? n * 60 : n;
    }
    if (/half an hour/.test(s)) total += 1800;
    return total;
}

// What a spoken phrase asks cooking mode to do.
export function voiceCommand(said) {
    const s = String(said || "").toLowerCase().trim();
    if (!s) return null;
    const t = spokenTimer(s);
    if (t) return { cmd: "timer", seconds: t };
    if (/\b(stop|cancel|clear)\b.*\b(timer|alarm)\b|\b(timer|alarm)\b.*\b(stop|off|cancel)\b/.test(s)) return { cmd: "stoptimer" };
    if (/\b(next|forward|continue|done|okay next)\b/.test(s)) return { cmd: "next" };
    if (/\b(back|previous|go back|last one|before)\b/.test(s)) return { cmd: "back" };
    if (/\b(repeat|read|say it again|again|what)\b/.test(s)) return { cmd: "read" };
    if (/\b(ingredients?)\b/.test(s)) return { cmd: "ingredients" };
    return null;
}

// ---------- Wikibooks Cookbook pages (wikitext) ----------
// Wiki markup to plain text: [[Cookbook:Onion|onions]] → onions, '''bold''' → bold, templates and refs removed.
export function wikiPlain(s) {
    let t = String(s || "");
    t = t.replace(/<ref[^>]*\/>/gi, "").replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
    for (let i = 0; i < 3; i++) t = t.replace(/\{\{[^{}]*\}\}/g, m => {
        // keep the number in unit templates like {{convert|350|F}}
        const p = m.slice(2, -2).split("|");
        return /^(convert|cvt)$/i.test(p[0].trim()) && p[1] ? p[1].trim() + " " + (p[2] || "").trim() : "";
    });
    t = t.replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, "");
    t = t.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, (m, a) => a.replace(/^Cookbook:/i, ""));
    t = t.replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, "$1").replace(/\[https?:\/\/[^\]]+\]/g, "");
    t = t.replace(/'''?/g, "").replace(/<[^>]+>/g, "");
    return cleanText(t);
}

export function recipeFromWikitext(title, wikitext, url) {
    const text = String(wikitext || "");
    const sections = {};
    let cur = "_top";
    text.split("\n").forEach(line => {
        const h = /^==+\s*(.*?)\s*==+\s*$/.exec(line);
        if (h) { cur = h[1].toLowerCase(); return; }
        (sections[cur] = sections[cur] || []).push(line);
    });
    const pick = re => Object.keys(sections).filter(k => re.test(k)).flatMap(k => sections[k]);
    const ingLines = pick(/ingredient/);
    const stepLines = pick(/procedure|direction|instruction|method|preparation|steps/);
    const ingredients = ingLines.filter(l => /^\*/.test(l)).map(l => wikiPlain(l.replace(/^\*+\s*/, ""))).filter(Boolean);
    let steps = stepLines.filter(l => /^[#*]/.test(l)).map(l => wikiPlain(l.replace(/^[#*:]+\s*/, ""))).filter(Boolean);
    if (!steps.length) steps = stepLines.map(wikiPlain).filter(s => s.length > 3);
    const notes = pick(/notes|tips|variations/).filter(l => /^\*/.test(l)).map(l => wikiPlain(l.replace(/^\*+\s*/, ""))).filter(Boolean).join("\n");
    const servings = (/\|\s*servings\s*=\s*([^|\n}]+)/i.exec(text) || [])[1] || "";
    const time = (/\|\s*time\s*=\s*([^|\n}]+)/i.exec(text) || [])[1] || "";
    return {
        title: String(title || "").replace(/^Cookbook:/i, "").trim() || "Recipe",
        ingredients, steps, notes,
        image: "", source: url || "", servings: wikiPlain(servings), totalTime: wikiPlain(time)
    };
}

// A spoonacular recipe (recipes/{id}/information).
export function recipeFromSpoon(d) {
    const steps = [];
    ((d && d.analyzedInstructions) || []).forEach(block => {
        if (block.name) steps.push(String(block.name).replace(/:?$/, ":"));
        (block.steps || []).forEach(st => { if (st.step) steps.push(String(st.step).trim()); });
    });
    if (!steps.length && d && d.instructions) splitSteps(cleanText(d.instructions)).forEach(st => steps.push(st));
    return {
        title: (d && d.title) || "Recipe", image: (d && d.image) || "",
        ingredients: ((d && d.extendedIngredients) || []).map(x => x.original).filter(Boolean),
        steps, notes: "",
        source: (d && (d.sourceUrl || d.spoonacularSourceUrl)) || "",
        servings: d && d.servings ? d.servings + " servings" : "",
        totalTime: d && d.readyInMinutes ? d.readyInMinutes + " min" : ""
    };
}

// ---------- more free sources ----------

// USDA MyPlate Kitchen recipe, from the myplate.food API (public domain).
export function recipeFromMyPlate(d) {
    if (!d) return null;
    return {
        title: cleanText(d.name || "Recipe"),
        ingredients: (d.ingredients || []).map(i => cleanText(i && (i.text + (i.note ? " (" + i.note + ")" : "")))).filter(Boolean),
        steps: splitSteps(d.directions || ""),
        notes: cleanText(d.notes || ""),
        image: d.image_url || "",
        source: d.canonical_url || d.recipe_url || "",
        servings: cleanText(d.yield || ""),
        totalTime: ""
    };
}

// Cooklang text ("Add @salt{1%tsp} and cook ~{5%minutes}") turned into plain steps.
export function cooklangSteps(text) {
    let t = String(text || "").replace(/\r/g, "");
    t = t.replace(/^---\n[\s\S]*?\n---\n?/, "");          // front matter
    t = t.replace(/\[-[\s\S]*?-\]/g, "");                    // block comments
    const plain = s => s
        .replace(/--.*$/gm, "")
        .replace(/[@#]&?(?:\(\d+\))?([^@#~{}\n]+?)\{[^}]*\}(?:\([^)]*\))?/g, "$1")
        .replace(/[@#]&?([\wÀ-ɏ-]+)(?:\([^)]*\))?/g, "$1")
        .replace(/~[^{}\s]*\{\s*([^}%]*?)\s*(?:%\s*([^}]*?))?\s*\}/g, (m, n, u) => (n + (u ? " " + u : "")).trim())
        .replace(/\s+/g, " ").trim();
    const steps = [];
    t.split(/\n\s*\n/).forEach(block => {
        const lines = block.split("\n").filter(l => !/^\s*>>/.test(l) && !/^\s*=+[^=]*=*\s*$/.test(l));
        const s = plain(lines.join(" "));
        if (s) splitSteps(s).forEach(x => steps.push(x));
    });
    return steps;
}

function numberText(n) {
    if (typeof n !== "number" || !n) return "";
    const fr = { 0.25: "1/4", 0.5: "1/2", 0.75: "3/4", 0.33: "1/3", 0.67: "2/3" };
    const w = Math.floor(n), p = Math.round((n - w) * 100) / 100;
    if (!p) return String(w);
    return fr[p] ? (w ? w + " " : "") + fr[p] : String(Math.round(n * 100) / 100);
}

// A recipe from the Cooklang Federation API.
export function recipeFromCooklang(d) {
    if (!d) return null;
    const front = /^---\n([\s\S]*?)\n---/.exec(String(d.content || ""));
    const src = front && /^source:\s*(https?:\/\/\S+)/m.exec(front[1]);
    const seen = new Set();
    const ingredients = (d.ingredients || []).map(i => [numberText(i.quantity), i.unit, i.name].filter(Boolean).join(" ").trim())
        .filter(x => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
    return {
        title: cleanText(d.title || "Recipe"),
        ingredients,
        steps: cooklangSteps(d.content),
        notes: cleanText(d.summary || ""),
        image: d.image_url || "",
        source: (src && src[1]) || d.source_url || "",
        servings: d.servings ? String(d.servings) : "",
        totalTime: d.total_time_minutes ? d.total_time_minutes + " min" : ""
    };
}

// A drink from TheCocktailDB (same layout as TheMealDB).
export function recipeFromDrink(dr) {
    if (!dr) return null;
    const ingredients = [];
    for (let i = 1; i <= 15; i++) {
        const ing = (dr["strIngredient" + i] || "").trim(), mea = (dr["strMeasure" + i] || "").trim();
        if (ing) ingredients.push((mea ? mea + " " : "") + ing);
    }
    return {
        title: (dr.strDrink || "Drink").trim(),
        ingredients,
        steps: splitSteps(dr.strInstructions || ""),
        notes: dr.strGlass ? "Serve in a " + dr.strGlass.toLowerCase() + "." : "",
        image: dr.strDrinkThumb || "",
        source: "https://www.thecocktaildb.com/drink/" + dr.idDrink,
        servings: "",
        totalTime: ""
    };
}

// A recipe written in Markdown, as the open recipe collections on GitHub keep them (based.cooking, Public
// Domain Recipes, the Open Recipe Archive, Chowdown, the Wickham family recipes, Sandwich Zone).
// Handles: front matter (title, and Chowdown's ingredients:/directions: lists), "- " or "* " ingredient
// lists, numbered steps (with wrapped lines), or plain paragraphs as steps when there are no numbers.
export function recipeFromMarkdown(md, fallbackTitle) {
    let t = String(md || "").replace(/\r/g, "");
    let title = "", front = "";
    const fm = /^---\s*\n([\s\S]*?)\n---\s*\n?/.exec(t);
    if (fm) { front = fm[1]; t = t.slice(fm[0].length); }
    const fmVal = k => { const m = new RegExp("^" + k + ":\\s*(.+)$", "m").exec(front); return m ? m[1].trim().replace(/^["']|["']$/g, "").replace(/\\"/g, '"') : ""; };
    const fmList = k => {
        const m = new RegExp("^" + k + ":\\s*\\n((?:\\s*-\\s.*\\n?)+)", "m").exec(front);
        return m ? m[1].split("\n").map(l => l.replace(/^\s*-\s+/, "").trim()).filter(Boolean) : [];
    };
    title = fmVal("title");
    let ingredients = fmList("ingredients"), steps = fmList("directions");
    const notes = [];
    const inline = s => cleanText(s.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`]+/g, ""));
    if (!ingredients.length && !steps.length) {
        const lines = t.split("\n");
        let section = "", paraSteps = [], cur = null, para = "";
        const flushPara = () => { if (para.trim()) paraSteps.push(para.trim()); para = ""; };
        lines.forEach(raw => {
            const line = raw.trimEnd();
            const h = /^(#{1,6})\s+(.*)$/.exec(line);
            if (h) {
                flushPara(); cur = null;
                if (h[1] === "#" && !title) { title = h[2].trim(); return; }
                section = /ingredient/i.test(h[2]) ? "ing" : /direction|method|instruction|step|preparation|procedure/i.test(h[2]) ? "dir" : section === "dir" ? "dir" : "other";
                return;
            }
            const bullet = /^\s*[-*+]\s+(.*)$/.exec(line), num = /^\s*\d+[.)]\s+(.*)$/.exec(line);
            if (num) { flushPara(); steps.push(num[1].trim()); cur = steps.length - 1; return; }
            if (bullet) {
                flushPara(); cur = null;
                if (section === "dir") steps.push(bullet[1].trim());
                else if (!/(prep|cook|total) time|servings|yield|⏲️|🍳|🍽️/i.test(bullet[1])) ingredients.push(bullet[1].trim());
                return;
            }
            if (!line.trim()) { flushPara(); cur = null; return; }
            if (cur !== null && /^\s+\S/.test(raw)) { steps[cur] += " " + line.trim(); return; }
            if (/^!\[/.test(line.trim())) return;
            if (/^(time|comments?|source|serves|makes|note)s?:/i.test(line.trim())) { flushPara(); notes.push(line.trim()); return; }
            if (ingredients.length && section !== "other") para += (para ? " " : "") + line.trim();
        });
        flushPara();
        if (!steps.length) paraSteps.forEach(p => splitSteps(p).forEach(s => steps.push(s)));
    }
    return {
        title: inline(title || fallbackTitle || "Recipe"),
        ingredients: ingredients.map(inline).filter(Boolean),
        steps: steps.map(inline).filter(Boolean),
        notes: notes.map(inline).join(" "),
        image: "", source: "", servings: "", totalTime: ""
    };
}

// Does a recipe title have this search word? Matches at the start of a word, so "cookies" finds "cookie"
// and "pie" finds "pies" but not "piece". Short words (gin, rib, fry) must be the whole word, give or take
// an ending, so "gin" doesn't find "ginger" and "ribs" doesn't find "ribbon", but "fry" finds "fried".
export function wordStem(w) {
    w = String(w || "").toLowerCase();
    if (w.length <= 3) return w;
    return w.replace(/(ies|es|s)$/, "").replace(/y$/, "") || w;
}
export function titleHasWord(title, word) {
    const w = String(word || "").toLowerCase(), t = String(title || "").toLowerCase();
    if (!w) return true;
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const stem = wordStem(w);
    if (stem.length <= 3) {
        const core = stem.length === 3 && stem.endsWith("y") ? stem.slice(0, 2) : stem;   // fry → fries, fried
        return new RegExp("(^|[^a-z])" + esc(core) + "(y|ie|i)?(s|es|d|ed)?([^a-z]|$)").test(t);
    }
    if (stem.length >= 6) return t.includes(stem);               // long words: "burger" finds "Hamburger"
    return new RegExp("(^|[^a-z])" + esc(stem)).test(t);
}

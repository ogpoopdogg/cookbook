// Endless jokes for Mel: tap her picture for the question, tap again for the answer, then the next one.
//
// Where the jokes come from:
//  - app/jokes.json: about 350 clean question-and-answer jokes picked from the Official Joke API's list
//    (https://github.com/15Dkatz/official_joke_api, MIT licence), so there are always jokes, even offline.
//  - icanhazdadjoke.com (free, no key) and JokeAPI (free, no key, "safe mode" with rude, religious and
//    political jokes filtered out) when there's internet, so it never runs out.
// Jokes she has already seen are remembered on the phone and skipped.

const SEEN_KEY = "cookbook.jokesSeen";
let builtIn = null, order = null, pos = 0;
let seen = new Set();
try { seen = new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]")); } catch (e) { /* none */ }

const keyOf = setup => String(setup).toLowerCase().replace(/[^a-z]/g, "").slice(0, 60);
function remember(setup) {
    seen.add(keyOf(setup));
    try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-3000))); } catch (e) { /* full */ }
}

async function getJson(url, headers, ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms || 3500);
    try {
        const res = await fetch(url, { headers: headers || {}, signal: ctrl.signal });
        if (!res.ok) throw new Error("HTTP " + res.status);
        return await res.json();
    } finally { clearTimeout(t); }
}

// "Why did X? Because Y." → ["Why did X?", "Because Y."]
export function splitJoke(text) {
    const t = String(text || "").replace(/\s+/g, " ").trim();
    const m = /^(.{8,}?\?)\s+(.{2,})$/.exec(t);
    return m ? [m[1], m[2]] : null;
}

const ONLINE = [
    async () => {
        const d = await getJson("https://icanhazdadjoke.com/", { Accept: "application/json" });
        return splitJoke(d && d.joke);
    },
    async () => {
        const d = await getJson("https://v2.jokeapi.dev/joke/Pun,Misc,Christmas,Spooky?safe-mode&type=twopart&blacklistFlags=nsfw,religious,political,racist,sexist,explicit");
        return d && !d.error && d.setup && d.delivery ? [d.setup, d.delivery] : null;
    }
];

async function fromBuiltIn() {
    if (!builtIn) {
        builtIn = await getJson(new URL("jokes.json", import.meta.url).href, {}, 8000);
        order = builtIn.map((_, i) => i).sort(() => Math.random() - .5);
    }
    for (let n = 0; n < builtIn.length; n++) {
        const j = builtIn[order[pos++ % order.length]];
        if (!seen.has(keyOf(j[0]))) return j;
    }
    // she's seen every built-in joke: start them over
    seen = new Set(); pos = 0;
    return builtIn[order[pos++]];
}

let flip = 0;
export async function nextJoke() {
    // take turns: a built-in joke, then one from the internet (if it answers quickly and is new)
    if (flip++ % 2 === 1) {
        for (const source of ONLINE.sort(() => Math.random() - .5)) {
            try {
                const j = await source();
                if (j && !seen.has(keyOf(j[0])) && j[0].length < 160 && j[1].length < 160) { remember(j[0]); return j; }
            } catch (e) { /* offline or slow: use a built-in one */ }
        }
    }
    const j = await fromBuiltIn();
    remember(j[0]);
    return j;
}

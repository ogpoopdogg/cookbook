// Getting a recipe web page from the phone.
//
// Browsers only let a page read another website when that website allows it (CORS), and almost no
// recipe site does. So we try the site directly first, then free public "CORS proxy" services that
// fetch the page for us. Tradeoff: they're free and need no setup, but they're run by other people,
// can be slow or go down, and see which recipe link was asked for (nothing else is sent). If they all
// fail, the app asks for the recipe text to be pasted instead, which always works.
// A sturdier option later: a small Firebase function of our own that fetches pages (see README).

import { recipeFromHtml } from "./parse.js";

const PROXIES = [
    url => "https://api.allorigins.win/raw?url=" + encodeURIComponent(url),
    url => "https://corsproxy.io/?url=" + encodeURIComponent(url),
    url => "https://api.codetabs.com/v1/proxy/?quest=" + encodeURIComponent(url)
];

async function getText(url, ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
        const res = await fetch(url, { signal: ctrl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        return await res.text();
    } finally {
        clearTimeout(t);
    }
}

// Resolves with a recipe, or null when the page was read but holds no recipe.
// Rejects when the page couldn't be read at all.
export async function fetchRecipe(url, onTry) {
    const attempts = [u => u].concat(PROXIES);
    let lastErr = null, readSomething = false;
    for (let i = 0; i < attempts.length; i++) {
        if (onTry) onTry(i);
        try {
            const html = await getText(attempts[i](url), i === 0 ? 6000 : 15000);
            if (!html || html.length < 200) continue;
            readSomething = true;
            const recipe = recipeFromHtml(html, url);
            if (recipe) return recipe;
            // A proxy can return a "checking your browser" page instead of the real one, so keep trying.
        } catch (e) {
            lastErr = e;
        }
    }
    if (readSomething) return null;
    throw lastErr || new Error("Couldn't read that page");
}

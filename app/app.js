// Cookbook / Melissa's Recipes. One app, two looks: the page sets window.COOKBOOK before loading this.
//   fun:   true for Melissa's Recipes (avatar, confetti, emoji); false for the plain Cookbook
//   cloud: true to sign in with an E&C account and save recipes to Firebase (plain Cookbook)
import { recipeFromText, recipeFromMeal, findUrl, findDurations } from "./parse.js";
import { LocalStore, LocalDoc, newId, normalize } from "./store.js";
import { scaleLine, addToList, itemText, cleanShop, cleanPlan, cleanPantry, dayKey, matchRecipe } from "./kitchen.js";
import { fetchRecipe } from "./fetcher.js";
import { mealdb, searchAll, cached, wikiRecipe, spoonRecipe, extRecipe, EXT_CREDITS, LIBRARY, hasSpoonacular } from "./sources.js";
import { CATEGORIES, findCategory, trimIdeas } from "./categories.js";
import { confetti, play, greeting, CHEERS, unlockAudio, beep, chime } from "./fun.js";

const C = Object.assign({ name: "Cookbook", person: "", fun: false, cloud: false, storageKey: "cookbook.v1", avatar: "" }, window.COOKBOOK || {});
const FUN = !!C.fun;
document.documentElement.classList.toggle("fun", FUN);

const $app = document.getElementById("app");
let store = null;
let cloud = null;          // cloud.js module when signed in
let user = null;
const temp = {};           // recipes looked at from Browse but not saved
let draft = null;          // a recipe waiting in the add form (from pasted text)
let pasteState = { text: "", msg: "" };
let installEvent = null;
let filter = "all", search = "";
let previewHref = "#/";    // the Browse / search recipe page cooking mode was opened from
let docs = null;           // { shop, plan, pantry }: the shopping list, meal plan and cupboard list
const scaleOf = {};        // recipe id → how much to make (1 = as written)

// ---------- small helpers ----------
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = u => /^https?:\/\//i.test(String(u || "")) ? String(u) : "";
const go = hash => { if (location.hash === hash) route(); else location.hash = hash; };

const SVG = {
    link: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 15l6-6"/><path d="M11 6l1-1a5 5 0 017 7l-1 1"/><path d="M13 18l-1 1a5 5 0 01-7-7l1-1"/></svg>',
    pencil: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
    left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    cart: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2l2.4 10.5a1.5 1.5 0 001.5 1.1h8.4a1.5 1.5 0 001.5-1.1L21 8H6.2"/><circle cx="10" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/></svg>',
    cal: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
    basket: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h18l-2 9.5a1.5 1.5 0 01-1.5 1.2h-11A1.5 1.5 0 015 19.5L3 10z"/><path d="M8 10l3-6M16 10l-3-6M9 14v3M15 14v3"/></svg>',
    camera: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13" r="3.6"/></svg>',
    pot: '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 10h16v6a4 4 0 01-4 4H8a4 4 0 01-4-4v-6zM2 10h20M9 6c0-1 1-1 1-2M14 6c0-1 1-1 1-2"/></svg>'
};
const I = {
    link: FUN ? "📋" : SVG.link,
    write: FUN ? "✍️" : SVG.pencil,
    find: FUN ? "🔎" : SVG.search,
    heart: "♥",
    cart: FUN ? "🛒" : SVG.cart,
    cal: FUN ? "📅" : SVG.cal,
    basket: FUN ? "🥕" : SVG.basket,
    camera: FUN ? "📷" : SVG.camera,
    noPic: FUN ? "🍲" : SVG.pot
};

// ---------- preferences (text size) ----------
const PREFS_KEY = C.storageKey + ".prefs";
let prefs = { scale: 1 };
try { prefs = Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS_KEY) || "{}")); } catch (e) { /* defaults */ }
function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ } applyPrefs(); }
function applyPrefs() { document.documentElement.style.setProperty("--scale", String(prefs.scale || 1)); }
applyPrefs();

// ---------- toast / modal ----------
let toastTimer = null;
function toast(text, action, onAction) {
    let el = document.querySelector(".toast");
    if (!el) { el = document.createElement("div"); el.className = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.innerHTML = "<span>" + esc(text) + "</span>" + (action ? "<button type='button'>" + esc(action) + "</button>" : "");
    if (action) el.querySelector("button").onclick = () => { el.classList.remove("show"); onAction(); };
    requestAnimationFrame(() => el.classList.add("show"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), action ? 7000 : 3500);
}

function ask(question, yes, no) {
    return new Promise(resolve => {
        const bg = document.createElement("div");
        bg.className = "modal-bg";
        bg.innerHTML = "<div class='modal' role='dialog' aria-modal='true'><p>" + esc(question) + "</p><div class='row'>" +
            "<button class='btn' data-a='no'>" + esc(no || "Cancel") + "</button><button class='btn solid' data-a='yes'>" + esc(yes || "OK") + "</button></div></div>";
        bg.addEventListener("click", e => {
            const a = e.target.closest("[data-a]");
            if (!a && e.target !== bg) return;
            bg.remove();
            resolve(!!a && a.dataset.a === "yes");
        });
        document.body.appendChild(bg);
    });
}

// ---------- header ----------
function header(sub) {
    if (FUN) {
        return "<header class='top'><button class='avatar-btn' data-act='quip' aria-label='Tell me a joke'>" +
            "<img class='avatar' id='avatar' src='" + esc(C.avatar) + "' alt='" + esc(C.person) + "'></button>" +
            "<div><h1>" + esc(C.name) + "</h1><p class='hello'>" + esc(sub || greeting(C.person)) + "</p></div></header>";
    }
    return "<header class='top'><div><h1>" + esc(C.name) + "</h1>" + (sub ? "<p class='hello'>" + esc(sub) + "</p>" : "") + "</div></header>";
}
function backLink(label, hash) {
    return "<button class='back-link' data-go='" + esc(hash || "#/") + "'>‹ " + esc(label || "Back") + "</button>";
}

// ---------- routes ----------
function route() {
    stopCook();
    const h = location.hash.replace(/^#\/?/, "");
    const [view, id] = h.split("/");
    window.scrollTo(0, 0);
    if (!store) return;
    switch (view) {
        case "": case undefined: return viewHome();
        case "recipe": return viewRecipe(id);
        case "cook": return viewCook(id);
        case "add": return viewEdit(null);
        case "edit": return viewEdit(id);
        case "paste": return viewPaste();
        case "browse": return viewBrowse();
        case "meal": return viewMeal(id);
        case "wiki": return viewWiki(id);
        case "spoon": return viewSpoon(id);
        case "x": return viewExt(id);
        case "settings": return viewSettings();
        case "shop": return viewShop();
        case "plan": return viewPlan();
        case "have": return viewHave();
        default: return viewHome();
    }
}

function getRecipe(id) { return store.get(id) || temp[id] || null; }

// ---------- home ----------
function viewHome() {
    const all = store.all();
    $app.innerHTML = header() + "<main class='wrap'>" +
        "<form id='findForm' class='find' role='search'><span class='find-ic'>" + SVG.search + "</span>" +
        "<input id='search' type='search' placeholder='Find a recipe' value='" + esc(search) + "' autocomplete='off' enterkeyhint='search' aria-label='Search recipes'>" +
        "<button type='button' class='find-clear' data-act='clearSearch' aria-label='Clear'" + (search ? "" : " hidden") + ">✕</button></form>" +
        "<div id='suggest'></div>" +
        "<div id='homeMain'>" +
        "<div class='big-actions'>" +
        "<button class='big primary' data-go='#/browse'><span class='ic'>" + I.find + "</span><span>Recipes<small>Browse by category</small></span></button>" +
        "<button class='big' data-go='#/add'><span class='ic'>" + I.write + "</span><span>Write my own<small>Type in a family recipe</small></span></button>" +
        "<button class='big' data-act='scan'><span class='ic'>" + I.camera + "</span><span>Photo of a recipe card<small>Snap a card and we'll type it in</small></span></button>" +
        "<button class='big' data-act='paste'><span class='ic'>" + I.link + "</span><span>Paste a recipe<small>Copy a recipe's link, then tap here</small></span></button>" +
        "</div>" +
        "<div class='tiles'>" +
        "<button class='tile' data-go='#/shop'><span class='ic'>" + I.cart + "</span><span>Shopping list</span>" + (shopCount() ? "<b class='badge'>" + shopCount() + "</b>" : "") + "</button>" +
        "<button class='tile' data-go='#/plan'><span class='ic'>" + I.cal + "</span><span>Meal plan</span></button>" +
        "<button class='tile' data-go='#/have'><span class='ic'>" + I.basket + "</span><span>What can I make?</span></button>" +
        "</div>" +
        "<div class='list-head'><h2>" + (FUN ? "My recipes 📖" : "My recipes") + "</h2></div>" +
        (all.length ? "<div class='chips'><button class='chip" + (filter === "all" ? " on" : "") + "' data-filter='all'>All (" + all.length + ")</button>" +
            "<button class='chip" + (filter === "fav" ? " on" : "") + "' data-filter='fav'>♥ Favorites</button></div>" : "") +
        "<div id='list'></div>" +
        "<div class='foot'><button class='link-btn' data-go='#/settings'>" + (C.cloud && !C.onePerson ? "Text size and sign out" : "Text size") + "</button></div>" +
        "</div></main><div id='installSlot'></div>";
    renderList();
    renderInstall();
    const s = document.getElementById("search");
    s.addEventListener("input", () => { search = s.value; renderSearch(); });
    document.getElementById("findForm").addEventListener("submit", e => { e.preventDefault(); s.blur(); renderSearch(true); });
    renderSearch();
    if (FUN && !viewHome.waved) { viewHome.waved = true; setTimeout(() => play(document.getElementById("avatar"), "wave"), 300); }
}

// ---------- search as you type ----------
// Her own recipes show at once; recipe ideas from TheMealDB follow a moment later; and a button
// opens a Google search so any recipe on the web can be found and shared back into the app.
let suggestTimer = null, suggestSeq = 0;
const ideaCache = {};

function myMatches(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return store.all().filter(r => {
        const hay = (r.title + " " + r.ingredients.join(" ")).toLowerCase();
        return words.every(w => hay.includes(w));
    }).sort((a, b) => (b.title.toLowerCase().includes(words[0]) - a.title.toLowerCase().includes(words[0])) || (b.favorite - a.favorite));
}

async function findIdeas(q) {
    const key = q.toLowerCase().trim();
    if (ideaCache[key]) return ideaCache[key];
    const list = await searchAll(q);
    if (list) ideaCache[key] = list;
    return list;
}

function webSearchUrl(q) {
    return "https://www.google.com/search?q=" + encodeURIComponent(q.trim() + " recipe");
}

function renderSearch(now) {
    const q = search.trim();
    const box = document.getElementById("suggest"), main = document.getElementById("homeMain");
    const clear = document.querySelector(".find-clear");
    if (!box) return;
    if (clear) clear.hidden = !search;
    if (!q) { box.innerHTML = ""; main.hidden = false; return; }
    main.hidden = true;
    const mine = myMatches(q);
    box.innerHTML =
        (mine.length ? "<h3 class='sg-h'>" + (FUN ? "In my recipes 📖" : "In my recipes") + "</h3><div class='sg-list'>" +
            mine.slice(0, 8).map(r => sgRow(r.title, r.image, "#/recipe/" + r.id, r.favorite ? "♥" : "")).join("") + "</div>" : "") +
        "<a class='web-btn' href='" + esc(webSearchUrl(q)) + "' target='_blank' rel='noopener'>" + SVG.search +
        "<span>Search all websites for “" + esc(q) + "”<small>Find one you like, then tap Share › " + esc(C.name) + "</small></span></a>" +
        "<h3 class='sg-h'>" + (FUN ? "Recipe ideas 💡" : "Recipe ideas") + "</h3><div id='ideas'>" + (q.length < 2 ? "<p class='meta'>Keep typing…</p>" : "<div class='spinner small'></div>") + "</div>";
    clearTimeout(suggestTimer);
    if (q.length < 2) return;
    const seq = ++suggestSeq;
    suggestTimer = setTimeout(async () => {
        const ideas = await findIdeas(q);
        if (seq !== suggestSeq) return;
        const el = document.getElementById("ideas");
        if (!el) return;
        if (ideas === null) { el.innerHTML = "<p class='meta'>Couldn't load ideas. Check your internet.</p>"; return; }
        el.innerHTML = ideas.length
            ? "<p class='meta sg-count'>" + ideas.length + " recipes found</p><div class='sg-list'>" + ideas.slice(0, 60).map(m => sgRow(m.title, m.image, m.href, "", m.source)).join("") + "</div>" + (hasSpoonacular() ? SPOON_CREDIT : "")
            : "<p class='meta'>No ideas for that one. Try the “Search all websites” button above.</p>";
    }, now ? 0 : 350);
}

function sgRow(title, image, href, badge, source) {
    const img = safeUrl(image);
    return "<div class='sg' data-go='" + esc(href) + "' role='button' tabindex='0'>" +
        "<span class='sg-pic' " + (img ? "style=\"background-image:url('" + esc(img) + "')\"" : "") + ">" + (img ? "" : I.noPic) + "</span>" +
        "<span class='sg-t'>" + esc(title) + (source ? "<small class='sg-src'>" + esc(source) + "</small>" : "") + "</span>" + (badge ? "<span class='sg-b'>" + badge + "</span>" : "") + "<span class='sg-go'>›</span></div>";
}

function renderList() {
    const el = document.getElementById("list");
    if (!el) return;
    let list = store.all();
    if (!list.length) {
        el.innerHTML = "<div class='empty'><div class='em'>" + (FUN ? "🧑‍🍳" : "") + "</div><p>No recipes yet.<br>Tap <b>Paste a recipe</b> or <b>Write my own</b> to add your first one.</p></div>";
        return;
    }
    if (filter === "fav") list = list.filter(r => r.favorite);
    list.sort((a, b) => (b.favorite - a.favorite) || (Math.max(b.lastCooked, b.updatedAt) - Math.max(a.lastCooked, a.updatedAt)));
    if (!list.length) {
        el.innerHTML = "<div class='empty'><p>" + (filter === "fav" ? "No favorites yet. Tap the ♥ on a recipe to add it here." : "Nothing matches that.") + "</p></div>";
        return;
    }
    el.innerHTML = "<div class='cards'>" + list.map(card).join("") + "</div>";
}

function card(r, opts) {
    const img = safeUrl(r.image);
    const target = (opts && opts.href) || "#/recipe/" + r.id;
    return "<div class='card' data-go='" + esc(target) + "' role='button' tabindex='0'>" +
        "<div class='pic' " + (img ? "style=\"background-image:url('" + esc(img) + "')\"" : "") + ">" + (img ? "" : I.noPic) + "</div>" +
        "<div class='name'>" + esc(r.title) + (r.rating ? "<span class='card-stars' aria-label='" + r.rating + " stars'>" + "★".repeat(r.rating) + "</span>" : "") + "</div>" +
        (opts && opts.noHeart ? "" : "<button class='heart fav" + (r.favorite ? " on" : "") + "' data-heart='" + esc(r.id) + "' aria-label='Favorite'>♥</button>") +
        "</div>";
}

// "Install app" bar along the bottom of the home screen, until the app is on the home screen.
const INSTALLED_KEY = C.storageKey + ".installed";
function isInstalled() {
    if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) return true;
    try { return localStorage.getItem(INSTALLED_KEY) === "1"; } catch (e) { return false; }
}
function renderInstall() {
    const slot = document.getElementById("installSlot");
    if (!slot) return;
    if (isInstalled()) { slot.innerHTML = ""; return; }
    slot.innerHTML = "<div class='install-bar'><button class='btn solid wide' data-act='install'>" +
        (FUN ? "📲 " : "") + "Install app</button></div>";
}

function installHelp() {
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML = "<div class='modal' role='dialog' aria-modal='true'><h2>Install " + esc(C.name) + "</h2>" +
        "<ol class='install-steps'><li>Tap the <b>⋮</b> menu at the top right of Chrome.</li>" +
        "<li>Tap <b>Add to Home screen</b> (or <b>Install app</b>).</li><li>Tap <b>Install</b>.</li></ol>" +
        "<p class='meta'>Then open it from the new icon on your home screen.</p>" +
        "<button class='btn solid wide' data-a='ok'>Got it</button></div>";
    bg.addEventListener("click", e => { if (e.target === bg || e.target.closest("[data-a]")) bg.remove(); });
    document.body.appendChild(bg);
}

async function toggleFav(id, btn) {
    const r = getRecipe(id);
    if (!r) return;
    r.favorite = !r.favorite;
    if (store.get(id)) await store.save(r);
    if (btn) { btn.classList.toggle("on", r.favorite); if (FUN && r.favorite) play(btn, "pop"); }
    if (FUN && r.favorite) toast("Added to favorites ❤️");
}

// ---------- recipe ----------
function recipeBody(r, saved) {
    const img = safeUrl(r.image);
    const meta = [r.totalTime && ("⏱ " + r.totalTime), r.servings && !baseServings(r) && ("🍽 " + r.servings)].filter(Boolean).join("  ·  ");
    const src = safeUrl(r.source);
    return (img ? "<div class='hero' style=\"background-image:url('" + esc(img) + "')\"></div>" : "") +
        "<div class='title-row'><h1>" + esc(r.title) + "</h1>" + (saved ? "<button class='heart" + (r.favorite ? " on" : "") + "' data-heart='" + esc(r.id) + "' aria-label='Favorite'>♥</button>" : "") + "</div>" +
        (saved ? "<div class='stars' id='stars' role='group' aria-label='My rating'>" + starsHtml(r) + "</div>" : "") +
        (meta ? "<p class='meta'>" + esc(meta) + "</p>" : "") +
        (r.steps.length || r.ingredients.length ? "<button class='btn solid wide start' data-go='#/cook/" + esc(r.id) + "'>" + (FUN ? "👩‍🍳 " : "") + "Start cooking ▶</button>" : "") +
        (r.ingredients.length ? "<div class='row plan-row'><button class='btn' data-act='shopAdd' data-id='" + esc(r.id) + "'>" + (FUN ? "🛒 " : "") + "Add to list</button>" +
            (saved ? "<button class='btn' data-act='planPick' data-id='" + esc(r.id) + "'>" + (FUN ? "📅 " : "") + "Plan it</button>" : "") + "</div>" : "") +
        (r.ingredients.length ? "<section class='section'><div class='ing-head'><h2>Ingredients</h2>" + scalerHtml(r) + "</div><ul class='ings' id='ingList'>" + ingItems(r) + "</ul></section>" : "") +
        (r.steps.length ? "<section class='section'><h2>Steps</h2><ol class='steps'>" +
            r.steps.map(s => "<li" + (/:$/.test(s) && s.length < 60 ? " class='head'" : "") + ">" + esc(s) + "</li>").join("") + "</ol></section>" : "") +
        (saved ? "<section class='section'><div class='ing-head'><h2>" + (FUN ? "My notes 📝" : "Notes") + "</h2><button class='btn small' data-act='note' data-id='" + esc(r.id) + "'>" + (r.notes ? "Edit" : "Add a note") + "</button></div>" +
            (r.notes ? "<div class='notes'>" + esc(r.notes) + "</div>" : "<p class='meta' style='margin:0'>Jot down changes, like “less salt” or “bake 5 min longer”.</p>") + "</section>"
            : r.notes ? "<section class='section'><h2>Notes</h2><div class='notes'>" + esc(r.notes) + "</div></section>" : "") +
        (src ? "<p class='source'>From <a href='" + esc(src) + "' target='_blank' rel='noopener'>" + esc(src.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]) + "</a></p>" : "");
}

function starsHtml(r) {
    return [1, 2, 3, 4, 5].map(n => "<button class='star" + (n <= r.rating ? " on" : "") + "' data-act='star' data-id='" + esc(r.id) + "' data-n='" + n + "' aria-label='" + n + " star" + (n > 1 ? "s" : "") + "'>★</button>").join("");
}

// ---------- making more or less: amounts in the ingredients change to match ----------
const TIMES = [0.5, 1, 1.5, 2, 3, 4];
function baseServings(r) { const m = /\d+/.exec(r.servings || ""); return m && +m[0] > 0 && +m[0] < 100 ? +m[0] : 0; }
function ingLines(r) { const f = scaleOf[r.id] || 1; return r.ingredients.map(x => /:$/.test(x) ? x : scaleLine(x, f)); }
function ingItems(r) { return ingLines(r).map((x, i) => "<li data-ing='" + i + "'><span class='box'>✓</span><span>" + esc(x) + "</span></li>").join(""); }
function scaleLabel(r) {
    const f = scaleOf[r.id] || 1, base = baseServings(r);
    if (base) {
        const n = Math.max(1, Math.round(base * f));
        // "12 cookies" → "Makes 24 cookies"; "Serves 4" or "4 servings" → "Makes 8 servings"
        const what = r.servings.toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\b(serves?|servings?|makes|yields?|about|approx|approximately|people|persons?|portions?|to)\b/g, " ").trim().replace(/\s+/g, " ");
        return "Makes " + n + " " + (what && what.length < 25 ? what : n === 1 ? "serving" : "servings");
    }
    return { 0.5: "Half", 1: "As written", 1.5: "1½ times", 2: "Double", 3: "Triple", 4: "4 times" }[f] || f + " times";
}
function scalerHtml(r) {
    return "<div class='scaler'><button class='icon-btn sm' data-act='scaleBy' data-d='-1' data-id='" + esc(r.id) + "' aria-label='Make less'>−</button>" +
        "<span id='scaleLabel'>" + esc(scaleLabel(r)) + "</span>" +
        "<button class='icon-btn sm' data-act='scaleBy' data-d='1' data-id='" + esc(r.id) + "' aria-label='Make more'>+</button></div>";
}
function scaleBy(id, d) {
    const r = getRecipe(id);
    if (!r) return;
    const f = scaleOf[id] || 1, base = baseServings(r);
    if (base) {
        const step = Math.max(1, Math.round(base / 4));   // 4 servings: 1 at a time; 12 cookies: 3 at a time
        const n = Math.max(1, Math.min(99, Math.round(base * f) + d * step));
        scaleOf[id] = n / base;
    } else {
        const i = TIMES.indexOf(f) < 0 ? 1 : TIMES.indexOf(f);
        scaleOf[id] = TIMES[Math.max(0, Math.min(TIMES.length - 1, i + d))];
    }
    const l = document.getElementById("scaleLabel"), list = document.getElementById("ingList");
    if (l) l.textContent = scaleLabel(r);
    if (list) list.innerHTML = ingItems(r);
}

function viewRecipe(id) {
    const r = store.get(id);
    if (!r) return go("#/");
    $app.innerHTML = "<main class='wrap'>" + backLink("My recipes") + recipeBody(r, true) +
        "<div class='row' style='margin-top:18px'>" +
        "<button class='btn' data-go='#/edit/" + esc(r.id) + "'>Edit</button>" +
        (navigator.share ? "<button class='btn' data-act='share' data-id='" + esc(r.id) + "'>Share</button>" : "") +
        "<button class='btn danger' data-act='delete' data-id='" + esc(r.id) + "'>Delete</button></div></main>";
}

// ---------- add / edit ----------
function viewEdit(id) {
    const r = id ? store.get(id) : (draft || { title: "", ingredients: [], steps: [], notes: "", image: "", source: "", servings: "", totalTime: "" });
    if (id && !r) return go("#/");
    const fromPaste = !id && !!draft;
    const photo = fromPaste && draft.photo;
    $app.innerHTML = "<main class='wrap'>" + backLink(id ? "Back" : "Home", id ? "#/recipe/" + id : "#/") +
        "<h1>" + (id ? "Edit recipe" : fromPaste ? "Check it over" : (FUN ? "Write my own ✍️" : "Write my own")) + "</h1>" +
        (photo ? "<div class='note-box'>Here's what we could read from your card. Handwriting can come out a bit wrong, so check each line against the photo and fix anything, then tap Save.</div>" +
            "<img class='card-photo' src='" + esc(photo) + "' alt='Your recipe card'>"
            : fromPaste ? "<div class='note-box'>We sorted out what you pasted. Fix anything that landed in the wrong box, then tap Save.</div>" : "") +
        "<form id='editForm' autocomplete='off'>" +
        "<label class='f' for='fTitle'>Name of the recipe</label><input class='in' id='fTitle' value='" + esc(r.title) + "' placeholder='Grandma’s apple pie' required>" +
        "<label class='f' for='fIng'>Ingredients<small>One on each line</small></label><textarea class='in' id='fIng' placeholder='2 cups flour&#10;1 cup sugar&#10;3 eggs'>" + esc(r.ingredients.join("\n")) + "</textarea>" +
        "<label class='f' for='fSteps'>Steps<small>One step on each line. Each line becomes one big page in cooking mode.</small></label><textarea class='in' id='fSteps' style='min-height:220px' placeholder='Heat the oven to 350°F.&#10;Mix the flour and sugar.&#10;Bake for 30 minutes.'>" + esc(r.steps.join("\n")) + "</textarea>" +
        "<details class='more'" + (r.notes || r.servings || r.totalTime || r.image ? " open" : "") + "><summary>More (optional)</summary>" +
        "<label class='f' for='fNotes'>Notes</label><textarea class='in' id='fNotes' style='min-height:90px'>" + esc(r.notes) + "</textarea>" +
        "<label class='f' for='fServ'>Makes</label><input class='in' id='fServ' value='" + esc(r.servings) + "' placeholder='6 servings'>" +
        "<label class='f' for='fTime'>Time</label><input class='in' id='fTime' value='" + esc(r.totalTime) + "' placeholder='1 hr'>" +
        "<label class='f' for='fImg'>Picture link</label><input class='in' id='fImg' value='" + esc(r.image) + "' placeholder='https://…' inputmode='url'>" +
        "</details>" +
        "<div class='sticky-save'><button class='btn solid wide' style='min-height:64px;font-size:1.25rem'>" + (FUN ? "💾 " : "") + "Save recipe</button></div>" +
        "</form></main>";
    document.getElementById("editForm").addEventListener("submit", async e => {
        e.preventDefault();
        const lines = v => v.split("\n").map(s => s.replace(/^\s*(?:[-•*]|\d{1,2}[.)])\s*/, "").trim()).filter(Boolean);
        const val = x => document.getElementById(x).value;
        const saved = await store.save(Object.assign({}, r, {
            id: r.id || newId(),
            title: val("fTitle").trim() || "My recipe",
            ingredients: lines(val("fIng")),
            steps: lines(val("fSteps")),
            notes: val("fNotes").trim(),
            servings: val("fServ").trim(),
            totalTime: val("fTime").trim(),
            image: safeUrl(val("fImg").trim()),
            createdAt: r.createdAt || Date.now()
        }));
        draft = null;
        celebrateSave();
        go("#/recipe/" + saved.id);
    });
}

function celebrateSave() {
    if (FUN) { confetti({ count: 70, duration: 2000 }); toast("Saved to your cookbook! 🎉"); }
    else toast("Saved");
}

// ---------- paste a recipe ----------
async function startPaste() {
    unlockAudio();
    let text = "";
    try { if (navigator.clipboard && navigator.clipboard.readText) text = await navigator.clipboard.readText(); } catch (e) { /* not allowed */ }
    handleIncoming(text, "");
}

function handleIncoming(text, title) {
    const url = findUrl(text);
    if (url) return importUrl(url);
    if (String(text || "").trim().length > 30) return useText(text, title);
    pasteState = { text: "", msg: "" };
    go("#/paste");
}

function useText(text, title) {
    const r = recipeFromText(text);
    if (!r || (!r.ingredients.length && !r.steps.length)) {
        pasteState = { text, msg: "That doesn't look like a recipe. Try copying the link from the address bar, or the whole recipe." };
        return go("#/paste");
    }
    if (title && r.title === "My recipe") r.title = title;
    draft = r;
    go("#/add");
}

async function importUrl(url) {
    const mine = Symbol();
    importUrl.current = mine;
    $app.innerHTML = "<main class='wrap center'>" +
        (FUN ? "<img class='avatar bounce' style='width:140px;height:140px;margin:0 auto' src='" + esc(C.avatar) + "' alt=''>" : "<div class='spinner'></div>") +
        "<h2>Getting your recipe…</h2><p class='meta' id='tryMsg'>" + esc(url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]) + "</p>" +
        "<button class='btn' data-go='#/'>Cancel</button></main>";
    let recipe = null, failed = false;
    try {
        recipe = await fetchRecipe(url, i => {
            const m = document.getElementById("tryMsg");
            if (m && i > 0) m.textContent = "Still working on it… (" + (i + 1) + " of 4)";
        });
    } catch (e) { failed = true; }
    if (importUrl.current !== mine || !/^#\/?$|^$/.test(location.hash)) {
        // They cancelled (went somewhere else) while it was loading.
        if (importUrl.current !== mine) return;
    }
    if (recipe && (recipe.ingredients.length || recipe.steps.length)) {
        const saved = await store.save(Object.assign(recipe, { id: newId(), createdAt: Date.now() }));
        if (location.hash === "#/recipe/" + saved.id) route(); else location.hash = "#/recipe/" + saved.id;
        if (FUN) confetti({ count: 90, duration: 2200 });
        toast(FUN ? "Saved to your cookbook! 🎉" : "Saved to your cookbook", "Undo", async () => { await store.remove(saved.id); go("#/"); });
        return;
    }
    pasteState = {
        text: "", url,
        msg: failed
            ? "That website wouldn't let us read the recipe. Open it, copy the ingredients and steps, and paste them below."
            : "We couldn't find a recipe on that page. Open it, copy the ingredients and steps, and paste them below."
    };
    go("#/paste");
}

function viewPaste() {
    const p = pasteState || {};
    $app.innerHTML = "<main class='wrap'>" + backLink("Home") +
        "<h1>" + (FUN ? "Paste a recipe 📋" : "Paste a recipe") + "</h1>" +
        (p.msg ? "<div class='warn-box'>" + esc(p.msg) + (safeUrl(p.url) ? "<div style='margin-top:10px'><a class='btn' style='display:inline-block;text-decoration:none' href='" + esc(p.url) + "' target='_blank' rel='noopener'>Open the website</a></div>" : "") + "</div>"
            : "<p class='meta'>Paste a recipe's web link, or the recipe itself. Press and hold in the box, then tap <b>Paste</b>.</p>") +
        "<textarea class='in' id='pasteBox' style='min-height:240px' placeholder='Paste here'>" + esc(p.text || "") + "</textarea>" +
        "<div class='sticky-save'><button class='btn solid wide' id='pasteGo' style='min-height:64px;font-size:1.25rem'>Get recipe</button></div>" +
        "</main>";
    document.getElementById("pasteGo").onclick = () => {
        const t = document.getElementById("pasteBox").value;
        if (!t.trim()) return toast("Paste a link or a recipe first");
        const url = findUrl(t);
        if (url && t.trim().length < url.length + 40) return importUrl(url);
        useText(t, "");
    };
}

// ---------- browse: broad categories that open into smaller ones (app/categories.js) ----------
const browse = { cat: "Chicken", sub: "", q: "", results: null, loading: false, error: "", seq: 0 };

function viewBrowse() {
    $app.innerHTML = "<main class='wrap'>" + backLink("Home") +
        "<h1>" + (FUN ? "Find new recipes 🔎" : "Find new recipes") + "</h1>" +
        "<form id='bForm'><input class='search' id='bSearch' type='search' placeholder='Search, like chicken or pie' value='" + esc(browse.q) + "' enterkeyhint='search'></form>" +
        "<div class='chips cats' id='cats'></div>" +
        "<div id='subs'></div>" +
        "<button class='btn wide' data-act='random' style='margin-bottom:14px'>" + (FUN ? "🎲 " : "") + "Surprise me</button>" +
        "<div id='bResults'></div></main>";
    document.getElementById("bForm").addEventListener("submit", e => {
        e.preventDefault();
        browse.q = document.getElementById("bSearch").value.trim();
        document.getElementById("bSearch").blur();
        loadBrowse();
    });
    renderCats(true);
    if (browse.results) renderBrowse(); else loadBrowse();
}

function renderCats(scroll) {
    const el = document.getElementById("cats"), subEl = document.getElementById("subs");
    if (!el) return;
    const on = browse.q ? null : findCategory(browse.cat);
    el.innerHTML = CATEGORIES.map(c => "<button class='chip big-chip" + (on === c ? " on" : "") + "' data-cat='" + esc(c.name) + "'>" + (FUN ? c.emoji + " " : "") + esc(c.name) + "</button>").join("");
    if (scroll && on) { const b = el.querySelector(".on"); if (b) el.scrollLeft = b.offsetLeft - 16; }
    subEl.innerHTML = on ? "<div class='chips wrap subs'>" +
        (on.meal || on.all ? "<button class='chip" + (!browse.sub ? " on" : "") + "' data-sub=''>All " + esc(on.name.toLowerCase()) + "</button>" : "") +
        on.subs.map(s => "<button class='chip" + (browse.sub === s.label ? " on" : "") + "' data-sub='" + esc(s.label) + "'>" + esc(s.label) + "</button>").join("") + "</div>" : "";
}

async function loadBrowse() {
    const seq = ++browse.seq;
    browse.loading = true; browse.error = "";
    const c0 = findCategory(browse.cat);
    if (!browse.q && !browse.sub && !c0.meal && !c0.all) browse.sub = c0.subs[0].label;
    renderBrowse();
    renderCats(true);
    let results = null, error = "";
    try {
        const cat = findCategory(browse.cat);
        const sub = cat.subs.find(s => s.label === browse.sub);
        if (browse.q) results = await findIdeas(browse.q);
        else if (sub) results = trimIdeas(await findIdeas(sub.q), cat, sub);
        else {
            // TheMealDB's own category list (when it has one) plus every source searched for the category
            const [meals, more] = await Promise.all([
                cat.meal ? mealdb("filter.php?c=" + encodeURIComponent(cat.meal)).then(d => (d.meals || []).map(m => ({ id: "meal-" + m.idMeal, title: m.strMeal, image: m.strMealThumb ? m.strMealThumb + "/preview" : "", source: "TheMealDB", href: "#/meal/" + m.idMeal }))).catch(() => null) : [],
                cat.all ? findIdeas(cat.all) : []
            ]);
            if (meals === null && !more) results = null;
            else {
                const seen = new Set();
                results = [];
                const a = meals || [], b = more || [];
                for (let i = 0; i < Math.max(a.length, b.length); i++) [a[i], b[i]].forEach(m => { if (m && !seen.has(m.id)) { seen.add(m.id); results.push(m); } });
            }
        }
        if (!results) throw new Error("offline");
    } catch (e) {
        results = null;
        error = "Couldn't load recipe ideas. Check your internet and try again.";
    }
    if (seq !== browse.seq) return; // she tapped something else meanwhile
    browse.results = results; browse.error = error; browse.loading = false;
    renderBrowse();
}

function renderBrowse() {
    const el = document.getElementById("bResults");
    if (!el) return;
    if (browse.loading) { el.innerHTML = "<div class='spinner'></div>"; return; }
    if (browse.error) { el.innerHTML = "<div class='warn-box'>" + esc(browse.error) + "</div>"; return; }
    const list = browse.results || [];
    if (!list.length) { el.innerHTML = "<div class='empty'><p>No recipes found. Try another one.</p></div>"; return; }
    el.innerHTML = "<p class='meta sg-count'>" + list.length + " recipes</p><div class='cards'>" + list.slice(0, 80).map(m => card({ id: m.id, title: m.title, image: m.image }, { href: m.href, noHeart: true })).join("") + "</div>" +
        (list.some(m => m.source === "spoonacular") ? SPOON_CREDIT : "") +
        "<p class='source' style='margin-top:20px'>Recipe ideas from TheMealDB, the Wikibooks Cookbook, spoonacular, the USDA MyPlate Kitchen, the Cooklang Federation, TheCocktailDB and a library of about 20,000 free, openly licensed recipes kept on GitHub.</p>";
}

async function viewMeal(id) {
    $app.innerHTML = "<main class='wrap'>" + backLink("Back", "#/browse") + "<div class='spinner'></div></main>";
    let r = temp["meal-" + id] || cached("meal-" + id);
    if (r) temp[r.id] = r;
    if (!r) {
        try {
            const d = await mealdb("lookup.php?i=" + encodeURIComponent(id));
            const meal = d.meals && d.meals[0];
            if (!meal) throw new Error("not found");
            r = normalize(Object.assign(recipeFromMeal(meal), { id: "meal-" + id }));
            temp[r.id] = r;
        } catch (e) {
            $app.innerHTML = "<main class='wrap'>" + backLink("Back", "#/browse") + "<div class='warn-box'>Couldn't load that recipe. Check your internet and try again.</div></main>";
            return;
        }
    }
    if (location.hash !== "#/meal/" + id) return;
    previewHref = location.hash;
    const saved = store.all().find(x => x.source && x.source === r.source);
    $app.innerHTML = "<main class='wrap'>" + backLink("Back", "#/browse") +
        (saved ? "<div class='note-box'>This one is already in your cookbook. <a href='#/recipe/" + esc(saved.id) + "'>Open it</a></div>"
            : "<button class='btn solid wide' data-act='saveMeal' data-id='" + esc(r.id) + "' style='min-height:60px;font-size:1.2rem;margin-bottom:14px'>" + (FUN ? "❤️ " : "") + "Save to my cookbook</button>") +
        recipeBody(r, false) + "</main>";
}

const SPOON_CREDIT = "<p class='source'>Some recipe ideas <a href='https://spoonacular.com/food-api' target='_blank' rel='noopener'>powered by spoonacular</a>.</p>";

function viewWiki(enc) {
    return viewExternal("#/wiki/" + enc, () => wikiRecipe(decodeURIComponent(enc || "")), "<p class='source'>Recipe from the Wikibooks Cookbook (CC BY-SA).</p>");
}
function viewExt(id) {
    id = decodeURIComponent(id || "");
    const credit = id.startsWith("lib-") ? (LIBRARY[+id.split("-")[1]] || {}).credit || "" : EXT_CREDITS[id.split("-")[0]] || "";
    return viewExternal("#/x/" + id, () => extRecipe(id), credit ? "<p class='source'>" + credit + "</p>" : "");
}
function viewSpoon(id) {
    return viewExternal("#/spoon/" + id, () => spoonRecipe(id), SPOON_CREDIT);
}

// A recipe from another library: show it with a Save button.
async function viewExternal(hash, load, credit) {
    $app.innerHTML = "<main class='wrap'>" + backLink("Back", "#/") + "<div class='spinner'></div></main>";
    let r;
    try { r = await load(); }
    catch (e) {
        $app.innerHTML = "<main class='wrap'>" + backLink("Back", "#/") + "<div class='warn-box'>Couldn't load that recipe. Check your internet and try again.</div></main>";
        return;
    }
    if (location.hash !== hash) return;
    temp[r.id] = r;
    previewHref = location.hash;
    const usable = r.ingredients.length || r.steps.length;
    const saved = store.all().find(x => x.source && x.source === r.source);
    $app.innerHTML = "<main class='wrap'>" + backLink("Back", "#/") +
        (!usable ? "<div class='warn-box'>This page doesn't have a recipe we can read." + (safeUrl(r.source) ? " <a href='" + esc(r.source) + "' target='_blank' rel='noopener'>Open the website</a>" : "") + "</div>"
            : saved ? "<div class='note-box'>This one is already in your cookbook. <a href='#/recipe/" + esc(saved.id) + "'>Open it</a></div>"
            : "<button class='btn solid wide' data-act='saveMeal' data-id='" + esc(r.id) + "' style='min-height:60px;font-size:1.2rem;margin-bottom:14px'>" + (FUN ? "❤️ " : "") + "Save to my cookbook</button>") +
        recipeBody(r, false) + credit + "</main>";
}

// ================= shopping list =================
function shopItems() { return docs ? Object.values(docs.shop.get().items) : []; }
function shopCount() { return shopItems().filter(it => !it.done).length; }
function setShop(items) { docs.shop.set({ items }); }

function addRecipeToShop(r, factor, quiet) {
    const before = shopItems().length;
    const items = addToList(docs.shop.get().items, r.ingredients, r.title, factor || 1);
    setShop(items);
    if (!quiet) {
        const n = r.ingredients.filter(x => !/:$/.test(x.trim())).length, extra = Object.keys(items).length - before;
        toast((FUN ? "🛒 " : "") + n + " ingredient" + (n === 1 ? "" : "s") + " added" + (extra < n ? " (" + (n - extra) + " combined with ones already on it)" : ""), "Open list", () => go("#/shop"));
    }
}

function viewShop() {
    $app.innerHTML = "<main class='wrap'>" + backLink("Home") + "<h1>" + (FUN ? "Shopping list 🛒" : "Shopping list") + "</h1>" +
        "<form id='shopForm' class='add-line'><input class='in' id='shopIn' placeholder='Add something, like 2 lemons' autocomplete='off' enterkeyhint='done' aria-label='Add to the list'>" +
        "<button class='btn solid'>Add</button></form>" +
        "<div id='shopList'></div></main>";
    document.getElementById("shopForm").addEventListener("submit", e => {
        e.preventDefault();
        const inp = document.getElementById("shopIn"), v = inp.value.trim();
        if (!v) return;
        inp.value = "";
        setShop(addToList(docs.shop.get().items, [v], "", 1));
    });
    renderShop();
}

function renderShop() {
    const el = document.getElementById("shopList");
    if (!el) return;
    const all = shopItems().sort((a, b) => a.at - b.at);
    const todo = all.filter(it => !it.done), done = all.filter(it => it.done);
    if (!all.length) {
        el.innerHTML = "<div class='empty'><div class='em'>" + (FUN ? "🛒" : "") + "</div><p>Your list is empty.<br>Open a recipe and tap <b>Add to list</b>, or fill it from your <a href='#/plan'>meal plan</a>.</p></div>";
        return;
    }
    const row = it => "<li class='shop-item" + (it.done ? " got" : "") + "' data-shop='" + esc(it.id) + "'><span class='box'>✓</span>" +
        "<span class='shop-t'>" + esc(itemText(it)) + (it.from && it.from.length ? "<small>" + esc(it.from.join(", ")) + "</small>" : "") + "</span>" +
        "<button class='shop-x' data-act='shopDel' data-id='" + esc(it.id) + "' aria-label='Remove'>✕</button></li>";
    el.innerHTML = (todo.length ? "<section class='section'><ul class='ings shop'>" + todo.map(row).join("") + "</ul></section>" : "<div class='note-box'>" + (FUN ? "All done! 🎉 " : "All done. ") + "Everything is in the cart.</div>") +
        (done.length ? "<section class='section'><div class='ing-head'><h2>In the cart (" + done.length + ")</h2><button class='btn small' data-act='shopClearDone'>Clear</button></div><ul class='ings shop'>" + done.map(row).join("") + "</ul></section>" : "") +
        "<div class='row'>" + (navigator.share ? "<button class='btn' data-act='shopShare'>Share list</button>" : "") +
        "<button class='btn danger' data-act='shopClearAll'>Clear the whole list</button></div>";
}

function toggleShop(id) {
    const items = Object.assign({}, docs.shop.get().items);
    if (!items[id]) return;
    items[id] = Object.assign({}, items[id], { done: !items[id].done });
    setShop(items);
}

// ================= meal plan =================
let planWeek = 0;
const DAY = 864e5;
function planDays() {
    const start = new Date(); start.setHours(12, 0, 0, 0);
    return Array.from({ length: 7 }, (_, i) => new Date(start.getTime() + (planWeek * 7 + i) * DAY));
}
function dayName(d) {
    const diff = Math.round((new Date(d).setHours(12, 0, 0, 0) - new Date().setHours(12, 0, 0, 0)) / DAY);
    const date = d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
    return diff === 0 ? "Today · " + date.replace(/^\w+,?\s*/, "") : diff === 1 ? "Tomorrow · " + date.replace(/^\w+,?\s*/, "") : date;
}
function planGet() { return docs.plan.get().days; }
function planSet(days) { docs.plan.set({ days }); }

function viewPlan() {
    const days = planGet(), list = planDays();
    const label = planWeek === 0 ? "This week" : planWeek === 1 ? "Next week" : list[0].toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " – " + list[6].toLocaleDateString(undefined, { month: "short", day: "numeric" });
    let count = 0;
    $app.innerHTML = "<main class='wrap'>" + backLink("Home") + "<h1>" + (FUN ? "Meal plan 📅" : "Meal plan") + "</h1>" +
        "<div class='week-nav'><button class='icon-btn sm' data-act='planWeek' data-d='-1' aria-label='Earlier'" + (planWeek <= 0 ? " disabled" : "") + ">‹</button><b>" + esc(label) + "</b>" +
        "<button class='icon-btn sm' data-act='planWeek' data-d='1' aria-label='Later'>›</button></div>" +
        list.map(d => {
            const k = dayKey(d);
            const ids = (days[k] || []).filter(id => store.get(id));
            count += ids.length;
            return "<section class='section day'><h2>" + esc(dayName(d)) + "</h2>" +
                (ids.length ? "<div class='sg-list'>" + ids.map((id, i) => {
                    const r = store.get(id), img = safeUrl(r.image);
                    return "<div class='sg' data-go='#/recipe/" + esc(id) + "' role='button' tabindex='0'><span class='sg-pic' " + (img ? "style=\"background-image:url('" + esc(img) + "')\"" : "") + ">" + (img ? "" : I.noPic) + "</span>" +
                        "<span class='sg-t'>" + esc(r.title) + "</span><button class='shop-x' data-act='planDel' data-day='" + k + "' data-i='" + i + "' aria-label='Take off the plan'>✕</button></div>";
                }).join("") + "</div>" : "") +
                "<button class='btn small add-day' data-act='planAdd' data-day='" + k + "'>+ Add a recipe</button></section>";
        }).join("") +
        (count ? "<button class='btn solid wide' data-act='planShop' style='min-height:60px'>" + (FUN ? "🛒 " : "") + "Put these on my shopping list</button>" : "") +
        "</main>";
}

function addToPlan(day, id) {
    const days = Object.assign({}, planGet());
    days[day] = (days[day] || []).concat(id);
    planSet(days);
}

// A list to pick from, in a pop-up. Resolves with the chosen value, or null.
function pickFrom(title, rows, searchable) {
    return new Promise(resolve => {
        const bg = document.createElement("div");
        bg.className = "modal-bg";
        bg.innerHTML = "<div class='modal pick' role='dialog' aria-modal='true'><h2>" + esc(title) + "</h2>" +
            (searchable ? "<input class='in' id='pickQ' type='search' placeholder='Find a recipe' autocomplete='off'>" : "") +
            "<div class='pick-list' id='pickList'></div><button class='btn wide' data-a='cancel'>Cancel</button></div>";
        const listEl = bg.querySelector("#pickList");
        const draw = q => {
            const shown = rows.filter(r => !q || r.label.toLowerCase().includes(q.toLowerCase()));
            listEl.innerHTML = shown.length ? shown.map(r => "<button class='pick-row' data-v='" + esc(r.value) + "'>" + esc(r.label) + "</button>").join("") : "<p class='meta'>Nothing here yet.</p>";
        };
        draw("");
        if (searchable) bg.querySelector("#pickQ").addEventListener("input", e => draw(e.target.value));
        bg.addEventListener("click", e => {
            const v = e.target.closest("[data-v]");
            if (!v && e.target !== bg && !e.target.closest("[data-a]")) return;
            e.stopPropagation();
            bg.remove();
            resolve(v ? v.dataset.v : null);
        });
        document.body.appendChild(bg);
    });
}

// ================= what can I make? =================
const haveCache = {};
function viewHave() {
    $app.innerHTML = "<main class='wrap'>" + backLink("Home") + "<h1>" + (FUN ? "What can I make? 🥕" : "What can I make?") + "</h1>" +
        "<p class='meta'>Type what you have in the fridge or cupboard, one thing at a time.</p>" +
        "<form id='haveForm' class='add-line'><input class='in' id='haveIn' placeholder='Like chicken, rice, onion' autocomplete='off' enterkeyhint='done' aria-label='Something I have'>" +
        "<button class='btn solid'>Add</button></form>" +
        "<div id='haveChips'></div><div id='haveResults'></div></main>";
    document.getElementById("haveForm").addEventListener("submit", e => {
        e.preventDefault();
        const inp = document.getElementById("haveIn");
        const words = inp.value.split(/,| and /).map(x => x.trim().toLowerCase()).filter(Boolean);
        if (!words.length) return;
        inp.value = "";
        docs.pantry.set({ have: docs.pantry.get().have.concat(words) });   // redraws through onChange
    });
    renderHave();
}

function renderHave() {
    const chips = document.getElementById("haveChips"), out = document.getElementById("haveResults");
    if (!chips) return;
    const have = docs.pantry.get().have;
    chips.innerHTML = have.length ? "<div class='chips wrap'>" + have.map((h, i) => "<button class='chip on have-chip' data-act='haveDel' data-i='" + i + "' aria-label='Remove " + esc(h) + "'>" + esc(h) + " ✕</button>").join("") +
        "<button class='chip' data-act='haveClear'>Clear all</button></div>" : "";
    if (!have.length) { out.innerHTML = "<div class='empty'><div class='em'>" + (FUN ? "🥕🧅🍗" : "") + "</div><p>Add a few things you have, and we'll find recipes that use them.</p></div>"; return; }
    // her own recipes first
    const mine = store.all().map(r => ({ r, m: matchRecipe(r.ingredients, have) })).filter(x => x.m.have > 0)
        .sort((a, b) => (a.m.total - a.m.have) - (b.m.total - b.m.have) || b.m.have - a.m.have);
    out.innerHTML = "<h3 class='sg-h'>" + (FUN ? "From my recipes 📖" : "From my recipes") + "</h3>" +
        (mine.length ? "<div class='sg-list'>" + mine.slice(0, 30).map(({ r, m }) => {
            const need = m.total - m.have;
            return sgRow(r.title, r.image, "#/recipe/" + r.id, need ? "" : "✓", need ? "Need " + m.missing.slice(0, 4).join(", ") + (need > 4 ? " and " + (need - 4) + " more" : "") : "You have everything!");
        }).join("") + "</div>" : "<p class='meta'>None of your saved recipes use these yet.</p>") +
        "<h3 class='sg-h'>" + (FUN ? "New ideas 💡" : "New ideas") + "</h3><div id='haveIdeas'><div class='spinner small'></div></div>";
    loadHaveIdeas(have);
}

// TheMealDB can look up recipes by one ingredient at a time, so ask for each and rank the
// recipes by how many of her ingredients they use.
async function loadHaveIdeas(have) {
    const key = have.slice().sort().join("|");
    let list = haveCache[key];
    if (!list) {
        const hits = {};
        const res = await Promise.all(have.slice(0, 8).map(h => mealdb("filter.php?i=" + encodeURIComponent(h.replace(/\s+/g, "_"))).then(d => d.meals || []).catch(() => null)));
        if (res.every(x => x === null)) list = null;
        else {
            res.forEach((meals, i) => (meals || []).forEach(m => {
                const x = hits[m.idMeal] || (hits[m.idMeal] = { id: "meal-" + m.idMeal, title: m.strMeal, image: m.strMealThumb ? m.strMealThumb + "/preview" : "", href: "#/meal/" + m.idMeal, uses: [] });
                x.uses.push(have[i]);
            }));
            list = Object.values(hits).sort((a, b) => b.uses.length - a.uses.length || a.title.localeCompare(b.title));
            haveCache[key] = list;
        }
    }
    const el = document.getElementById("haveIdeas");
    if (!el || key !== docs.pantry.get().have.slice().sort().join("|")) return;
    if (list === null) { el.innerHTML = "<p class='meta'>Couldn't load ideas. Check your internet.</p>"; return; }
    el.innerHTML = list.length ? "<div class='sg-list'>" + list.slice(0, 40).map(m => sgRow(m.title, m.image, m.href, "", "Uses " + m.uses.join(", "))).join("") + "</div><p class='source'>Ideas from TheMealDB.</p>"
        : "<p class='meta'>No ideas for those. Try simpler words, like “chicken” instead of “chicken thighs”.</p>";
}

// ================= photo of a recipe card =================
// The words are read on the phone itself with Tesseract.js (free, open source, Apache 2.0). It
// downloads its reading engine (about 3 MB) the first time, then the phone keeps it.
const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.esm.min.js";

// Opens the camera (or the photo gallery) and reads the picture taken.
function pickPhoto() {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "image/*";
    inp.addEventListener("change", () => { const f = inp.files && inp.files[0]; if (f) readCard(f); });
    inp.click();
}

async function readCard(file) {
    const photo = URL.createObjectURL(file);
    const mine = Symbol();
    readCard.current = mine;
    $app.innerHTML = "<main class='wrap center'><img class='card-photo' src='" + esc(photo) + "' alt=''>" +
        "<h2>" + (FUN ? "Reading your card… 👓" : "Reading your card…") + "</h2>" +
        "<div class='progress read'><div id='readProg' style='width:3%'></div></div><p class='meta' id='readMsg'>Getting ready</p>" +
        "<button class='btn' data-act='cancelRead'>Cancel</button></main>";
    let text = "";
    try {
        const canvas = await cardCanvas(file);
        const T = (await import(TESSERACT)).default;
        const worker = await T.createWorker("eng", 1, {
            logger: m => {
                if (readCard.current !== mine) return;
                const bar = document.getElementById("readProg"), msg = document.getElementById("readMsg");
                const loading = /load|initializ/i.test(m.status || "");
                if (bar) bar.style.width = Math.round((loading ? 5 + 25 * (m.progress || 0) : 30 + 70 * (m.progress || 0))) + "%";
                if (msg) msg.textContent = loading ? "Getting ready (only slow the first time)" : "Reading the words";
            }
        });
        readCard.worker = worker;
        const { data } = await worker.recognize(canvas);
        text = data.text || "";
        worker.terminate();
    } catch (e) {
        if (readCard.current !== mine) return;
        console.warn("card read failed", e);
        $app.innerHTML = "<main class='wrap'>" + backLink("Home") + "<div class='warn-box'>Couldn't read the card. Check your internet (it's needed the first time), then try again.</div></main>";
        return;
    }
    if (readCard.current !== mine) return;
    const lines = text.split("\n").map(l => l.replace(/[|_~=]+/g, " ").replace(/\s+/g, " ").trim()).filter(l => l.length > 1 && /[a-z0-9]/i.test(l));
    if (!lines.length) {
        $app.innerHTML = "<main class='wrap'>" + backLink("Home") + "<img class='card-photo' src='" + esc(photo) + "' alt=''>" +
            "<div class='warn-box'>We couldn't make out any words. Try again in good light, with the card flat and filling the photo.</div>" +
            "<button class='btn solid wide' data-act='scanAgain'>Take another photo</button></main>";
        return;
    }
    const r = recipeFromText(lines.join("\n")) || { title: "My recipe", ingredients: [], steps: lines, notes: "" };
    if (!r.ingredients.length && !r.steps.length) r.steps = lines;
    draft = Object.assign(r, { photo });
    go("#/add");
}

// The photo, shrunk to a size that reads well and turned grey with stronger contrast.
async function cardCanvas(file) {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    let lo = 255, hi = 0;
    const grey = new Uint8ClampedArray(p.length / 4);
    for (let i = 0; i < grey.length; i++) { const v = 0.299 * p[i * 4] + 0.587 * p[i * 4 + 1] + 0.114 * p[i * 4 + 2]; grey[i] = v; }
    // stretch between the 2% darkest and 2% lightest, so faded pencil gets darker
    const hist = new Array(256).fill(0); grey.forEach(v => hist[v]++);
    let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > grey.length * 0.02) { lo = v; break; } }
    acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > grey.length * 0.02) { hi = v; break; } }
    const span = Math.max(1, hi - lo);
    for (let i = 0; i < grey.length; i++) { const v = Math.max(0, Math.min(255, (grey[i] - lo) * 255 / span)); p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = v; }
    g.putImageData(d, 0, 0);
    return c;
}

// ---------- settings ----------
function viewSettings() {
    const sizes = [[1, "Normal"], [1.15, "Big"], [1.3, "Bigger"]];
    $app.innerHTML = "<main class='wrap'>" + backLink("Home") + "<h1>Settings</h1>" +
        "<section class='section'><h2>Text size</h2><div class='row'>" +
        sizes.map(([v, l]) => "<button class='btn" + (Math.abs((prefs.scale || 1) - v) < .01 ? " solid" : "") + "' data-scale='" + v + "'>" + l + "</button>").join("") +
        "</div></section>" +
        (C.cloud && user && !C.onePerson ? "<section class='section'><h2>Signed in</h2><p class='meta'>" + esc(user.email || "") + "</p><button class='btn' data-act='signout'>Sign out</button></section>" : "") +
        "<p class='source'>" + esc(C.name) + " · " + store.all().length + " recipes</p></main>";
}

function editNote(id) {
    const r = store.get(id);
    if (!r) return;
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML = "<div class='modal' role='dialog' aria-modal='true'><h2>" + (FUN ? "My notes 📝" : "Notes") + "</h2>" +
        "<textarea class='in' id='noteIn' style='min-height:160px' placeholder='Like: use less salt, or bake 5 minutes longer'>" + esc(r.notes) + "</textarea>" +
        "<div class='row' style='margin-top:12px'><button class='btn' data-a='no'>Cancel</button><button class='btn solid' data-a='yes'>Save</button></div></div>";
    bg.addEventListener("click", async e => {
        const a = e.target.closest("[data-a]");
        if (!a && e.target !== bg) return;
        e.stopPropagation();
        if (a && a.dataset.a === "yes") {
            r.notes = document.getElementById("noteIn").value.trim();
            await store.save(r);
            toast(FUN ? "Note saved ✏️" : "Note saved");
            viewRecipe(r.id);
        }
        bg.remove();
    });
    document.body.appendChild(bg);
    setTimeout(() => { const t = document.getElementById("noteIn"); if (t) t.focus(); }, 50);
}

function shareRecipe(r) {
    const text = r.title + "\n\nIngredients:\n" + r.ingredients.map(x => "• " + x).join("\n") +
        "\n\nSteps:\n" + r.steps.map((s, i) => (i + 1) + ". " + s).join("\n") + (r.notes ? "\n\nNotes:\n" + r.notes : "") +
        (FUN ? "\n\nFrom " + C.name + " ❤️" : "");
    navigator.share({ title: r.title, text }).catch(() => {});
}

// ================= cooking mode =================
let cook = null;           // { r, idx, got:Set, wake }
let timer = null;          // { end, label, int }
let alarmLoop = null;

function viewCook(id) {
    const r = getRecipe(id);
    if (!r) return go("#/");
    unlockAudio();
    const pages = r.steps.length;
    cook = { r, idx: r.ingredients.length ? -1 : 0, got: new Set(), wake: null };
    if (!pages && r.ingredients.length) cook.idx = -1;
    $app.innerHTML = "<div class='cook' id='cook'>" +
        "<div class='cook-top'><button class='icon-btn' data-act='closeCook' aria-label='Close cooking mode'>" + SVG.close + "</button>" +
        "<div class='count' id='count'></div><span class='cook-top-space' aria-hidden='true'></span>" +
        "</div><div class='progress'><div id='prog'></div></div>" +
        "<div id='timerSlot'></div>" +
        "<div class='cook-body' id='cookBody'></div>" +
        "<div class='cook-nav'><button class='nav-btn prev' data-act='prev' id='prevBtn'>" + SVG.left + "Back</button>" +
        "<button class='nav-btn next' data-act='next' id='nextBtn'>Next" + SVG.right + "</button></div></div>";
    document.body.classList.add("cooking");
    document.querySelectorAll(".toast").forEach(t => t.classList.remove("show"));
    keepAwake();
    renderStep();
    renderTimer();
    const body = document.getElementById("cookBody");
    let sx = 0, sy = 0;
    body.addEventListener("touchstart", e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    body.addEventListener("touchend", e => {
        const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) dx < 0 ? stepBy(1) : stepBy(-1);
    }, { passive: true });
}

function stopCook() {
    document.body.classList.remove("cooking");
    if (!cook) return;
    if (cook.wake) { cook.wake.release().catch(() => {}); }
    cook = null;
    const done = document.querySelector(".done");
    if (done) done.remove();
}

async function keepAwake() {
    if (!cook || !("wakeLock" in navigator)) return;
    try {
        cook.wake = await navigator.wakeLock.request("screen");
    } catch (e) { /* battery saver or not allowed; the screen may dim */ }
}
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && cook) keepAwake();
});

function renderStep() {
    if (!cook) return;
    const { r, idx } = cook;
    const total = r.steps.length;
    document.getElementById("count").textContent = idx < 0 ? "Ingredients" : "Step " + (idx + 1) + " of " + total;
    document.getElementById("prog").style.width = (total ? ((idx + 1) / total) * 100 : 100) + "%";
    const body = document.getElementById("cookBody");
    if (idx < 0) {
        body.innerHTML = "<div class='cook-ings'><h2>" + (FUN ? "Get these ready 🧺" : "Get these ready") + "</h2><ul class='ings'>" +
            ingLines(r).map((x, i) => "<li data-cing='" + i + "' class='" + (cook.got.has(i) ? "got" : "") + "'><span class='box'>✓</span><span>" + esc(x) + "</span></li>").join("") + "</ul></div>";
    } else {
        const step = r.steps[idx];
        const times = findDurations(step);
        body.innerHTML = "<div class='fit' id='fit'><div class='fit-text' id='fitText'>" + esc(step) + "</div></div>" +
            (times.length ? "<div class='timer-row'>" + times.map(t => "<button class='timer-btn' data-timer='" + t.seconds + "' data-label='" + esc(t.label) + "'>⏱ Start " + esc(fmtLen(t.seconds)) + " timer</button>").join("") + "</div>" : "");
        fitText();
    }
    const prev = document.getElementById("prevBtn"), next = document.getElementById("nextBtn");
    prev.disabled = idx <= (r.ingredients.length ? -1 : 0);
    const last = idx >= total - 1;
    next.innerHTML = last ? (FUN ? "Done! 🎉" : "Done") : (idx < 0 ? "Start" : "Next") + SVG.right;
}

// The biggest font size that still fits the step on screen.
function fitText() {
    const box = document.getElementById("fit"), el = document.getElementById("fitText");
    if (!box || !el) return;
    el.style.overflowWrap = "normal"; // so a word too wide for the screen counts as not fitting
    let lo = 18, hi = 160;
    const fits = () => el.scrollHeight <= box.clientHeight && el.scrollWidth <= box.clientWidth;
    while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        el.style.fontSize = mid + "px";
        if (fits()) lo = mid; else hi = mid;
    }
    el.style.fontSize = lo + "px";
    if (!fits()) el.style.overflowWrap = "anywhere"; // a very long word (like a web link)
}
window.addEventListener("resize", () => { if (cook) fitText(); });

function stepBy(d) {
    if (!cook) return;
    const min = cook.r.ingredients.length ? -1 : 0;
    const last = cook.r.steps.length - 1;
    if (d > 0 && cook.idx >= last) return finishCooking();
    const n = Math.max(min, Math.min(last, cook.idx + d));
    if (n === cook.idx) return;
    cook.idx = n;
    renderStep();
}

async function finishCooking() {
    if (!cook) return;
    const r = cook.r;
    if (store.get(r.id)) { r.lastCooked = Date.now(); store.save(r); }
    const el = document.createElement("div");
    el.className = "done";
    el.innerHTML = (FUN ? "<img class='avatar' id='cheerAvatar' src='" + esc(C.avatar) + "' alt=''>" : "") +
        "<h2>" + esc(FUN ? CHEERS[Math.floor(Math.random() * CHEERS.length)] : "All done") + "</h2>" +
        "<p class='meta'>" + esc(r.title) + "</p>" +
        "<div class='row'><button class='btn' data-act='cookAgain'>Back to steps</button><button class='btn solid' data-go='#/'>Home</button></div>";
    document.body.appendChild(el);
    if (FUN) { confetti(); play(document.getElementById("cheerAvatar"), "cheer"); chime(); }
}

// ---------- timer ----------
function fmtLen(sec) {
    if (sec >= 3600) { const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60); return h + " hr" + (m ? " " + m + " min" : ""); }
    if (sec >= 60) return Math.round(sec / 60) + " min";
    return sec + " sec";
}
function fmtClock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(ss).padStart(2, "0");
}
function startTimer(seconds, label) {
    unlockAudio();
    stopTimer();
    timer = { end: Date.now() + seconds * 1000, label: label || fmtLen(seconds), int: setInterval(tick, 250) };
    beep(880, 120);
    toast("Timer set for " + fmtLen(seconds));
    renderTimer();
}
function stopTimer() {
    if (timer) clearInterval(timer.int);
    timer = null;
    renderTimer();
}
function tick() {
    if (!timer) return;
    const left = timer.end - Date.now();
    const el = document.getElementById("timerLeft");
    if (el) el.textContent = fmtClock(left);
    if (left <= 0) { stopTimer(); ringAlarm(); }
}
function renderTimer() {
    const slot = document.getElementById("timerSlot");
    if (!slot) return;
    slot.innerHTML = timer ? "<div class='timer-bar'>⏱ <span id='timerLeft'>" + fmtClock(timer.end - Date.now()) + "</span><button data-act='stopTimer'>Stop</button></div>" : "";
}
function ringAlarm() {
    const el = document.createElement("div");
    el.className = "alarm";
    el.innerHTML = "<h2>" + (FUN ? "⏰ Ding ding!" : "Timer done") + "</h2><p style='font-size:1.4rem'>Your timer is up.</p><button class='btn' data-act='alarmOk'>OK</button>";
    document.body.appendChild(el);
    let n = 0;
    const ring = () => { beep(988, 180, 0); beep(988, 180, .25); beep(1318, 300, .5); if (navigator.vibrate) navigator.vibrate([300, 150, 300]); if (++n > 60) stopAlarm(); };
    ring();
    alarmLoop = setInterval(ring, 1500);
}
function stopAlarm() {
    clearInterval(alarmLoop); alarmLoop = null;
    if (navigator.vibrate) navigator.vibrate(0);
    document.querySelectorAll(".alarm").forEach(x => x.remove());
}


// ================= taps =================
document.addEventListener("click", async e => {
    const t = e.target;
    // tapping anywhere else puts the joke bubble away
    if (!t.closest(".bubble, .avatar-btn")) document.querySelectorAll(".bubble").forEach(b => b.remove());
    const heart = t.closest("[data-heart]");
    if (heart) { e.stopPropagation(); return toggleFav(heart.dataset.heart, heart); }
    const goEl = t.closest("[data-go]");
    const actEl = t.closest("[data-act]");
    if (actEl && (!goEl || goEl.contains(actEl))) return act(actEl.dataset.act, actEl, e);
    if (goEl) { e.preventDefault(); return go(goEl.dataset.go); }
    const f = t.closest("[data-filter]");
    if (f) { filter = f.dataset.filter; document.querySelectorAll("[data-filter]").forEach(x => x.classList.toggle("on", x === f)); return renderList(); }
    const cat = t.closest("[data-cat]");
    if (cat) { browse.cat = cat.dataset.cat; browse.sub = ""; browse.q = ""; const s = document.getElementById("bSearch"); if (s) s.value = ""; return loadBrowse(); }
    const sub = t.closest("[data-sub]");
    if (sub) { browse.sub = sub.dataset.sub; browse.q = ""; const s = document.getElementById("bSearch"); if (s) s.value = ""; return loadBrowse(); }
    const shopEl = t.closest("[data-shop]");
    if (shopEl) return toggleShop(shopEl.dataset.shop);
    const ing = t.closest("[data-ing]");
    if (ing) return ing.classList.toggle("got");
    const cing = t.closest("[data-cing]");
    if (cing && cook) { const i = +cing.dataset.cing; cook.got.has(i) ? cook.got.delete(i) : cook.got.add(i); return cing.classList.toggle("got"); }
    const tm = t.closest("[data-timer]");
    if (tm) return startTimer(+tm.dataset.timer, tm.dataset.label);
    const sc = t.closest("[data-scale]");
    if (sc) { prefs.scale = +sc.dataset.scale; savePrefs(); return viewSettings(); }
});

document.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.matches(".card[data-go]")) go(e.target.dataset.go);
    if (!cook || e.target.matches("input, textarea")) return;
    if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); stepBy(1); }
    if (e.key === "ArrowLeft") stepBy(-1);
    if (e.key === "Escape") go("#/recipe/" + cook.r.id);
});

// ---------- jokes: tap Mel's picture for a question, tap again for the answer, and so on ----------
let joke = null, jokeStep = 0, jokeBusy = false;
async function tellJoke() {
    const btn = document.querySelector(".avatar-btn"), img = document.getElementById("avatar");
    if (!btn || jokeBusy) return;
    play(img, "wave");
    let text;
    if (joke && jokeStep === 1) {
        text = esc(joke[1]);
        jokeStep = 2;
    } else {
        jokeBusy = true;
        try { joke = await (await import("./jokes.js")).nextJoke(); }
        catch (e) { joke = ["What do you call a cook with no internet?", "Still the best cook ever! ❤️"]; }
        jokeBusy = false;
        text = joke[0].split(" / ").map(esc).join("<br>");
        jokeStep = 1;
    }
    document.querySelectorAll(".bubble").forEach(b => b.remove());
    const b = document.createElement("div");
    b.className = "bubble joke" + (jokeStep === 2 ? " answer" : "");
    b.setAttribute("role", "status");
    b.innerHTML = "<span class='bubble-text'>" + text + "</span>";
    b.addEventListener("click", e => { e.stopPropagation(); tellJoke(); });
    btn.closest(".top").appendChild(b);
}

async function act(name, el) {
    switch (name) {
        case "paste": return startPaste();
        case "clearSearch": { search = ""; const s = document.getElementById("search"); if (s) { s.value = ""; s.focus(); } return renderSearch(); }
        case "quip": return tellJoke();
        case "install":
            if (installEvent) {
                const ev = installEvent;
                installEvent = null;
                ev.prompt();
                const choice = await ev.userChoice.catch(() => null);
                if (choice && choice.outcome === "accepted") { try { localStorage.setItem(INSTALLED_KEY, "1"); } catch (e) { /* ignore */ } }
                renderInstall();
            } else installHelp();
            return;
        case "delete": {
            const r = store.get(el.dataset.id);
            if (!r) return;
            if (await ask("Delete “" + r.title + "”?", "Delete", "Keep it")) {
                await store.remove(r.id);
                go("#/");
                toast("Deleted", "Undo", async () => { await store.save(r); go("#/recipe/" + r.id); });
            }
            return;
        }
        case "share": { const r = store.get(el.dataset.id); if (r) shareRecipe(r); return; }
        case "saveMeal": {
            const r = temp[el.dataset.id];
            if (!r) return;
            const saved = await store.save(Object.assign({}, r, { id: newId(), createdAt: Date.now() }));
            celebrateSave();
            return go("#/recipe/" + saved.id);
        }
        case "random":
            try {
                const d = await mealdb("random.php");
                const m = d.meals && d.meals[0];
                if (m) { temp["meal-" + m.idMeal] = normalize(Object.assign(recipeFromMeal(m), { id: "meal-" + m.idMeal })); go("#/meal/" + m.idMeal); }
            } catch (e) { toast("Couldn't load a recipe. Check your internet."); }
            return;
        case "signout":
            if (await ask("Sign out of " + C.name + "?", "Sign out")) { await cloud.signOutNow(); }
            return;
        case "closeCook": {
            const id = cook ? String(cook.r.id) : "";
            return go(store.get(id) ? "#/recipe/" + id : temp[id] ? previewHref : "#/");
        }
        case "prev": return stepBy(-1);
        case "next": return stepBy(1);
        case "stopTimer": return stopTimer();
        case "alarmOk": return stopAlarm();
        case "cookAgain": document.querySelectorAll(".done").forEach(x => x.remove()); return;
        case "scaleBy": return scaleBy(el.dataset.id, +el.dataset.d);
        case "star": {
            const r = store.get(el.dataset.id);
            if (!r) return;
            const n = +el.dataset.n;
            r.rating = r.rating === n ? 0 : n;
            await store.save(r);
            const box = document.getElementById("stars");
            if (box) box.innerHTML = starsHtml(r);
            if (FUN && r.rating === 5) { confetti({ count: 40, duration: 1400 }); toast("A five-star recipe! ⭐"); }
            return;
        }
        case "note": return editNote(el.dataset.id);
        case "shopAdd": { const r = getRecipe(el.dataset.id); if (r) addRecipeToShop(r, scaleOf[r.id]); return; }
        case "shopDel": { const items = Object.assign({}, docs.shop.get().items); delete items[el.dataset.id]; setShop(items); return; }
        case "shopClearDone": { const items = {}; shopItems().filter(it => !it.done).forEach(it => { items[it.id] = it; }); setShop(items); return; }
        case "shopClearAll":
            if (await ask("Clear the whole shopping list?", "Clear it", "Keep it")) setShop({});
            return;
        case "shopShare": {
            const list = shopItems().filter(it => !it.done).sort((a, b) => a.at - b.at);
            navigator.share({ title: "Shopping list", text: "Shopping list\n" + list.map(it => "• " + itemText(it)).join("\n") }).catch(() => {});
            return;
        }
        case "planWeek": planWeek = Math.max(0, planWeek + +el.dataset.d); return viewPlan();
        case "planAdd": {
            const rows = store.all().sort((a, b) => (b.favorite - a.favorite) || a.title.localeCompare(b.title)).map(r => ({ value: r.id, label: (r.favorite ? "♥ " : "") + r.title }));
            if (!rows.length) return toast("Save a recipe first, then you can plan it.");
            const id = await pickFrom("Pick a recipe", rows, rows.length > 6);
            if (id) { addToPlan(el.dataset.day, id); viewPlan(); }
            return;
        }
        case "planDel": {
            const days = Object.assign({}, planGet()), k = el.dataset.day;
            const live = (days[k] || []).filter(id => store.get(id));
            live.splice(+el.dataset.i, 1);
            days[k] = live;
            planSet(days);
            return viewPlan();
        }
        case "planPick": {
            const r = store.get(el.dataset.id);
            if (!r) return;
            const start = new Date(); start.setHours(12, 0, 0, 0);
            const rows = Array.from({ length: 14 }, (_, i) => new Date(start.getTime() + i * DAY)).map(d => ({ value: dayKey(d), label: dayName(d) }));
            const day = await pickFrom("Which day?", rows);
            if (!day) return;
            addToPlan(day, r.id);
            toast((FUN ? "📅 " : "") + "Added to " + rows.find(x => x.value === day).label.split(" · ")[0], "Open plan", () => { planWeek = 0; go("#/plan"); });
            return;
        }
        case "planShop": {
            const days = planGet(), today = dayKey(new Date());
            const recipes = planDays().map(dayKey).filter(k => k >= today).flatMap(k => days[k] || []).map(id => store.get(id)).filter(Boolean);
            if (!recipes.length) return toast("Nothing planned from today on.");
            recipes.forEach(r => addRecipeToShop(r, 1, true));
            if (FUN) confetti({ count: 50, duration: 1500 });
            toast((FUN ? "🛒 " : "") + "Added " + recipes.length + " recipe" + (recipes.length === 1 ? "" : "s") + " to your shopping list", "Open list", () => go("#/shop"));
            return;
        }
        case "haveDel": { const have = docs.pantry.get().have.slice(); have.splice(+el.dataset.i, 1); docs.pantry.set({ have }); return; }
        case "haveClear": docs.pantry.set({ have: [] }); return;
        case "scan": case "scanAgain": return pickPhoto();
        case "cancelRead": readCard.current = null; if (readCard.worker) readCard.worker.terminate(); return go("#/");
    }
}

// ================= start =================
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvent = e; renderInstall(); });
window.addEventListener("appinstalled", () => {
    installEvent = null;
    try { localStorage.setItem(INSTALLED_KEY, "1"); } catch (e) { /* ignore */ }
    renderInstall();
});
window.addEventListener("hashchange", route);

// Something shared to the app from another app (Android share menu), see share_target in the manifest.
function takeShared() {
    const p = new URLSearchParams(location.search);
    if (!p.has("url") && !p.has("text") && !p.has("title")) return null;
    const shared = { text: [p.get("url"), p.get("text")].filter(Boolean).join("\n"), title: p.get("title") || "" };
    history.replaceState(null, "", location.pathname + (location.hash || "#/"));
    return shared;
}

function startWith(s, d) {
    store = s;
    if (docs) Object.values(docs).forEach(x => x.close());
    docs = d || { shop: new LocalDoc(C.storageKey + ".shop", cleanShop), plan: new LocalDoc(C.storageKey + ".plan", cleanPlan), pantry: new LocalDoc(C.storageKey + ".pantry", cleanPantry) };
    // a change from another phone (or the server's copy arriving) shows straight away
    docs.shop.onChange(() => { if (/^#\/shop/.test(location.hash)) renderShop(); });
    docs.plan.onChange(() => { if (/^#\/plan/.test(location.hash) && !document.querySelector(".modal-bg")) viewPlan(); });
    docs.pantry.onChange(() => { if (/^#\/have/.test(location.hash)) renderHave(); });
    store.onChange(() => { if (/^#?\/?$/.test(location.hash)) renderList(); });
    store.onError = msg => toast(msg);
    const shared = takeShared();
    if (shared) handleIncoming(shared.text, shared.title);
    else route();
}

// The fun version is for one person: after her first sign-in the phone remembers her email (it is never
// put in the code, which is public), so from then on she only types her password.
const EMAIL_KEY = "cookbook.signInEmail";
function savedEmail() { try { return C.onePerson ? localStorage.getItem(EMAIL_KEY) || "" : ""; } catch (e) { return ""; } }

function viewSignIn(msg) {
    const known = savedEmail();
    $app.innerHTML = header(FUN ? "Sign in once, and every recipe saves itself" : "Sign in with your E&C account") + "<main class='wrap'>" +
        "<form id='signin' class='section' autocomplete='on'>" +
        (known
            // This version is only for one person, so only her password is asked for. The hidden
            // username lets the phone remember the password for this account.
            ? "<input type='hidden' id='sEmail' name='username' autocomplete='username' value='" + esc(known) + "'>" +
              "<p class='signin-who'>" + (C.avatar ? "<img src='" + esc(C.avatar) + "' alt=''>" : "") + "<span>Hi " + esc(C.person || "") + "!<small>Type your password to start</small></span></p>"
            : "<label class='f' for='sEmail'>Email</label><input class='in' id='sEmail' name='username' autocomplete='username' inputmode='email' autocapitalize='none' placeholder='" + (C.onePerson ? "Your email" : "name@ec.com") + "' required>") +
        "<label class='f' for='sPass'>Password</label><input class='in' id='sPass' name='password' type='password' autocomplete='current-password' required" + (known ? " autofocus" : "") + ">" +
        "<p class='meta' id='sMsg' role='alert' style='margin-top:12px'>" + esc(msg || (FUN ? "You'll stay signed in on this phone." : "Use the same sign-in as Timeclock and the other E&C apps.")) + "</p>" +
        "<button class='btn solid wide' id='sBtn' style='min-height:60px;font-size:1.2rem'>" + (FUN ? "Let's cook! 👩‍🍳" : "Sign in") + "</button></form></main>";
    document.getElementById("signin").addEventListener("submit", async e => {
        e.preventDefault();
        const btn = document.getElementById("sBtn"), m = document.getElementById("sMsg");
        btn.disabled = true; m.textContent = "Signing in…";
        try {
            const email = document.getElementById("sEmail").value;
            await cloud.signInWith(email, document.getElementById("sPass").value);
            if (C.onePerson) try { localStorage.setItem(EMAIL_KEY, cloud.fullEmail(email)); } catch (e) { /* not remembered */ }
        } catch (err) {
            const code = err && err.code;
            m.textContent = known && /invalid-credential|wrong-password/.test(code || "") ? "That password isn't right. Try again."
                : cloud.SIGNIN_ERRORS[code] || "Couldn't sign in. Try again.";
            btn.disabled = false;
        }
    });
}

// Recipes saved on this phone before saving to the account was switched on get sent up once.
function uploadPhoneRecipes(cs) {
    try {
        const old = new LocalStore(C.storageKey);
        const list = old.all();
        if (!list.length) return;
        list.forEach(r => { if (!cs.get(r.id)) cs.save(r); });
        localStorage.removeItem(C.storageKey);
    } catch (e) { /* leave them on the phone */ }
}

async function boot() {
    // Lets buttons show their pressed look the moment a finger touches them.
    document.addEventListener("touchstart", () => {}, { passive: true });
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
    // Ask Chrome to never clear this app's saved recipes to free up space.
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* older browser */ }
    if (!C.cloud) return startWith(new LocalStore(C.storageKey));
    $app.innerHTML = "<main class='wrap center'><div class='spinner'></div></main>";
    try {
        cloud = await import("./cloud.js");
    } catch (e) {
        $app.innerHTML = "<main class='wrap center'><h2>Can't connect</h2><p class='meta'>Check your internet, then open the app again.</p><button class='btn solid' onclick='location.reload()'>Try again</button></main>";
        return;
    }
    cloud.watchUser(u => {
        if (store && store.close) store.close();
        store = null;
        user = u;
        if (!u) return viewSignIn();
        const cs = new cloud.CloudStore(u.uid);
        uploadPhoneRecipes(cs);
        startWith(cs, { shop: new cloud.CloudDoc(u.uid, "shop", cleanShop), plan: new cloud.CloudDoc(u.uid, "plan", cleanPlan), pantry: new cloud.CloudDoc(u.uid, "pantry", cleanPantry) });
    });
}

boot();

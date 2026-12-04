// Where recipes are kept.
// - Melissa's Recipes: only on the phone (localStorage).
// - Cookbook: in the E&C Firebase Realtime Database under cookbook/users/<uid>/recipes, with a copy
//   on the phone so it opens instantly and works without signal. See cloud.js.

export function newId() {
    return "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// Firebase drops empty lists and won't take undefined, so recipes are tidied both ways.
export function normalize(r) {
    if (!r || typeof r !== "object") return null;
    const list = v => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : [])
        .map(x => String(x == null ? "" : x).trim()).filter(Boolean);
    return {
        id: String(r.id || newId()),
        title: String(r.title || "Untitled recipe").trim(),
        ingredients: list(r.ingredients),
        steps: list(r.steps),
        notes: String(r.notes || ""),
        image: String(r.image || ""),
        source: String(r.source || ""),
        servings: String(r.servings || ""),
        totalTime: String(r.totalTime || ""),
        favorite: !!r.favorite,
        rating: Math.max(0, Math.min(5, Math.round(Number(r.rating) || 0))),
        createdAt: Number(r.createdAt) || Date.now(),
        updatedAt: Number(r.updatedAt) || Date.now(),
        lastCooked: Number(r.lastCooked) || 0
    };
}

export class LocalStore {
    constructor(key) {
        this.key = key;
        this.listeners = new Set();
        this.recipes = {};
        try {
            const raw = JSON.parse(localStorage.getItem(key) || "{}");
            Object.values(raw.recipes || {}).forEach(r => { const n = normalize(r); if (n) this.recipes[n.id] = n; });
        } catch (e) { this.recipes = {}; }
    }
    persist() {
        try { localStorage.setItem(this.key, JSON.stringify({ v: 1, recipes: this.recipes })); }
        catch (e) { this.emitError("Your phone is out of space for recipes."); }
    }
    onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
    emit() { this.listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); }
    emitError(msg) { (this.onError || (() => {}))(msg); }
    all() { return Object.values(this.recipes); }
    get(id) { return this.recipes[id] || null; }
    async save(recipe) {
        const r = normalize(Object.assign({}, recipe, { updatedAt: Date.now() }));
        this.recipes[r.id] = r;
        this.persist();
        this.emit();
        return r;
    }
    async remove(id) {
        delete this.recipes[id];
        this.persist();
        this.emit();
    }
    // Replace everything with what the server has (cloud.js).
    replaceAll(map) {
        this.recipes = {};
        Object.values(map || {}).forEach(r => { const n = normalize(r); if (n) this.recipes[n.id] = n; });
        this.persist();
        this.emit();
    }
}

// One small piece of data that isn't a recipe (the shopping list, the meal plan, what's in the
// cupboard), kept on the phone. cloud.js's CloudDoc also saves it to the account.
export class LocalDoc {
    constructor(key, clean) {
        this.key = key;
        this.clean = clean;
        this.listeners = new Set();
        try { this.value = clean(JSON.parse(localStorage.getItem(key) || "null")); } catch (e) { this.value = clean(null); }
    }
    get() { return this.value; }
    set(v) { this.value = this.clean(v); this.persist(); this.emit(); }
    persist() { try { localStorage.setItem(this.key, JSON.stringify(this.value)); } catch (e) { /* full */ } }
    onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
    emit() { this.listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); }
    close() {}
}

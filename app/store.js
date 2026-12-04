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
    // Replace everything (loading a backup merges instead, see importAll).
    replaceAll(map) {
        this.recipes = {};
        Object.values(map || {}).forEach(r => { const n = normalize(r); if (n) this.recipes[n.id] = n; });
        this.persist();
        this.emit();
    }
    async importAll(list) {
        let added = 0;
        for (const r of list) {
            const n = normalize(r);
            if (!n) continue;
            const had = this.recipes[n.id];
            if (!had || had.updatedAt < n.updatedAt) { await this.save(Object.assign(n, { updatedAt: n.updatedAt })); added++; }
        }
        return added;
    }
}

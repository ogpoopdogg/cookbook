// Sign-in and saving for the plain Cookbook, using the same Firebase project and sign-in accounts as
// the other E&C apps (Timeclock, Garage, ...). Each person's recipes are at
// cookbook/users/<their uid>/recipes/<recipe id>, and their shopping list, meal plan and cupboard list
// are at cookbook/users/<uid>/shop, /plan and /pantry. The database rules for that path are in the README.
//
// A copy is kept on the phone (LocalStore) so the cookbook opens straight away and still works without
// signal. Changes made offline are remembered in a "to send" list and sent when the connection is back.

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import {
    initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence,
    onAuthStateChanged, signInWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { getDatabase, ref, onValue, set, remove } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";
import { firebaseConfig } from "../firebase-config.js";
import { LocalStore, LocalDoc, normalize } from "./store.js";

const app = initializeApp(firebaseConfig);
// Same persistence as the other E&C apps, so someone already signed in to one of them on this
// phone (same web address) is signed in here too.
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] });
const db = getDatabase(app);

export const EMAIL_DOMAIN = "@ec.com";

// People can type just their name ("justin") and the E&C email ending is added.
export function fullEmail(typed) {
    const t = String(typed || "").trim().toLowerCase();
    if (!t) return "";
    return t.includes("@") ? t : t + EMAIL_DOMAIN;
}

export function watchUser(fn) {
    return onAuthStateChanged(auth, fn);
}

export async function signInWith(typedEmail, password) {
    return signInWithEmailAndPassword(auth, fullEmail(typedEmail), password);
}

export function signOutNow() {
    return signOut(auth);
}

export const SIGNIN_ERRORS = {
    "auth/invalid-credential": "That email or password isn't right.",
    "auth/wrong-password": "That password isn't right.",
    "auth/user-not-found": "There's no E&C sign-in with that email.",
    "auth/invalid-email": "That doesn't look like an email.",
    "auth/too-many-requests": "Too many tries. Wait a few minutes and try again.",
    "auth/network-request-failed": "No internet connection. Try again when you have signal.",
    "auth/user-disabled": "This sign-in has been turned off."
};

export class CloudStore extends LocalStore {
    constructor(uid) {
        super("cookbook.cache." + uid);
        this.uid = uid;
        this.pendingKey = "cookbook.pending." + uid;
        try { this.pending = JSON.parse(localStorage.getItem(this.pendingKey) || "{}"); } catch (e) { this.pending = {}; }
        this.path = "cookbook/users/" + uid + "/recipes";
        this.stop = onValue(ref(db, this.path), snap => this.fromServer(snap.val() || {}), err => {
            console.warn("cookbook read failed", err);
            this.emitError(err && /permission/i.test(String(err.code || err.message))
                ? "Saving to your account isn't switched on yet, so recipes are only on this phone for now."
                : "Couldn't reach your saved recipes. Showing the copy on this phone.");
        });
    }
    savePending() {
        try { localStorage.setItem(this.pendingKey, JSON.stringify(this.pending)); } catch (e) { /* full */ }
    }
    fromServer(map) {
        const merged = {};
        Object.values(map).forEach(r => { const n = normalize(r); if (n) merged[n.id] = n; });
        // Changes this phone hasn't sent yet win over what the server has, and are sent again.
        Object.keys(this.pending).forEach(id => {
            if (this.pending[id] === "delete") delete merged[id];
            else if (this.recipes[id]) merged[id] = this.recipes[id];
            this.send(id);
        });
        this.recipes = merged;
        this.persist();
        this.emit();
    }
    send(id) {
        const what = this.pending[id];
        if (!what) return;
        const r = this.recipes[id];
        const p = what === "delete" || !r ? remove(ref(db, this.path + "/" + id)) : set(ref(db, this.path + "/" + id), r);
        p.then(() => {
            if (this.pending[id] === what) { delete this.pending[id]; this.savePending(); }
        }).catch(err => {
            console.warn("cookbook save failed", err);
            if (/permission/i.test(String(err && (err.code || err.message)))) {
                this.emitError("Saving to your account isn't switched on yet, so this recipe is only on this phone for now.");
            }
        });
    }
    async save(recipe) {
        const r = await super.save(recipe);
        this.pending[r.id] = "save";
        this.savePending();
        this.send(r.id);
        return r;
    }
    async remove(id) {
        await super.remove(id);
        this.pending[id] = "delete";
        this.savePending();
        this.send(id);
    }
    close() { if (this.stop) this.stop(); }
}

// The shopping list, meal plan or cupboard list, saved at cookbook/users/<uid>/<name> with a copy on
// the phone. A change made without signal is marked "not sent yet" and wins when the connection is back.
export class CloudDoc extends LocalDoc {
    constructor(uid, name, clean) {
        super("cookbook.doc." + uid + "." + name, clean);
        this.dirtyKey = this.key + ".unsent";
        this.path = "cookbook/users/" + uid + "/" + name;
        this.version = 0;
        this.stop = onValue(ref(db, this.path), snap => {
            if (this.unsent()) return this.send();
            this.value = this.clean(snap.val());
            this.persist();
            this.emit();
        }, err => console.warn("cookbook " + name + " read failed", err));
    }
    unsent() { try { return !!localStorage.getItem(this.dirtyKey); } catch (e) { return false; } }
    set(v) {
        super.set(v);
        try { localStorage.setItem(this.dirtyKey, "1"); } catch (e) { /* full */ }
        this.send();
    }
    send() {
        const mine = ++this.version;
        set(ref(db, this.path), JSON.parse(JSON.stringify(this.value))).then(() => {
            if (mine === this.version) try { localStorage.removeItem(this.dirtyKey); } catch (e) { /* ignore */ }
        }).catch(err => console.warn("cookbook save failed", err));
    }
    close() { if (this.stop) this.stop(); }
}

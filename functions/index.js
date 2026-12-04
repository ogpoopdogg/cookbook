/* Cookbook – server code (one function, cookbookApi).

   - Recipe search and recipe details from spoonacular, using the key kept in Secret Manager
     (SPOONACULAR_KEY), so the key is never in the app.
   - Reading a recipe website for the Paste button. Browsers can't read other sites (CORS);
     the function can. It returns the page's HTML and the app finds the recipe in it.

   Only people signed in to the E&C Firebase project can use it (the app sends their sign-in
   token), so nobody else can use up the daily spoonacular points.
   This is its own Firebase "codebase" (see ../firebase.json), so deploying it never touches the
   other apps' functions in the same project. */
'use strict';

const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');
const H = require('./helpers');

admin.initializeApp();
const SPOONACULAR_KEY = defineSecret('SPOONACULAR_KEY');
const SPOON = 'https://api.spoonacular.com/';
const MAX_PAGE = 3 * 1024 * 1024;

async function fetchWithTimeout(url, opts, ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try { return await fetch(url, Object.assign({ signal: ctrl.signal }, opts)); }
    finally { clearTimeout(t); }
}

exports.cookbookApi = onRequest(
    { region: 'us-central1', memory: '256MiB', timeoutSeconds: 30, maxInstances: 3, secrets: [SPOONACULAR_KEY] },
    async (req, res) => {
        const origin = req.get('Origin') || '';
        if (H.originAllowed(origin)) {
            res.set('Access-Control-Allow-Origin', origin);
            res.set('Vary', 'Origin');
            res.set('Access-Control-Allow-Headers', 'Authorization');
            res.set('Access-Control-Allow-Methods', 'GET');
        }
        if (req.method === 'OPTIONS') return res.status(204).send('');
        if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });

        const m = /^Bearer (.+)$/.exec(req.get('Authorization') || '');
        if (!m) return res.status(401).json({ error: 'Sign in first' });
        try { await admin.auth().verifyIdToken(m[1]); }
        catch (e) { return res.status(401).json({ error: 'Sign in again' }); }

        const what = String(req.query.do || '');
        try {
            if (what === 'search') {
                const q = String(req.query.q || '').trim().slice(0, 100);
                if (!q) return res.json({ results: [] });
                const r = await fetchWithTimeout(SPOON + 'recipes/complexSearch?number=20&instructionsRequired=true&query=' +
                    encodeURIComponent(q) + '&apiKey=' + encodeURIComponent(SPOONACULAR_KEY.value()), {}, 10000);
                if (r.status === 402 || r.status === 429) return res.status(429).json({ error: 'Out of free points for today' });
                if (!r.ok) throw new Error('spoonacular search ' + r.status);
                res.set('Cache-Control', 'private, max-age=3600');
                return res.json({ results: H.searchResults(await r.json()) });
            }
            if (what === 'recipe') {
                const id = String(req.query.id || '');
                if (!/^\d{1,10}$/.test(id)) return res.status(400).json({ error: 'Bad recipe id' });
                const r = await fetchWithTimeout(SPOON + 'recipes/' + id + '/information?includeNutrition=false&apiKey=' +
                    encodeURIComponent(SPOONACULAR_KEY.value()), {}, 10000);
                if (r.status === 402 || r.status === 429) return res.status(429).json({ error: 'Out of free points for today' });
                if (!r.ok) throw new Error('spoonacular recipe ' + r.status);
                res.set('Cache-Control', 'private, max-age=3600');
                return res.json({ recipe: H.recipeFromSpoon(await r.json()) });
            }
            if (what === 'page') {
                const url = H.allowedPageUrl(req.query.url);
                if (!url) return res.status(400).json({ error: 'That link can\'t be opened' });
                const r = await fetchWithTimeout(url, {
                    redirect: 'follow',
                    headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36', 'Accept': 'text/html,application/xhtml+xml' }
                }, 15000);
                // a redirect could have led somewhere not allowed. (A site's name could still point at a private
                // address; Google's metadata server refuses requests without its own header, which we never send.)
                if (!H.allowedPageUrl(r.url)) return res.status(400).json({ error: 'That link can\'t be opened' });
                if (!r.ok) return res.status(502).json({ error: 'The website said ' + r.status });
                const buf = Buffer.from(await r.arrayBuffer());
                return res.json({ html: buf.subarray(0, MAX_PAGE).toString('utf8') });
            }
            return res.status(400).json({ error: 'Unknown request' });
        } catch (e) {
            logger.warn('cookbookApi failed', { what, message: e.message });
            return res.status(502).json({ error: 'Couldn\'t get that right now' });
        }
    }
);

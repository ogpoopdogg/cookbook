'use strict';
// Pure helpers for index.js, kept separate so they can be tested without Firebase.

// Web pages the function may fetch for the Paste button: public http(s) sites only, never
// Google's internal addresses (the metadata server holds the function's credentials) or private networks.
function allowedPageUrl(raw) {
    let u;
    try { u = new URL(String(raw || '')); } catch (e) { return null; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password) return null;
    if (u.port && u.port !== '80' && u.port !== '443') return null;
    const h = u.hostname.toLowerCase().replace(/\.$/, '');
    if (!h.includes('.')) return null;                                    // localhost, metadata, intranet names
    if (/(^|\.)(internal|local|localhost|goog|googleapis\.com|run\.app|cloudfunctions\.net)$/.test(h)) return null;
    if (/^\[?[0-9a-f:]+\]?$/.test(h) && h.includes(':')) return null;     // IPv6 literal
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return null;                    // IPv4 literal
    return u.toString();
}

// Only the parts of a spoonacular search the app needs.
function searchResults(d) {
    return ((d && d.results) || []).map(r => ({ id: r.id, title: r.title, image: r.image || '' }));
}

function recipeFromSpoon(d) {
    const steps = [];
    ((d && d.analyzedInstructions) || []).forEach(block => {
        if (block.name) steps.push(String(block.name).replace(/:?$/, ':'));
        (block.steps || []).forEach(s => { if (s.step) steps.push(String(s.step).trim()); });
    });
    if (!steps.length && d && d.instructions) {
        String(d.instructions).replace(/<[^>]+>/g, '\n').split(/\n+/).map(s => s.trim()).filter(Boolean).forEach(s => steps.push(s));
    }
    return {
        title: (d && d.title) || 'Recipe',
        image: (d && d.image) || '',
        ingredients: ((d && d.extendedIngredients) || []).map(x => x.original).filter(Boolean),
        steps,
        source: (d && (d.sourceUrl || d.spoonacularSourceUrl)) || '',
        servings: d && d.servings ? d.servings + ' servings' : '',
        totalTime: d && d.readyInMinutes ? d.readyInMinutes + ' min' : ''
    };
}

const ALLOWED_ORIGINS = ['https://app.eandccourier.ca', 'https://ogpoopdogg.github.io'];
function originAllowed(origin) {
    return ALLOWED_ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin || '');
}

module.exports = { allowedPageUrl, searchResults, recipeFromSpoon, originAllowed, ALLOWED_ORIGINS };

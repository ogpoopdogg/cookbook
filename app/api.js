// Our own Firebase function (functions/index.js in this repo): spoonacular search with the hidden key,
// and reading recipe websites. Needs a signed-in user; until the function is deployed every call
// fails quietly and the app uses its other sources.
export const FUNCTION_URL = "https://us-central1-eandccourier-36fcc.cloudfunctions.net/cookbookApi";

let tokenGetter = null;
let downUntil = 0;         // after "not deployed" or a network failure, don't keep trying for a while

export function setTokenGetter(fn) { tokenGetter = fn; }
export function apiReady() { return !!tokenGetter && Date.now() >= downUntil; }

export async function api(params, ms) {
    if (!apiReady()) throw new Error("not available");
    const token = await tokenGetter();
    if (!token) throw new Error("not signed in");
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms || 15000);
    let res;
    try {
        res = await fetch(FUNCTION_URL + "?" + new URLSearchParams(params), { headers: { Authorization: "Bearer " + token }, signal: ctrl.signal });
    } catch (e) {
        downUntil = Date.now() + 5 * 60 * 1000;
        throw e;
    } finally { clearTimeout(t); }
    if (res.status === 404 || res.status === 403) downUntil = Date.now() + 30 * 60 * 1000;
    if (res.status === 429) { const e = new Error("out of points"); e.outOfPoints = true; throw e; }
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
}

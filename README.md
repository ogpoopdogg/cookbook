# Cookbook and Melissa's Recipes

Two versions of one recipe app, both installable on a phone (PWA):

| Version | Address | Who | Recipes saved |
| --- | --- | --- | --- |
| **Melissa's Recipes** | `https://app.eandccourier.ca/cookbook/melissa/` | Mel (her own E&C sign-in) | In Firebase, under her account |
| **Cookbook** | `https://app.eandccourier.ca/cookbook/` | Anyone with an E&C sign-in | In Firebase, under each person's account |

`ogpoopdogg.github.io/cookbook/...` works too: GitHub sends it to app.eandccourier.ca, because the
`ogpoopdogg.github.io` repo has that custom domain.

Both versions run the same code in `app/`. Each page sets `window.COOKBOOK` (name, `fun`, `cloud`) before
loading `app/app.js`. `fun: true` turns on Mel's avatar, confetti, emoji and the waving and cheering.

## What it does

- **Paste a recipe.** Copy a recipe's link, open the app and tap **Paste a recipe**. It reads the link from
  the clipboard (Chrome asks once to allow this), fetches the page, finds the recipe and saves it.
  If the clipboard holds recipe text instead of a link, it sorts that into ingredients and steps for a quick check.
- **Share to the app.** Once installed, the app shows up in Android's Share menu. In Chrome: Share >
  Melissa's Recipes (or Cookbook), and the recipe saves itself. (`share_target` in the manifests.)
- **Write my own.** A simple form: one ingredient per line, one step per line.
- **Find a recipe.** The search box at the top shows matches as you type: your own recipes first, then
  ideas from TheMealDB, and a **Search all websites** button that opens a Google search for that recipe.
  A recipe found there comes back into the app with Share or Paste.
- **Recipe ideas.** Browse TheMealDB by category, or **Surprise me**.
- **Cooking mode.** One step per screen, in text as big as fits, with big Back / Next buttons (or swipe).
  The ingredient checklist comes first. The screen stays on (Screen Wake Lock API).
  - **Timers:** a step that mentions a time ("bake 25 minutes") gets a **Start 25 min timer** button.
    It rings and vibrates when it's done.
  - **Read aloud:** the speaker button reads the step out loud.
  - **Voice:** tap the microphone and say "next", "back", "repeat", "ingredients", "set timer 10 minutes" or
    "stop timer". Speech recognition is Chrome's (on Android it uses Google's speech service). Phones stop listening
    every so often, so the app restarts it, and some Android phones make a short beep when it does.
- **Favorites** (♥), **text size** (Normal / Big / Bigger) and **share** a recipe as text.

## Getting recipes from other websites (the tradeoff)

A web page can only read another website when that website allows it (CORS), and recipe sites don't.
`app/fetcher.js` tries the site directly, then three free public proxy services that fetch the page for us
(allorigins.win, corsproxy.io, codetabs.com). Then `app/parse.js` reads the page's schema.org Recipe data
(JSON-LD, or the older microdata), which most recipe sites include for Google.

- **Good:** free, nothing to set up or host.
- **Not so good:** those services are run by other people. They can be slow, rate-limited or go away, and they
  see which recipe link was asked for (nothing else is sent). If all of them fail, the app asks for the recipe
  text to be pasted instead, which always works.
- **Sturdier later:** a small Cloud Function in the `eandccourier-36fcc` Firebase project that fetches the page.
  That project already runs Cloud Functions (the `auditSignInReport` function), so it would only need a new function.

## Recipe ideas (free recipe libraries)

The search box and Recipe ideas search these together (`app/sources.js`), taking turns so each shows near the top:

- **TheMealDB**, free test key `1` (`https://www.themealdb.com/api/json/v1/1/`). It's searched by name, each word,
  category, cuisine and main ingredient. TheMealDB's documentation says the free tier "is ideal for development
  and educational use" and stays free "for testing and personal projects". See https://themealdb.com/documentation.
- **Wikibooks Cookbook**: no key. It uses the MediaWiki API with `origin=*`, which allows anonymous requests from any
  site (https://www.mediawiki.org/wiki/API:Cross-site_requests). Recipes are CC BY-SA, and the recipe page credits Wikibooks.
- **spoonacular**, through our own Firebase function, so the key is never in the app (see *Server function* below).
  The free plan gives 50 points a day, shared by everyone using the app, and requires a backlink, which the app shows
  ("powered by spoonacular"). When the day's points run out it's skipped until later.
  See https://spoonacular.com/food-api/pricing.

## Server function (spoonacular key and reading recipe websites)

`functions/` holds one Cloud Function, `cookbookApi`, in its own codebase (`cookbook`), so deploying it never
touches the other E&C functions. It:
- searches spoonacular and gets recipe details with the key kept in Secret Manager (`SPOONACULAR_KEY`), and
- reads recipe websites for the Paste button. It's tried before the public proxy services, which become a backup.

Only signed-in E&C accounts can call it (it checks the Firebase sign-in token), and browsers may call it only from
app.eandccourier.ca or ogpoopdogg.github.io. Until it's deployed the app quietly skips it.

**Deploy** (in Google Cloud Shell, https://shell.cloud.google.com, signed in with the account that owns the project):

```sh
git clone https://github.com/ogpoopdogg/cookbook.git
cd cookbook/functions && npm install && cd ..
npx firebase-tools login --no-localhost
npx firebase-tools functions:secrets:set SPOONACULAR_KEY --project eandccourier-36fcc   # paste the key when asked
npx firebase-tools deploy --only functions:cookbook --project eandccourier-36fcc
```

**Cost:** Firebase's pricing page lists 2M invocations, 400K GB-seconds and 5 GB outbound data a month at no cost
on the Blaze plan, and Secret Manager gives 6 active secret versions and 10,000 accesses a month free
(https://firebase.google.com/pricing, https://cloud.google.com/secret-manager/pricing). `maxInstances: 3` and
256 MiB keep it small.

Tests: `cd functions && node --test`.

## Database rule (required once, both versions)

Both versions use the E&C Firebase project (`eandccourier-36fcc`) and its existing sign-in accounts.
Each person's recipes are stored at `cookbook/users/<uid>/recipes/<recipe id>`. Every change saves automatically. A copy stays on the phone so it opens instantly and works without signal. Until the rule below is
published, recipes stay on that phone only, and the app says so. Recipes saved on a phone before signing in are sent up on the first sign-in.

In the Firebase console: **Realtime Database > Rules**. Add this inside the top-level `"rules"` object,
next to the existing entries (like `timeclock`), then **Publish**:

```json
"cookbook": {
  "users": {
    "$uid": {
      ".read": "auth != null && auth.uid === $uid",
      ".write": "auth != null && auth.uid === $uid"
    }
  }
}
```

People can type just their name (`justin`) at sign-in, and `@ec.com` is added. Someone already signed in to
another E&C app on the same phone is signed in here automatically, because they share the web address.

## Files

- `index.html`, `manifest.webmanifest`, `sw.js`, icons: the plain Cookbook
- `melissa/`: Melissa's Recipes (page, manifest, `sw.js`, icons, `avatar.png` cut from her Bitmoji)
- `app/app.js`: screens and cooking mode · `app/parse.js`: reading recipes · `app/fetcher.js`: getting web pages
- `app/store.js`: recipes on the phone · `app/cloud.js`: sign-in and Firebase sync (plain version only)
- `app/fun.js`: confetti, waving, sounds · `sw-core.js`: offline support for both versions
- `firebase-config.js`: copy of the one in the `ogpoopdogg.github.io` repo

To change Mel's picture, replace `melissa/avatar.png` (a cut-out with a transparent background works best)
and the `melissa/icon-*.png` files.

## Tests

`node --test tests/parse.test.mjs` (runs on every push, `.github/workflows/test.yml`).

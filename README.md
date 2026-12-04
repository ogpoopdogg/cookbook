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
- **Favorites** (♥), **text size** (Normal / Big / Bigger) and **share** a recipe as text.
- **Photo of a recipe card.** Take a photo (or pick one) and the words are read on the phone with
  [Tesseract.js](https://github.com/naptha/tesseract.js) (free, open source, Apache 2.0, loaded from jsDelivr;
  about 3 MB the first time). The text lands in the **Check it over** form next to the photo. Tesseract is made
  for printed text, so neat handwriting reads fairly well and joined-up cursive often needs fixing by hand.
- **Make more or less.** The − / + next to Ingredients changes every amount ("Makes 8 servings", or
  Half / Double when a recipe doesn't say how many it makes). Cooking mode and the shopping list use the new amounts.
- **Shopping list.** **Add to list** on any recipe adds its ingredients, combining ones already on the
  list ("2 onions" + "1 onion" = "3 onions", "1 cup" + "½ cup" milk = "1½ cups"). Tap to tick off, add things
  by hand, share the list as text.
- **Meal plan.** A week at a time; **Plan it** on a recipe, or **+ Add a recipe** on a day.
  **Put these on my shopping list** adds everything planned from today on.
- **What can I make?** Type what you have; your saved recipes that use it come first (with what's missing),
  then ideas from TheMealDB ranked by how many of your ingredients they use.
- **Star ratings** and **notes** on saved recipes.

## Getting recipes from other websites (the tradeoff)

A web page can only read another website when that website allows it (CORS), and recipe sites don't.
`app/fetcher.js` tries the site directly, then three free public proxy services that fetch the page for us
(allorigins.win, corsproxy.io, codetabs.com). Then `app/parse.js` reads the page's schema.org Recipe data
(JSON-LD, or the older microdata), which most recipe sites include for Google.

- **Good:** free, nothing to set up or host.
- **Not so good:** those services are run by other people. They can be slow, rate-limited or go away, and they
  see which recipe link was asked for (nothing else is sent). If all of them fail, the app asks for the recipe
  text to be pasted instead, which always works.

## Recipe ideas (free recipe libraries)

The search box and Recipe ideas search these together (`app/sources.js`), taking turns so each shows near the top:

- **TheMealDB**, free test key `1` (`https://www.themealdb.com/api/json/v1/1/`). It's searched by name, each word,
  category, cuisine and main ingredient. TheMealDB's documentation says the free tier "is ideal for development
  and educational use" and stays free "for testing and personal projects". See https://themealdb.com/documentation.
- **Wikibooks Cookbook**: no key. It uses the MediaWiki API with `origin=*`, which allows anonymous requests from any
  site (https://www.mediawiki.org/wiki/API:Cross-site_requests). Recipes are CC BY-SA, and the recipe page credits Wikibooks.
- **spoonacular**: the free key is in `app/sources.js` (Justin's choice). Anyone could read it there; the worst case is the day's free points being used up.
  The free plan gives 50 points a day, shared by everyone using the app, and requires a backlink, which the app shows
  ("powered by spoonacular"). When the day's points run out it's skipped until later.
  See https://spoonacular.com/food-api/pricing.
- **USDA MyPlate Kitchen** (no key): about 1,000 public-domain recipes through the free myplate.food API, which allows
  browser calls. Limits are per phone: 20 searches a minute and 100 recipe opens a day. See https://myplate.food/api.
- **Cooklang Federation** (no key): about 8,000 recipes that home cooks publish in the Cooklang format. The API allows
  browser calls and needs no key. See https://recipes.cooklang.org/about. The app turns the Cooklang text into plain steps.
- **TheCocktailDB** (free test key "1", same makers and terms as TheMealDB): drinks, with a Drinks category in Recipe ideas.
  See https://www.thecocktaildb.com/api.php.
- **Free recipe library** (no key, about 20,000 recipes): openly licensed recipe collections kept as Markdown on
  GitHub. `app/library-index.json` holds their titles, so searching happens on the phone; a recipe's file is downloaded
  from raw.githubusercontent.com (which allows browser requests) when it's opened. Rebuild the list with
  `node tools/build-library.mjs <download folder>` (see the top of that file). Only recipes with ingredients and steps
  are listed. The collections:
  - Based Cooking (public domain): https://github.com/lukesmithxyz/based.cooking
  - Public Domain Recipes (Unlicense): https://github.com/ronaldl29/public-domain-recipes
  - Open Recipe Archive, the English-language collections (public-domain cookbooks from 1796 to 1930, including
    The Canadian Kitchen, Mrs Beeton and Louisiana Creole): https://github.com/AdamBouhmad/open-recipe-archive
  - Chowdown (Unlicense): https://github.com/clarklab/chowdown
  - Wickham family recipes (CC BY 4.0): https://github.com/hadley/recipes
  - Sandwich Zone (CC0): https://github.com/Sandwich-Zone/sandwiches
- **Tasty** is built in but switched off until a free RapidAPI key is added to `TASTY_KEY` in `app/sources.js`.
- Every source above includes full cooking steps. Justin asked for sources without steps to be left out (forkify was removed).
- **Melissa's sign-in**: her email is never in the code (the repo is public). The phone remembers it after her first
  sign-in, and after that she only types her password.

## Jokes (Melissa's Recipes)

Tapping Mel's picture shows a joke in a speech bubble: the question first, then the answer on the next tap, then
the next joke. `app/jokes.json` has about 350 clean jokes picked from the Official Joke API's list
(https://github.com/15Dkatz/official_joke_api, MIT licence; programming jokes and anything rude left out), so it
works offline. With internet, every other joke comes from icanhazdadjoke.com or JokeAPI (safe mode, rude, religious
and political jokes filtered out); both are free with no key. Jokes she has seen are remembered and skipped.

## Database rule (required once, both versions)

Both versions use the E&C Firebase project (`eandccourier-36fcc`) and its existing sign-in accounts.
Each person's recipes are stored at `cookbook/users/<uid>/recipes/<recipe id>`. Their shopping list, meal plan and "What can I make?" list are at `cookbook/users/<uid>/shop`, `/plan` and `/pantry` (the same rule covers them). Every change saves automatically. A copy stays on the phone so it opens instantly and works without signal. Until the rule below is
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
- `app/kitchen.js`: amounts, scaling, combining the shopping list, matching ingredients
- `app/store.js`: recipes on the phone · `app/cloud.js`: sign-in and Firebase sync (plain version only)
- `app/fun.js`: confetti, waving, sounds · `sw-core.js`: offline support for both versions
- `firebase-config.js`: copy of the one in the `ogpoopdogg.github.io` repo

To change Mel's picture, replace `melissa/avatar.png` (a cut-out with a transparent background works best)
and the `melissa/icon-*.png` files.

## Tests

`node --test tests/parse.test.mjs` (runs on every push, `.github/workflows/test.yml`).

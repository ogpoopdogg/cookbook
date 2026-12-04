import test from "node:test";
import assert from "node:assert/strict";
import {
    recipeFromHtml, instructionSteps, splitSteps, isoDuration, recipeFromText, recipeFromMeal,
    findUrl, findDurations, spokenTimer, voiceCommand, cleanText
} from "../app/parse.js";

const page = ld => `<html><head><title>x</title><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body>${"x".repeat(300)}</body></html>`;

test("reads a recipe from JSON-LD inside @graph, with sections and HTML entities", () => {
    const html = page({
        "@context": "https://schema.org",
        "@graph": [
            { "@type": "WebPage", name: "Page" },
            {
                "@type": ["Recipe"], name: "Mom&#39;s Apple Pie",
                image: [{ "@type": "ImageObject", url: "https://e.com/pie.jpg" }],
                recipeYield: ["8", "8 slices"], totalTime: "PT1H15M",
                recipeIngredient: ["2 &frac12; cups flour", " 1 cup <b>sugar</b> "],
                recipeInstructions: [
                    { "@type": "HowToSection", name: "Crust", itemListElement: [{ "@type": "HowToStep", text: "Mix flour." }, { "@type": "HowToStep", text: "Roll it out." }] },
                    { "@type": "HowToStep", text: "Bake 45 minutes." }
                ]
            }
        ]
    });
    const r = recipeFromHtml(html, "https://e.com/pie");
    assert.equal(r.title, "Mom's Apple Pie");
    assert.deepEqual(r.ingredients, ["2 ½ cups flour", "1 cup sugar"]);
    assert.deepEqual(r.steps, ["Crust:", "Mix flour.", "Roll it out.", "Bake 45 minutes."]);
    assert.equal(r.image, "https://e.com/pie.jpg");
    assert.equal(r.servings, "8 slices");
    assert.equal(r.totalTime, "1 hr 15 min");
    assert.equal(r.source, "https://e.com/pie");
});

test("instructions as one string get split into steps", () => {
    assert.deepEqual(instructionSteps("1. Heat oven. 2. Mix it. 3. Bake."), ["Heat oven.", "Mix it.", "Bake."]);
    assert.deepEqual(instructionSteps("Heat oven.\n\nMix it.\nBake."), ["Heat oven.", "Mix it.", "Bake."]);
    assert.deepEqual(instructionSteps(["Step 1", "Heat oven."]), ["Heat oven."]);
});

test("a long paragraph is broken into readable steps", () => {
    const para = "Preheat the oven to 350 degrees and grease a large pan well. ".repeat(3) + "Mix the dry ingredients in a bowl until combined. Add eggs and milk and stir. Pour into the pan and bake until golden.";
    const steps = splitSteps(para);
    assert.ok(steps.length >= 2);
    steps.forEach(s => assert.ok(s.length <= 260));
});

test("microdata pages work when there's no JSON-LD", () => {
    const html = `<h1 itemprop="name">Soup</h1><li itemprop="recipeIngredient">1 onion</li><li itemprop="recipeIngredient">2 cups broth</li><div itemprop="recipeInstructions"><p>Chop onion.</p><p>Simmer.</p></div>`;
    const r = recipeFromHtml(html, "https://x.com");
    assert.equal(r.title, "Soup");
    assert.deepEqual(r.ingredients, ["1 onion", "2 cups broth"]);
    assert.deepEqual(r.steps, ["Chop onion.", "Simmer."]);
});

test("pages without a recipe give null", () => {
    assert.equal(recipeFromHtml("<html><body>hello</body></html>", ""), null);
    assert.equal(recipeFromHtml(page({ "@type": "Article", name: "News" }), ""), null);
});

test("broken JSON-LD blocks are skipped, not fatal", () => {
    const html = `<script type="application/ld+json">{oops</script>` + page({ "@type": "Recipe", name: "Tea", recipeIngredient: ["tea"], recipeInstructions: "Steep." });
    assert.equal(recipeFromHtml(html, "").title, "Tea");
});

test("ISO durations", () => {
    assert.equal(isoDuration("PT30M"), "30 min");
    assert.equal(isoDuration("PT2H"), "2 hr");
    assert.equal(isoDuration("P0DT1H5M"), "1 hr 5 min");
    assert.equal(isoDuration("garbage"), "");
});

test("pasted recipe text with headings", () => {
    const r = recipeFromText("Grandma's Cookies\n\nIngredients:\n- 1 cup butter\n- 2 eggs\n\nDirections\n1. Cream butter.\n2. Add eggs.\n\nNotes\nFreeze well.");
    assert.equal(r.title, "Grandma's Cookies");
    assert.deepEqual(r.ingredients, ["1 cup butter", "2 eggs"]);
    assert.deepEqual(r.steps, ["Cream butter.", "Add eggs."]);
    assert.equal(r.notes, "Freeze well.");
});

test("pasted recipe text without headings guesses ingredients by amounts", () => {
    const r = recipeFromText("Pancakes\n1 cup flour\n2 eggs\n½ cup milk\nWhisk everything together until smooth.\nCook on a hot pan until bubbles form.");
    assert.deepEqual(r.ingredients, ["1 cup flour", "2 eggs", "½ cup milk"]);
    assert.equal(r.steps.length, 2);
});

test("TheMealDB meals", () => {
    const r = recipeFromMeal({ idMeal: "1", strMeal: "Stew", strInstructions: "Brown beef.\r\nAdd water.", strMealThumb: "https://t/x.jpg", strIngredient1: "Beef", strMeasure1: "1 lb", strIngredient2: "Salt", strMeasure2: " ", strIngredient3: "" });
    assert.deepEqual(r.ingredients, ["1 lb Beef", "Salt"]);
    assert.deepEqual(r.steps, ["Brown beef.", "Add water."]);
    assert.equal(r.source, "https://www.themealdb.com/meal/1");
});

test("finds the link in shared text", () => {
    assert.equal(findUrl("Check this out! https://www.allrecipes.com/recipe/123/pie/."), "https://www.allrecipes.com/recipe/123/pie/");
    assert.equal(findUrl("no link here"), "");
});

test("finds times in steps for timer buttons", () => {
    assert.deepEqual(findDurations("Bake for 25 to 30 minutes.").map(d => d.seconds), [1500]);
    assert.deepEqual(findDurations("Simmer 1 hour, then rest 10 mins").map(d => d.seconds), [3600, 600]);
    assert.deepEqual(findDurations("Cook for a minute").map(d => d.seconds), [60]);
    assert.deepEqual(findDurations("Add 2 cups flour"), []);
});

test("voice commands", () => {
    assert.equal(spokenTimer("set a timer for 10 minutes"), 600);
    assert.equal(spokenTimer("timer one hour thirty minutes"), 5400);
    assert.equal(spokenTimer("set timer five minutes"), 300);
    assert.deepEqual(voiceCommand("next please"), { cmd: "next" });
    assert.deepEqual(voiceCommand("Next page"), { cmd: "next" });
    assert.deepEqual(voiceCommand("go back"), { cmd: "back" });
    assert.deepEqual(voiceCommand("repeat that"), { cmd: "read" });
    assert.deepEqual(voiceCommand("stop the timer"), { cmd: "stoptimer" });
    assert.deepEqual(voiceCommand("set timer for 3 minutes"), { cmd: "timer", seconds: 180 });
    assert.equal(voiceCommand("hello there"), null);
});

test("cleanText handles double-encoded entities and tags", () => {
    assert.equal(cleanText("1 &amp;frac12; cup <i>milk</i>"), "1 ½ cup milk");
});

import { recipeFromWikitext, wikiPlain } from "../app/parse.js";

test("Wikibooks Cookbook pages", () => {
    const wt = `{{recipe summary|category=Pasta recipes|servings=4|time=30 minutes|difficulty=2}}
'''Spaghetti aglio e olio''' is a simple [[Cookbook:Pasta|pasta]] dish.<ref>A book</ref>

== Ingredients ==
* 400 [[Cookbook:Gram|g]] [[Cookbook:Spaghetti|spaghetti]]
* 4 cloves [[Cookbook:Garlic]], sliced
* {{convert|60|ml}} olive oil

== Procedure ==
# Boil the pasta in salted water for about 10 minutes.
# Warm the oil and '''gently''' fry the garlic.
#: Don't let it brown.
# Toss together and serve.

== Notes, tips, and variations ==
* Add chili flakes for heat.
`;
    const r = recipeFromWikitext("Cookbook:Spaghetti Aglio e Olio", wt, "https://en.wikibooks.org/wiki/Cookbook:Spaghetti_Aglio_e_Olio");
    assert.equal(r.title, "Spaghetti Aglio e Olio");
    assert.deepEqual(r.ingredients, ["400 g spaghetti", "4 cloves Garlic, sliced", "60 ml olive oil"]);
    assert.equal(r.steps[0], "Boil the pasta in salted water for about 10 minutes.");
    assert.equal(r.steps[1], "Warm the oil and gently fry the garlic.");
    assert.equal(r.steps.length, 4);
    assert.equal(r.notes, "Add chili flakes for heat.");
    assert.equal(r.servings, "4");
    assert.equal(r.totalTime, "30 minutes");
    assert.equal(wikiPlain("[[File:x.jpg|thumb]]Mix [https://e.com well]"), "Mix well");
});

test("Cooklang text becomes plain steps and ingredients", async () => {
    const { recipeFromCooklang } = await import("../app/parse.js");
    const content = "---\nservings: 4\nsource: https://example.com/pineapple-chicken\n---\n>> [auto scale]: true\n\n" +
        "In a #medium saucepan{}, bring the @orange juice{1%cup} and @oregano{1%tsp}(mexican) to a boil. Cook for ~{5%minutes}.\n\n" +
        "Add @&oil{1%tbsp}, then @salt and @garlic{4%cloves}. -- a note\n";
    const r = recipeFromCooklang({ title: "Pineapple Chicken", content, servings: 4, total_time_minutes: 55,
        ingredients: [{ name: "orange juice", quantity: 1, unit: "cup" }, { name: "salt", quantity: 0.5, unit: "tsp" }, { name: "garlic", quantity: null, unit: null }] });
    assert.deepEqual(r.steps, ["In a medium saucepan, bring the orange juice and oregano to a boil. Cook for 5 minutes.", "Add oil, then salt and garlic."]);
    assert.deepEqual(r.ingredients, ["1 cup orange juice", "1/2 tsp salt", "garlic"]);
    assert.equal(r.source, "https://example.com/pineapple-chicken");
    assert.equal(r.totalTime, "55 min");
});

test("MyPlate Kitchen and TheCocktailDB recipes", async () => {
    const { recipeFromMyPlate, recipeFromDrink } = await import("../app/parse.js");
    const p = recipeFromMyPlate({ name: "2-Step Chicken", yield: "4 Servings", directions: "Heat oil. Add chicken.",
        ingredients: [{ text: "1 tablespoon vegetable oil", note: "or cooking oil of choice" }, { text: "2 chicken breasts", note: null }], canonical_url: "https://myplate.food/recipes/2-step-chicken" });
    assert.deepEqual(p.ingredients, ["1 tablespoon vegetable oil (or cooking oil of choice)", "2 chicken breasts"]);
    assert.ok(p.steps.length >= 1 && p.servings === "4 Servings");
    const d = recipeFromDrink({ idDrink: "11007", strDrink: "Margarita", strInstructions: "Shake with ice.", strIngredient1: "Tequila", strMeasure1: "1 1/2 oz ", strIngredient2: "Salt", strMeasure2: null, strGlass: "Cocktail glass" });
    assert.deepEqual(d.ingredients, ["1 1/2 oz Tequila", "Salt"]);
    assert.deepEqual(d.steps, ["Shake with ice."]);
});

test("Markdown recipes from the open collections", async () => {
    const { recipeFromMarkdown } = await import("../app/parse.js");
    const based = recipeFromMarkdown("---\ntitle: Jam\nauthor: x\n---\n\n![Jam](/pix/jam.webp)\n\n- ⏲️ Prep time: 10 min\n\n## Ingredients\n\n- 1 kg fruit\n- 1 kg sugar\n\n## Directions\n\n1. Cut the fruit.\n2. Cook on low.\n   Stir often.\n");
    assert.equal(based.title, "Jam");
    assert.deepEqual(based.ingredients, ["1 kg fruit", "1 kg sugar"]);
    assert.deepEqual(based.steps, ["Cut the fruit.", "Cook on low. Stir often."]);
    const chow = recipeFromMarkdown("---\nlayout: recipe\ntitle:  \"Banana Bread\"\ningredients:\n- 4 bananas\n- 2 eggs\ndirections:\n- Beat the eggs\n- Bake\n---\nFrom Angie's mom");
    assert.deepEqual([chow.title, chow.ingredients.length, chow.steps], ["Banana Bread", 2, ["Beat the eggs", "Bake"]]);
    const family = recipeFromMarkdown("# Speculaas\n\n* 8oz butter\n* 1 egg\n\nCream butter and sugar.\nAdd the egg.\n\nBake at 180C for 15 minutes.\n\nSource: Rally cook book");
    assert.deepEqual(family.steps, ["Cream butter and sugar. Add the egg.", "Bake at 180C for 15 minutes."]);
    assert.equal(family.notes, "Source: Rally cook book");
});

test("Title word matching for search and categories", async () => {
    const { titleHasWord } = await import("../app/parse.js");
    const cases = [["Ginger Cake", "gin", false], ["Gin Fizz", "gin", true], ["Stir-Fried Beef", "fry", true], ["French Fries", "fry", true],
        ["Chocolate Chip Cookies", "cookies", true], ["Strawberries", "berries", false], ["Mixed Berry Pie", "berries", true],
        ["Graham Crackers", "ham", false], ["Baked Ham", "ham", true], ["Piece Cake", "pie", false], ["Apple Pies", "pie", true],
        ["Pineapple Pie", "apple", false], ["Ribbon cake", "ribs", false], ["Pork Ribs", "ribs", true], ["Fish taco", "tacos", true],
        ["Eggplant", "eggs", false], ["Hamburgers", "burgers", true]];
    cases.forEach(([t, w, want]) => assert.equal(titleHasWord(t, w), want, t + " / " + w));
});

test("Jokes split into a question and an answer", async () => {
    globalThis.localStorage = { getItem: () => null, setItem: () => {} };
    const { splitJoke } = await import("../app/jokes.js");
    assert.deepEqual(splitJoke("Why couldn't the pony sing? She was a little hoarse."), ["Why couldn't the pony sing?", "She was a little hoarse."]);
    assert.equal(splitJoke("I'm reading a book about anti-gravity. It's impossible to put down."), null);
    const fs = await import("node:fs");
    const list = JSON.parse(fs.readFileSync(new URL("../app/jokes.json", import.meta.url), "utf8"));
    assert.ok(list.length > 300 && list.every(j => j.length === 2 && j[0] && j[1]));
});

// ---------- shopping list, serving scaler, what can I make (app/kitchen.js) ----------
import { parseAmount, scaleLine, addToList, itemText, matchRecipe } from "../app/kitchen.js";

test("reads amounts and units", () => {
    const a = parseAmount("1 1/2 cups flour, sifted");
    assert.equal(a.qty, 1.5); assert.equal(a.unit, "cup"); assert.equal(a.rest, "flour, sifted");
    assert.equal(parseAmount("1 (14 oz) can diced tomatoes").unit, "can");
    assert.equal(parseAmount("2 Tbsp oil").unit, "tbsp");
    assert.equal(parseAmount("Salt to taste").qty, null);
});

test("scales ingredient lines", () => {
    assert.equal(scaleLine("1 1/2 cups flour", 2), "3 cups flour");
    assert.equal(scaleLine("1 onion", 2), "2 onions");
    assert.equal(scaleLine("2 large onions, chopped", 0.5), "1 large onion, chopped");
    assert.equal(scaleLine("2 eggs", 1.1), "2 eggs");
    assert.equal(scaleLine("3 tbsp sugar", 0.5), "1½ tbsp sugar");
    assert.equal(scaleLine("Salt and pepper to taste", 3), "Salt and pepper to taste");
});

test("shopping list combines the same ingredient", () => {
    let items = addToList({}, ["2 onions", "1 cup milk", "1 tbsp butter"], "A", 1);
    items = addToList(items, ["1 onion, diced", "1/2 cup milk", "2 tsp butter"], "B", 1);
    const texts = Object.values(items).map(itemText);
    assert.deepEqual(texts, ["3 onions", "1½ cups milk", "1⅔ tablespoons butter"]);
    assert.deepEqual(Object.values(items)[0].from, ["A", "B"]);
});

test("what can I make matches what she has", () => {
    const m = matchRecipe(["1 lb chicken", "1 cup rice", "1 tsp salt", "2 eggs"], ["chicken", "rice"]);
    assert.equal(m.have, 2); assert.equal(m.total, 3); assert.deepEqual(m.missing, ["eggs"]);
});

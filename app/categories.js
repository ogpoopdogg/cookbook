// Recipe idea categories. Each broad category opens a row of smaller ones.
// A smaller one is "Label" (searched as written) or ["Label", "search words"].
// meal: TheMealDB's own category, used for the "All" list when it has one.
// all: words to search for the "All" list when TheMealDB has no such category. With neither, the
// first smaller category opens instead.
// loose: don't trim results to titles that name the smaller category (for cuisines and holidays,
// where the recipe titles rarely say "Italian" or "Christmas").

export const CATEGORIES = [
    { name: "Chicken", emoji: "🍗", meal: "Chicken", subs: ["Wings", "Curry", "Fried chicken", "Roast chicken", "Chicken soup", "Stir fry", "Casserole", "Chicken pasta", "Chicken salad", "Grilled chicken", "Enchiladas", "Pot pie", "Butter chicken", "Parmesan", "Thighs", "Drumsticks"].map(s => s.toLowerCase().includes("chicken") ? s : [s, "chicken " + s.toLowerCase()]) },
    { name: "Beef", emoji: "🥩", meal: "Beef", subs: ["Burgers", ["Stew", "beef stew"], "Chili", "Meatballs", "Meatloaf", ["Tacos", "beef tacos"], "Roast beef", "Steak", "Lasagna", "Stroganoff", "Cottage pie", ["Ground beef", "minced beef"], ["Stir fry", "beef stir fry"], ["Pies", "beef pie"]] },
    { name: "Pork", emoji: "🥓", meal: "Pork", subs: ["Pork chops", "Pulled pork", "Ribs", "Ham", "Sausage", "Bacon", ["Roast", "pork roast"], ["Tenderloin", "pork tenderloin"], "Schnitzel", ["Sweet and sour", "sweet and sour pork"]] },
    { name: "Seafood", emoji: "🐟", meal: "Seafood", subs: ["Salmon", "Shrimp", ["Fish", "fish"], "Fish and chips", "Tuna", "Crab", "Fish tacos", "Chowder", "Mussels", "Cod", "Scallops", "Lobster"] },
    { name: "Pasta", emoji: "🍝", meal: "Pasta", subs: ["Spaghetti", "Lasagna", "Mac and cheese", "Alfredo", "Carbonara", "Pasta bake", "Pesto", "Noodles", "Ravioli", "Pasta salad", "Penne", "Bolognese"] },
    { name: "Soups & stews", emoji: "🍲", all: "soup", subs: ["Chicken noodle soup", "Tomato soup", "Potato soup", "Minestrone", "Chowder", "Beef stew", "Chili", "Lentil soup", "Pea soup", "Vegetable soup", "French onion soup", "Broccoli soup"] },
    { name: "Slow cooker", emoji: "⏲️", all: "slow cooker", loose: true, subs: ["Slow cooker", "Crockpot", "Pot roast", "Casserole", "Stew", "Pulled pork", "Chili", "Braised"] },
    { name: "Breakfast", emoji: "🥞", meal: "Breakfast", subs: ["Pancakes", "Waffles", "French toast", "Omelette", ["Eggs", "eggs"], "Muffins", "Oatmeal", "Smoothie", "Breakfast casserole", "Crepes", "Hash browns", "Granola"] },
    { name: "Desserts", emoji: "🍰", meal: "Dessert", subs: ["Cake", "Cookies", "Pie", "Brownies", "Cheesecake", "Pudding", "Ice cream", "Cupcakes", "Chocolate", "Apple", "Lemon", "Fudge", "Tart", "Crumble"] },
    { name: "Baking", emoji: "🍞", subs: ["Bread", "Muffins", "Biscuits", "Scones", "Banana bread", "Cinnamon rolls", "Pizza", "Buns", "Loaf", "Pastry"] },
    { name: "Vegetarian", emoji: "🥦", meal: "Vegetarian", subs: ["Salad", ["Curry", "vegetable curry"], "Tofu", ["Beans", "bean"], "Lentil", "Stuffed peppers", "Mushroom", "Chickpea", "Vegan", "Cauliflower", "Eggplant", "Spinach"] },
    { name: "Salads", emoji: "🥗", all: "salad", subs: ["Caesar salad", "Potato salad", "Pasta salad", "Greek salad", "Coleslaw", "Chicken salad", "Egg salad", "Fruit salad", "Bean salad", "Taco salad"] },
    { name: "Sides", emoji: "🥔", meal: "Side", subs: ["Potatoes", "Mashed potatoes", "Rice", "Roasted vegetables", "Corn", "Stuffing", "Gravy", "Carrots", "Green beans", "Fries", "Yorkshire pudding"] },
    { name: "Snacks & party", emoji: "🎉", meal: "Starter", subs: ["Dip", "Nachos", "Deviled eggs", "Spring rolls", "Bruschetta", "Sausage rolls", "Meatballs", "Cheese ball", "Wings", "Hummus", "Pizza bites", "Salsa"] },
    { name: "World food", emoji: "🌎", loose: true, subs: ["Italian", "Mexican", "Chinese", "Indian", "Thai", "Japanese", "French", "Greek", "Canadian", "British", "Jamaican", "Moroccan", "Spanish", "Korean", "Vietnamese", "Irish", "Turkish", "Filipino"] },
    { name: "Drinks", emoji: "🍹", loose: true, subs: ["Margarita", "Mojito", "Martini", "Sangria", "Punch", "Daiquiri", "Coffee", "Hot chocolate", "Lemonade", "Eggnog", "Smoothie", "Shake", "Vodka", "Rum", "Gin", "Tequila", "Whiskey"] },
    { name: "Holidays", emoji: "🎄", loose: true, subs: ["Christmas", "Thanksgiving", "Easter", "Halloween", "Valentine", "Birthday", "Barbecue", "Picnic"] }
].map(c => Object.assign(c, { subs: c.subs.map(s => Array.isArray(s) ? { label: s[0], q: s[1] } : { label: s, q: s.toLowerCase() }) }));

export function findCategory(name) {
    return CATEGORIES.find(c => c.name === name) || CATEGORIES[0];
}

// For a smaller category, keep the ideas whose titles name it (spoonacular results are already
// picked by its own search, so they stay). If that leaves almost nothing, keep everything.
export function trimIdeas(list, cat, sub) {
    if (cat.loose || !list) return list;
    const broad = cat.name.toLowerCase();
    const stem = w => w.replace(/(ies)$/, "y").replace(/(es|s)$/, "");
    const words = sub.q.toLowerCase().split(/\s+/).filter(w => w.length >= 3 && !broad.includes(stem(w)) && w !== "and").map(stem);
    if (!words.length) return list;
    const kept = list.filter(m => m.source === "spoonacular" || words.some(w => m.title.toLowerCase().includes(w)));
    return kept.length >= 4 ? kept : list;
}

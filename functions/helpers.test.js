'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');

test('only public web pages can be fetched', () => {
    assert.ok(H.allowedPageUrl('https://www.allrecipes.com/recipe/1/pie/'));
    assert.ok(H.allowedPageUrl('http://example.com/a'));
    for (const bad of ['http://localhost/', 'http://metadata.google.internal/computeMetadata/v1/', 'http://169.254.169.254/',
        'http://10.0.0.1/', 'http://[::1]/', 'file:///etc/passwd', 'ftp://example.com', 'https://user:pw@example.com/',
        'https://example.com:8080/', 'https://foo.run.app/', 'https://us-central1-x.cloudfunctions.net/', 'not a url', 'http://intranet/']) {
        assert.equal(H.allowedPageUrl(bad), null, bad);
    }
});

test('spoonacular recipe is turned into the app\'s shape', () => {
    const r = H.recipeFromSpoon({ title: 'Soup', servings: 4, readyInMinutes: 30, sourceUrl: 'https://x.com', extendedIngredients: [{ original: '1 onion' }],
        analyzedInstructions: [{ name: 'Base', steps: [{ step: 'Chop.' }, { step: 'Fry.' }] }] });
    assert.deepEqual(r.steps, ['Base:', 'Chop.', 'Fry.']);
    assert.deepEqual(r.ingredients, ['1 onion']);
    assert.equal(r.servings, '4 servings');
    assert.equal(H.recipeFromSpoon({ instructions: '<ol><li>A</li><li>B</li></ol>' }).steps.join('|'), 'A|B');
});

test('only our own pages may call the function from a browser', () => {
    assert.ok(H.originAllowed('https://app.eandccourier.ca'));
    assert.ok(H.originAllowed('http://localhost:8123'));
    assert.ok(!H.originAllowed('https://evil.example'));
});

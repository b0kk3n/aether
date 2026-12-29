# Changelog

## 0.3.0

### The same look as Aether

- Aether Pantry now looks and works like Aether 1.0: large light type and thin lines on warm neutrals, a light and a dark version that follow your phone's setting, and a menu on the left on wide screens
- In stock is quiet, low is dark and out is rust, so what needs you stands out
- The grocery list comes first, with what's running low below it. On a wide screen they sit side by side
- Tick something off by mistake? It stays in place, and tapping again undoes it. The product goes back to how it was too. Swiping to the right also ticks
- Tap a product's name to edit it, so there's no edit mode anymore. Products with an interval show when they turn low
- New Settings tab with categories, vacation mode and past vacations. Checklists are now called Lists
- The app has an icon, on your home screen and in the Home Assistant add-on store. Categories and lists no longer have one to pick
- Deleting a product, list or category asks first

### Fixed

- After a vacation, an interval stayed longer by the length of the trip for good, even after restocking. Restocking now starts a clean interval. Products that already had this are repaired when you update
- During a vacation, intervals ran an hour or two behind in the Netherlands, because local time was compared with UTC
- The Lists overview counted a product as in stock when its interval had run out, while the list itself showed it as low
- Tapping In twice could stop a product from ever getting an interval suggestion
- Adding something that's already on the grocery list no longer adds it twice
- A name with a double quote in it was cut off when you edited it
- The keyboard no longer closes after each thing you add
- Refreshing the page stays where you were, and a status that couldn't be saved goes back and tells you
- Empty names and impossible intervals are refused. New categories go last instead of between the first ones
- Opened through Home Assistant, fonts and icons would not have loaded
- Websites you visit can no longer read or change Pantry's data through your browser

## 0.2.0

- Added self-learning interval suggestions: every time a product is restocked (grocery check-off, checklist walk, or a manual status flip back to in stock), that's now logged. Once a product has at least 3 fairly consistent restock cycles and no interval set yet, a "Suggested intervals" prompt appears in the All Products view - "Yogurt, every ~3d" - with a one-tap "Set interval" to accept it or an X to dismiss. Dismissing isn't permanent: it only suppresses the prompt until the next restock gives new evidence.
- New `restock_log` table (schema v2) backing this; migrates cleanly on existing installs, verified against a simulated pre-upgrade database.

## 0.1.2

- Fix status changes appearing not to work in the All Products view: `effective_status` (and the other derived fields) was defined as a plain Python `@property` on the API model, which Pydantic v2 silently drops from JSON responses unless marked `@computed_field`. The status buttons were always functioning server-side, but the frontend never received the value telling it which one to highlight, so taps looked like they did nothing.
- Fix the same root cause producing literal "undefined" text in the grocery view's "Needs attention" section.
- Fix checklist product status appearing disconnected from the main Products view - checklists were using a different, correctly-populated field, so they worked while the main list silently didn't; same underlying bug, now consistent everywhere.
- Fix the page jumping to the top on every status change, edit, or other in-place update - the window (not the inner content div, which never actually scrolls) now has its scroll position preserved across refreshes; only switching to a different tab/view resets it, as expected.
- Added an API-level regression test (`tests/test_api_serialization.py`) so a future property-vs-computed-field mistake like this fails CI instead of only failing silently in the browser.

## 0.1.1

- Fix bottom nav icons rendering oversized (missing size constraint on the raw SVGs).
- Fix categories being impossible to edit or delete: empty categories were hidden from the All Products view entirely, and there was no edit entry point on category headers even when visible. Edit mode now shows every category and lets you rename, re-icon, or delete each one (delete is still blocked while products reference it).

## 0.1.0

- Initial release: grocery list, products, categories, checklists, intervals, vacation mode, All Products view.

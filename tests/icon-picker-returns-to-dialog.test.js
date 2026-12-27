/**
 * Picking a profile icon must not destroy the dialog that asked for one.
 *
 * openModal() begins with closeModals(), which clears .open from every modal in the list. The
 * icon picker is opened from inside Create Profile, so clicking "Browse Icons…" closed Create
 * Profile on the way in, and choosing an icon called closeModals() again on the way out. The
 * callback then wrote the chosen icon into a dialog nobody could see, and no profile was ever
 * created. The same path is used by the space dialog.
 *
 * Reopening the parent by calling openProfileDialog() again is not a fix: that function resets
 * profileName, profileEmoji and the chosen colour, so the name the user had typed would be
 * thrown away. The picker has to restore the dialog's .open class and leave its fields alone.
 */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "..", "src", "chrome.js"), "utf8");

const slice = (from, to) => {
  const a = src.indexOf(from);
  assert.ok(a !== -1, "could not find " + from);
  const b = src.indexOf(to, a);
  return src.slice(a, b === -1 ? src.length : b);
};

// 1. The picker remembers where it was opened from.
assert.ok(/iconPickerReturnTo/.test(src),
  "the icon picker must remember which dialog to restore");

const openFn = slice("function openIconPicker", "function renderIconPickerGrid");
assert.ok(/iconPickerReturnTo\s*=/.test(openFn),
  "openIconPicker must record the dialog that is open before it calls openModal");
assert.ok(/classList\.contains\("open"\)/.test(openFn),
  "openIconPicker must find the open dialog by its own .open class");

// 2. Choosing an icon must not use the blanket close.
const gridFn = slice("function renderIconPickerGrid", "/* Wire Buttons */");
assert.ok(!/closeModals\s*\(/.test(gridFn),
  "choosing an icon must not call closeModals - that is what closed the profile dialog");
assert.ok(/closeIconPicker\s*\(/.test(gridFn),
  "choosing an icon must go through closeIconPicker so the dialog comes back");

// 3. The restore puts the parent back without rebuilding it.
const closeFn = slice("function closeIconPicker", "\n}");
assert.ok(/classList\.add\("open"\)/.test(closeFn),
  "closeIconPicker must restore the parent dialog's open class");
assert.ok(!/openProfileDialog|openSpaceDialog|buildProfileControls/.test(closeFn),
  "closeIconPicker must not rebuild the dialog; that would wipe the name already typed");
assert.ok(/setOverlayOpen/.test(closeFn),
  "closeIconPicker must keep the overlay flag in step with what is still open");

// 4. The picker's own close button and Escape use the same path.
assert.ok(/iconPickerClose"\)\.onclick = closeIconPicker|iconPickerClose"\)\.onclick = \(\) => closeIconPicker/.test(src),
  "the picker's close button must restore the dialog too, not just dismiss everything");

// 5. Both callers pass a callback that writes into a field of the dialog being restored.
for (const field of ["profileEmoji", "spaceEmoji"]) {
  assert.ok(new RegExp("openIconPicker\\(\\(name\\) => \\{ \\$\\(\"" + field + "\"\\)").test(src),
    field + " must still be filled in by the picker callback");
}

console.log("icon picker: returns to the dialog it was opened from, without rebuilding it");

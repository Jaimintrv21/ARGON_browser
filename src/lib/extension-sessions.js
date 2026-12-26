"use strict";
// Issue #50 R5: loadAllSavedExtensions loaded every enabled extension into the shared session
// and into the session of every isolated space, whether or not that space had a tab open. Each
// load brings up a background context, so a workspace nobody had opened was still paying for
// extensions nobody was using. An isolated space now gets its copy when it first has a tab.

function sanitizeProfileId(id) {
  return String(id || "default").replace(/[^A-Za-z0-9_-]/g, "") || "default";
}

/** The partition main.js uses. Isolated spaces get their own; everything else shares one. */
function partitionForSpace(profileId, space) {
  const pid = sanitizeProfileId(profileId);
  return space && space.isolated
    ? `persist:argon-p-${pid}-space-${space.id}`
    : `persist:argon-p-${pid}-shared`;
}

/** Isolated spaces that currently have at least one tab, in the order they are listed. */
function spacesNeedingExtensions({ spaces, tabs } = {}) {
  if (!Array.isArray(spaces) || !Array.isArray(tabs)) return [];
  const occupied = new Set(tabs.map(t => t && t.spaceId).filter(Boolean));
  return spaces.filter(sp => sp && sp.isolated && occupied.has(sp.id));
}

/**
 * Loads a space's extensions the first time it needs them, once.
 * A failed load is not remembered, so the next tab in that space tries again rather than
 * leaving the space quietly without its content blocker or password manager.
 */
function createLazyLoader({ loadInto, profileId }) {
  const done = new Set();

  return {
    isLoaded: id => done.has(String(id)),
    forgetSpace(id) { done.delete(String(id)); },
    async ensureSpaceLoaded(space) {
      if (!space || !space.isolated) return false; // shares the main session
      const key = String(space.id);
      if (done.has(key)) return false;
      await loadInto(partitionForSpace(profileId, space), space);
      done.add(key);
      return true;
    }
  };
}

module.exports = { sanitizeProfileId, partitionForSpace, spacesNeedingExtensions, createLazyLoader };

"use strict";
// Issue #68 step: the first block lifted out of src/main.js. These decide whether a tab may be
// slept or auto-closed. They were already written to take their state as arguments, so they
// were the cleanest thing to move: pure, and testable without extracting source text from
// main.js with a regular expression.
//
// Behaviour is unchanged. The only difference is where the code lives and that the tests now
// require it instead of slicing it out of a 5,000-line file.

function createTabLifecycle({ normalizeHost, isInternalUrl, getState, getDownloadItems }) {
  function isDomainKeptAwake(urlOrHost, domains) {
    const list = domains === undefined ? getState().keepAwakeDomains : domains;
    const host = normalizeHost(urlOrHost);
    if (!host || !Array.isArray(list)) return false;
    return list.some(d => {
      const clean = normalizeHost(d);
      return clean && (host === clean || host.endsWith("." + clean));
    });
  }

  function isTabKeptAwake(tab, st = getState()) {
    if (!tab) return false;
    if (tab.neverSleep || tab.pipActive || tab.audible || tab.formEdited || tab.mediaActive) return true;
    return isDomainKeptAwake(tab.url, st.keepAwakeDomains);
  }

  function hasActiveDownloadForTab(tabId, st = getState(), dlMap = getDownloadItems()) {
    if (!tabId) return false;
    return st.downloads.some(d => d.tabId === tabId && (d.state === "progressing" || d.state === "paused") && dlMap.has(d.id));
  }

  function isTabEligibleForAutoClose(tab, now, thresholdMs, st = getState(), dlMap = getDownloadItems()) {
    if (!tab || !thresholdMs || thresholdMs <= 0) return false;
    if (tab.pinned) return false;
    if (isInternalUrl(tab.url)) return false;
    if (tab.id === st.activeTabId || tab.id === st.splitTabId) return false;
    if (isTabKeptAwake(tab, st)) return false;
    if (hasActiveDownloadForTab(tab.id, st, dlMap)) return false;
    const excludedSpaces = Array.isArray(st.settings?.autoCloseExcludedSpaces) ? st.settings.autoCloseExcludedSpaces : [];
    if (excludedSpaces.includes(tab.spaceId)) return false;
    return (now - (tab.lastAccessed || now)) > thresholdMs;
  }

  function getEligibleInactiveTabs(now = Date.now(), st = getState(), dlMap = getDownloadItems()) {
    const mins = Number(st.settings?.autoCloseMinutes) || 0;
    if (!mins) return [];
    const thresholdMs = mins * 60000;
    return st.tabs.filter(t => isTabEligibleForAutoClose(t, now, thresholdMs, st, dlMap));
  }

  return { isDomainKeptAwake, isTabKeptAwake, hasActiveDownloadForTab, isTabEligibleForAutoClose, getEligibleInactiveTabs };
}

module.exports = { createTabLifecycle };

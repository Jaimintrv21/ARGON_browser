"use strict";
// Built-in ad and tracker data. Matching lives in tracking-protection.js.

const AD_TRACKER_HOSTS = new Set([
  "doubleclick.net", "googlesyndication.com", "googleadservices.com", "adservice.google.com",
  // Issue #71 Phase 0: the corpus benchmark missed these two. 2mdn.net is Google's ad media
  // CDN and everesttech.net is Adobe Advertising Cloud tracking; both are on every mainstream
  // blocklist and neither was here.
  "2mdn.net", "everesttech.net",
  "google-analytics.com", "googletagmanager.com", "googletagservices.com", "fundingchoicesmessages.google.com",
  "connect.facebook.net", "pixel.facebook.com", "an.facebook.com",
  "ads-twitter.com", "analytics.twitter.com", "bat.bing.com", "c.bing.com", "r.bing.com", "c.msn.com",
  "ads.linkedin.com", "px.ads.linkedin.com", "analytics.tiktok.com", "ads.tiktok.com",
  "tr.snapchat.com", "sc-static.net", "ads.pinterest.com", "ct.pinterest.com",
  "alb.reddit.com", "events.redditmedia.com", "pixel.redditmedia.com", "events.reddit.com",
  "amazon-adsystem.com", "amazon-adsystem.eu", "fls-na.amazon.com",
  "taboola.com", "outbrain.com", "criteo.com", "criteo.net", "pubmatic.com",
  "rubiconproject.com", "adnxs.com", "openx.net", "casalemedia.com", "indexww.com",
  "adsrvr.org", "rlcdn.com", "demdex.net", "krxd.net", "bluekai.com", "exelator.com",
  "tapad.com", "liveramp.com", "scorecardresearch.com", "quantserve.com", "chartbeat.com",
  "chartbeat.net", "hotjar.com", "clarity.ms", "fullstory.com", "mixpanel.com", "mxpnl.com",
  "segment.io", "segment.com", "amplitude.com", "heapanalytics.com", "kissmetrics.com",
  "omtrdc.net", "2o7.net", "newrelic.com", "nr-data.net", "bugsnag.com", "sentry.io",
  "sentry-cdn.com", "logrocket.com", "mediavine.com", "adthrive.com", "ezoic.net",
  "mgid.com", "revcontent.com", "propellerads.com", "popads.net", "popcash.net",
  "adsterra.com", "exoclick.com", "juicyads.com", "trafficjunky.net", "bidvertiser.com",
  "infolinks.com", "sharethrough.com", "triplelift.com", "33across.com", "smartadserver.com",
  "teads.tv", "spotxchange.com", "moatads.com", "doubleverify.com", "iasds01.com",
  "adsafeprotected.com", "zedo.com", "yieldmo.com", "gumgum.com", "sovrn.com", "lijit.com",
  "contextweb.com", "adform.net", "adroll.com", "branch.io", "app.link", "adjust.com",
  "appsflyer.com", "kochava.com", "onesignal.com", "pushengage.com", "intercom.io",
  "coinhive.com", "coin-hive.com", "cryptoloot.pro", "authedmine.com",
  "imrworldwide.com", "serving-sys.com", "flashtalking.com", "innovid.com",
  "adcolony.com", "vungle.com", "applovin.com", "unityads.unity3d.com", "chartboost.com",
  "mopub.com", "inmobi.com", "tapjoy.com", "smaato.net", "bidswitch.net", "ipredictive.com",
  "turn.com", "mathtag.com", "eyeota.net", "ads.yahoo.com", "gemini.yahoo.com",
  "advertising.com", "adtechus.com", "aolcloud.net", "ads.spotify.com",
  "adeventtracker.spotify.com", "ads.twitch.tv", "spade.twitch.tv", "countess.twitch.tv",
  "adtrafficquality.google", "ep1.adtrafficquality.google", "ep2.adtrafficquality.google",
  "imasdk.googleapis.com"
]);

const AD_SUBDOMAIN_PREFIXES = [
  "ads.", "ad.", "adserver.", "adservice.", "adtrack.", "analytics.", "telemetry.",
  "metrics.", "pixel.", "tracker.", "tracking.", "beacon.", "pagead.", "pagead2.",
  "securepubads.", "pubads.", "partnerads.", "doubleclick.", "stats."
];

const AD_URL_PATTERNS = [
  /\/pagead\/(js|ads|lvz|aclk|interaction)/i,
  /\/adserver\//i,
  /\/ads\/(banner|pixel|track|loader|prebid|vast|vpaid)/i,
  /\/(tracker|telemetry|beacon|collect|pixel|fbevents|gtm|gtag|analytics|prebid)\.(js|php|gif)/i,
  /googleads\.g\.doubleclick\.net/i,
  /youtube\.com\/(api\/stats\/ads|pagead\/|ptracking|get_midroll_info|youtubei\/v1\/player\/ad_break)/i,
  /googlevideo\.com\/videoplayback\?.*(&|\?)ctier=L/i,
  /\/gpt\.js(\?|$)/i,
  /\/adsbygoogle\.js/i
];

module.exports = { AD_TRACKER_HOSTS, AD_SUBDOMAIN_PREFIXES, AD_URL_PATTERNS };

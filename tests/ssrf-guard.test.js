/**
 * The SSRF address guard, tested by address rather than by keyword.
 *
 * tests/sec-08-ssrf-live-folder.test.js checked this with twelve regexes of the form
 * /127\.\d+\.\d+\.\d+|isLoopback|isPrivateIP|isBlockedIP/.test(mainSrc) - any one of four
 * names appearing anywhere in a 5,000-line file. That passes whether the guard works, is
 * inverted, or was commented out with a note to fix it later. It is the same shape of test
 * that let a backwards symlink bitmask ship.
 *
 * The guard turns out to be correct, including the IPv4-mapped IPv6 case that defeats most
 * hand-rolled versions. These cases record that, so the next edit has to keep it true.
 */
"use strict";
const assert = require("assert");
const path = require("path");
const { isBlockedIP } = require(path.join(__dirname, "..", "src", "lib", "ssrf-guard.js"));

// Addresses that must never be reachable from a feed URL or a suggestion endpoint.
const BLOCKED = [
  ["127.0.0.1", "loopback"],
  ["127.1.2.3", "loopback, whole /8"],
  ["0.0.0.0", "this host"],
  ["10.0.0.5", "private class A"],
  ["172.16.0.1", "private class B, low edge"],
  ["172.31.255.254", "private class B, high edge"],
  ["192.168.1.1", "private class C"],
  ["169.254.169.254", "cloud metadata - the one that matters most"],
  ["100.64.0.1", "CGNAT"],
  ["224.0.0.1", "multicast"],
  ["240.0.0.1", "reserved"],
  ["::1", "IPv6 loopback"],
  ["::", "IPv6 unspecified"],
  ["fe80::1", "IPv6 link-local"],
  ["fc00::1", "IPv6 unique local"],
  ["ff02::1", "IPv6 multicast"],
  // IPv4-mapped IPv6 is the usual way past a guard that only parses dotted quads.
  ["::ffff:127.0.0.1", "IPv4-mapped loopback"],
  ["::ffff:169.254.169.254", "IPv4-mapped metadata"],
  ["::ffff:10.0.0.1", "IPv4-mapped private"]
];
for (const [ip, why] of BLOCKED) {
  assert.strictEqual(isBlockedIP(ip), true, "must block " + ip + " (" + why + ")");
}

// Public addresses must still work, or the guard has broken fetching instead of securing it.
for (const ip of ["8.8.8.8", "1.1.1.1", "93.184.216.34", "172.32.0.1", "172.15.255.255",
  "100.63.255.255", "100.128.0.1", "2606:4700:4700::1111", "2001:4860:4860::8888"]) {
  assert.strictEqual(isBlockedIP(ip), false, "must allow public address " + ip);
}

// Anything that is not an address at all fails closed. A hostname reaching this function
// means something skipped resolution, and guessing is the wrong answer.
for (const junk of ["", null, undefined, "example.com", "localhost", "not-an-ip",
  "127.0.0.1.evil.com", "0x7f000001", "2130706433", {}, []]) {
  assert.strictEqual(isBlockedIP(junk), true,
    "must fail closed on a non-address: " + JSON.stringify(junk));
}

// The boundaries, spelled out, because off-by-one is how these guards usually fail.
assert.strictEqual(isBlockedIP("172.15.255.255"), false, "172.16/12 starts at 172.16.0.0");
assert.strictEqual(isBlockedIP("172.16.0.0"), true, "172.16.0.0 is the first blocked address");
assert.strictEqual(isBlockedIP("172.31.255.255"), true, "172.31.255.255 is the last blocked one");
assert.strictEqual(isBlockedIP("172.32.0.0"), false, "172.32.0.0 is public again");

console.log("ssrf-guard: " + BLOCKED.length + " blocked ranges, public addresses allowed, " +
  "non-addresses fail closed, IPv4-mapped IPv6 covered");

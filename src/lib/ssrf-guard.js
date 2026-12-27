/**
 * Which IP addresses Argon refuses to fetch from (SEC-08).
 *
 * Feed URLs and search-suggestion endpoints are attacker-influenced, so a request must never
 * be able to reach the loopback interface, a private network, or a cloud metadata service.
 *
 * This lives in its own file so it can be tested by address. It used to sit inside main.js,
 * checked only by regexes looking for the words "isBlockedIP" or "isPrivateIP" somewhere in
 * the file - a test that passes just as happily when the guard is inverted.
 *
 * net.BlockList does the matching: it is part of Node, it gets IPv4-mapped IPv6 right
 * (::ffff:127.0.0.1 is the usual way past a hand-written check), and it has no edge cases of
 * our own invention to get wrong.
 */
"use strict";
const net = require("net");

const BLOCKED_ADDRESSES = new net.BlockList();
// Loopback, private, link-local/metadata, CGNAT, multicast and reserved ranges.
for (const [range, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16], ["224.0.0.0", 4], ["240.0.0.0", 4]]) {
  BLOCKED_ADDRESSES.addSubnet(range, bits, "ipv4");
}
for (const [range, bits] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]]) {
  BLOCKED_ADDRESSES.addSubnet(range, bits, "ipv6");
}

/**
 * True if this address must not be fetched from.
 *
 * Anything that is not an IP literal is blocked rather than allowed: reaching this function
 * with a hostname means resolution was skipped somewhere, and a guess would be the wrong
 * answer in the dangerous direction.
 */
function isBlockedIP(ip) {
  const family = net.isIP(typeof ip === "string" ? ip : "");
  if (!family) return true;
  return BLOCKED_ADDRESSES.check(ip, family === 6 ? "ipv6" : "ipv4");
}

module.exports = { isBlockedIP, BLOCKED_ADDRESSES };

/**
 * Zip entry-mode helpers.
 *
 * A zip's `externalFileAttributes` keeps the unix st_mode in its high 16 bits. The file type
 * lives in the top four bits of that mode (S_IFMT), so a symlink is mode & 0xF000 === 0xA000.
 *
 * Masking anything narrower reads permission bits by mistake. ((attr >> 16) & 0xf0) === 0xa0
 * looks close enough to be convincing and is wrong twice over: a plain 0644 file is 0x81A4,
 * whose low nibble pair is 0xA0, so every ordinary file is rejected; while a real 0777 symlink
 * is 0xA1FF, whose low nibble pair is 0xF0, so it is waved through. Hence this small module and
 * its tests, rather than an expression inlined where nobody can reach it.
 */
"use strict";

const S_IFMT = 0xF000;   // mask selecting the file-type bits of a unix mode
const S_IFLNK = 0xA000;  // symbolic link

/** Unix st_mode from a zip central-directory externalFileAttributes, or 0 if absent. */
function modeFromExternalAttr(externalAttr) {
  // >>> rather than >>: readUInt32LE yields values above 2^31 and a signed shift would
  // sign-extend them into a negative number.
  return (Number(externalAttr) >>> 16) & 0xFFFF;
}

/** True only for entries a zip marks as a symbolic link. */
function isSymlinkMode(externalAttr) {
  const mode = modeFromExternalAttr(externalAttr);
  if (mode === 0) return false;  // zips written on Windows carry no unix mode at all
  return (mode & S_IFMT) === S_IFLNK;
}

module.exports = { isSymlinkMode, modeFromExternalAttr, S_IFMT, S_IFLNK };

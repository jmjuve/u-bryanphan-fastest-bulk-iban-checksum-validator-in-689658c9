// Fastest bulk IBAN checksum validator (ISO 13616 mod-97).
//
// One pass over the raw input bytes: no decoding, no per-line strings, no
// BigInt, no regex. Three tables do the work:
//
//   T    byte -> 0, or digit+1 (1..10), or letter value+1 (11..36)
//   PAIR (byte,byte) -> 0 unless both are alphanumeric, else a packed
//        (expanded digit count, 10^digits mod 97, pair value mod 97)
//   MOD  k -> k mod 97 for every k the accumulator can produce
//
// The BBAN is consumed four characters at a time (two PAIR lookups), which
// also matches the usual space-separated groups of four. The remainder
// never leaves small-integer range: rem < 97 always, and one quad step is
// rem * (10^digits mod 97) + pair terms, at most 96*90 + 96*90 + 96,
// so MOD replaces every division.
//
// The rearranged number is BBAN followed by the first four characters.
// Those four always expand to exactly six digits (two letters, then two
// check digits), so with R = BBAN value and P = prefix value the checked
// number is R * 10^6 + P, and 10^6 mod 97 = 27.
//
// A line that breaks the pattern, or grows past 34 characters, is settled
// at once: the country code is already known (or is XX), so the rest of
// the line is skipped with the native memchr behind Buffer.indexOf.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const names = readdirSync(inDir);
let name = names[0];
for (let k = 0; k < names.length; k++) {
  if (names[k].endsWith('.in')) { name = names[k]; break; }
}
let b = readFileSync(inDir + '/' + name);
if (b.length && b[b.length - 1] !== 10) {
  b = Buffer.concat([b, Buffer.from('\n')]);
}

const T = new Uint8Array(256);
for (let d = 0; d < 10; d++) T[48 + d] = d + 1;
for (let d = 0; d < 26; d++) { T[65 + d] = d + 11; T[97 + d] = d + 11; }

// 10^digits mod 97, for digits = 0..8 (a quad expands to at most 8).
const POWMOD = [1, 10, 3, 30, 9, 90, 27, 76, 81];
const PAIR = new Int32Array(65536);
{
  const codes = [];
  const vals = [];
  const wids = [];
  for (let d = 0; d < 10; d++) { codes.push(48 + d); vals.push(d); wids.push(1); }
  for (let d = 0; d < 26; d++) {
    codes.push(65 + d); vals.push(d + 10); wids.push(2);
    codes.push(97 + d); vals.push(d + 10); wids.push(2);
  }
  const POW = [1, 10, 100];
  for (let a = 0; a < 62; a++) {
    for (let c = 0; c < 62; c++) {
      const digits = wids[a] + wids[c];
      const value = vals[a] * POW[wids[c]] + vals[c];
      PAIR[(codes[a] << 8) | codes[c]] =
        (digits << 14) | (POWMOD[digits] << 7) | (value % 97);
    }
  }
}

const MOD = new Uint8Array(20000);
for (let k = 0; k < 20000; k++) MOD[k] = k % 97;

let out = Buffer.allocUnsafe(b.length + 64);
let o = 0;
let i = 0;
const n = b.length;

while (i < n) {
  if (o + 11 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger);
    out = bigger;
  }
  let cc0 = 88; // 'X'
  let cc1 = 88;
  let p0 = 0;
  let p1 = 0;
  let d2 = 0;
  let d3 = 0;
  let ok = 1;
  let c;
  let v;

  // First non-space character: must be an ASCII letter for a country code.
  while ((c = b[i++]) === 32) {}
  if (c === 10) {
    out[o++] = 88; out[o++] = 88; out[o++] = 32;
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
    continue;
  }
  v = T[c];
  if (v < 11) {
    i = b.indexOf(10, i) + 1;
    out[o++] = 88; out[o++] = 88; out[o++] = 32;
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
    continue;
  }
  cc0 = c & 223;
  p0 = v - 1;

  // Second non-space character: same rule, else the code is XX.
  while ((c = b[i++]) === 32) {}
  if (c === 10 || T[c] < 11) {
    if (c !== 10) i = b.indexOf(10, i) + 1;
    out[o++] = 88; out[o++] = 88; out[o++] = 32;
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
    continue;
  }
  cc1 = c & 223;
  p1 = T[c] - 1;

  // Two check digits.
  while ((c = b[i++]) === 32) {}
  v = c === 10 ? 0 : T[c];
  if (v < 1 || v > 10) {
    if (c !== 10) i = b.indexOf(10, i) + 1;
    ok = 0;
  } else {
    d2 = v - 1;
    while ((c = b[i++]) === 32) {}
    v = c === 10 ? 0 : T[c];
    if (v < 1 || v > 10) {
      if (c !== 10) i = b.indexOf(10, i) + 1;
      ok = 0;
    } else {
      d3 = v - 1;
    }
  }

  // BBAN: rem is its value mod 97, four characters at a time when the
  // next four are all alphanumeric and fit the 34-character cap.
  let pos = 4;
  let rem = 0;
  if (ok) {
    for (;;) {
      c = b[i++];
      if (pos <= 30) {
        const q = PAIR[(c << 8) | b[i]];
        if (q) {
          const q2 = PAIR[(b[i + 1] << 8) | b[i + 2]];
          if (q2) {
            rem = MOD[rem * POWMOD[(q >> 14) + (q2 >> 14)] +
              (q & 127) * ((q2 >> 7) & 127) + (q2 & 127)];
            i += 3;
            pos += 4;
            continue;
          }
          rem = MOD[rem * ((q >> 7) & 127) + (q & 127)];
          i++;
          pos += 2;
          continue;
        }
      } else if (pos <= 32) {
        const q = PAIR[(c << 8) | b[i]];
        if (q) {
          rem = MOD[rem * ((q >> 7) & 127) + (q & 127)];
          i++;
          pos += 2;
          continue;
        }
      }
      v = T[c];
      if (v) {
        if (pos === 34) { // a 35th character settles it
          i = b.indexOf(10, i) + 1;
          ok = 0;
          break;
        }
        rem = MOD[v > 10 ? rem * 3 + v - 1 : rem * 10 + v - 1];
        pos++;
      } else if (c === 32) {
        // spaces are stripped
      } else if (c === 10) {
        break;
      } else {
        i = b.indexOf(10, i) + 1;
        ok = 0;
        break;
      }
    }
  }

  let valid = 0;
  if (ok && pos >= 15) {
    valid = (rem * 27 + ((p0 * 100 + p1) * 10 + d2) * 10 + d3) % 97 === 1 ? 1 : 0;
  }
  out[o++] = cc0;
  out[o++] = cc1;
  out[o++] = 32;
  if (valid) {
    out[o++] = 86; out[o++] = 65; out[o++] = 76; out[o++] = 73; out[o++] = 68;
  } else {
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68;
  }
  out[o++] = 10;
}

const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
writeFileSync(outDir + '/' + outName, out.subarray(0, o));

# Fastest Bulk IBAN Checksum Validator in Node

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/jmjuve/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/jmjuve/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Validates bulk IBAN candidates (ISO 13616 mod-97) in pure Node 22:
reads one candidate per line from `/input/<id>.in`, writes
`<CC> VALID` / `<CC> INVALID` (or `XX INVALID`) per line to
`/output/<id>.out`. Spaces are stripped and letters upper-cased;
valid means length 15–34, pattern `^[A-Z]{2}\d{2}[A-Z0-9]+$`, and the
rearranged number congruent to 1 mod 97.

## How it is fast

- One pass over the raw input bytes — no decoding, no per-line strings,
  no BigInt, no regex.
- The BBAN is consumed four characters at a time via two packed
  pair-table lookups (expanded digit count, `10^digits mod 97`, and pair
  value mod 97 in one integer), matching the usual groups of four.
- The remainder stays a small integer (`rem < 97`); a 20,000-entry table
  replaces every division.
- The first four characters always expand to six digits, so the check is
  `(rem * 27 + prefix) % 97 === 1` since `10^6 mod 97 = 27`.
- A line that breaks the pattern or exceeds 34 characters is settled
  immediately and skipped with native `Buffer.indexOf` (memchr).

Verified byte-for-byte against all three public examples (including the
95,189-line practice case) and a 60,004-line randomized fuzz against a
BigInt reference.

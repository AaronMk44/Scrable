import { test } from "node:test";
import assert from "node:assert/strict";
import { loadDictionary } from "../src/game/dictionary.ts";

test("accepts common and Scrabble-specific words", async () => {
  const dictionary = await loadDictionary();
  for (const word of ["CAT", "QUARTZ", "QI", "ZA", "EUOUAE"]) {
    assert.equal(dictionary.isValid(word), true, `${word} should be valid`);
  }
});

test("rejects non-words", async () => {
  const dictionary = await loadDictionary();
  for (const word of ["PLOOF", "ZZZZZ", "XKCD"]) {
    assert.equal(dictionary.isValid(word), false, `${word} should be invalid`);
  }
});

test("is case insensitive", async () => {
  const dictionary = await loadDictionary();
  assert.equal(dictionary.isValid("cat"), true);
});

test("rejects single letters", async () => {
  const dictionary = await loadDictionary();
  assert.equal(dictionary.isValid("A"), false);
});

test("reports a plausible size", async () => {
  const dictionary = await loadDictionary();
  assert.ok(dictionary.size > 250_000, `size was ${dictionary.size}`);
});

// Runs the shipped root-page redirect (content/assets/js/lang-redirects.js)
// against the page shapes of both IG Publisher generations (#45): 3.x puts the
// languages on <body data-langs>, 2.x on an inline `langs` global. Also pins
// the #14 fix (a non-first browser language redirects; no match falls back to
// the first language).  Run: node --test scripts/lang-redirects.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const src = readFileSync(
  fileURLToPath(new URL("../content/assets/js/lang-redirects.js", import.meta.url)), "utf8");

// dataLangs: the body attribute (3.x), or undefined for none.
// globalLangs: the inline-script global (2.x), or undefined for none.
// body: false simulates the script loaded from <head> (document.body === null).
function run({ dataLangs, globalLangs, userLang = "en-US", body = true,
  pathname = "/ig/StructureDefinition-x.html", search = "", hash = "" }) {
  const replaced = [];
  const window = {
    location: { pathname, search, hash, replace: (u) => replaced.push(u) },
  };
  if (globalLangs !== undefined) window.langs = globalLangs;
  const document = {
    body: body ? { getAttribute: (n) => (n === "data-langs" && dataLangs !== undefined ? dataLangs : null) } : null,
  };
  // Script-global scope === window, as in a browser.
  const ctx = vm.createContext(Object.assign(window, { window, document, navigator: { language: userLang } }));
  vm.runInContext(src, ctx);
  return { replaced, globalAfter: ctx.langs };
}

test("IG Publisher 3.x: languages from <body data-langs>", () => {
  assert.deepEqual(run({ dataLangs: "en,de", userLang: "de-DE" }).replaced,
    ["de/StructureDefinition-x.html"]);
  assert.deepEqual(run({ dataLangs: "en,de", userLang: "en-GB" }).replaced,
    ["en/StructureDefinition-x.html"]);
});

test("IG Publisher 2.x: the `langs` global still works and is not clobbered", () => {
  const r = run({ globalLangs: ["en", "de"], userLang: "de" });
  assert.deepEqual(r.replaced, ["de/StructureDefinition-x.html"]);
  assert.deepEqual([...r.globalAfter], ["en", "de"], "no top-level var overwrote window.langs");
});

test("IG Publisher 2.x with the script in <head> (no body yet)", () => {
  assert.deepEqual(run({ globalLangs: ["en", "de"], userLang: "de-AT", body: false }).replaced,
    ["de/StructureDefinition-x.html"]);
});

test("data-langs wins over the global; whitespace and empty entries are ignored", () => {
  assert.deepEqual(run({ dataLangs: " de , ,en ", globalLangs: ["en"], userLang: "fr" }).replaced,
    ["de/StructureDefinition-x.html"]);
});

test("#14: unmatched browser language falls back to the first language", () => {
  assert.deepEqual(run({ dataLangs: "en,de", userLang: "fr-FR" }).replaced,
    ["en/StructureDefinition-x.html"]);
});

test("query string and hash are preserved; directory root keeps an empty page name", () => {
  assert.deepEqual(run({ dataLangs: "en,de", userLang: "de", pathname: "/ig/",
    search: "?a=1", hash: "#top" }).replaced, ["de/?a=1#top"]);
});

test("no languages anywhere: no redirect and no exception", () => {
  assert.deepEqual(run({}).replaced, []);
  assert.deepEqual(run({ dataLangs: "" }).replaced, []);
});

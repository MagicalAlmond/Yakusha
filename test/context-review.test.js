import test from "node:test";
import assert from "node:assert/strict";
import { reviewContext } from "../src/pipeline/context-review.js";

test("context review groups untranslated and glossary drift offline", () => {
  const result = reviewContext({
    "アリス": { text:"莉娜", contexts:["Actors.json:name"] },
    "アリスが来た": { text:"アリスが来た", contexts:["Map001:2"] },
  }, [{source:"アリス", target:"莉娜"}]);
  assert.ok(result.counts.untranslated >= 1);
  assert.ok(result.counts.glossaryMissing >= 1);
});

test("context review agrees with verify on punctuation, compounds and pending lines", () => {
  const { groups } = reviewContext({
    "青い森": { text:"苍翠之林・北ー南", contexts:[] },
    "森へ": { text:"", contexts:[] },
    "森です": { text:"林子です", contexts:["Map001:3"] },
  }, [{source:"森", target:"森林"}, {source:"青い森", target:"苍翠之林"}]);
  assert.deepEqual(groups.untranslated, [{key:"森です", text:"林子です", contexts:["Map001:3"]}]);
  assert.deepEqual(groups.glossaryMissing, [{key:"森です", source:"森", expected:"森林", text:"林子です"}]);
});

test("context review checks the names used for translation before a manual glossary exists", () => {
  const entries = {
    "ミナ": {text:"米娜", contexts:["Actors.json:name"]},
    "ミナが来た": {text:"美娜来了", contexts:["Map001.json:401"]},
  };
  const missing = reviewContext(entries).groups.glossaryMissing;
  assert.deepEqual(missing,[{key:"ミナが来た",text:"美娜来了",source:"ミナ",expected:"米娜"}]);
  const manual = reviewContext(entries,[{source:"ミナ",target:"美娜",locked:true}]);
  assert.deepEqual(manual.groups.glossaryMissing.map(row=>row.key),["ミナ"]);
});

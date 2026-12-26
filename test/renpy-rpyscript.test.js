import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { collectScriptStrings } from "../src/engines/renpy/rpyscript.js";

/**
 * Read one fixture and run the extractor over it.
 *
 * @param {string} name fixture file name without the extension
 * @returns {{ strings: Array<{ text: string, kind: string, file: string, line: number }>, undecodable: number }}
 */
function fixture(name) {
  const url = new URL(`./fixtures/renpy-rpy/${name}.rpy`, import.meta.url);
  const source = readFileSync(fileURLToPath(url), "utf8");
  return collectScriptStrings(source, `game/${name}.rpy`);
}

/**
 * Reduce units to "kind|text" pairs so assertions stay readable.
 *
 * @param {Array<{ text: string, kind: string }>} strings
 * @returns {string[]}
 */
function pairs(strings) {
  return strings.map((unit) => `${unit.kind}|${unit.text}`);
}

test("collects say statements of every shape", () => {
  const { strings } = fixture("dialogue");
  const said = strings.filter((unit) => unit.kind === "say").map((unit) => unit.text);

  assert.deepEqual(said.slice(0, 11), [
    "A quiet room with a single lamp.",
    "Alpha line one.",
    "Beta line two.",
    "Gamma line three.",
    " Delta line four.",
    "Epsilon a\"quoted\" word.",
    "Zeta\\slash and a\\nnewline.",
    "Eta[[bracket] and {{brace} and 100%% done.",
    "Theta collapsed spacing.",
    "Iota speaks.",
    "Kappa speaks.",
  ]);
});

test("extracts fixed Character name-box declarations without collecting dynamic config strings", () => {
  const result = fixture("markers");
  const texts = result.strings.map((unit) => unit.text);
  assert.ok(texts.includes("Beta dialogue with _ ( loose parens )"));
  assert.equal(texts.includes("Tau Speaker"), true);
  assert.equal(texts.includes("Sigma Config Name"), false);
});

test("skips Character settings and expressions when the name is not a fixed literal", () => {
  const { strings } = collectScriptStrings([
    'define narrator = Character(None, color="#ff0033")',
    'define p = Character(player_name, image="hero")',
    'define a = Character(image="side", color="#fff")',
    'define b = Character("Dr. " + surname, image="doctor")',
    'define c = Character(name=player_name or "Guest", color="#fff")',
    'define d = Character(kind=make_kind(name="internal"), image="icon")',
  ].join("\n"), "game/characters.rpy");

  assert.deepEqual(strings, []);
});

test("skips byte literals but preserves spaced speakers and ordinary text", () => {
  for (const prefix of ["b", "B", "br", "bR", "Br", "BR", "rb", "rB", "Rb", "RB"]) {
    const { strings, undecodable } = collectScriptStrings([
      'define guide = Character(' + prefix + '"Guide")',
      'define msg = _(' + prefix + '"Marked")',
      'screen sample():',
      '    text ' + prefix + '"BadData"',
      '    text "Visible"',
      'label start:',
      '    ' + prefix + ' "{b}[name]{/b}"',
      '    e ' + prefix + '"Payload"',
      '    menu:',
      '        ' + prefix + '"Packet":',
      '            pass',
      '        "Start":',
      '            pass',
    ].join("\n"), "game/bytes.rpy");

    assert.deepEqual(pairs(strings), ["screen|Visible", "say|{b}[name]{/b}", "menu|Start"], prefix);
    assert.deepEqual(strings.map((unit) => unit.line), [5, 7, 12]);
    assert.equal(undecodable, 0);
  }
});

test("skips Python f-string templates without dropping fixed names, markup or interpolation", () => {
  const { strings } = collectScriptStrings([
    'define number = 3',
    'define guide = Character(f"案内人{number}")',
    'define guest = Character(name=F"客{number:02d}")',
    'define caption = _(F"第{number}章",)',
    'define host = Character(f"司会者")',
    'screen route():',
    '    text f"残り{number}日"',
    '    text _("第[number]章")',
    '    text "{b}開始{/b}"',
    '    text f"{{b}}開始{{/b}}"',
  ].join("\n"), "game/route.rpy");

  assert.deepEqual(pairs(strings), ["string|司会者", "string|第[number]章", "screen|{b}開始{/b}"]);
  assert.deepEqual(strings.map((unit) => unit.line), [5, 8, 9]);
});

test("skips formatted dialogue and narration templates but keeps fixed and tagged lines", () => {
  const { strings } = collectScriptStrings([
    'label start:',
    '    e f"第{number}章"',
    '    F"残り{number:02d}日"',
    '    "案内人" f"ようこそ{player}"',
    '    e f"出発しよう"',
    '    "{b}[name]{/b}、おはよう"',
  ].join("\n"), "game/story.rpy");

  assert.deepEqual(pairs(strings), ["say|出発しよう", "say|{b}[name]{/b}、おはよう"]);
  assert.deepEqual(strings.map((unit) => unit.line), [5, 6]);
});

test("skips formatted menu templates but keeps fixed choices and Ren'Py interpolation", () => {
  const { strings } = collectScriptStrings([
    'label start:',
    '    menu:',
    '        f"選択{number}":',
    '            pass',
    '        F"戻る":',
    '            pass',
    '        "{i}[name]{/i}と進む" if route == "forest":',
    '            pass',
  ].join("\n"), "game/choices.rpy");

  assert.deepEqual(pairs(strings), ["menu|戻る", "menu|{i}[name]{/i}と進む"]);
  assert.deepEqual(strings.map((unit) => unit.line), [5, 7]);
});

test("skips raw formatted templates in both prefix orders and all letter cases", () => {
  for (const prefix of ["fr", "fR", "Fr", "FR", "rf", "rF", "Rf", "RF"]) {
    const { strings } = collectScriptStrings([
      'label start:',
      '    e ' + prefix + '"第{number}章"',
      '    menu:',
      '        ' + prefix + '"選択{number}":',
      '            pass',
      '        ' + prefix + '"戻る":',
      '            pass',
    ].join("\n"), "game/choices.rpy");

    assert.deepEqual(pairs(strings), ["menu|戻る"], prefix);
  }
});

test("keeps raw backslashes in fixed formatted text and treats spaced prefixes as speakers", () => {
  const { strings } = collectScriptStrings([
    'define guide = Character(Fr"案内人")',
    'define caption = _(rf"固定\\n文",)',
    'screen route():',
    '    text RF"画面\\n文"',
    '    text fr"残り{number}日"',
    'label start:',
    '    fr "こんにちは、[name]"',
    '    rf "一行目\\n二行目"',
  ].join("\n"), "game/route.rpy");

  assert.deepEqual(pairs(strings), [
    "string|案内人", "string|固定\\n文", "screen|画面\\n文", "say|こんにちは、[name]", "say|一行目\n二行目",
  ]);
  assert.deepEqual(strings.map((unit) => unit.line), [1, 2, 4, 7, 8]);
});

test("takes only literal positional or named Character names and collects markers once", () => {
  const { strings } = collectScriptStrings([
    'define a = Character("葵", image="hero")',
    'define b = Character(name="美咲")',
    'define c = Character(',
    '    color="#fff", name="桜",',
    ')',
    'define d = Character(_("雪"), image="snow")',
    'define e = Character(name=_("月"), color="#aaa")',
  ].join("\n"), "game/characters.rpy");

  assert.deepEqual(pairs(strings), ["string|葵", "string|美咲", "string|桜", "string|雪", "string|月"]);
  assert.deepEqual(strings.map((unit) => unit.line), [1, 2, 4, 6, 7]);
});

test("takes the dialogue and not the speaker name of a literal character line", () => {
  const { strings } = fixture("dialogue");
  const said = strings.filter((unit) => unit.kind === "say").map((unit) => unit.text);

  // `"Nora" "Sigma ..."` is one say statement whose character is a literal, so
  // only the second literal is readable text. The compiled form agrees: it
  // records the dialogue and drops the speaker name.
  assert.deepEqual(said.slice(-3), [
    "Sigma literal speaker line.",
    "Tau literal speaker with a clause.",
    "Upsilon literal speaker, nointeract.",
  ]);
  assert.ok(!said.includes("Nora"));
});

test("keeps a lone literal as narration rather than as a speaker name", () => {
  const result = collectScriptStrings('label start:\n    "Narration only."\n', "game/x.rpy");

  assert.deepEqual(result.strings.map((unit) => unit.text), ["Narration only."]);
  assert.equal(result.strings[0].kind, "say");
});

test("splits a literal character in a menu choice from its label", () => {
  const result = collectScriptStrings(
    ['label start:', '    menu:', '        "Nora" "Pick this one.":', '            jump a'].join("\n"),
    "game/x.rpy",
  );

  assert.deepEqual(result.strings.map((unit) => unit.text), ["Pick this one."]);
  assert.equal(result.strings[0].kind, "menu");
});

test("keeps menu labels ahead of quoted conditions and preserves literal speakers", () => {
  const { strings } = collectScriptStrings([
    'label start:',
    '    menu:',
    '        "森へ行く" if route == "forest":',
    '            return',
    '        "町に戻る" if "town" in unlocked:',
    '            return',
    '        "Nora" "if" if route != "end":',
    '            return',
  ].join("\n"), "game/choices.rpy");

  assert.deepEqual(pairs(strings), ["menu|森へ行く", "menu|町に戻る", "menu|if"]);
  assert.deepEqual(strings.map((unit) => unit.line), [3, 5, 7]);
});

test("decodes escapes and collapses whitespace like the Ren'Py lexer", () => {
  const { strings } = fixture("dialogue");
  const byText = new Map(strings.map((unit) => [unit.text, unit]));

  // A backslash and the next character collapse to that character, except for
  // the three characters Ren'Py would otherwise read as markup.
  assert.ok(byText.has('Epsilon a"quoted" word.'));
  assert.ok(byText.has("Zeta\\slash and a\\nnewline."));
  assert.ok(byText.has("Eta[[bracket] and {{brace} and 100%% done."));

  // Unescaped runs of spaces and newlines become a single space.
  assert.ok(byText.has("Theta collapsed spacing."));
  assert.ok(!byText.has("Theta  collapsed   spacing."));
});

test("takes the caption and every choice label of a menu", () => {
  const { strings } = fixture("dialogue");
  const menu = strings.filter((unit) => unit.kind === "menu");

  assert.deepEqual(pairs(menu), [
    "menu|Lambda caption.",
    "menu|Mu choice one.",
    "menu|Nu choice two.",
    "menu|Xi choice three.",
  ]);
});

test("splits a monologue block at blank lines and reports each paragraph line", () => {
  const { strings } = fixture("dialogue");
  const paragraphs = strings.filter((unit) => unit.line >= 31 && unit.line <= 38);

  assert.deepEqual(
    paragraphs.map((unit) => [unit.line, unit.text]),
    [
      [32, "Omicron monologue paragraph one."],
      [34, "Pi monologue paragraph two wrapped over two source lines."],
      [37, "Rho monologue paragraph three."],
    ],
  );
});

test("reports the caller path verbatim and finds nothing undecodable", () => {
  const result = fixture("dialogue");

  assert.equal(result.undecodable, 0);
  assert.ok(result.strings.length > 0);
  for (const unit of result.strings) assert.equal(unit.file, "game/dialogue.rpy");
});

test("honours the _() translation marker in any position", () => {
  const { strings } = fixture("markers");
  const marked = strings.filter((unit) => unit.kind === "string").map((unit) => unit.text);

  assert.deepEqual(marked, [
    "Tau Speaker",
    "Upsilon Marked Define",
    "Alpha marked dollar line",
    "Gamma marked dialogue",
    "Delta notified",
  ]);
});

test("accepts one trailing comma on a literal translation marker", () => {
  const { strings } = collectScriptStrings([
    'define guide = Character(_("案内人",))',
    'screen actions():',
    '    textbutton _(',
    '        "出発", # one argument',
    '    ) action Return()',
    '    $ labels = [_("戻る",), _("終了")]',
    '    text _("多引数", other)',
    '    text _("式" + suffix,)',
    '    text _("未完",',
  ].join("\n"), "game/actions.rpy");

  assert.deepEqual(pairs(strings), ["string|案内人", "string|出発", "string|戻る", "string|終了"]);
  assert.deepEqual(strings.map((unit) => unit.line), [1, 4, 6, 6]);
});

test("keeps a plain dialogue line whose text merely contains marker punctuation", () => {
  const { strings } = fixture("markers");
  const said = strings.filter((unit) => unit.kind === "say").map((unit) => unit.text);

  // The parenthesis pair is not adjacent to the marker, so this is ordinary dialogue.
  assert.deepEqual(said, ["Beta dialogue with _ ( loose parens )"]);
});

test("skips define, default, image and python values that are not marked", () => {
  const { strings } = fixture("markers");
  const texts = strings.map((unit) => unit.text);

  for (const skipped of ["Phi Default Name", "Psi forced local", "Omega python value"]) {
    assert.ok(!texts.includes(skipped), `expected ${skipped} to be skipped`);
  }
  // The only marked define is collected, the unmarked one is not.
  assert.ok(texts.includes("Upsilon Marked Define"));
});

test("collects screen text arguments and ignores paths and style values", () => {
  const { strings } = fixture("screens");
  const screen = strings.filter((unit) => unit.kind === "screen").map((unit) => unit.text);

  assert.deepEqual(screen, [
    "Alpha Screen Title",
    "Beta Start",
    "Delta Section",
    "Epsilon Hint",
    "Zeta Toast",
    "Eta [player_name] interpolated {b}bold{/b}",
    "Iota Second Text",
    "Kappa Hidden",
    "Lambda Other Screen",
  ]);

  const texts = strings.map((unit) => unit.text);
  assert.ok(!texts.includes("images/theta-button.png"));
  assert.ok(!texts.includes("title_style"));
});

test("screen labels exclude literal fragments of expressions but keep properties and blocks", () => {
  const { strings } = collectScriptStrings([
    'screen sample():',
    '    text "Day {}".format(day)',
    '    label "Next"[:2]',
    '    textbutton "Go " + name action Return()',
    '    text "{b}Day [day]{/b}" size 20',
    '    textbutton "Back" action Return()',
    '    label "Menu":',
    '        text_color "#fff"',
    '    text _("Marked").upper()',
  ].join("\n"), "game/screens.rpy");

  assert.deepEqual(pairs(strings), ["screen|{b}Day [day]{/b}", "screen|Back", "screen|Menu", "string|Marked"]);
  assert.deepEqual(strings.map((unit) => unit.line), [5, 6, 7, 9]);
});

test("screen labels skip bare placeholders and glyphs but preserve visible text and line numbers", () => {
  const { strings } = collectScriptStrings([
    'screen quick_menu():',
    '    vbox:',
    '        text "[message!tq]"',
    '        textbutton "▸" action Return()',
    '        label "{b}[a[b].c]{/b}"',
    '        text "{b}戻る [name]{/b}"',
    '        tooltip "[[戻]"',
    '        notify "3"',
    'label start:',
    '    "[message!tq]"',
    '    menu:',
    '        "▸":',
    '            pass',
  ].join("\n"), "game/screens.rpy");

  assert.deepEqual(pairs(strings), [
    "screen|{b}戻る [name]{/b}", "screen|[[戻]", "screen|3", "say|[message!tq]", "menu|▸",
  ]);
  assert.deepEqual(strings.map((unit) => unit.line), [6, 7, 8, 10, 12]);
});

test("screen marker filtering leaves unrelated translation markers alone", () => {
  const { strings } = collectScriptStrings([
    'define hint = _("[name]")',
    'screen sample():',
    '    my_label _("[name]")',
    '    textbutton _("▸",) action Return()',
    '    text _("{{Start}")',
    '    $ icon = _("★")',
    '    if _("[condition]"):',
    '        text "[name]"',
    '    python:',
    '        value = _("[value]")',
  ].join("\n"), "game/screens.rpy");

  assert.deepEqual(pairs(strings), [
    "string|[name]", "string|{{Start}", "string|★", "string|[condition]", "string|[value]",
  ]);
  assert.deepEqual(strings.map((unit) => unit.line), [1, 5, 6, 7, 10]);
});

test("treats a marked screen button like any other marker", () => {
  const { strings } = fixture("screens");
  const marked = strings.filter((unit) => unit.kind === "string").map((unit) => unit.text);

  assert.deepEqual(marked, ["Gamma Continue"]);
});

test("skips translate blocks, old and new statements, and style bodies", () => {
  const result = fixture("skipped");

  assert.deepEqual(result.strings, []);
  assert.equal(result.undecodable, 0);
});

test("survives an unterminated literal without throwing", () => {
  const result = fixture("unclosed");

  assert.equal(result.undecodable, 1);
  assert.deepEqual(result.strings.map((unit) => unit.text), ["Alpha closed line", "Beta closed line"]);
});

test("skips python blocks and dollar lines but keeps the dialogue around them", () => {
  const { strings } = fixture("pythonblocks");

  assert.deepEqual(strings.map((unit) => unit.text), ["Epsilon visible line", "Eta visible after block"]);
});

test("normalises CRLF line endings and a UTF-8 BOM", () => {
  const lf = collectScriptStrings('label start:\n    a "Alpha line."\n    "Beta line."\n', "game/x.rpy");
  const crlf = collectScriptStrings(
    '\ufefflabel start:\r\n    a "Alpha line."\r\n    "Beta line."\r\n',
    "game/x.rpy",
  );

  assert.deepEqual(pairs(crlf.strings), pairs(lf.strings));
  assert.deepEqual(
    crlf.strings.map((unit) => unit.line),
    [2, 3],
  );
});

test("accepts a Buffer as well as a string", () => {
  const source = Buffer.from('label start:\n    "Alpha line."\n', "utf8");
  const result = collectScriptStrings(source, "game/buffer.rpy");

  assert.deepEqual(result.strings, [
    { text: "Alpha line.", kind: "say", file: "game/buffer.rpy", line: 2 },
  ]);
});

test("returns every occurrence without de-duplicating", () => {
  const result = collectScriptStrings(
    'label start:\n    "Alpha repeat."\n    a "Alpha repeat."\n    "Alpha repeat."\n',
    "game/repeat.rpy",
  );

  assert.deepEqual(
    result.strings.map((unit) => unit.line),
    [2, 3, 4],
  );
  assert.equal(result.strings.length, 3);
});

test("ignores comments and blank lines", () => {
  const result = collectScriptStrings(
    [
      "# A comment with a \"quoted\" word inside.",
      "label start:",
      "",
      "    # An indented comment with a \"quoted\" word.",
      "    \"Alpha real line.\"",
      "",
      "    return",
      "",
    ].join("\n"),
    "game/comments.rpy",
  );

  assert.deepEqual(result.strings.map((unit) => unit.text), ["Alpha real line."]);
  assert.equal(result.undecodable, 0);
});

test("reads single quoted, backtick quoted and raw literals", () => {
  const result = collectScriptStrings(
    [
      "label start:",
      "    a 'Alpha single quoted.'",
      "    b \`Beta backtick quoted.\`",
      '    c r"Gamma raw \\n kept."',
      "    d \"Delta double quoted.\"",
    ].join("\n"),
    "game/quotes.rpy",
  );

  assert.deepEqual(result.strings.map((unit) => unit.text), [
    "Alpha single quoted.",
    "Beta backtick quoted.",
    "Gamma raw \\n kept.",
    "Delta double quoted.",
  ]);
});

test("keeps markup and interpolation untouched", () => {
  const result = collectScriptStrings(
    'label start:\n    a "Alpha {b}bold{/b} and [player_name] here."\n',
    "game/markup.rpy",
  );

  assert.deepEqual(result.strings.map((unit) => unit.text), ["Alpha {b}bold{/b} and [player_name] here."]);
});

test("drops empty literals", () => {
  const result = collectScriptStrings('label start:\n    a ""\n    "Alpha line."\n', "game/empty.rpy");

  assert.deepEqual(result.strings.map((unit) => unit.text), ["Alpha line."]);
  assert.equal(result.undecodable, 0);
});

test("does not treat an indented python assignment as dialogue", () => {
  const result = collectScriptStrings(
    ["label start:", "    python:", '        alpha = "Beta python value"', '    "Gamma visible line."'].join("\n"),
    "game/assign.rpy",
  );

  assert.deepEqual(result.strings.map((unit) => unit.text), ["Gamma visible line."]);
});

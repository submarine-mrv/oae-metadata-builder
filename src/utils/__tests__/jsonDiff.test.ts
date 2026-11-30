import { describe, expect, it } from "vitest";
import { type JsonDiffLine, jsonDiff } from "../jsonDiff";

const value = (v: unknown) => ({ present: true as const, value: v });
const missing = { present: false as const };
const format = (lines: JsonDiffLine[]) => lines.map(({ text }) => text).join("\n");
const marked = (lines: JsonDiffLine[]) =>
  lines
    .filter(({ change }) => change)
    .map(({ change, text }) => `${change} ${text.trim().replace(/,$/, "")}`);

describe("jsonDiff", () => {
  it("preserves complete, formatted JSON and highlights only modified lines", () => {
    const before = { nested: { units: "mol/kg", same: true, 'a/b~"': 1 }, other: 42 };
    const after = { other: 42, nested: { same: true, 'a/b~"': 1, units: "mmol/kg" } };
    const { left, right } = jsonDiff(value(before), value(after));
    expect(format(left)).toBe(
      JSON.stringify({ nested: { 'a/b~"': 1, same: true, units: "mol/kg" }, other: 42 }, null, 2),
    );
    expect(JSON.parse(format(right))).toEqual(after);
    expect(marked(left)).toEqual(['changed "units": "mol/kg"']);
    expect(marked(right)).toEqual(['changed "units": "mmol/kg"']);
  });

  it("keeps missing, null and differently typed values distinct", () => {
    const { left, right } = jsonDiff(
      value({ a: null, b: 1, c: false, undefinedValue: undefined }),
      value({ b: "1", c: false, d: null }),
    );
    expect(marked(left)).toEqual(['removed "a": null', 'changed "b": 1']);
    expect(marked(right)).toEqual(['changed "b": "1"', 'added "d": null']);
    expect(jsonDiff(missing, value(null))).toEqual({
      left: [],
      right: [{ text: "null", change: "added" }],
    });
  });

  it("does not mark unchanged array items shifted by an insertion or deletion", () => {
    const one = { name: "One", units: "mol/kg" };
    const two = { name: "Two" };
    const three = { name: "Three" };
    const edited = { ...one, units: "mmol/kg" };
    const { left, right } = jsonDiff(value([one, two]), value([edited, three, two]));
    expect(JSON.parse(format(left))).toEqual([one, two]);
    expect(JSON.parse(format(right))).toEqual([edited, three, two]);
    expect(marked(left)).toEqual(['changed "units": "mol/kg"']);
    expect(marked(right)).toEqual([
      'changed "units": "mmol/kg"',
      "added {",
      'added "name": "Three"',
      "added }",
    ]);
    const deletion = jsonDiff(value([one, two]), value([two]));
    expect(marked(deletion.right)).toEqual([]);
    expect(marked(deletion.left)).toContain('removed "name": "One"');
    expect(marked(deletion.left)).not.toContain('removed "name": "Two"');
  });

  it("highlights a move in both versions, independently from insertions", () => {
    const local = [{ a: 1, b: 2 }, { name: "Move this" }];
    const cloud = [{ name: "Move this" }, { name: "New" }, { b: 2, a: 1 }];
    const { left, right } = jsonDiff(value(local), value(cloud));
    expect(marked(left)).toEqual(["moved {", 'moved "name": "Move this"', "moved }"]);
    expect(marked(right)).toEqual([
      "moved {",
      'moved "name": "Move this"',
      "moved }",
      "added {",
      'added "name": "New"',
      "added }",
    ]);
  });
});

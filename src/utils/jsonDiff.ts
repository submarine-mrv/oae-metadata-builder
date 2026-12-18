import { type ArrayDelta, create, type Delta, type ObjectDelta } from "jsondiffpatch";

/** A value on one side; a missing property is distinct from `null`. */
export type DiffSide = { present: false } | { present: true; value: unknown };

export type JsonDiffLine = {
  text: string;
  change?: "added" | "removed" | "changed" | "moved";
};

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type DisplayDelta = Delta | "moved";
type Addition = "added" | "removed";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isArrayDelta = (delta: ArrayDelta | ObjectDelta): delta is ArrayDelta => delta._t === "a";

const differing = create({ objectHash: (item) => JSON.stringify(item) });

function normalize(side: DiffSide): JsonValue | undefined {
  if (!side.present) return undefined;
  // Canonical key order also lets the semantic diff recognize unchanged array items.
  const json = JSON.stringify(side.value, (_key, value: unknown) =>
    isObject(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : value,
  );
  return json === undefined ? undefined : JSON.parse(json);
}

function arrayChanges(delta: ArrayDelta): Map<number, DisplayDelta> {
  const changes = new Map<number, DisplayDelta>();
  for (const [key, child] of Object.entries(delta)) {
    if (key === "_t") continue;
    if (key.startsWith("_")) {
      if (Array.isArray(child) && child[2] === 3) changes.set(child[1], "moved");
    } else {
      const index = Number(key);
      const old = delta[`_${index}`];
      // The content hash sees an edited object as a deletion and insertion. When the two
      // occupy the same index, highlight their changed properties instead of both whole objects.
      changes.set(
        index,
        Array.isArray(child) &&
          child.length === 1 &&
          old?.[2] === 0 &&
          isObject(child[0]) &&
          isObject(old[0])
          ? differing.diff(old[0], child[0])
          : child,
      );
    }
  }
  return changes;
}

/** Each side is valid, formatted JSON with highlights at its own array positions. */
export function jsonDiff(
  left: DiffSide,
  right: DiffSide,
): { left: JsonDiffLine[]; right: JsonDiffLine[] } {
  const a = normalize(left);
  const b = normalize(right);
  const delta = differing.diff(a, b);
  return {
    left: formattedLines(a, differing.reverse(delta), "removed"),
    right: formattedLines(b, delta, "added"),
  };
}

function formattedLines(
  value: JsonValue | undefined,
  delta: Delta,
  addition: Addition,
): JsonDiffLine[] {
  const lines: JsonDiffLine[] = [];

  function append(node: JsonValue, change: DisplayDelta, depth: number, prefix = "", suffix = "") {
    const indent = "  ".repeat(depth);
    if (change && typeof change === "object" && !Array.isArray(change)) {
      if (Array.isArray(node) && node.length && isArrayDelta(change)) {
        const changes = arrayChanges(change);
        lines.push({ text: `${indent}${prefix}[` });
        node.forEach((item, index) => {
          append(item, changes.get(index), depth + 1, "", index < node.length - 1 ? "," : "");
        });
        lines.push({ text: `${indent}]${suffix}` });
        return;
      }
      if (isObject(node) && !isArrayDelta(change)) {
        const entries = Object.entries(node);
        if (entries.length) {
          lines.push({ text: `${indent}${prefix}{` });
          entries.forEach(([key, item], index) => {
            append(
              item,
              Object.hasOwn(change, key) ? change[key] : undefined,
              depth + 1,
              `${JSON.stringify(key)}: `,
              index < entries.length - 1 ? "," : "",
            );
          });
          lines.push({ text: `${indent}}${suffix}` });
          return;
        }
      }
    }

    const highlight =
      change === "moved"
        ? change
        : Array.isArray(change)
          ? change.length === 1
            ? addition
            : "changed"
          : undefined;
    const formatted = JSON.stringify(node, null, 2).split("\n");
    formatted.forEach((line, index) => {
      lines.push({
        text: `${indent}${index === 0 ? prefix : ""}${line}${index === formatted.length - 1 ? suffix : ""}`,
        ...(highlight && { change: highlight }),
      });
    });
  }

  if (value !== undefined) append(value, delta, 0);
  return lines;
}

/** Strings, numbers, booleans and null read fine as plain text; anything else needs the JSON diff. */
export function isScalar(side: DiffSide): boolean {
  return !side.present || side.value === null || typeof side.value !== "object";
}

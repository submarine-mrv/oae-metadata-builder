import { Code, Text } from "@mantine/core";
import { type DiffSide, type JsonDiffLine, jsonDiff } from "@/utils/jsonDiff";

const MARKERS = {
  removed: {
    symbol: "−",
    label: "Removed",
    background: "bg-[var(--mantine-color-progressBlue-1)]",
  },
  added: { symbol: "+", label: "Added", background: "bg-[var(--mantine-color-coral-1)]" },
  changed: { symbol: "~", label: "Changed", background: "bg-[var(--mantine-color-midnight-1)]" },
  moved: { symbol: "↕", label: "Moved", background: "bg-[var(--mantine-color-progressGreen-1)]" },
} as const;

type JsonVersionProps = { lines: JsonDiffLine[]; heading: string };

function JsonVersion({ lines, heading }: JsonVersionProps) {
  return (
    <div className="min-w-0">
      <Text size="xs" fw={600} c="dimmed" mb={4}>
        {heading}
      </Text>
      {lines.length ? (
        <Code block tabIndex={0} aria-label={heading} className="overflow-auto sm:max-h-80">
          {lines.map(({ text, change }, index) => {
            const marker = change && MARKERS[change];
            return (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: These are stateless, positional lines of a JSON document.
                key={index}
                data-marker={marker ? marker.symbol : undefined}
                data-change={change}
                className={`relative block min-w-max pr-2 pl-5 before:absolute before:left-1 before:select-none before:content-[attr(data-marker)] ${marker ? marker.background : ""}`}
              >
                {text}
                {index < lines.length - 1 ? "\n" : null}
              </span>
            );
          })}
        </Code>
      ) : (
        <Text size="sm" fs="italic" c="dimmed">
          Not present
        </Text>
      )}
    </div>
  );
}

type JsonDiffViewerProps = {
  left: DiffSide;
  right: DiffSide;
  leftLabel?: string;
  rightLabel?: string;
};

/** Shows the full JSON for just the conflicting field, with changes highlighted in place. */
export function JsonDiffViewer({
  left,
  right,
  leftLabel = "Local version",
  rightLabel = "Cloud version",
}: JsonDiffViewerProps) {
  const { left: leftLines, right: rightLines } = jsonDiff(left, right);
  const changes = new Set([...leftLines, ...rightLines].map((line) => line.change));
  const legend = Object.entries(MARKERS).flatMap(([change, marker]) =>
    changes.has(change as keyof typeof MARKERS) ? [`${marker.symbol} ${marker.label}`] : [],
  );
  return (
    <div className="flex flex-col gap-2" data-testid="json-diff">
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <JsonVersion lines={leftLines} heading={leftLabel} />
        <JsonVersion lines={rightLines} heading={rightLabel} />
      </div>
      {legend.length > 0 && (
        <Text size="xs" c="dimmed">
          {legend.join(" · ")}
        </Text>
      )}
    </div>
  );
}

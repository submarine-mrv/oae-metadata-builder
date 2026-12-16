import { Paper, SegmentedControl, Text } from "@mantine/core";
import { hdrOpt } from "./hdrOpt";

/** Spike only: fixed picker for the header option. */
export default function HdrOptSwitcher() {
  return (
    <Paper
      shadow="md"
      p={6}
      radius="md"
      withBorder
      style={{ position: "fixed", left: 12, bottom: 12, zIndex: 1000 }}
    >
      <Text size="xs" c="dimmed" px={4} pb={4}>
        Header option
      </Text>
      <SegmentedControl
        size="xs"
        value={hdrOpt}
        data={["today", "A", "B", "C"]}
        onChange={(value) => {
          localStorage.setItem("hdrOpt", value);
          const url = new URL(location.href);
          url.searchParams.delete("hdr");
          location.replace(url);
        }}
      />
    </Paper>
  );
}

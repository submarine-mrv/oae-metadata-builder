import { Button, Paper, SegmentedControl, Stack, Text } from "@mantine/core";
import { useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/auth/useAuth";
import { importAsNewProjectAtom } from "@/state/actions";
import { workspaceAtom } from "@/state/atoms";
import { projectSyncStatusAtom } from "@/workspace/syncState";
import { useEntityNavigate } from "@/workspace/useEntityNavigate";
import { useProjectTransition } from "@/workspace/useProjectTransition";
import { hdrOpt } from "./hdrOpt";
import { PLANETARY_PROJECT_ID, planetarySelection } from "./planetarySeed";

/** Spike only: picker for the header option, and the Planetary example project. */
export default function HdrOptSwitcher() {
  const { status, user } = useAuth();
  const sync = useAtomValue(projectSyncStatusAtom).state;
  const projects = useAtomValue(workspaceAtom).projects;
  const importAsNewProject = useSetAtom(importAsNewProjectAtom);
  const transition = useProjectTransition();
  const goTo = useEntityNavigate();
  const [adding, setAdding] = useState(false);

  const addPlanetary = useCallback(async () => {
    setAdding(true);
    try {
      const selection = await planetarySelection();
      transition(() => {
        importAsNewProject(selection);
        goTo("overview");
      });
    } finally {
      setAdding(false);
    }
  }, [importAsNewProject, transition, goTo]);

  // Add the example once per browser and account, after the workspace has loaded.
  const loaded = status !== "loading" && (user ? sync === "synced" : sync === "disabled");
  useEffect(() => {
    if (!loaded) return;
    const key = `spikePlanetarySeeded:${user?.id ?? "local"}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
    if (projects.some((p) => p.state.projectData.project_id === PLANETARY_PROJECT_ID)) return;
    void addPlanetary();
  }, [loaded, user, projects, addPlanetary]);

  return (
    <Paper
      shadow="md"
      p={6}
      radius="md"
      withBorder
      style={{ position: "fixed", left: 12, bottom: 12, zIndex: 1000 }}
    >
      <Stack gap={6}>
        <Text size="xs" c="dimmed" px={4}>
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
        <Button size="compact-xs" variant="subtle" loading={adding} onClick={addPlanetary}>
          Add Planetary example
        </Button>
      </Stack>
    </Paper>
  );
}

import { Button, Menu } from "@mantine/core";
import { IconCheck, IconChevronDown } from "@tabler/icons-react";

export type PublishButtonState = "loading" | "unpublished" | "changed" | "unchanged" | "error";

/** Publish as the main action, with Unpublish under a caret once the project is published. */
export default function PublishSplitButton({
  state,
  onPublish,
  onUnpublish,
}: {
  state: PublishButtonState;
  onPublish(): void;
  onUnpublish(): void;
}) {
  const published = state === "changed" || state === "unchanged";
  const unchanged = state === "unchanged";
  const variant = unchanged ? "outline" : "filled";
  const main = (
    <Button
      variant={variant}
      disabled={state === "loading" || unchanged}
      title={unchanged ? "There are no unpublished changes." : "Publish this project"}
      leftSection={unchanged ? <IconCheck size={16} /> : undefined}
      onClick={onPublish}
    >
      {state === "changed" ? "Publish updates" : unchanged ? "Published" : "Publish"}
    </Button>
  );
  // One group in every state, so the main button keeps its identity as the state changes.
  return (
    <Button.Group>
      {main}
      {published && (
        <Menu position="bottom-end" shadow="md" withinPortal>
          <Menu.Target>
            <Button variant={variant} px={8} aria-label="More publish actions">
              <IconChevronDown size={16} />
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item color="red" onClick={onUnpublish}>
              Unpublish
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      )}
    </Button.Group>
  );
}

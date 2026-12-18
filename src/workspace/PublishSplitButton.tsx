import { Button, Menu } from "@mantine/core";
import { IconCheck, IconChevronDown } from "@tabler/icons-react";
import type { ReactElement } from "react";
import classes from "./PublishSplitButton.module.css";

export type PublishButtonState = "loading" | "unpublished" | "changed" | "unchanged" | "error";

function UnpublishMenu({ target, onUnpublish }: { target: ReactElement; onUnpublish(): void }) {
  return (
    <Menu position="bottom-end" shadow="md" withinPortal>
      <Menu.Target>{target}</Menu.Target>
      <Menu.Dropdown>
        <Menu.Item color="red" onClick={onUnpublish}>
          Unpublish
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

/**
 * Publish, with Unpublish under a caret once published. With nothing to publish it is a single
 * "Published" button that opens the menu.
 */
export default function PublishSplitButton({
  state,
  onPublish,
  onUnpublish,
}: {
  state: PublishButtonState;
  onPublish(): void;
  onUnpublish(): void;
}) {
  if (state === "unchanged") {
    return (
      <UnpublishMenu
        onUnpublish={onUnpublish}
        target={
          <Button
            variant="default"
            leftSection={<IconCheck size={16} color="var(--mantine-color-green-7)" />}
            rightSection={<IconChevronDown size={16} />}
            title="There are no unpublished changes."
          >
            Published
          </Button>
        }
      />
    );
  }
  if (state !== "changed") {
    return (
      <Button disabled={state === "loading"} title="Publish this project" onClick={onPublish}>
        Publish
      </Button>
    );
  }
  return (
    <Button.Group className={classes.split}>
      <Button title="Publish this project" onClick={onPublish}>
        Publish updates
      </Button>
      <UnpublishMenu
        onUnpublish={onUnpublish}
        target={
          <Button px={8} className={classes.caret} aria-label="More publish actions">
            <IconChevronDown size={16} />
          </Button>
        }
      />
    </Button.Group>
  );
}

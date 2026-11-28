import type { FolderRow } from "../api/folder.ts";
import { ACTION_ICONS } from "./icons.ts";

export type ActionName =
  "upload" | "newFolder" | "download" | "rename" | "delete";

const LABELS: Record<ActionName, string> = {
  upload: "Upload",
  newFolder: "New Folder",
  download: "Download",
  rename: "Rename",
  delete: "Delete",
};

/**
 * The actions that fit a selection (rules BR4.4): with nothing selected,
 * Upload and New Folder; with exactly one file, also Download, Rename and
 * Delete; with one folder, or several items of any kind, also Download and
 * Delete, and not Rename. An action that would not fit is not shown.
 */
export function actionsFor(selected: readonly FolderRow[]): ActionName[] {
  if (selected.length === 0) {
    return ["upload", "newFolder"];
  }
  if (selected.length === 1 && selected[0]?.kind === "file") {
    return ["upload", "newFolder", "download", "rename", "delete"];
  }
  return ["upload", "newFolder", "download", "delete"];
}

export interface ActionBarProps {
  actions: readonly ActionName[];
  onAction: (action: ActionName) => void;
}

/** The action whose button has the keyboard focus now, if one has. */
export function actionWithFocus(): ActionName | undefined {
  const active = document.activeElement;
  return active instanceof HTMLElement
    ? (active.dataset.action as ActionName | undefined)
    : undefined;
}

/** Every action there is, in the order they are shown: the fullest row. */
const EVERY_ACTION: readonly ActionName[] = [
  "upload",
  "newFolder",
  "download",
  "rename",
  "delete",
];

/**
 * The row of actions. Native buttons that look as the old site's links did
 * (design change 6); each icon is decorative, beside the action's text. In
 * U3 every action only says that it is not available yet (rules BR4.10):
 * the screen does that, this component only reports the choice.
 *
 * The row always has the five places of its fullest state, each action in
 * its own place, at every width. A row that grew from two actions to five
 * when a row of the list was selected changed its own height (below 768
 * pixels the actions wrap two to a line; at 768 pixels, or with larger
 * text at any width, a label wraps once its button is a fifth of the row
 * and not a half), and that pushed the list down under the pointer, so
 * that a double-click opened the row above. So an action that does not fit
 * the selection leaves its place empty: the place takes the room that
 * action's button would take, and is no button, shows nothing, cannot be
 * reached by the keyboard and is not told to assistive technology. No
 * action that does not fit is shown (rules BR4.4); only its room is kept.
 * Because the five places hold the same things in the same order whatever
 * is selected, the row is laid out the same way every time, and neither
 * the list nor any action moves.
 */
export function ActionBar({ actions, onAction }: ActionBarProps) {
  return (
    <div
      className="actions"
      role="toolbar"
      aria-label="Actions"
      data-testid="action-bar"
    >
      {EVERY_ACTION.map((action) =>
        actions.includes(action) ? (
          <button
            key={action}
            type="button"
            className="action-button"
            onClick={() => onAction(action)}
            data-action={action}
            data-testid={`action-${action}`}
          >
            <img src={ACTION_ICONS[action]} alt="" width="40" height="40" />
            {LABELS[action]}
          </button>
        ) : (
          <span
            key={`room-${action}`}
            className="action-button action-room"
            aria-hidden="true"
            data-testid="action-room"
          >
            <span className="action-room-icon" />
            {LABELS[action]}
          </span>
        ),
      )}
    </div>
  );
}

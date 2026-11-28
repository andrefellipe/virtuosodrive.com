export interface StatusLineProps {
  /** What the line says now. Names in it are text, like everything React renders. */
  text: string;
  /**
   * How many characters at the start of the text may be cut short when the
   * line is too narrow for all of it: the part that holds a folder's name.
   * The rest of the sentence, which holds the count of items, is then
   * always shown. 0, or left out, when the text has no such part.
   */
  cutLength?: number;
  /** Whether anything is selected: the line then carries "Clear". */
  canClear: boolean;
  onClear: () => void;
}

/**
 * The one polite status line above the list (performance design P27): always
 * in the page, its text changing with what happened: a folder opened, how
 * many rows are selected, a selected row gone, an action that is not
 * available yet. Focus is never moved to it. While anything is selected it
 * carries a "Clear" control, for touch and for everyone else (rules BR4.7).
 *
 * The line takes the same room whatever it says, so that the list below
 * never moves. A folder's name can be 255 characters long: when the line
 * is too narrow for "Folder <name>, 8 items.", it is the name that ends in
 * an ellipsis, and ", 8 items." is still shown, since the name is also in
 * the breadcrumb and the count is nowhere else. The text itself is whole in
 * the page whatever is shown of it, so assistive technology is told all of
 * it.
 */
export function StatusLine({
  text,
  cutLength = 0,
  canClear,
  onClear,
}: StatusLineProps) {
  const inParts = cutLength > 0 && cutLength < text.length;
  return (
    <div className="status-line">
      <p
        className={
          inParts ? "status-line-text status-line-in-parts" : "status-line-text"
        }
        role="status"
        aria-live="polite"
        data-testid="status-line"
      >
        {inParts ? (
          <>
            <span className="status-line-cut" data-testid="status-line-name">
              {text.slice(0, cutLength)}
            </span>
            <span className="status-line-kept" data-testid="status-line-count">
              {text.slice(cutLength)}
            </span>
          </>
        ) : (
          text
        )}
      </p>
      {canClear && (
        <button
          type="button"
          className="plain-button"
          onClick={onClear}
          data-testid="status-line-clear"
        >
          Clear
        </button>
      )}
    </div>
  );
}

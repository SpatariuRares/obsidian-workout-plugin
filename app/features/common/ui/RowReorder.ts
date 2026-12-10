export interface RowReorderOptions {
  /**
   * Called after a row moved, with every row's key in the new order and the
   * key of the row that moved
   */
  onReorder: (order: string[], moved: string) => void;
  /** A row's key; `data-reorder-key` when not given */
  key?: (row: HTMLElement) => string;
}

/**
 * Reorders the rows of one list (the list element's children): a row is
 * dragged by its grip with mouse or finger (pointer events), and moved with
 * ↑/↓ while the row itself has the keyboard focus. Rows never leave the
 * list. The caller keeps the order: the helper only reports it.
 */
export class RowReorder {
  /** The document listeners of a drag in progress */
  private drag: AbortController | null = null;
  private readonly key: (row: HTMLElement) => string;

  constructor(
    private readonly list: HTMLElement,
    private readonly options: RowReorderOptions,
  ) {
    this.key = options.key ?? ((row) => row.dataset.reorderKey ?? "");
  }

  /** Lets `row` be dragged by `grip` and moved with ↑/↓ while focused */
  attach(row: HTMLElement, grip: HTMLElement): void {
    grip.addEventListener("pointerdown", (event) =>
      this.dragRow(row, grip, event),
    );
    row.addEventListener("keydown", (event) => {
      // Arrows inside a control of the row (a field, a checkbox) are its own
      if (event.target !== row) return;
      const by =
        event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      if (!by) return;
      event.preventDefault();
      if (this.move(row, by)) row.focus();
    });
  }

  /**
   * Moves `row` by `by` places (negative: up) and reports the new order;
   * false, with nothing changed, when that would leave the list
   */
  move(row: HTMLElement, by: number): boolean {
    const rows = this.rows();
    const from = rows.indexOf(row);
    const to = from + by;
    if (from < 0 || to < 0 || to >= rows.length || by === 0) return false;
    const others = rows.filter((other) => other !== row);
    this.list.insertBefore(row, others[to] ?? null);
    this.report(row);
    return true;
  }

  /** Stops a drag in progress (call it when the list goes away) */
  destroy(): void {
    this.drag?.abort();
    this.drag = null;
  }

  private rows(): HTMLElement[] {
    return Array.from(this.list.children) as HTMLElement[];
  }

  private report(row: HTMLElement): void {
    this.options.onReorder(
      this.rows().map((el) => this.key(el)),
      this.key(row),
    );
  }

  /**
   * Moves the row under the pointer while it is dragged by its grip, then
   * reports the new order when the row changed place. Only the main button
   * drags (a right click opens a menu). The listeners sit on the document:
   * moving the row in the DOM drops any pointer capture on the grip.
   */
  private dragRow(
    row: HTMLElement,
    grip: HTMLElement,
    event: PointerEvent,
  ): void {
    if (event.button !== 0) return;
    event.preventDefault();
    const doc = grip.ownerDocument;
    this.destroy();
    const listeners = new AbortController();
    this.drag = listeners;
    const { signal } = listeners;
    row.classList.add("is-dragging");
    const start = this.rows().indexOf(row);

    const onMove = (move: PointerEvent) => {
      const before = this.rows().find((other) => {
        if (other === row) return false;
        const box = other.getBoundingClientRect();
        return move.clientY < box.top + box.height / 2;
      });
      if (row.nextElementSibling !== (before ?? null)) {
        this.list.insertBefore(row, before ?? null);
      }
    };
    const onEnd = () => {
      listeners.abort();
      if (this.drag === listeners) this.drag = null;
      row.classList.remove("is-dragging");
      if (this.rows().indexOf(row) !== start) this.report(row);
    };
    doc.addEventListener("pointermove", onMove, { signal });
    doc.addEventListener("pointerup", onEnd, { signal });
    doc.addEventListener("pointercancel", onEnd, { signal });
  }
}

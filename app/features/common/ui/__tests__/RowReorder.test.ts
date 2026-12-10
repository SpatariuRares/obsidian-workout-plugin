/** @jest-environment jsdom */

import { RowReorder } from "@app/features/common/ui/RowReorder";

function list(keys: string[]) {
  const listEl = document.createElement("div");
  document.body.appendChild(listEl);
  const rows = keys.map((key) => {
    const row = document.createElement("div");
    row.dataset.reorderKey = key;
    row.tabIndex = 0;
    const grip = document.createElement("span");
    row.appendChild(grip);
    listEl.appendChild(row);
    return { row, grip };
  });
  return { listEl, rows };
}

const key = (row: HTMLElement, name: string) =>
  row.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
  );

describe("RowReorder", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("moves the focused row with the arrow keys and reports the new order", () => {
    const { listEl, rows } = list(["a", "b", "c"]);
    const onReorder = jest.fn();
    const reorder = new RowReorder(listEl, { onReorder });
    rows.forEach(({ row, grip }) => reorder.attach(row, grip));

    rows[0].row.focus();
    key(rows[0].row, "ArrowDown");
    expect(onReorder).toHaveBeenLastCalledWith(["b", "a", "c"], "a");
    expect(document.activeElement).toBe(rows[0].row);

    key(rows[0].row, "ArrowDown");
    expect(onReorder).toHaveBeenLastCalledWith(["b", "c", "a"], "a");

    key(rows[2].row, "ArrowUp");
    expect(onReorder).toHaveBeenLastCalledWith(["c", "b", "a"], "c");
  });

  it("does nothing past either end of the list", () => {
    const { listEl, rows } = list(["a", "b"]);
    const onReorder = jest.fn();
    const reorder = new RowReorder(listEl, { onReorder });
    rows.forEach(({ row, grip }) => reorder.attach(row, grip));

    key(rows[0].row, "ArrowUp");
    key(rows[1].row, "ArrowDown");
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("leaves the arrow keys to a control inside the row", () => {
    const { listEl, rows } = list(["a", "b"]);
    const input = document.createElement("input");
    rows[0].row.appendChild(input);
    const onReorder = jest.fn();
    const reorder = new RowReorder(listEl, { onReorder });
    rows.forEach(({ row, grip }) => reorder.attach(row, grip));

    key(input, "ArrowDown");
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("moves a row by a given step for move buttons", () => {
    const { listEl, rows } = list(["a", "b", "c"]);
    const onReorder = jest.fn();
    const reorder = new RowReorder(listEl, { onReorder });

    expect(reorder.move(rows[2].row, -2)).toBe(true);
    expect(onReorder).toHaveBeenLastCalledWith(["c", "a", "b"], "c");
    expect(reorder.move(rows[2].row, -1)).toBe(false);
  });

  it("reads each row's key with the given reader", () => {
    const { listEl, rows } = list(["a", "b"]);
    rows.forEach(({ row }, i) => (row.dataset.widget = `w${i}`));
    const onReorder = jest.fn();
    const reorder = new RowReorder(listEl, {
      onReorder,
      key: (row) => row.dataset.widget ?? "",
    });

    reorder.move(rows[0].row, 1);
    expect(onReorder).toHaveBeenLastCalledWith(["w1", "w0"], "w0");
  });

  it("drags a row by its grip and reports the order on release", () => {
    const { listEl, rows } = list(["a", "b", "c"]);
    const onReorder = jest.fn();
    const reorder = new RowReorder(listEl, { onReorder });
    rows.forEach(({ row, grip }) => reorder.attach(row, grip));

    // jsdom lays nothing out: every row sits at y = 0
    const pointer = (type: string, target: EventTarget) =>
      target.dispatchEvent(
        new MouseEvent(type, { bubbles: true, cancelable: true, clientY: 500 }),
      );
    pointer("pointerdown", rows[0].grip);
    expect(rows[0].row.classList.contains("is-dragging")).toBe(true);
    pointer("pointermove", document);
    expect(onReorder).not.toHaveBeenCalled();
    pointer("pointerup", document);

    expect(onReorder).toHaveBeenCalledWith(["b", "c", "a"], "a");
    expect(rows[0].row.classList.contains("is-dragging")).toBe(false);
    pointer("pointermove", document);
    expect(onReorder).toHaveBeenCalledTimes(1);
  });

  it("ignores a press of any button but the main one", () => {
    const { listEl, rows } = list(["a", "b"]);
    const onReorder = jest.fn();
    const reorder = new RowReorder(listEl, { onReorder });
    rows.forEach(({ row, grip }) => reorder.attach(row, grip));

    const down = new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 2 });
    rows[0].grip.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(false);
    expect(rows[0].row.classList.contains("is-dragging")).toBe(false);
    document.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientY: 500 }));
    document.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));

    expect(onReorder).not.toHaveBeenCalled();
    expect([...listEl.children]).toEqual([rows[0].row, rows[1].row]);
  });

  it("reports nothing when a drag ends where it started", () => {
    const { listEl, rows } = list(["a", "b"]);
    const onReorder = jest.fn();
    const reorder = new RowReorder(listEl, { onReorder });
    rows.forEach(({ row, grip }) => reorder.attach(row, grip));

    rows[1].grip.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    document.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));

    expect(onReorder).not.toHaveBeenCalled();
    expect(rows[1].row.classList.contains("is-dragging")).toBe(false);
  });

  it("stops a drag in progress when destroyed", () => {
    const { listEl, rows } = list(["a", "b"]);
    const onReorder = jest.fn();
    const reorder = new RowReorder(listEl, { onReorder });
    rows.forEach(({ row, grip }) => reorder.attach(row, grip));

    rows[0].grip.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    reorder.destroy();
    document.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
    expect(onReorder).not.toHaveBeenCalled();
  });
});

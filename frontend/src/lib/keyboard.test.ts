import { describe, expect, it } from "vitest";
import { isEditableTarget, isSlashShortcut, moveIndex, queueCommand } from "./keyboard";

describe("moveIndex", () => {
  it("clamps to the list", () => {
    expect(moveIndex(0, 1, 3)).toBe(1);
    expect(moveIndex(2, 1, 3)).toBe(2);
    expect(moveIndex(0, -1, 3)).toBe(0);
  });
  it("can step back out to the input", () => {
    expect(moveIndex(0, -1, 3, -1)).toBe(-1);
    expect(moveIndex(-1, 1, 3, -1)).toBe(0);
    expect(moveIndex(-1, 1, 0, -1)).toBe(-1);
  });
});

describe("queueCommand", () => {
  it("maps J/K, arrows and action letters", () => {
    expect(queueCommand({ key: "j" })).toBe("next");
    expect(queueCommand({ key: "ArrowDown" })).toBe("next");
    expect(queueCommand({ key: "K" })).toBe("previous");
    expect(queueCommand({ key: "ArrowUp" })).toBe("previous");
    expect(queueCommand({ key: "a" })).toBe("approve");
    expect(queueCommand({ key: "r" })).toBe("reject");
    expect(queueCommand({ key: "c" })).toBe("correct");
  });
  it("ignores modified keys and other letters", () => {
    expect(queueCommand({ key: "a", ctrlKey: true })).toBeNull();
    expect(queueCommand({ key: "r", metaKey: true })).toBeNull();
    expect(queueCommand({ key: "x" })).toBeNull();
  });
});

describe("editable targets", () => {
  it("recognises text fields but not buttons or checkboxes", () => {
    expect(isEditableTarget({ tagName: "INPUT", type: "search" })).toBe(true);
    expect(isEditableTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isEditableTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(isEditableTarget({ tagName: "INPUT", type: "checkbox" })).toBe(false);
    expect(isEditableTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
  it("only treats a bare slash outside fields as the shortcut", () => {
    expect(isSlashShortcut({ key: "/", target: { tagName: "BODY" } })).toBe(true);
    expect(isSlashShortcut({ key: "/", target: { tagName: "INPUT" } })).toBe(false);
    expect(isSlashShortcut({ key: "/", ctrlKey: true, target: null })).toBe(false);
  });
});

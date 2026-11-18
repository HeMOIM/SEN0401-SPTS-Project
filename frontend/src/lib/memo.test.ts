import { beforeEach, describe, expect, it } from "vitest";
import { cached, forgetAll, recall, recallAll, remember } from "./memo";

describe("session memo", () => {
  beforeEach(() => forgetAll());

  it("remembers a loaded value and hands it back synchronously", async () => {
    expect(recall("version:a:1")).toBeUndefined();
    await remember("version:a:1", async () => ({ n: 1 }));
    expect(recall("version:a:1")).toEqual({ n: 1 });
  });

  it("shares a load that is already running instead of repeating it", async () => {
    let calls = 0;
    const load = () =>
      new Promise<number>((resolve) => {
        calls++;
        setTimeout(() => resolve(7), 5);
      });
    const [a, b] = await Promise.all([remember("k", load), remember("k", load)]);
    expect([a, b, calls]).toEqual([7, 7, 1]);
  });

  it("never remembers a failure, so the next call tries again", async () => {
    await expect(remember("k", () => Promise.reject(new Error("down")))).rejects.toThrow("down");
    expect(recall("k")).toBeUndefined();
    await expect(remember("k", async () => "up")).resolves.toBe("up");
  });

  it("serves a remembered value without loading again (cached), while remember refreshes it", async () => {
    let calls = 0;
    const load = async () => ++calls;
    await cached("c", load);
    await cached("c", load);
    expect(calls).toBe(1);
    await remember("c", load);
    expect([calls, recall("c")]).toEqual([2, 2]);
  });

  it("lists the remembered values of one app by key prefix", async () => {
    await remember("version:a:1", async () => "one");
    await remember("version:a:12", async () => "twelve");
    await remember("version:b:1", async () => "other app");
    expect(recallAll("version:a:")).toEqual([
      ["1", "one"],
      ["12", "twelve"],
    ]);
  });
});

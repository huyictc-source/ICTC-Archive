import { describe, expect, it } from "vitest";
import { isSemverNewer } from "../updateGuard";

describe("updateGuard semver comparison", () => {
  it("never flags older or equal versions as updates", () => {
    expect(isSemverNewer("2.0.0", "2.0.1")).toBe(false);
    expect(isSemverNewer("2.0.1", "2.0.1")).toBe(false);
    expect(isSemverNewer("1.5.2", "2.0.1")).toBe(false);
  });

  it("detects newer versions accurately", () => {
    expect(isSemverNewer("2.0.2", "2.0.1")).toBe(true);
    expect(isSemverNewer("v2.1.0", "2.0.1")).toBe(true);
    expect(isSemverNewer("3.0.0", "2.9.9")).toBe(true);
  });
});

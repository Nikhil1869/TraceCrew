import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Snapshot } from "../api/live";
import { recoveryFrom } from "./live-recovery";

function recorded(name: string) {
  const path = new URL(`../../../evidence/${name}.json`, import.meta.url);
  return Snapshot.parse(JSON.parse(readFileSync(path, "utf-8")));
}

describe("playback of recorded workflow", () => {
  it("shows the actual signed rejection, penalty and replacement", () => {
    const replay = recoveryFrom(recorded("bad-work"));
    expect(replay?.replacementId).toBe("atlas");
    expect(replay?.steps.find(s => s.kind === "verify")?.checks[0]).toMatchObject({
      claimed: "upstream", found: "database", pass: false,
    });
    expect(replay?.steps.find(s => s.kind === "penalize")?.reputation).toEqual({
      agentId: "ash", from: 50, to: 30,
    });
  });

  it("uses the zero penalty from the recorded control", () => {
    const replay = recoveryFrom(recorded("no-penalty"));
    expect(replay?.steps.find(s => s.kind === "penalize")?.reputation?.to).toBe(50);
    expect(replay?.replacementId).toBe("atlas");
  });

  it("withholds fabricated playback when a run has no recorded recovery", () => {
    expect(recoveryFrom(recorded("teamwork"))).toBeNull();
    expect(recoveryFrom({ ...recorded("bad-work"), status: "cancelled" })).toBeNull();
  });
});

/**
 * Loading a Candidate from a descriptor file, the way the published runner
 * does for an application outside the composition. Needs neither the Broker
 * nor a browser.
 */

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCandidate } from "./e2e/candidate.ts";

const fixture = (name: string): string =>
  join(import.meta.dirname, "fixtures", name);

describe("a Candidate's descriptor", () => {
  it("gives the Candidate it exports by default, written against #conformance-suite", async () => {
    const candidate = await loadCandidate(
      join(import.meta.dirname, "e2e/candidates/lostatnight.ts"),
    );
    expect(candidate.name).toBe("LostAtNight");
  });

  it("is refused, naming what it lacks, when it exports only part of a Candidate", async () => {
    const loading = loadCandidate(fixture("descriptor-incomplete.ts"));
    await expect(loading).rejects.toThrow(/descriptor-incomplete\.ts/);
    await expect(loading).rejects.toThrow(
      /signInPath, profilePath, ibercivisOffer, arrive, personIdentifier, pressSignOut/,
    );
  });

  it("is refused when it has no default export", async () => {
    await expect(
      loadCandidate(fixture("descriptor-unnamed.ts")),
    ).rejects.toThrow(/no default export/);
  });

  it("is refused, naming the path, when there is no file there", async () => {
    await expect(
      loadCandidate(fixture("no-such-descriptor.ts")),
    ).rejects.toThrow(/No descriptor at .*no-such-descriptor\.ts/);
  });

  it("is refused, naming the field, when an address or a name is blank", async () => {
    await expect(loadCandidate(fixture("descriptor-blank.ts"))).rejects.toThrow(
      /lacks what every Candidate has: base\./,
    );
  });

  it("is refused when what it exports by default is a list", async () => {
    await expect(loadCandidate(fixture("descriptor-list.ts"))).rejects.toThrow(
      /exports a list by default, not a Candidate/,
    );
  });

  it("is refused when what it exports by default is not an object", async () => {
    await expect(loadCandidate(fixture("descriptor-words.ts"))).rejects.toThrow(
      /exports a string by default, not a Candidate/,
    );
  });
});

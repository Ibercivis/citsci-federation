/**
 * Automated Conformance Suite release versioning, pull request label checks,
 * app registry and rolling bump pull requests (`scripts/conformance-*.ts`).
 */

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CONFORMANCE_APPS } from "../scripts/conformance-apps.ts";
import {
  BUMP_BRANCH,
  buildBumpPullRequest,
  bumpApplication,
  replacePinnedVersion,
  type GitHubBumpClient,
  type OpenPullRequest,
} from "../scripts/conformance-bump.ts";
import {
  MINOR_LABEL,
  PATCH_LABEL,
  bumpKindFromCommitRange,
  bumpKindFromPullRequests,
  checkReleaseLabels,
  nextConformanceTag,
  touchesReleasePaths,
} from "../scripts/conformance-version.ts";

describe("release path detection and pull request label check", () => {
  it("matches broker/, conformance/ and tests/, and ignores other paths", () => {
    expect(touchesReleasePaths(["broker/Dockerfile"])).toBe(true);
    expect(touchesReleasePaths(["conformance/action.yml"])).toBe(true);
    expect(touchesReleasePaths(["tests/e2e/conformance.test.ts"])).toBe(true);
    expect(
      touchesReleasePaths([
        "docs/adr/0031.md",
        ".github/workflows/pr.yaml",
        "scripts/conformance-apps.ts",
      ]),
    ).toBe(false);
  });

  it("accepts exactly one of minor or patch when touching release paths", () => {
    expect(checkReleaseLabels(["broker/Dockerfile"], [PATCH_LABEL])).toEqual({
      ok: true,
      bump: "patch",
    });
    expect(
      checkReleaseLabels(["conformance/action.yml"], ["task", MINOR_LABEL]),
    ).toEqual({
      ok: true,
      bump: "minor",
    });
  });

  it("refuses missing, duplicate, or version-numbered labels on release paths", () => {
    expect(checkReleaseLabels(["tests/realm.test.ts"], ["task"]).ok).toBe(
      false,
    );
    expect(
      checkReleaseLabels(["tests/realm.test.ts"], [MINOR_LABEL, PATCH_LABEL])
        .ok,
    ).toBe(false);
    expect(
      checkReleaseLabels(["tests/realm.test.ts"], ["conformance:v0.2.0"]),
    ).toEqual({
      ok: false,
      message: expect.stringMatching(/never a version number/i),
    });
  });

  it("refuses release labels on changes outside the release paths", () => {
    expect(
      checkReleaseLabels(["docs/adr/0031.md"], ["conformance-test", "task"]),
    ).toEqual({ ok: true, bump: null });
    expect(checkReleaseLabels(["docs/adr/0031.md"], [PATCH_LABEL]).ok).toBe(
      false,
    );
  });
});

describe("version computation", () => {
  it("computes minor and patch from the numerically highest tag", () => {
    const tags = [
      "conformance-v0.1.0",
      "conformance-v0.2.0",
      "conformance-v0.10.1",
      "conformance-v0.9.9",
      "unrelated-tag",
    ];
    expect(nextConformanceTag(tags, "patch")).toBe("conformance-v0.10.2");
    expect(nextConformanceTag(tags, "minor")).toBe("conformance-v0.11.0");
  });

  it("computes the first release when no conformance tags exist yet", () => {
    expect(nextConformanceTag([], "patch")).toBe("conformance-v0.0.1");
    expect(nextConformanceTag([], "minor")).toBe("conformance-v0.1.0");
  });

  it("never computes the same number for two consecutive merges", () => {
    const existing = ["conformance-v0.1.1"];
    const first = nextConformanceTag(existing, "patch");
    const second = nextConformanceTag([...existing, first], "minor");
    const third = nextConformanceTag([...existing, first, second], "patch");
    expect([first, second, third]).toEqual([
      "conformance-v0.1.2",
      "conformance-v0.2.0",
      "conformance-v0.2.1",
    ]);
  });

  it("reads the bump kind from the merged pull request matching the commit", () => {
    const pulls = [
      {
        number: 500,
        merge_commit_sha: "aaa",
        merged_at: "2026-12-17T10:00:00Z",
        labels: [PATCH_LABEL],
      },
      {
        number: 501,
        merge_commit_sha: "bbb",
        merged_at: "2026-12-17T11:00:00Z",
        labels: ["task", MINOR_LABEL],
      },
    ];
    expect(bumpKindFromPullRequests(pulls, "bbb")).toBe("minor");
    expect(() => bumpKindFromPullRequests(pulls, "ccc")).toThrow(/No merged/);
    expect(() =>
      bumpKindFromPullRequests(
        [
          {
            number: 502,
            merge_commit_sha: "ddd",
            merged_at: "2026-12-17T12:00:00Z",
            labels: ["task"],
          },
        ],
        "ddd",
      ),
    ).toThrow(/PR #502/);
  });

  it("bumps minor if any earlier untagged merge in the range carries conformance:minor", () => {
    // Merge 2 carried `conformance:minor` and was cancelled while pending;
    // merge 3 carries `conformance:patch` and must still cut a minor tag.
    expect(
      bumpKindFromCommitRange("merge-3", [
        {
          commitSha: "merge-3",
          pulls: [
            {
              number: 603,
              merge_commit_sha: "merge-3",
              merged_at: "2026-12-18T10:02:00Z",
              labels: [PATCH_LABEL],
            },
          ],
        },
        {
          commitSha: "merge-2",
          pulls: [
            {
              number: 602,
              merge_commit_sha: "merge-2",
              merged_at: "2026-12-18T10:01:00Z",
              labels: [MINOR_LABEL],
            },
          ],
        },
      ]),
    ).toBe("minor");

    // Earlier untagged commits without `conformance:minor` (including commits
    // merged before this workflow existed) keep a patch bump as patch.
    expect(
      bumpKindFromCommitRange("merge-3", [
        {
          commitSha: "merge-3",
          pulls: [
            {
              number: 603,
              merge_commit_sha: "merge-3",
              merged_at: "2026-12-18T10:02:00Z",
              labels: [PATCH_LABEL],
            },
          ],
        },
        {
          commitSha: "pre-automation",
          pulls: [
            {
              number: 580,
              merge_commit_sha: "pre-automation",
              merged_at: "2026-12-18T08:00:00Z",
              labels: [],
            },
          ],
        },
      ]),
    ).toBe("patch");

    // The head merge commit itself still fails loudly if its label is missing.
    expect(() =>
      bumpKindFromCommitRange("merge-3", [
        {
          commitSha: "merge-3",
          pulls: [
            {
              number: 603,
              merge_commit_sha: "merge-3",
              merged_at: "2026-12-18T10:02:00Z",
              labels: ["task"],
            },
          ],
        },
      ]),
    ).toThrow(/PR #603/);
  });
});

describe("Brokered App registry", () => {
  it("declares unique repositories targeting federation and a workflow path", () => {
    expect(CONFORMANCE_APPS.length).toBeGreaterThan(0);
    const seen = new Set<string>();
    for (const app of CONFORMANCE_APPS) {
      const slug = `${app.owner}/${app.repo}`;
      expect(seen.has(slug)).toBe(false);
      seen.add(slug);
      expect(app.branch).toBe("federation");
      expect(app.workflow).toMatch(/^\.github\/workflows\/.+\.ya?ml$/);
    }
  });
});

describe("pin replacement and external pull request wording", () => {
  const sampleWorkflow = [
    "jobs:",
    "  open:",
    "    steps:",
    "      - uses: Ibercivis/citsci-federation/conformance@conformance-v0.1.1",
    "  closed:",
    "    steps:",
    "      - uses: Ibercivis/citsci-federation/conformance@conformance-v0.1.1",
  ].join("\n");

  it("updates every pin older than the new release and refuses to downgrade", () => {
    const raised = replacePinnedVersion(sampleWorkflow, "conformance-v0.2.0");
    expect(raised.changed).toBe(true);
    expect(raised.previousTags).toEqual([
      "conformance-v0.1.1",
      "conformance-v0.1.1",
    ]);
    expect(raised.updated).not.toContain("conformance-v0.1.1");
    expect(raised.updated.match(/conformance-v0\.2\.0/g)).toHaveLength(2);

    const same = replacePinnedVersion(raised.updated, "conformance-v0.2.0");
    expect(same.changed).toBe(false);

    const older = replacePinnedVersion(raised.updated, "conformance-v0.1.9");
    expect(older.changed).toBe(false);
    expect(older.updated).toBe(raised.updated);
  });

  it("fails loudly when no pin exists in the workflow", () => {
    expect(() =>
      replacePinnedVersion("steps:\n  - run: echo hi\n", "conformance-v0.1.2"),
    ).toThrow(/No Ibercivis\/citsci-federation\/conformance/);
  });

  it("ignores YAML comments and suffixed pre-release refs, while matching indented or quoted uses lines", () => {
    const workflow = [
      "# Example: uses: Ibercivis/citsci-federation/conformance@conformance-v0.1.0",
      "jobs:",
      "  checks:",
      "    steps:",
      "      - id: checks",
      "        uses: Ibercivis/citsci-federation/conformance@conformance-v0.1.1 # current",
      "      - uses: 'Ibercivis/citsci-federation/conformance@conformance-v0.1.1'",
      "      - uses: Ibercivis/citsci-federation/conformance@conformance-v0.1.0-rc1",
    ].join("\n");
    const result = replacePinnedVersion(workflow, "conformance-v0.2.0");
    expect(result.changed).toBe(true);
    expect(result.previousTags).toEqual([
      "conformance-v0.1.1",
      "conformance-v0.1.1",
    ]);
    expect(result.updated).toContain(
      "# Example: uses: Ibercivis/citsci-federation/conformance@conformance-v0.1.0",
    );
    expect(result.updated).toContain(
      "uses: Ibercivis/citsci-federation/conformance@conformance-v0.2.0 # current",
    );
    expect(result.updated).toContain(
      "- uses: 'Ibercivis/citsci-federation/conformance@conformance-v0.2.0'",
    );
    expect(result.updated).toContain(
      "- uses: Ibercivis/citsci-federation/conformance@conformance-v0.1.0-rc1",
    );
  });

  it("writes the bump pull request in everyday words with no internal glossary terms", () => {
    const minorPr = buildBumpPullRequest({
      workflowPath: ".github/workflows/ibercivis-sign-in.yml",
      pinnedTag: "conformance-v0.1.1",
      newTag: "conformance-v0.2.0",
      changeSubjects: [
        "[#487] Release the Conformance Suite on merge and open rolling bump PRs (#585)",
      ],
    });
    expect(minorPr.title).toBe(
      "Update Ibercivis sign-in checks to conformance-v0.2.0",
    );
    expect(minorPr.body).toContain("may need changes to pass the checks");
    expect(minorPr.body).toContain("Changes since `conformance-v0.1.1`");
    expect(minorPr.body).toContain("- Ibercivis/citsci-federation#585");
    expect(minorPr.body).toContain("A person reviews and merges");

    const combined = `${minorPr.title}\n${minorPr.body}`;
    expect(combined).not.toMatch(
      /pilot|brokered app|federated app|federation proxy|broker|conformance suite/i,
    );
    expect(combined).not.toMatch(/\b(Person|Persons)\b/);

    const patchPr = buildBumpPullRequest({
      workflowPath: ".github/workflows/ibercivis-sign-in.yml",
      pinnedTag: "conformance-v0.1.1",
      newTag: "conformance-v0.1.2",
      changeSubjects: [],
    });
    expect(patchPr.body).toContain("should pass without changes");
  });
});

interface FakeRepoState {
  branches: Map<
    string,
    { sha: string; files: Map<string, string>; merged?: boolean }
  >;
  pulls: Array<
    OpenPullRequest & {
      head: string;
      base: string;
      title: string;
      body: string;
      open: boolean;
    }
  >;
  deletedBranches: string[];
  commits: Array<{ branch: string; message: string }>;
}

function blobSha(content: string): string {
  return createHash("sha1").update(content).digest("hex");
}

function createFakeClient(state: FakeRepoState): GitHubBumpClient {
  return {
    getFile(_owner, _repo, path, ref) {
      const branch = state.branches.get(ref);
      const content = branch?.files.get(path);
      if (!branch || content === undefined) {
        return Promise.reject(new Error(`Missing ${path} on ${ref}`));
      }
      return Promise.resolve({ content, sha: blobSha(content) });
    },
    updateFile(_owner, _repo, path, params) {
      const branch = state.branches.get(params.branch);
      if (!branch) {
        return Promise.reject(new Error(`Missing branch ${params.branch}`));
      }
      const current = branch.files.get(path);
      if (current === undefined) {
        return Promise.reject(new Error(`Missing ${path} on ${params.branch}`));
      }
      const expectedSha = blobSha(current);
      if (params.sha !== expectedSha) {
        return Promise.reject(
          new Error(
            `409 SHA mismatch for ${path} on ${params.branch}: got ${params.sha}, expected ${expectedSha}`,
          ),
        );
      }
      branch.files.set(path, params.content);
      state.commits.push({ branch: params.branch, message: params.message });
      return Promise.resolve();
    },
    getBranchSha(_owner, _repo, branch) {
      return Promise.resolve(state.branches.get(branch)?.sha);
    },
    createBranch(_owner, _repo, branch, sha) {
      const source = [...state.branches.values()].find((b) => b.sha === sha);
      state.branches.set(branch, {
        sha,
        files: new Map(source?.files ?? []),
      });
      return Promise.resolve();
    },
    deleteBranch(_owner, _repo, branch) {
      state.deletedBranches.push(branch);
      state.branches.delete(branch);
      return Promise.resolve();
    },
    isMergedInto(_owner, _repo, _base, head) {
      return Promise.resolve(state.branches.get(head)?.merged ?? false);
    },
    listOpenPullRequests(_owner, _repo, headBranch, baseBranch) {
      return Promise.resolve(
        state.pulls.filter(
          (pr) => pr.open && pr.head === headBranch && pr.base === baseBranch,
        ),
      );
    },
    createPullRequest(_owner, _repo, params) {
      const number = state.pulls.length + 1;
      const pr = {
        number,
        html_url: `https://github.com/Ibercivis/citscisort/pull/${number}`,
        head: params.head,
        base: params.base,
        title: params.title,
        body: params.body,
        open: true,
      };
      state.pulls.push(pr);
      return Promise.resolve(pr);
    },
    updatePullRequest(_owner, _repo, pullNumber, params) {
      const pr = state.pulls.find((p) => p.number === pullNumber);
      if (!pr) return Promise.reject(new Error(`Missing PR #${pullNumber}`));
      pr.title = params.title;
      pr.body = params.body;
      return Promise.resolve(pr);
    },
  };
}

describe("rolling bump pull request lifecycle", () => {
  const app = {
    owner: "Ibercivis",
    repo: "citscisort",
    branch: "federation",
    workflow: ".github/workflows/ibercivis-sign-in.yml",
  };

  function makeState(federationPin: string): FakeRepoState {
    return {
      branches: new Map([
        [
          "federation",
          {
            sha: "fed-sha-1",
            files: new Map([
              [
                app.workflow,
                `      - uses: Ibercivis/citsci-federation/conformance@${federationPin}\n`,
              ],
            ]),
          },
        ],
      ]),
      pulls: [],
      deletedBranches: [],
      commits: [],
    };
  }

  it("opens one pull request, updates it in place on the next release, and never downgrades", async () => {
    const state = makeState("conformance-v0.1.1");
    const client = createFakeClient(state);

    const first = await bumpApplication({
      app,
      newTag: "conformance-v0.1.2",
      client,
      getChanges: () => ["[#487] Release automatically on merge (#570)"],
    });
    expect(first.action).toBe("opened");
    expect(state.pulls).toHaveLength(1);
    expect(state.deletedBranches).toEqual([]);
    expect(state.commits).toEqual([
      {
        branch: BUMP_BRANCH,
        message: "Update Ibercivis sign-in checks to conformance-v0.1.2",
      },
    ]);

    // Next release arrives before the first bump PR is merged: updates PR #1
    // with a normal commit (no branch deletion / force-push) and lists all
    // changes since `federation`'s pinned release (v0.1.1).
    let requestedRange = "";
    const second = await bumpApplication({
      app,
      newTag: "conformance-v0.2.0",
      client,
      getChanges: (pinned, next) => {
        requestedRange = `${pinned}..${next}`;
        return [
          "[#530] Check the closed-switch state (#575)",
          "[#487] Release automatically on merge (#570)",
        ];
      },
    });
    expect(second.action).toBe("updated");
    expect(state.pulls).toHaveLength(1);
    expect(state.deletedBranches).toEqual([]);
    expect(state.commits).toHaveLength(2);
    expect(requestedRange).toBe("conformance-v0.1.1..conformance-v0.2.0");
    expect(state.pulls[0]?.title).toContain("conformance-v0.2.0");
    expect(state.pulls[0]?.body).toContain(
      "Changes since `conformance-v0.1.1`",
    );

    // An older release finishing late never downgrades the open bump PR.
    const late = await bumpApplication({
      app,
      newTag: "conformance-v0.1.3",
      client,
      getChanges: () => [],
    });
    expect(late.action).toBe("skipped");
    expect(state.commits).toHaveLength(2);
    expect(state.branches.get(BUMP_BRANCH)?.files.get(app.workflow)).toContain(
      "conformance-v0.2.0",
    );
  });

  it("recreates a leftover bump branch when it is already merged into federation", async () => {
    const state = makeState("conformance-v0.1.1");
    state.branches.set(BUMP_BRANCH, {
      sha: "old-merged-sha",
      files: new Map([[app.workflow, "old content"]]),
      merged: true,
    });
    const client = createFakeClient(state);

    const outcome = await bumpApplication({
      app,
      newTag: "conformance-v0.1.2",
      client,
      getChanges: () => [],
    });
    expect(outcome.action).toBe("opened");
    expect(state.deletedBranches).toEqual([BUMP_BRANCH]);
    expect(state.branches.get(BUMP_BRANCH)?.files.get(app.workflow)).toContain(
      "conformance-v0.1.2",
    );
  });

  it("refuses to delete a leftover bump branch that has unmerged commits", async () => {
    const state = makeState("conformance-v0.1.1");
    state.branches.set(BUMP_BRANCH, {
      sha: "maintainer-wip-sha",
      files: new Map([[app.workflow, "maintainer edits"]]),
      merged: false,
    });
    const client = createFakeClient(state);

    await expect(
      bumpApplication({
        app,
        newTag: "conformance-v0.1.2",
        client,
        getChanges: () => [],
      }),
    ).rejects.toThrow(/has commits that are not in federation/);
    expect(state.deletedBranches).toEqual([]);
    expect(state.branches.get(BUMP_BRANCH)?.sha).toBe("maintainer-wip-sha");
  });

  it("syncs stale PR title and body on re-run when the branch already pins newTag", async () => {
    const state = makeState("conformance-v0.1.1");
    const client = createFakeClient(state);

    // Simulate an open PR for v0.1.2 whose branch already received the v0.2.0
    // file update before `updatePullRequest` failed transiently.
    await bumpApplication({
      app,
      newTag: "conformance-v0.1.2",
      client,
      getChanges: () => ["[#487] Release automatically (#570)"],
    });
    state.branches
      .get(BUMP_BRANCH)
      ?.files.set(
        app.workflow,
        "      - uses: Ibercivis/citsci-federation/conformance@conformance-v0.2.0\n",
      );
    const commitsBefore = state.commits.length;

    const retry = await bumpApplication({
      app,
      newTag: "conformance-v0.2.0",
      client,
      getChanges: () => ["[#530] Check the closed-switch state (#575)"],
    });
    expect(retry.action).toBe("updated");
    expect(state.commits).toHaveLength(commitsBefore);
    expect(state.pulls[0]?.title).toContain("conformance-v0.2.0");
    expect(state.pulls[0]?.body).toContain("- Ibercivis/citsci-federation#575");

    // A second re-run once title and body match is a no-op.
    const cleanRerun = await bumpApplication({
      app,
      newTag: "conformance-v0.2.0",
      client,
      getChanges: () => ["[#530] Check the closed-switch state (#575)"],
    });
    expect(cleanRerun.action).toBe("skipped");
  });
});

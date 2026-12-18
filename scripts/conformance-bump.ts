/**
 * Opens or updates the single rolling bump pull request on one Brokered App
 * after a Conformance Suite release is published
 * (`docs/agents/brokered-app-integration.md`).
 *
 * Everything written into the external repository — branch name, commit
 * subject, pull request title and body — uses everyday words rather than this
 * repository's glossary terms (`docs/agents/external-repos.md`).
 */

import { execFileSync } from "node:child_process";
import type { ConformanceApp } from "./conformance-apps.ts";
import {
  CONFORMANCE_RELEASE_PATHS,
  compareSemver,
  parseConformanceTag,
  type Semver,
} from "./conformance-version.ts";

export const BUMP_BRANCH = "bump/ibercivis-sign-in-checks";

const SOURCE_REPO = "Ibercivis/citsci-federation";
const ACTION_PIN_PATTERN =
  /^([ \t]*(?:-\s+)?uses:\s*['"]?Ibercivis\/citsci-federation\/conformance@)(conformance-v\d+\.\d+\.\d+)(?=['"]?(?:\s|$|#))/gm;

export interface FileContent {
  readonly content: string;
  readonly sha: string;
}

export interface OpenPullRequest {
  readonly number: number;
  readonly html_url: string;
  readonly title: string;
  readonly body: string | null;
}

export interface GitHubBumpClient {
  getFile(
    owner: string,
    repo: string,
    path: string,
    ref: string,
  ): Promise<FileContent>;
  updateFile(
    owner: string,
    repo: string,
    path: string,
    params: {
      readonly message: string;
      readonly content: string;
      readonly sha: string;
      readonly branch: string;
    },
  ): Promise<void>;
  getBranchSha(
    owner: string,
    repo: string,
    branch: string,
  ): Promise<string | undefined>;
  createBranch(
    owner: string,
    repo: string,
    branch: string,
    sha: string,
  ): Promise<void>;
  deleteBranch(owner: string, repo: string, branch: string): Promise<void>;
  isMergedInto(
    owner: string,
    repo: string,
    base: string,
    head: string,
  ): Promise<boolean>;
  listOpenPullRequests(
    owner: string,
    repo: string,
    headBranch: string,
    baseBranch: string,
  ): Promise<readonly OpenPullRequest[]>;
  createPullRequest(
    owner: string,
    repo: string,
    params: {
      readonly title: string;
      readonly body: string;
      readonly head: string;
      readonly base: string;
    },
  ): Promise<OpenPullRequest>;
  updatePullRequest(
    owner: string,
    repo: string,
    pullNumber: number,
    params: { readonly title: string; readonly body: string },
  ): Promise<OpenPullRequest>;
}

export type BumpOutcome =
  | { readonly action: "skipped"; readonly reason: string }
  | {
      readonly action: "opened";
      readonly pullNumber: number;
      readonly url: string;
    }
  | {
      readonly action: "updated";
      readonly pullNumber: number;
      readonly url: string;
    };

function findPinnedVersions(workflowContent: string): string[] {
  const found: string[] = [];
  for (const match of workflowContent.matchAll(ACTION_PIN_PATTERN)) {
    const tag = match[2];
    if (tag) found.push(tag);
  }
  return found;
}

function oldestConformanceTag(tags: readonly string[]): string {
  let oldest: { tag: string; version: Semver } | undefined;
  for (const tag of tags) {
    const version = parseConformanceTag(tag);
    if (!version) {
      throw new Error(`Invalid release tag: ${tag}`);
    }
    if (!oldest || compareSemver(version, oldest.version) < 0) {
      oldest = { tag, version };
    }
  }
  if (!oldest) {
    throw new Error("Expected at least one release tag.");
  }
  return oldest.tag;
}

/**
 * Raises every action pin older than `newTag` to `newTag`. Never downgrades
 * a pin already at or above `newTag`.
 */
export function replacePinnedVersion(
  workflowContent: string,
  newTag: string,
): {
  readonly updated: string;
  readonly previousTags: readonly string[];
  readonly changed: boolean;
} {
  const targetVersion = parseConformanceTag(newTag);
  if (!targetVersion) {
    throw new Error(`New release tag is not conformance-vX.Y.Z: ${newTag}`);
  }
  const previousTags = findPinnedVersions(workflowContent);
  if (previousTags.length === 0) {
    throw new Error(
      `No ${SOURCE_REPO}/conformance@conformance-vX.Y.Z pin found in workflow.`,
    );
  }

  let changed = false;
  const updated = workflowContent.replace(
    ACTION_PIN_PATTERN,
    (fullMatch, prefix: string, currentTag: string) => {
      const currentVersion = parseConformanceTag(currentTag);
      if (
        !currentVersion ||
        compareSemver(currentVersion, targetVersion) >= 0
      ) {
        return fullMatch;
      }
      changed = true;
      return `${prefix}${newTag}`;
    },
  );

  return { updated, previousTags, changed };
}

export function buildBumpPullRequest(params: {
  readonly workflowPath: string;
  readonly pinnedTag: string;
  readonly newTag: string;
  readonly changeSubjects: readonly string[];
}): {
  readonly title: string;
  readonly body: string;
  readonly commitMessage: string;
} {
  const pinnedVersion = parseConformanceTag(params.pinnedTag);
  const newVersion = parseConformanceTag(params.newTag);
  if (!pinnedVersion || !newVersion) {
    throw new Error(
      `Both pinnedTag (${params.pinnedTag}) and newTag (${params.newTag}) must be conformance-vX.Y.Z.`,
    );
  }

  const raisesMinor =
    newVersion.major > pinnedVersion.major ||
    newVersion.minor > pinnedVersion.minor;
  const compatibilityNote = raisesMinor
    ? "This update raises the minor version, so this repository may need changes to pass the checks."
    : "This update raises only the patch version, so this repository should pass without changes.";

  const releaseUrl = `https://github.com/${SOURCE_REPO}/releases/tag/${params.newTag}`;
  const compareUrl = `https://github.com/${SOURCE_REPO}/compare/${params.pinnedTag}...${params.newTag}`;
  const title = `Update Ibercivis sign-in checks to ${params.newTag}`;

  const changeLines = params.changeSubjects
    .map((subject) => /\(#(\d+)\)$/.exec(subject.trim())?.[1])
    .filter((pr): pr is string => pr !== undefined)
    .map((pr) => `- ${SOURCE_REPO}#${pr}`);

  const changesSection =
    changeLines.length > 0
      ? [
          `## Changes since \`${params.pinnedTag}\``,
          "",
          ...changeLines,
          "",
          `Full diff: [${params.pinnedTag}...${params.newTag}](${compareUrl}).`,
        ]
      : [
          `## Changes since \`${params.pinnedTag}\``,
          "",
          `Full diff: [${params.pinnedTag}...${params.newTag}](${compareUrl}).`,
        ];

  const body = [
    `Updates the pinned Ibercivis sign-in checks release in \`${params.workflowPath}\` from \`${params.pinnedTag}\` to [\`${params.newTag}\`](${releaseUrl}).`,
    "",
    compatibilityNote,
    "",
    ...changesSection,
    "",
    "A person reviews and merges this pull request.",
  ].join("\n");

  return { title, body, commitMessage: title };
}

/**
 * Lists the merge-commit subjects on `main` between `pinnedTag` and `newTag`
 * that touched `broker/`, `conformance/` or `tests/`.
 */
function listChangesSinceTag(pinnedTag: string, newTag: string): string[] {
  try {
    execFileSync(
      "git",
      ["rev-parse", "--verify", "--quiet", `${pinnedTag}^{commit}`],
      {
        stdio: "ignore",
      },
    );
  } catch {
    return [];
  }
  const stdout = execFileSync(
    "git",
    [
      "log",
      "--first-parent",
      "--format=%s",
      `${pinnedTag}..${newTag}`,
      "--",
      ...CONFORMANCE_RELEASE_PATHS,
    ],
    { encoding: "utf8" },
  );
  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/**
 * Opens or updates the single rolling bump pull request for `app` to `newTag`.
 * Never force-pushes an existing bump branch and never downgrades a newer pin.
 */
export async function bumpApplication(params: {
  readonly app: ConformanceApp;
  readonly newTag: string;
  readonly client: GitHubBumpClient;
  readonly getChanges: (pinnedTag: string, newTag: string) => readonly string[];
}): Promise<BumpOutcome> {
  const { app, newTag, client, getChanges } = params;

  const baseFile = await client.getFile(
    app.owner,
    app.repo,
    app.workflow,
    app.branch,
  );
  const baseReplacement = replacePinnedVersion(baseFile.content, newTag);
  if (!baseReplacement.changed) {
    return {
      action: "skipped",
      reason: `${app.owner}/${app.repo} (${app.branch}) already pins ${baseReplacement.previousTags.join(", ")}, at or above ${newTag}.`,
    };
  }

  const basePinnedTag = oldestConformanceTag(baseReplacement.previousTags);
  const changeSubjects = getChanges(basePinnedTag, newTag);
  const prContent = buildBumpPullRequest({
    workflowPath: app.workflow,
    pinnedTag: basePinnedTag,
    newTag,
    changeSubjects,
  });

  const openPulls = await client.listOpenPullRequests(
    app.owner,
    app.repo,
    BUMP_BRANCH,
    app.branch,
  );
  const existingPr = openPulls[0];

  if (existingPr) {
    const branchFile = await client.getFile(
      app.owner,
      app.repo,
      app.workflow,
      BUMP_BRANCH,
    );
    const branchReplacement = replacePinnedVersion(branchFile.content, newTag);
    const targetVersion = parseConformanceTag(newTag);
    const hasNewerPin =
      targetVersion !== undefined &&
      branchReplacement.previousTags.some((tag) => {
        const version = parseConformanceTag(tag);
        return (
          version !== undefined && compareSemver(version, targetVersion) > 0
        );
      });
    if (!branchReplacement.changed) {
      if (hasNewerPin) {
        return {
          action: "skipped",
          reason: `Open PR #${existingPr.number} on ${app.owner}/${app.repo} already pins ${branchReplacement.previousTags.join(", ")}, newer than ${newTag}.`,
        };
      }
      if (
        existingPr.title === prContent.title &&
        existingPr.body === prContent.body
      ) {
        return {
          action: "skipped",
          reason: `Open PR #${existingPr.number} on ${app.owner}/${app.repo} is already up to date at ${newTag}.`,
        };
      }
    } else {
      await client.updateFile(app.owner, app.repo, app.workflow, {
        message: prContent.commitMessage,
        content: branchReplacement.updated,
        sha: branchFile.sha,
        branch: BUMP_BRANCH,
      });
    }

    const updatedPr = await client.updatePullRequest(
      app.owner,
      app.repo,
      existingPr.number,
      { title: prContent.title, body: prContent.body },
    );
    return {
      action: "updated",
      pullNumber: updatedPr.number,
      url: updatedPr.html_url,
    };
  }

  const baseSha = await client.getBranchSha(app.owner, app.repo, app.branch);
  if (!baseSha) {
    throw new Error(
      `Base branch ${app.branch} does not exist in ${app.owner}/${app.repo}.`,
    );
  }
  const staleBumpSha = await client.getBranchSha(
    app.owner,
    app.repo,
    BUMP_BRANCH,
  );
  if (staleBumpSha) {
    if (
      !(await client.isMergedInto(app.owner, app.repo, app.branch, BUMP_BRANCH))
    ) {
      throw new Error(
        `${BUMP_BRANCH} on ${app.owner}/${app.repo} has commits that are not in ${app.branch}. A person decides what happens to them.`,
      );
    }
    await client.deleteBranch(app.owner, app.repo, BUMP_BRANCH);
  }
  await client.createBranch(app.owner, app.repo, BUMP_BRANCH, baseSha);
  await client.updateFile(app.owner, app.repo, app.workflow, {
    message: prContent.commitMessage,
    content: baseReplacement.updated,
    sha: baseFile.sha,
    branch: BUMP_BRANCH,
  });
  const openedPr = await client.createPullRequest(app.owner, app.repo, {
    title: prContent.title,
    body: prContent.body,
    head: BUMP_BRANCH,
    base: app.branch,
  });
  return {
    action: "opened",
    pullNumber: openedPr.number,
    url: openedPr.html_url,
  };
}

function encodeRef(ref: string): string {
  return ref.split("/").map(encodeURIComponent).join("/");
}

function createGitHubBumpClient(token: string): GitHubBumpClient {
  const apiBase = "https://api.github.com";
  const defaultHeaders = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "User-Agent": "ibercivis-sign-in-checks",
    "X-GitHub-Api-Version": "2022-11-28",
  } as const;

  async function request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const response = await fetch(`${apiBase}${path}`, {
      method,
      headers: {
        ...defaultHeaders,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(
        `GitHub API ${method} ${path} failed (${response.status}): ${detail}`,
      );
    }
    if (response.status === 204) {
      return undefined as T;
    }
    return (await response.json()) as T;
  }

  return {
    async getFile(owner, repo, path, ref) {
      const encodedPath = encodeRef(path);
      const data = await request<{ content: string; sha: string }>(
        "GET",
        `/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
      );
      return {
        content: Buffer.from(data.content, "base64").toString("utf8"),
        sha: data.sha,
      };
    },

    async updateFile(owner, repo, path, params) {
      const encodedPath = encodeRef(path);
      await request("PUT", `/repos/${owner}/${repo}/contents/${encodedPath}`, {
        message: params.message,
        content: Buffer.from(params.content, "utf8").toString("base64"),
        sha: params.sha,
        branch: params.branch,
      });
    },

    async getBranchSha(owner, repo, branch) {
      // `/branches/{branch}` returns 404 unless the exact branch exists;
      // `/git/ref/heads/{branch}` would return a 200 array on prefix matches.
      const response = await fetch(
        `${apiBase}/repos/${owner}/${repo}/branches/${encodeRef(branch)}`,
        { headers: defaultHeaders },
      );
      if (response.status === 404) return undefined;
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(
          `GitHub API GET branch ${branch} failed (${response.status}): ${detail}`,
        );
      }
      const data = (await response.json()) as { commit: { sha: string } };
      return data.commit.sha;
    },

    async createBranch(owner, repo, branch, sha) {
      await request("POST", `/repos/${owner}/${repo}/git/refs`, {
        ref: `refs/heads/${branch}`,
        sha,
      });
    },

    async deleteBranch(owner, repo, branch) {
      await request(
        "DELETE",
        `/repos/${owner}/${repo}/git/refs/heads/${encodeRef(branch)}`,
      );
    },

    async isMergedInto(owner, repo, base, head) {
      const data = await request<{ status: string }>(
        "GET",
        `/repos/${owner}/${repo}/compare/${encodeRef(base)}...${encodeRef(head)}`,
      );
      return data.status === "behind" || data.status === "identical";
    },

    async listOpenPullRequests(owner, repo, headBranch, baseBranch) {
      const query = new URLSearchParams({
        state: "open",
        head: `${owner}:${headBranch}`,
        base: baseBranch,
      });
      return await request<OpenPullRequest[]>(
        "GET",
        `/repos/${owner}/${repo}/pulls?${query.toString()}`,
      );
    },

    async createPullRequest(owner, repo, params) {
      return await request<OpenPullRequest>(
        "POST",
        `/repos/${owner}/${repo}/pulls`,
        params,
      );
    },

    async updatePullRequest(owner, repo, pullNumber, params) {
      return await request<OpenPullRequest>(
        "PATCH",
        `/repos/${owner}/${repo}/pulls/${pullNumber}`,
        params,
      );
    },
  };
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required.`);
  }
  return value;
}

if (import.meta.main) {
  const app: ConformanceApp = {
    owner: requiredEnv("APP_OWNER"),
    repo: requiredEnv("APP_REPO"),
    branch: requiredEnv("APP_BRANCH"),
    workflow: requiredEnv("APP_WORKFLOW"),
  };
  const newTag = requiredEnv("RELEASE_TAG");
  const token = requiredEnv("GITHUB_APP_TOKEN");

  const outcome = await bumpApplication({
    app,
    newTag,
    client: createGitHubBumpClient(token),
    getChanges: listChangesSinceTag,
  });

  if (outcome.action === "skipped") {
    process.stdout.write(`Skipped: ${outcome.reason}\n`);
  } else {
    process.stdout.write(
      `${outcome.action === "opened" ? "Opened" : "Updated"} PR #${outcome.pullNumber}: ${outcome.url}\n`,
    );
  }
}

// The rules of a release: `docs/agents/brokered-app-integration.md`.

export const CONFORMANCE_RELEASE_PATHS = [
  "broker/",
  "conformance/",
  "tests/",
] as const;

export const MINOR_LABEL = "conformance:minor";
export const PATCH_LABEL = "conformance:patch";
const LABEL_PREFIX = "conformance:";
const TAG_PREFIX = "conformance-v";
const TAG_PATTERN = /^conformance-v(\d+)\.(\d+)\.(\d+)$/;

export type BumpKind = "minor" | "patch";

export interface Semver {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

export interface PullRequestSummary {
  readonly number: number;
  readonly merge_commit_sha: string | null;
  readonly merged_at: string | null;
  readonly labels: readonly string[];
}

export interface CommitPullRequests {
  readonly commitSha: string;
  readonly pulls: readonly PullRequestSummary[];
}

export type LabelCheckResult =
  | { readonly ok: true; readonly bump: BumpKind | null }
  | { readonly ok: false; readonly message: string };

export function touchesReleasePaths(files: readonly string[]): boolean {
  return files.some((file) =>
    CONFORMANCE_RELEASE_PATHS.some((prefix) => file.startsWith(prefix)),
  );
}

export function parseConformanceTag(tag: string): Semver | undefined {
  const match = TAG_PATTERN.exec(tag.trim());
  if (!match) return undefined;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function compareSemver(a: Semver, b: Semver): number {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
}

function formatConformanceTag(version: Semver): string {
  return `${TAG_PREFIX}${version.major}.${version.minor}.${version.patch}`;
}

export function latestConformanceTag(
  tags: readonly string[],
): { readonly tag: string; readonly version: Semver } | undefined {
  let best: { tag: string; version: Semver } | undefined;
  for (const raw of tags) {
    const tag = raw.trim();
    const version = parseConformanceTag(tag);
    if (!version) continue;
    if (!best || compareSemver(version, best.version) > 0) {
      best = { tag, version };
    }
  }
  return best;
}

export function nextConformanceTag(
  tags: readonly string[],
  bump: BumpKind,
): string {
  const latest = latestConformanceTag(tags);
  if (!latest) {
    return bump === "minor" ? `${TAG_PREFIX}0.1.0` : `${TAG_PREFIX}0.0.1`;
  }
  const { major, minor, patch } = latest.version;
  return bump === "minor"
    ? formatConformanceTag({ major, minor: minor + 1, patch: 0 })
    : formatConformanceTag({ major, minor, patch: patch + 1 });
}

type RequiredBumpResult =
  | { readonly ok: true; readonly bump: BumpKind }
  | { readonly ok: false; readonly message: string };

function findUnknownConformanceLabels(
  conformanceLabels: readonly string[],
): string[] {
  return conformanceLabels.filter(
    (label) => label !== MINOR_LABEL && label !== PATCH_LABEL,
  );
}

function resolveRequiredBump(labels: readonly string[]): RequiredBumpResult {
  const conformanceLabels = labels.filter((label) =>
    label.startsWith(LABEL_PREFIX),
  );
  const unknownLabels = findUnknownConformanceLabels(conformanceLabels);
  if (unknownLabels.length > 0) {
    return {
      ok: false,
      message:
        `Unsupported release label(s): ${unknownLabels.join(", ")}. ` +
        `Declare ${MINOR_LABEL} or ${PATCH_LABEL}, never a version number.`,
    };
  }

  const hasMinor = conformanceLabels.includes(MINOR_LABEL);
  const hasPatch = conformanceLabels.includes(PATCH_LABEL);
  if (hasMinor && hasPatch) {
    return {
      ok: false,
      message:
        `This pull request has both ${MINOR_LABEL} and ${PATCH_LABEL}. ` +
        "Keep only one.",
    };
  }
  if (!hasMinor && !hasPatch) {
    return {
      ok: false,
      message:
        "This pull request changes broker/, conformance/ or tests/, so " +
        "merging it releases the Conformance Suite. Add the " +
        `${MINOR_LABEL} (an application may have to change) or ` +
        `${PATCH_LABEL} (an application should not have to change) label.`,
    };
  }
  return { ok: true, bump: hasMinor ? "minor" : "patch" };
}

export function checkReleaseLabels(
  files: readonly string[],
  labels: readonly string[],
): LabelCheckResult {
  if (touchesReleasePaths(files)) {
    return resolveRequiredBump(labels);
  }

  const conformanceLabels = labels.filter((label) =>
    label.startsWith(LABEL_PREFIX),
  );
  const unknownLabels = findUnknownConformanceLabels(conformanceLabels);
  if (unknownLabels.length > 0) {
    return {
      ok: false,
      message:
        `Unsupported release label(s): ${unknownLabels.join(", ")}. ` +
        `Declare ${MINOR_LABEL} or ${PATCH_LABEL}, never a version number.`,
    };
  }
  if (conformanceLabels.length > 0) {
    return {
      ok: false,
      message:
        "This pull request does not touch broker/, conformance/ or tests/, " +
        "so merging it does not release the Conformance Suite. Remove " +
        `${conformanceLabels.join(", ")}.`,
    };
  }
  return { ok: true, bump: null };
}

export function bumpKindFromPullRequests(
  pulls: readonly PullRequestSummary[],
  commitSha: string,
): BumpKind {
  const merged = pulls.find(
    (pr) => pr.merge_commit_sha === commitSha && pr.merged_at !== null,
  );
  if (!merged) {
    throw new Error(
      `No merged pull request found for commit ${commitSha}. ` +
        "Cannot determine whether this release is minor or patch.",
    );
  }
  const resolved = resolveRequiredBump(merged.labels);
  if (!resolved.ok) {
    throw new Error(
      `PR #${merged.number} (${commitSha}) has no valid release label: ` +
        `${resolved.message} Fix the label on PR #${merged.number} and re-run this workflow.`,
    );
  }
  return resolved.bump;
}

/**
 * GitHub can cancel a pending tag job when another merge arrives, so an earlier
 * commit without a tag can still make this release `minor`.
 */
export function bumpKindFromCommitRange(
  headCommitSha: string,
  commits: readonly CommitPullRequests[],
): BumpKind {
  const head = commits.find((entry) => entry.commitSha === headCommitSha);
  if (!head) {
    throw new Error(
      `Head commit ${headCommitSha} is missing from the untagged commit list.`,
    );
  }
  const headBump = bumpKindFromPullRequests(head.pulls, head.commitSha);
  if (headBump === "minor") return "minor";

  for (const entry of commits) {
    if (entry.commitSha === headCommitSha) continue;
    const merged = entry.pulls.find(
      (pr) => pr.merge_commit_sha === entry.commitSha && pr.merged_at !== null,
    );
    if (merged?.labels.includes(MINOR_LABEL)) {
      return "minor";
    }
  }
  return headBump;
}

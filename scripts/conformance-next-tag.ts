/**
 * Prints the next `conformance-vX.Y.Z` tag, or the highest one with `--latest`.
 * Reads the existing tags from stdin. `conformance-auto-release.yaml` sets
 * `COMMITS_JSON` and `COMMIT_SHA`.
 */

import { readFileSync } from "node:fs";
import {
  bumpKindFromCommitRange,
  latestConformanceTag,
  nextConformanceTag,
  type CommitPullRequests,
  type PullRequestSummary,
} from "./conformance-version.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPullRequestSummary(value: unknown): value is PullRequestSummary {
  if (!isRecord(value)) return false;
  return (
    typeof value.number === "number" &&
    (typeof value.merge_commit_sha === "string" ||
      value.merge_commit_sha === null) &&
    (typeof value.merged_at === "string" || value.merged_at === null) &&
    Array.isArray(value.labels) &&
    value.labels.every((label) => typeof label === "string")
  );
}

function isCommitPullRequests(value: unknown): value is CommitPullRequests {
  if (!isRecord(value)) return false;
  return (
    typeof value.commitSha === "string" &&
    Array.isArray(value.pulls) &&
    value.pulls.every(isPullRequestSummary)
  );
}

function parseCommitsJson(raw: string): CommitPullRequests[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every(isCommitPullRequests)) {
    throw new Error(
      "COMMITS_JSON must be a JSON array of { commitSha, pulls } entries with PullRequestSummary objects.",
    );
  }
  return parsed;
}

const existingTags = readFileSync(0, "utf8")
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line.length > 0);

if (process.argv.includes("--latest")) {
  const latest = latestConformanceTag(existingTags);
  if (latest) {
    process.stdout.write(`${latest.tag}\n`);
  }
  process.exit(0);
}

const commitSha = process.env.COMMIT_SHA?.trim();
if (!commitSha) {
  throw new Error("COMMIT_SHA is required.");
}

const rawCommits = process.env.COMMITS_JSON;
if (!rawCommits) {
  throw new Error("COMMITS_JSON is required.");
}

const commits = parseCommitsJson(rawCommits);
const bump = bumpKindFromCommitRange(commitSha, commits);
const nextTag = nextConformanceTag(existingTags, bump);
process.stdout.write(`${nextTag}\n`);

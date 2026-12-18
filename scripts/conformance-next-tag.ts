/**
 * Computes `conformance-vX.Y.Z` tag information for `conformance-auto-release.yaml`.
 *
 * Modes:
 *   --latest  Reads `conformance-v*` tags (one per line) from stdin and prints
 *             the numerically highest tag, or nothing if none exist.
 *   default   Reads existing `conformance-v*` tags (one per line) from stdin,
 *             the untagged merge commits JSON array (`CommitPullRequests[]`)
 *             from `COMMITS_JSON`, and the head merge commit SHA from
 *             `COMMIT_SHA`, then prints the next `conformance-vX.Y.Z` tag.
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

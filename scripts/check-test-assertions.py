#!/usr/bin/env python3
"""Print every Python test this branch wrote or changed that asserts more than five times.

See docs/agents/external-repos.md, "One behaviour per test".

Run it from inside the clone, like the other external-repository checks:

  .../citsci-federation/scripts/check-test-assertions.py            # the branch's diff
  .../check-test-assertions.py --base origin/main                   # against another base
  .../check-test-assertions.py path/to/test_x.py                    # tests the diff touches there
  .../check-test-assertions.py --all path/to/test_x.py              # every test in it

The base is the one the pull request will use: `origin/federation` where it
exists, `origin/main` or `origin/master` otherwise. Only tests whose lines the
diff touches count, so the application's own tests are never ours to answer for.

What counts as one assertion: an `assert` statement, and a call to any method
or function whose name starts with `assert`. A helper such as
`self.assert_refused()` counts once.

Exit 0 when nothing is over the limit, 1 when something is.
"""
import argparse
import ast
import os
import re
import subprocess
import sys

LIMIT = 5
TEST_FILE = re.compile(r'(^|/)(test_[^/]*|[^/]*_test|tests)\.py$|(^|/)tests/[^/]*\.py$')
HUNK = re.compile(r'^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@')


def git(cwd, *args):
    result = subprocess.run(['git', '-C', cwd, *args], capture_output=True, text=True)
    return result.stdout if result.returncode == 0 else None


def default_base(cwd):
    for ref in ('origin/federation', 'origin/main', 'origin/master'):
        if git(cwd, 'rev-parse', '--verify', '--quiet', ref) is not None:
            merge_base = git(cwd, 'merge-base', 'HEAD', ref)
            if merge_base:
                return merge_base.strip()
    return None


def touched_lines(path, base):
    """Lines of `path` the diff against `base` adds or changes; None means all of them."""
    cwd = os.path.dirname(os.path.abspath(path))
    if base is None or git(cwd, 'ls-files', '--error-unmatch', os.path.abspath(path)) is None:
        return None
    diff = git(cwd, 'diff', '-U0', base, '--', os.path.abspath(path))
    if diff is None:
        return None
    lines = set()
    for line in diff.splitlines():
        match = HUNK.match(line)
        if match:
            start, count = int(match.group(1)), int(match.group(2) or 1)
            # A pure deletion still touches the test it was taken out of.
            lines.update(range(start, start + count) if count else (start, start + 1))
    return lines


def assertions(function):
    count = 0
    for node in ast.walk(function):
        if isinstance(node, ast.Assert):
            count += 1
        elif isinstance(node, ast.Call):
            name = getattr(node.func, 'attr', None) or getattr(node.func, 'id', '')
            count += name.startswith('assert')
    return count


def walls(path, touched, limit):
    with open(path, encoding='utf-8') as source:
        tree = ast.parse(source.read(), filename=path)
    for node in ast.walk(tree):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        if not node.name.startswith('test'):
            continue
        first = min([node.lineno] + [d.lineno for d in node.decorator_list])
        if touched is not None and not touched.intersection(range(first, (node.end_lineno or node.lineno) + 1)):
            continue
        count = assertions(node)
        if count > limit:
            yield node.lineno, node.name, count


def branch_files(base):
    names = set((git('.', 'diff', '--name-only', base) or '').split()) if base else set()
    names |= set((git('.', 'ls-files', '--others', '--exclude-standard') or '').split())
    root = (git('.', 'rev-parse', '--show-toplevel') or '.').strip()
    return sorted(os.path.join(root, n) for n in names if TEST_FILE.search(n))


def main():
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument('-h', '--help', action='store_true')
    parser.add_argument('--base')
    parser.add_argument('--all', action='store_true')
    parser.add_argument('--limit', type=int, default=LIMIT)
    parser.add_argument('files', nargs='*')
    args = parser.parse_args()
    if args.help:
        print((__doc__ or '').strip())
        return 0

    found = False
    if args.files:
        files = [f for f in args.files if TEST_FILE.search(f)]
    else:
        files = branch_files(args.base or default_base('.'))
    for path in files:
        if not os.path.isfile(path):
            continue
        cwd = os.path.dirname(os.path.abspath(path))
        base = None if args.all else (args.base or default_base(cwd))
        touched = None if args.all else touched_lines(path, base)
        try:
            for line, name, count in walls(path, touched, args.limit):
                print(f'{path}:{line}: {name} asserts {count} times (limit {args.limit})')
                found = True
        except SyntaxError as error:
            print(f'{path}: not parsed: {error}', file=sys.stderr)
    return 1 if found else 0


if __name__ == '__main__':
    sys.exit(main())

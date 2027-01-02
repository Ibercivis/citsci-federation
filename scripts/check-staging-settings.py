#!/usr/bin/env python3
"""Load each deploy/settings/staging_*.py over insecure settings, and check what Django would get.

An application's own settings are a stand-in, because CI has no checkout of them.
"""
import os
import sys
from importlib import import_module
from importlib.machinery import ModuleSpec
from pathlib import Path

SETTINGS = Path(__file__).parent.parent / 'deploy' / 'settings'
EXPECTED = {
    'SECURE_PROXY_SSL_HEADER': ('HTTP_X_FORWARDED_PROTO', 'https'),
    'SESSION_COOKIE_SECURE': True,
    'CSRF_COOKIE_SECURE': True,
}


class InsecureStandIn:
    """Answers the import of any module that Python does not find."""

    def find_spec(self, name, path=None, target=None):
        return ModuleSpec(name, self, is_package=True)

    def create_module(self, spec):
        return None

    def exec_module(self, module):
        address = 'https://app.example.org'
        vars(module).update(
            dict.fromkeys(EXPECTED, False),
            BASE_URL=address, FRONTEND_URL=address, HOST=address, REST_FRAMEWORK={},
        )


sys.dont_write_bytecode = True
sys.path.insert(0, str(SETTINGS))
sys.meta_path.append(InsecureStandIn())
os.environ.setdefault('SECRET_KEY', 'stand-in')

modules = sorted(path.stem for path in SETTINGS.glob('staging_*.py'))
problems = [] if modules else [f'{SETTINGS} has no staging_*.py']
for module in modules:
    loaded = vars(import_module(module))
    problems += [
        f'{module} gives Django {name} = {loaded.get(name)!r}, not {value!r}: import behind_https after the application\'s settings'
        for name, value in EXPECTED.items()
        if loaded.get(name) != value
    ]

for problem in problems:
    print(f'check-staging-settings: {problem}', file=sys.stderr)
sys.exit(1 if problems else 0)

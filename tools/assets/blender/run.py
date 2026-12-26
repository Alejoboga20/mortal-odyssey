"""Entry point for every Blender job. Started by ../src/blender.ts, never by hand:

    blender --background ... --python run.py -- '<job as JSON>'

A job either succeeds or raises, which makes Blender exit with an error code.
"""

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy  # noqa: E402

from pipeline import jobs  # noqa: E402

SUPPORTED_VERSION = (4, 5)

if bpy.app.version[:2] != SUPPORTED_VERSION:
    expected = ".".join(map(str, SUPPORTED_VERSION))
    raise RuntimeError(f"Blender {expected} LTS is required, this is {bpy.app.version_string}")

job = json.loads(sys.argv[sys.argv.index("--") + 1])
jobs.JOBS[job["command"]](job)

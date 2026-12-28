"""What ../src can ask for. Every job writes its result to job["report"] as JSON."""

import importlib
import json
import platform
import re
from pathlib import Path

import bpy

from . import export, preview, scene


def _report(job, result):
    Path(job["report"]).write_text(json.dumps(result), encoding="utf-8")


def _write_glb(job):
    export.check_conventions()
    source = export.statistics()
    export.export_glb(job["glb"])
    _report(job, {"blenderVersion": bpy.app.version_string, "source": source})


def generate(job):
    """Run a generator of this repository and write its .blend and GLB."""
    if not re.fullmatch(r"[a-z0-9_]+(/[a-z0-9_]+)*", job["generator"]):
        raise ValueError(f'Invalid generator "{job["generator"]}"')
    scene.reset()
    module = importlib.import_module("generators." + job["generator"].replace("/", "."))
    module.build(**job.get("parameters", {}))
    export.save_blend(job["blend"])
    _write_glb(job)


def export_blend(job):
    """Export a .blend that was made by hand, without changing it."""
    bpy.ops.wm.open_mainfile(filepath=job["blend"], load_ui=False, use_scripts=False)
    _write_glb(job)


def render_preview(job):
    preview.render(job)
    _report(job, {"views": list(job["views"])})


def render_icon(job):
    preview.render_icon(job)
    _report(job, {"icon": job["icon"]})


def doctor(job):
    """Prove that geometry can be created and exported, and describe the renderer."""
    from . import meshes

    scene.reset()
    scene.add("doctor", meshes.box("doctor", (1, 1, 1)))
    export.export_glb(job["glb"])
    cycles = bpy.context.preferences.addons["cycles"].preferences
    cycles.refresh_devices()
    _report(
        job,
        {
            "blenderVersion": bpy.app.version_string,
            "pythonVersion": platform.python_version(),
            "renderDevices": [f"{device.name} ({device.type})" for device in cycles.devices],
        },
    )


JOBS = {
    "generate": generate,
    "export": export_blend,
    "preview": render_preview,
    "icon": render_icon,
    "doctor": doctor,
}

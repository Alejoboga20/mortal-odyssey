"""Studio renders of exported GLB files, on the CPU: previews for reviews, and inventory icons.

One studio for every asset, so that pictures can be compared. It is not the game's lighting:
see docs/art-direction/ART_FOUNDATION.md."""

import math

import bpy
from mathutils import Matrix, Vector

from . import scene

FIELD_OF_VIEW = math.radians(30)

# From the model towards the camera, in Blender's axes. The front of an asset faces -Y.
VIEWS = {
    "perspective": Vector((0.75, -1.2, 0.6)),
    "front": Vector((0, -1, 0)),
    "side": Vector((1, 0, 0)),
    "rear": Vector((0, 1, 0)),
    # As from the board camera, 45 degrees above the horizon.
    "gameplay": Vector((0.35, -0.94, 1)),
}
# The only orthographic view.
ORTHOGRAPHIC = {"gameplay"}
ICON_MARGIN, PREVIEW_MARGIN = 0.07, 0.09


def _aim(obj, direction):
    """Point an object's -Z, where cameras and lights look, against the direction."""
    obj.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()


def _link(name, data):
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _light(centre, radius):
    """Warm key from the front right, soft fill, cool rim. Metal reflects the bright cards."""
    world = bpy.data.worlds.new("studio")
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    # Brighter above than below, so that metal shows its form even without the cards.
    coordinates = nodes.new("ShaderNodeTexCoord")
    separate = nodes.new("ShaderNodeSeparateXYZ")
    ramp = nodes.new("ShaderNodeValToRGB")
    spread = nodes.new("ShaderNodeMapRange")
    spread.inputs["From Min"].default_value = -1
    ramp.color_ramp.elements[0].color = (0.16, 0.13, 0.11, 1)
    ramp.color_ramp.elements[1].color = (0.75, 0.8, 0.88, 1)
    links.new(coordinates.outputs["Generated"], separate.inputs[0])
    links.new(separate.outputs["Z"], spread.inputs["Value"])
    links.new(spread.outputs["Result"], ramp.inputs[0])
    links.new(ramp.outputs[0], nodes["Background"].inputs["Color"])
    nodes["Background"].inputs["Strength"].default_value = 0.85
    # The camera itself sees one color, close to that of the floor far away: no horizon.
    seen = nodes.new("ShaderNodeBackground")
    seen.inputs["Color"].default_value = (0.076, 0.075, 0.073, 1)
    path, mix = nodes.new("ShaderNodeLightPath"), nodes.new("ShaderNodeMixShader")
    links.new(path.outputs["Is Camera Ray"], mix.inputs[0])
    links.new(nodes["Background"].outputs[0], mix.inputs[1])
    links.new(seen.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], nodes["World Output"].inputs["Surface"])
    bpy.context.scene.world = world

    for name, direction, size, power, color in (
        ("key", (0.9, -0.9, 1.3), 1.6, 72, (1, 0.94, 0.85)),
        ("fill", (-1.4, -0.9, 0.5), 2.4, 20, (0.88, 0.93, 1)),
        ("rim", (-0.5, 1.3, 1.1), 1.6, 56, (0.95, 0.96, 1)),
    ):
        lamp = bpy.data.lights.new(name, "AREA")
        lamp.size = size * radius
        lamp.energy = power * radius * radius
        lamp.color = color
        card = _link(name, lamp)
        towards = Vector(direction).normalized()
        card.location = centre + towards * radius * 3.2
        _aim(card, towards)


def _backdrop(low, radius):
    """A matt floor that takes the contact shadow and fades into the background."""
    mesh = bpy.data.meshes.new("backdrop")
    reach = radius * 60
    corners = [(-reach, -reach, 0), (reach, -reach, 0), (reach, reach, 0), (-reach, reach, 0)]
    mesh.from_pydata(corners, [], [(0, 1, 2, 3)])
    surface = bpy.data.materials.new("backdrop")
    surface.use_nodes = True
    shader = surface.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (0.24, 0.225, 0.205, 1)
    shader.inputs["Roughness"].default_value = 1
    shader.inputs["Specular IOR Level"].default_value = 0
    mesh.materials.append(surface)
    _link("backdrop", mesh).location.z = low.z - radius * 0.002


def _configure(resolution, samples, transparent):
    settings = bpy.context.scene
    settings.render.engine = "CYCLES"
    settings.cycles.device = "CPU"
    settings.cycles.samples = samples
    settings.cycles.seed = 0
    settings.cycles.use_denoising = True
    settings.render.resolution_x = resolution
    settings.render.resolution_y = resolution
    settings.render.resolution_percentage = 100
    settings.render.film_transparent = transparent
    settings.render.image_settings.file_format = "PNG"
    settings.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    settings.render.image_settings.compression = 100
    # No tone curve: base colors stay close to their swatches.
    settings.view_settings.view_transform = "Standard"
    # No date, host name or file path inside the images.
    for name in dir(settings.render):
        if name.startswith("use_stamp"):
            setattr(settings.render, name, False)


def _attach(equipment):
    """Imports items and hangs them on sockets, without any correction: that is the contract."""
    for item in equipment:
        socket = bpy.data.objects[item["socket"]]
        known = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=item["glb"])
        for obj in set(bpy.data.objects) - known:
            if obj.parent is None:
                obj.parent = socket
                obj.matrix_parent_inverse = Matrix.Identity(4)


def _pose(clip, seconds):
    """Shows a moment of a clip instead of the rest pose."""
    settings = bpy.context.scene
    action = bpy.data.actions[clip]
    for obj in list(bpy.data.objects):
        if obj.type != "ARMATURE":
            continue
        data = obj.animation_data or obj.animation_data_create()
        for track in list(data.nla_tracks):
            data.nla_tracks.remove(track)
        data.action = action
        if data.action_suitable_slots:
            data.action_slot = data.action_suitable_slots[0]
    settings.frame_set(round(seconds * settings.render.fps))


def _load(job):
    scene.reset()
    bpy.ops.import_scene.gltf(filepath=job["glb"])
    _attach(job.get("equipment", []))
    if job.get("clip"):
        _pose(job["clip"], job.get("seconds", 0))
    # The importer adds a shape to display bones with. It is not part of the model.
    armatures = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
    shapes = {bone.custom_shape for obj in armatures for bone in obj.pose.bones}
    return [obj for obj in bpy.context.scene.objects if obj.type == "MESH" and obj not in shapes]


def _points(objects):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    return [
        evaluated.matrix_world @ vertex.co
        for evaluated in (obj.evaluated_get(depsgraph) for obj in objects)
        for vertex in evaluated.data.vertices
    ]


def _frame(camera_object, facing, points, margin):
    """Puts the camera where the points fill the picture but for a margin on each side."""
    camera = camera_object.data
    seen = [facing.transposed() @ point for point in points]
    share = 1 - 2 * margin
    middle = Vector(((max(p[axis] for p in seen) + min(p[axis] for p in seen)) / 2 for axis in range(3)))
    if camera.type == "ORTHO":
        size = max(2 * max(abs(p[axis] - middle[axis]) for p in seen) for axis in (0, 1))
        camera.ortho_scale = size / share
        away = 4 * max((p - middle).length for p in seen)
    else:
        tangent = math.tan(camera.angle / 2) * share
        away = max(abs(p[axis] - middle[axis]) / tangent + p.z - middle.z for p in seen for axis in (0, 1))
    camera.clip_start, camera.clip_end = away / 100, away * 100
    place = Matrix.Translation(facing @ (middle + Vector((0, 0, away))))
    camera_object.matrix_world = place @ facing.to_4x4()


def _camera():
    camera = bpy.data.cameras.new("studio-camera")
    camera.angle = FIELD_OF_VIEW
    bpy.context.scene.camera = _link("studio-camera", camera)
    return bpy.context.scene.camera


def _studio(job, transparent):
    objects = _load(job)
    low, high = scene.bounds(objects)
    radius = max((high - low).length / 2, 1e-4)
    _light((low + high) / 2, radius)
    if not transparent:
        _backdrop(low, radius)
    _configure(job["resolution"], job["samples"], transparent)
    return _points(objects)


def render(job):
    """job["views"] maps the name of a view to the file to write."""
    points = _studio(job, False)
    camera = _camera()
    for view, path in job["views"].items():
        camera.data.type = "ORTHO" if view in ORTHOGRAPHIC else "PERSP"
        _frame(camera, VIEWS[view].to_track_quat("Z", "Y").to_matrix(), points, PREVIEW_MARGIN)
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)


def render_icon(job):
    """A transparent square with the item alone, filled to the same margin whatever its size. roll
    turns the picture, in degrees: long items lie on the diagonal."""
    points = _studio(job, True)
    # Without a floor there is no light from below. Icons are small, so they are brighter too.
    bpy.context.scene.view_settings.exposure = 0.45
    camera = _camera()
    camera.data.type = "ORTHO"
    facing = Vector(job["direction"]).to_track_quat("Z", "Y").to_matrix()
    roll = Matrix.Rotation(math.radians(-job["roll"]), 3, "Z")
    _frame(camera, facing @ roll, points, ICON_MARGIN)
    bpy.context.scene.render.filepath = job["icon"]
    bpy.ops.render.render(write_still=True)

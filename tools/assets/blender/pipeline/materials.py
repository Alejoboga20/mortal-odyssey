"""Materials limited to what glTF can represent."""

import bpy


def _linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def material(name, color, *, roughness=0.8, metallic=0.0):
    """color is sRGB, as "#rrggbb"."""
    result = bpy.data.materials.new(name)
    if result.name != name:
        raise ValueError(f'Duplicate material name "{name}"')
    result.use_nodes = True
    shader = result.node_tree.nodes["Principled BSDF"]
    channels = (int(color[start : start + 2], 16) / 255 for start in (1, 3, 5))
    shader.inputs["Base Color"].default_value = (*map(_linear, channels), 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return result

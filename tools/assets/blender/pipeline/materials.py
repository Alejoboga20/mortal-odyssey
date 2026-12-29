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
    shader.inputs["Base Color"].default_value = (*linear_rgb(color), 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return result


def use_vertex_colors(target, layer):
    """Multiplies the base color with painted vertices. The exporter recognizes these nodes and
    writes COLOR_0; without them it would write white."""
    nodes, links = target.node_tree.nodes, target.node_tree.links
    if layer in nodes:
        return
    base = nodes["Principled BSDF"].inputs["Base Color"]
    attribute = nodes.new("ShaderNodeVertexColor")
    attribute.name = attribute.layer_name = layer
    mix = nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs["Factor"].default_value = 1
    # The sockets of the RGBA variant have no unique names.
    mix.inputs[6].default_value = base.default_value
    links.new(attribute.outputs["Color"], mix.inputs[7])
    links.new(mix.outputs[2], base)


# Vertex colors can only darken. Materials are this much brighter than their swatch, and vertices are
# painted that much darker, which leaves room for light edges. See finish.paint.
HEADROOM = 1.3

# The shared palette of docs/art-direction/ART_DIRECTION_DOCUMENT.md, section 07: sRGB swatch,
# metalness, roughness. Values that the document leaves to be validated are marked.
PRESETS = {
    "bronze": ("#AB8650", 0.9, 0.38),
    "iron": ("#7D8387", 0.9, 0.5),
    "gold": ("#D1AD58", 0.9, 0.35),  # provisional
    "silver": ("#BEC4C6", 0.9, 0.4),  # provisional
    "limestone": ("#D7C9AC", 0.0, 0.9),
    "marble": ("#E9E3D4", 0.0, 0.6),
    "terracotta": ("#B66546", 0.0, 0.8),
    "dark-wood": ("#604937", 0.0, 0.8),
    "leather": ("#79563D", 0.0, 0.75),
    "linen": ("#DFD4BA", 0.0, 0.95),
    "olive-grass": ("#788551", 0.0, 0.95),
    "dry-grass": ("#B6B47B", 0.0, 0.95),
    "earth": ("#997451", 0.0, 0.95),
    "sand": ("#D5BD90", 0.0, 0.95),
    "aegean": ("#427F98", 0.0, 0.6),
    "turquoise": ("#72B2AC", 0.0, 0.5),
    "mythic-purple": ("#79658E", 0.0, 0.7),
    # Creatures, provisional: leather with more red, and limestone with more yellow.
    "minotaur-hide": ("#9A6B4E", 0.0, 0.8),
    "horn-ivory": ("#D9C6A0", 0.0, 0.55),
    # Named derivations. The document gives the soldier's accents in section 02.
    # Ground and polished: blades. Older and darker: rims, fittings, greaves.
    "bronze-polished": ("#D8BC8C", 0.8, 0.35),
    "bronze-aged": ("#7A5434", 0.8, 0.5),
    "soldier-red": ("#98483D", 0.0, 0.9),
    "soldier-leather": ("#58483A", 0.0, 0.75),
    "philosopher-blue": ("#627E94", 0.0, 0.9),
    "black-slip": ("#3A2A23", 0.0, 0.6),
    # Provisional: the document has no skin or hair swatches yet.
    "skin-olive": ("#C08D66", 0.0, 0.7),
    "hair-dark": ("#3B2C22", 0.0, 0.85),
    # White on purpose: its vertex colors carry swatches of this table. See shapes.Part.paint.
    "painted-ground": ("#FFFFFF", 0.0, 0.95),
}


def preset(name):
    """The shared material of that name, created once per asset."""
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing
    color, metallic, roughness = PRESETS[name]
    result = material(name, color, roughness=roughness, metallic=metallic)
    base = result.node_tree.nodes["Principled BSDF"].inputs["Base Color"]
    base.default_value = (*(min(1.0, c * HEADROOM) for c in swatch(name)), 1)
    return result


def swatch(name):
    """The linear color of a preset, for vertex colors."""
    return linear_rgb(PRESETS[name][0])


def linear_rgb(color):
    return tuple(_linear(int(color[start : start + 2], 16) / 255) for start in (1, 3, 5))

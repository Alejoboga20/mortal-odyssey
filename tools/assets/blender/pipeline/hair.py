"""Sculpted hair: thick tapering locks with a ridge, as they are carved on a miniature."""

from mathutils import Vector

from .shapes import Part, interpolate, smoothstep


def lock(material, path, widths, *, side, depth=0.55, shades=None):
    """One lock along a path from root to tip. widths are half widths per point; depth is the
    thickness relative to them. side is the direction across the lock. shades are the color factors
    at the root and at the tip."""
    part = Part(material)
    sections = [[(-w, 0), (0, -w * depth), (w, 0), (0, w * depth)] for w in widths]
    part.bar(path, sections, side=side)
    if shades:
        points = [Vector(point) for point in path]
        along = points[-1] - points[0]
        root, tip = shades

        def shade(point):
            t = smoothstep(0.0, 1.0, (point - points[0]).dot(along) / along.length_squared)
            return interpolate(((0.0, root), (1.0, tip)), t)

        part.paint(shade)
    return part

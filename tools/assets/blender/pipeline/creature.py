"""Bipeds with hocks and hooves, on the conventions of the shared humanoid: the same names of bones and
sockets, the same arms, the same kind of poses. What differs is the leg, which has one more joint, and the
parts that hang: a tail and the cloth at the waist.

A pose has the values of humanoid_clips.py without the cloak, and:
- tail_upper, tail_lower, cloth_front, cloth_back: pitch, roll, yaw
- foot_l, foot_r: outwards, backwards, up, heel lift, turned outwards, and how far the leg between
  hock and hoof leans forwards
"""

import math

from mathutils import Euler, Vector

from . import scene
from .humanoid import Humanoid, angles

HANGING = ("tail_upper", "tail_lower", "cloth_front", "cloth_back")


def _around_x(degrees):
    return Euler((math.radians(degrees), 0, 0)).to_matrix()


class HoofedBiped(Humanoid):
    def _sole(self, side):
        """Tip and back of the hoof on the ground, measured on what the creature wears."""
        name = f"toe_{side}"
        points = []
        for obj in scene.asset_objects():
            group = obj.vertex_groups.get(name) if obj.type == "MESH" else None
            if group is None:
                continue
            for vertex in obj.data.vertices:
                if any(each.group == group.index and each.weight > 0.5 for each in vertex.groups):
                    points.append(vertex.co)
        if not points:
            raise ValueError(f"No mesh follows {name}. Add the hooves before the clips")
        touching = [point.y for point in points if point.z < min(p.z for p in points) + 0.003]
        return min(touching), max(touching)

    def apply(self, pose):
        self.rest()
        pelvis = angles(*pose["pelvis_turn"])
        self.turn("pelvis", pelvis, pose["pelvis_move"])
        for name in ("spine", "chest", "neck", "head", *HANGING):
            self.turn(name, angles(*pose[name]))
        for side, sign in (("l", 1), ("r", -1)):
            self._arm(side, sign, pose[f"arm_{side}"])
            self._hoofed_leg(side, sign, pelvis, pose)

    def _arm(self, side, sign, arm):
        forward, out, twist, elbow, wrist, roll = arm
        shoulder = (
            Euler((0, math.radians(-out * sign), 0)).to_matrix()
            @ _around_x(-forward)
            @ Euler((0, 0, math.radians(twist * sign))).to_matrix()
        )
        raised = max(0, forward - 40) * 0.2 + max(0, out - 20) * 0.2
        self.turn(f"clavicle_{side}", Euler((0, math.radians(-raised * sign), 0)).to_matrix())
        self.turn(f"upper_arm_{side}", shoulder)
        self.hinge(f"lower_arm_{side}", elbow, roll * sign)
        self.hinge(f"hand_{side}", wrist)

    def _hoofed_leg(self, side, sign, pelvis, pose):
        """From the ground up: the hoof stands, the leg above it leans, and hip and knee bend so that they reach
        the hock."""
        x, y, lift, pitch, yaw, lean = pose[f"foot_{side}"]
        hip, knee, hock, fetlock = (self.head(f"{name}_{side}") for name in ("upper_leg", "lower_leg", "foot", "toe"))
        pivot = self.head("pelvis")
        hip_now = pivot + Vector(pose["pelvis_move"]) + pelvis @ (hip - pivot)
        tip, heel = self.soles[side]
        contact = Vector((0, (tip if pitch > 0 else heel) - fetlock.y, -fetlock.z))
        raised = _around_x(pitch) @ -contact + contact
        spin = Euler((0, 0, math.radians(yaw * sign))).to_matrix()
        fetlock_now = fetlock + Vector((x * sign, y, lift)) + spin @ raised
        goal = fetlock_now + spin @ _around_x(lean) @ (hock - fetlock)

        # In the plane of the leg, which contains the axis Y and tilts outwards. Down and forwards.
        reach = spin.inverted() @ (goal - hip_now)
        rest_out = math.atan2((hock.x - hip.x) * sign, hip.z - hock.z)
        flat = lambda v, out: Vector((-v.z * math.cos(out) + v.x * sign * math.sin(out), -v.y))
        to_knee, to_hock = flat(knee - hip, rest_out), flat(hock - knee, rest_out)
        out = math.atan2(reach.x * sign, -reach.z)
        wanted = flat(reach, out)
        thigh, shin = to_knee.length, to_hock.length
        distance = min(wanted.length, (thigh + shin) * 0.999)
        at_hip = math.acos((thigh**2 + distance**2 - shin**2) / (2 * thigh * distance))
        at_knee = math.pi - math.acos((thigh**2 + shin**2 - distance**2) / (2 * thigh * shin))
        angle = lambda v: math.atan2(v.y, v.x)
        forward = angle(wanted) + at_hip
        tilt = lambda a: Euler((0, -a * sign, 0)).to_matrix()
        swing = tilt(out) @ Euler((-(forward - angle(to_knee)), 0, 0)).to_matrix() @ tilt(-rest_out)
        bend = tilt(rest_out) @ Euler((at_knee - (angle(to_knee) - angle(to_hock)), 0, 0)).to_matrix() @ tilt(-rest_out)
        self.turn(f"upper_leg_{side}", pelvis.inverted() @ spin @ swing)
        self.turn(f"lower_leg_{side}", bend)
        self.turn(f"foot_{side}", (swing @ bend).inverted() @ _around_x(lean))
        self.turn(f"toe_{side}", _around_x(lean).inverted() @ _around_x(pitch))

"""The shared humanoid: skeleton and sockets from rigs/<id>.json, skinning, and posing.

Rotations are given in the axes of the rest pose and are carried along by the parent, so
"forward" means the same for every bone. See docs/art-direction/ART_FOUNDATION.md.
"""

import json
import math
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

from . import scene
from .shapes import add_groups, smoothstep

FRAMES_PER_SECOND = 30
RIGS = Path(__file__).resolve().parent.parent / "rigs"


def read(rig):
    return json.loads((RIGS / f"{rig}.json").read_text(encoding="utf-8"))


def _frame(up, front):
    """The matrix whose +Z is up and whose -Y is front."""
    z, y = Vector(up).normalized(), -Vector(front).normalized()
    return Matrix((y.cross(z), y, z)).transposed()


class Humanoid:
    def __init__(self, rig, parent):
        self.contract = read(rig)
        self.bones = {bone["name"]: bone for bone in self.contract["bones"]}
        data = bpy.data.armatures.new(rig)
        self.object = scene.add(rig, data, parent=parent)
        bpy.context.scene.render.fps = FRAMES_PER_SECOND
        bpy.context.view_layer.objects.active = self.object
        bpy.ops.object.mode_set(mode="EDIT")
        for bone in self.contract["bones"]:
            edit = data.edit_bones.new(bone["name"])
            edit.head, edit.tail = bone["head"], bone["tail"]
            edit.align_roll(Vector(bone["front"]))
            if bone["parent"]:
                edit.parent = data.edit_bones[bone["parent"]]
            edit.use_deform = bone["deform"]
        bpy.ops.object.mode_set(mode="OBJECT")
        for socket in self.contract["sockets"]:
            matrix = Matrix.Translation(socket["position"])
            matrix @= _frame(socket["up"], socket["front"]).to_4x4()
            empty = scene.add(socket["name"], parent=self.object)
            empty.parent_type = "BONE"
            empty.parent_bone = socket["bone"]
            bone = data.bones[socket["bone"]]
            tail = bone.matrix_local @ Matrix.Translation((0, bone.length, 0))
            empty.matrix_basis = tail.inverted() @ matrix

    def head(self, bone):
        return Vector(self.bones[bone]["head"])

    def socket_matrix(self, name):
        """Where an item on that socket would be in the rest pose."""
        socket = next(each for each in self.contract["sockets"] if each["name"] == name)
        rotation = _frame(socket["up"], socket["front"]).to_4x4()
        return Matrix.Translation(socket["position"]) @ rotation

    def wear(self, name, part, **shading):
        """Adds a weighted Part as a skinned mesh. It has no parent, as glTF recommends: only the
        skeleton moves it."""
        groups = list(part.groups)
        obj = scene.add(name, part.mesh(name, **shading))
        add_groups(obj, groups)
        obj.modifiers.new("skeleton", "ARMATURE").object = self.object
        return obj

    def chain(self, *names, blend=0.04):
        """Weights along consecutive bones, mixed within blend metres around each joint."""
        joints = [self.head(name) for name in names]
        ends = [*joints[1:], Vector(self.bones[names[-1]]["tail"])]

        def weights(point):
            result, remaining = {}, 1.0
            for index, name in enumerate(names[:-1]):
                axis = (ends[index] - joints[index]).normalized()
                following = (ends[index + 1] - joints[index + 1]).normalized()
                # Across the plane that halves the joint.
                past = (point - joints[index + 1]).dot((axis + following).normalized())
                passed = smoothstep(-blend, blend, past)
                result[name] = remaining * (1 - passed)
                remaining *= passed
            result[names[-1]] = remaining
            return result

        return weights

    def _sole(self, side):
        """How far the sole reaches forwards and backwards on the ground in the rest pose, measured on
        what the character wears."""
        name, points = f"foot_{side}", []
        for obj in scene.asset_objects():
            group = obj.vertex_groups.get(name) if obj.type == "MESH" else None
            if group is None:
                continue
            for vertex in obj.data.vertices:
                if any(each.group == group.index and each.weight > 0.5 for each in vertex.groups):
                    points.append(obj.matrix_world @ vertex.co)
        if not points:
            raise ValueError(f"No mesh follows {name}. Dress the character before adding clips")
        ground = min(point.z for point in points)
        touching = [point.y for point in points if point.z < ground + 0.003]
        return min(touching), max(touching)

    # Posing ---------------------------------------------------------------------------------

    def rest(self):
        for bone in self.object.pose.bones:
            bone.matrix_basis = Matrix.Identity(4)

    def turn(self, name, rotation, move=(0, 0, 0)):
        """rotation is a matrix or quaternion in the axes of the rest pose."""
        bone = self.object.pose.bones[name]
        bone.rotation_mode = "QUATERNION"
        rest = bone.bone.matrix_local.to_quaternion()
        rotation = rotation if isinstance(rotation, Quaternion) else rotation.to_quaternion()
        bone.rotation_quaternion = rest.inverted() @ rotation @ rest
        bone.location = rest.inverted() @ Vector(move)

    def hinge(self, name, flex, twist=0.0):
        """Elbow or wrist: bends forwards around the bone's own axis, in degrees."""
        bone = self.object.pose.bones[name]
        bone.rotation_mode = "QUATERNION"
        bone.rotation_quaternion = Quaternion((1, 0, 0), math.radians(flex)) @ Quaternion(
            (0, 1, 0), math.radians(twist)
        )

    def apply(self, pose):
        """A whole-body pose. See Pose for what it contains."""
        self.rest()
        pelvis = angles(*pose["pelvis_turn"])
        self.turn("pelvis", pelvis, pose["pelvis_move"])
        for name in ("spine", "chest", "neck", "head", "cloak_upper", "cloak_lower"):
            self.turn(name, angles(*pose[name]))
        for side, sign in (("l", 1), ("r", -1)):
            forward, out, twist, elbow, wrist, roll = pose[f"arm_{side}"]
            shoulder = (
                Euler((0, math.radians(-out * sign), 0)).to_matrix()
                @ Euler((math.radians(-forward), 0, 0)).to_matrix()
                @ Euler((0, 0, math.radians(twist * sign))).to_matrix()
            )
            self.turn(f"clavicle_{side}", Euler((0, math.radians(-max(0, forward - 60) * 0.15 * sign), 0)).to_matrix())
            self.turn(f"upper_arm_{side}", shoulder)
            self.hinge(f"lower_arm_{side}", elbow, roll * sign)
            self.hinge(f"hand_{side}", wrist)
            self._leg(side, sign, pelvis, pose)

    def _leg(self, side, sign, pelvis, pose):
        """Bends hip and knee so that the ankle reaches its place, whatever the pelvis does."""
        x, y, lift, pitch, yaw = pose[f"foot_{side}"]
        hip, knee, ankle = (self.head(f"{name}_{side}") for name in ("upper_leg", "lower_leg", "foot"))
        pivot = self.head("pelvis")
        hip_now = pivot + Vector(pose["pelvis_move"]) + pelvis @ (hip - pivot)
        # The foot has no toe joint: it turns around the tip of the sole when the heel rises, and
        # around the back of the sole when the toes do. That point stays on the ground, and the ankle
        # is carried along.
        toe, heel = self.soles[side]
        contact = Vector((0, (toe if pitch > 0 else heel) - ankle.y, -ankle.z))
        raised = Euler((math.radians(pitch), 0, 0)).to_matrix() @ -contact + contact
        spin = Euler((0, 0, math.radians(yaw * sign))).to_matrix()
        goal = ankle + Vector((x * sign, y, lift)) + spin @ raised
        reach = spin.inverted() @ (goal - hip_now)
        thigh, shin = (knee - hip).length, (ankle - knee).length
        distance = min(reach.length, (thigh + shin) * 0.9995)
        towards = math.atan2(-reach.y, math.hypot(reach.z, reach.x))
        out = math.atan2(reach.x * sign, -reach.z)
        at_hip = math.acos((thigh**2 + distance**2 - shin**2) / (2 * thigh * distance))
        at_knee = math.pi - math.acos((thigh**2 + shin**2 - distance**2) / (2 * thigh * shin))
        # The rest pose is not perfectly straight.
        rest_out = math.atan2((knee.x - hip.x) * sign, hip.z - knee.z)
        rest_thigh = math.atan2(hip.y - knee.y, hip.z - knee.z)
        rest_shin = math.atan2(knee.y - ankle.y, knee.z - ankle.z)
        forward = towards + at_hip
        swing = Euler((0, -(out - rest_out) * sign, 0)).to_matrix() @ Euler((-(forward - rest_thigh), 0, 0)).to_matrix()
        bend = Euler((at_knee - (rest_thigh - rest_shin), 0, 0)).to_matrix()
        self.turn(f"upper_leg_{side}", pelvis.inverted() @ spin @ swing)
        self.turn(f"lower_leg_{side}", bend)
        foot = Euler((math.radians(pitch), 0, 0)).to_matrix()
        self.turn(f"foot_{side}", (spin @ swing @ bend).inverted() @ spin @ foot)

    def clip(self, name, seconds, pose_at):
        """Bakes pose_at(0 to 1) into an action, one key per frame."""
        self.soles = {side: self._sole(side) for side in "lr"}
        action = bpy.data.actions.new(name)
        data = self.object.animation_data or self.object.animation_data_create()
        data.action = action
        frames = round(seconds * FRAMES_PER_SECOND)
        last = {}
        for frame in range(frames + 1):
            self.apply(pose_at(frame / frames))
            for bone in self.object.pose.bones:
                turned = bone.rotation_quaternion
                # The same rotation has two signs. A change would spin the long way round.
                if bone.name in last and turned.dot(last[bone.name]) < 0:
                    bone.rotation_quaternion = -turned
                last[bone.name] = bone.rotation_quaternion.copy()
                bone.keyframe_insert("rotation_quaternion", frame=frame)
                if bone.name == "pelvis":
                    bone.keyframe_insert("location", frame=frame)
        for curve in action.layers[0].strips[0].channelbags[0].fcurves:
            for point in curve.keyframe_points:
                point.interpolation = "LINEAR"
        data.action = None
        self.rest()


def angles(pitch, roll, yaw):
    """Degrees. Pitch leans forwards, roll towards the character's left, yaw turns to its left."""
    return Euler((math.radians(pitch), math.radians(roll), math.radians(yaw))).to_matrix()


def mix(a, b, t):
    """Between two poses, value by value."""
    return {key: tuple(x + (y - x) * t for x, y in zip(a[key], b[key])) for key in a}

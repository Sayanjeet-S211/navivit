"""Tessellate the paired F450 delivery STEP files for the browser.

Requires cadquery-ocp (OCP). Both source exports must use millimetres and the
same named top-level occurrences. The mesh uses signed 16-bit coordinates,
unsigned 16-bit triangle indices and 1/16 mm quantization.
"""
import argparse
import gzip
import json
import struct
from array import array
from pathlib import Path
from sys import byteorder

from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Tool
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.IFSelect import IFSelect_RetDone
from OCP.Quantity import Quantity_Color, Quantity_TOC_sRGB
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label, TDF_LabelSequence
from OCP.TDocStd import TDocStd_Document
from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS
from OCP.XCAFDoc import XCAFDoc_ColorGen, XCAFDoc_ColorSurf, XCAFDoc_DocumentTool

UNITS = 16


def label_name(label):
    attr = TDataStd_Name()
    return attr.Get().ToExtString() if label.FindAttribute(TDataStd_Name.GetID_s(), attr) else ""


def occurrences(tool, label):
    children = TDF_LabelSequence()
    tool.GetComponents_s(label, children)
    for index in range(1, children.Length() + 1):
        child = children.Value(index)
        ref = TDF_Label()
        if not tool.GetReferredShape_s(child, ref):
            ref = child
        yield child, ref


def load(path):
    reader = STEPCAFControl_Reader()
    if reader.ReadFile(str(path)) != IFSelect_RetDone:
        raise ValueError(f"Cannot read {path}")
    doc = TDocStd_Document(TCollection_ExtendedString("MDTV-XCAF"))
    if not reader.Transfer(doc):
        raise ValueError(f"Cannot transfer {path}")
    tool = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    colors = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
    labels = TDF_LabelSequence()
    tool.GetFreeShapes(labels)
    if labels.Length() != 1:
        raise ValueError("Expected one STEP root assembly")
    return doc, tool, colors, list(occurrences(tool, labels.Value(1)))


def center(shape):
    box = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape, box)
    extent = box.Get()
    return [(extent[i] + extent[i + 3]) / 2 for i in range(3)]


def rgb(colors, label, inherited):
    color = Quantity_Color()
    for mode in [XCAFDoc_ColorSurf, XCAFDoc_ColorGen]:
        if colors.GetColor_s(label, mode, color):
            return [round(channel * 255) for channel in color.Values(Quantity_TOC_sRGB)]
    return inherited


def leaves(tool, colors, ref, loc, color):
    children = list(occurrences(tool, ref))
    if not children:
        yield label_name(ref), tool.GetShape_s(ref).Moved(loc), color
    for child, target in children:
        inherited = rgb(colors, child, rgb(colors, target, color))
        yield from leaves(tool, colors, target, loc.Multiplied(tool.GetLocation_s(child)), inherited)


def triangles(shape):
    # Absolute deflection keeps thin components intact and avoids excessive
    # triangles on small fasteners and decorative features.
    BRepMesh_IncrementalMesh(shape, 0.65, False, 0.85, True)
    faces = TopExp_Explorer(shape, TopAbs_FACE)
    while faces.More():
        face = TopoDS.Face_s(faces.Current())
        location = TopLoc_Location()
        mesh = BRep_Tool.Triangulation_s(face, location)
        if mesh is not None:
            matrix = location.Transformation()
            points = []
            for index in range(1, mesh.NbNodes() + 1):
                p = mesh.Node(index).Transformed(matrix)
                points.append(tuple(round(c * UNITS) for c in p.Coord()))
            for index in range(1, mesh.NbTriangles() + 1):
                a, b, c = mesh.Triangle(index).Get()
                if face.Orientation() == TopAbs_REVERSED:
                    b, c = c, b
                yield points[a - 1], points[b - 1], points[c - 1]
        faces.Next()


def little_endian(code, values):
    packed = array(code, values)
    if byteorder != "little":
        packed.byteswap()
    return packed.tobytes()


def pack_meshes(meshes):
    blocks = bytearray()
    items = []
    for (rgb_color, move_with_door), faces in meshes.items():
        indices = {}
        for point in (point for triangle in faces for point in triangle):
            if point not in indices:
                indices[point] = len(indices)
        items.append([rgb_color, move_with_door, len(indices), 3 * len(faces)])
        blocks.extend(little_endian("h", (v for point in indices for v in point)))
        blocks.extend(little_endian("H", (indices[point] for face in faces for point in face)))
    return items, blocks


def export(assembled_path, exploded_path, out):
    exploded_doc, exploded_tool, _, exploded_parts = load(exploded_path)
    exploded = {
        label_name(ref): center(exploded_tool.GetShape_s(child)) for child, ref in exploded_parts
    }
    doc, tool, colors, parts = load(assembled_path)
    if len(exploded) != len(parts):
        raise ValueError("The two assemblies have different top-level part counts")
    data = bytearray()
    entries = []
    door_pivot = None
    for child, ref in parts:
        name = label_name(ref)
        body_center = center(tool.GetShape_s(child))
        offset = [round(b - a, 3) for a, b in zip(body_center, exploded[name])]
        loc = tool.GetLocation_s(child)
        inherited = rgb(colors, child, rgb(colors, ref, [150, 160, 168]))
        by_color = {}
        for leaf, shape, color in leaves(tool, colors, ref, loc, inherited):
            if name.startswith(("15 ", "17 ")):
                print("  ", leaf, [round(c, 2) for c in center(shape)])
            label = leaf.lower()
            motion = 0
            if name.startswith(("15 ", "17 ")) and label in {
                "forward access door", "door marking", "hinge leaf 1", "hinge leaf 3",
                "hinge knuckle 1", "hinge knuckle 3", "door keeper",
                "door transit eye", "door eye strap",
            }:
                motion = 1
            if label == "hand-removable transit pin":
                motion = 2
            if name.startswith("15 ") and label == "vertical hinge pivot":
                door_pivot = center(shape)
            bucket = by_color.setdefault((tuple(color), motion), [])
            for face in triangles(shape):
                if len(set(face)) == 3:
                    bucket.append(face)
        meshes, body = pack_meshes({k: v for k, v in by_color.items() if v})
        entries.append([name, offset, [round(c, 3) for c in body_center], meshes])
        data.extend(body)
        print(name, offset, sum(m[3] // 3 for m in meshes), flush=True)
    if door_pivot is None:
        raise ValueError("Missing parcel door hinge-pin geometry")
    header = json.dumps(
        {"units": UNITS, "parts": entries, "doorPivot": door_pivot},
        ensure_ascii=True, separators=(",", ":")
    ).encode()
    out.write_bytes(gzip.compress(struct.pack("<I", len(header)) + header + data, mtime=0))
    print(out, out.stat().st_size, "bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("assembled", type=Path)
    parser.add_argument("exploded", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    export(args.assembled, args.exploded, args.output)

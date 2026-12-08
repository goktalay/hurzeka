"""3B dosyaları okur, ölçer, ön izlemesini çizer ve çevirir. Ayrı süreçte, bellek ve süre sınırıyla çalışır.

python -m server.model3d GİRDİ UZANTI ÇIKTI HEDEF_UZANTI
İç birim milimetredir: STL, OBJ, PLY birim taşımaz ve mm sayılır, GLB metredir.
"""
import io
import resource
import sys
from pathlib import Path

MESH = {"stl", "obj", "ply", "off", "3mf", "glb", "gltf"}
CAD = {"step", "stp", "iges", "igs"}
KINDS = MESH | CAD
TARGETS = ("stl", "obj", "ply", "3mf", "glb", "step")
MAX_FACES = 3_000_000
MAX_STEP_FACES = 20_000


def read_cad(path, ext):
    from OCP.IFSelect import IFSelect_RetDone
    from OCP.IGESControl import IGESControl_Reader
    from OCP.STEPControl import STEPControl_Reader
    r = (STEPControl_Reader if ext in ("step", "stp") else IGESControl_Reader)()
    if r.ReadFile(str(path)) != IFSelect_RetDone:
        raise ValueError("unsupported")
    r.TransferRoots()
    shape = r.OneShape()
    if shape is None or shape.IsNull():
        raise ValueError("empty")
    return shape


def tessellate(shape):
    import numpy as np
    import trimesh
    from OCP.Bnd import Bnd_Box
    from OCP.BRep import BRep_Tool
    from OCP.BRepBndLib import BRepBndLib
    from OCP.BRepMesh import BRepMesh_IncrementalMesh
    from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED
    from OCP.TopExp import TopExp_Explorer
    from OCP.TopLoc import TopLoc_Location
    from OCP.TopoDS import TopoDS
    box = Bnd_Box()
    BRepBndLib.Add_s(shape, box)
    BRepMesh_IncrementalMesh(shape, max(1e-3, box.SquareExtent() ** 0.5 * 5e-4), False, 0.25, True)
    down = getattr(TopoDS, "Face_s", None) or TopoDS.Face
    V, F, at, ex = [], [], 0, TopExp_Explorer(shape, TopAbs_FACE)
    while ex.More():
        face, loc = down(ex.Current()), TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(face, loc)
        if tri is not None:
            tr = loc.Transformation()
            pts = [tri.Node(i).Transformed(tr) for i in range(1, tri.NbNodes() + 1)]
            V.append(np.array([(p.X(), p.Y(), p.Z()) for p in pts]))
            f = np.array([tri.Triangle(i).Get() for i in range(1, tri.NbTriangles() + 1)]) - 1 + at
            F.append(f[:, ::-1] if face.Orientation() == TopAbs_REVERSED else f)
            at += len(pts)
        ex.Next()
    if not F:
        raise ValueError("empty")
    return trimesh.Trimesh(np.concatenate(V), np.concatenate(F))


def load(path: Path, ext):
    """Tek bir üçgen ağ ve parça sayısı döner. Dosyanın gösterdiği başka dosyalar (doku, malzeme) okunmaz."""
    import numpy as np
    import trimesh
    if ext in CAD:
        mesh, parts = tessellate(read_cad(path, ext)), 1
    else:
        scene = trimesh.load_scene(io.BytesIO(path.read_bytes()), file_type=ext, resolver=None)
        pieces = [g for g in scene.dump() if isinstance(g, trimesh.Trimesh) and len(g.faces)]
        if not pieces:
            raise ValueError("empty")
        mesh, parts = trimesh.Trimesh(*trimesh.util.append_faces([p.vertices for p in pieces], [p.faces for p in pieces])), len(pieces)
        if ext in ("glb", "gltf"):
            mesh.apply_scale(1000)
    if len(mesh.faces) > MAX_FACES:
        raise ValueError("model_too_big")
    if not np.isfinite(mesh.vertices).all() or not mesh.extents.max() > 0:
        raise ValueError("empty")
    mesh.merge_vertices()
    return mesh, parts


def draw(mesh, dest: Path):
    """Perspektif, ön, sağ ve üst görünüş: yüzeyden örneklenen noktalarla, ekran kartı gerektirmez."""
    import numpy as np
    from PIL import Image, ImageDraw
    S = 600
    pts, idx = mesh.sample(900_000, return_index=True, seed=1)
    nor = mesh.face_normals[idx]
    pts = (pts - mesh.bounds.mean(0)) / np.linalg.norm(mesh.extents)
    sheet = Image.new("RGB", (2 * S, 2 * S), "white")
    iso = np.array([1.0, -1.3, 0.9])
    for n, (label, d) in enumerate((("3B", iso), ("On", np.array([0, -1.0, 0])), ("Sag", np.array([1.0, 0, 0])), ("Ust", np.array([0, 0, 1.0])))):
        d = d / np.linalg.norm(d)
        up = np.array([0, 1.0, 0]) if abs(d[2]) > 0.99 else np.array([0, 0, 1.0])
        right = np.cross(up, d)
        right /= np.linalg.norm(right)
        up = np.cross(d, right)
        flat = pts @ np.stack([right, up], 1)
        half = np.abs(flat).max() * 1.12
        xy = ((flat / half * [1, -1] + 1) / 2 * (S - 1)).astype(int)
        order = np.argsort(pts @ d)
        light = d + 0.5 * up - 0.4 * right
        shade = 0.35 + 0.65 * np.abs(nor @ (light / np.linalg.norm(light)))
        img = np.full((S, S, 3), 255, np.uint8)
        col = (shade[:, None] * [104, 148, 214]).clip(0, 255).astype(np.uint8)
        # Derinlik haritası geniş fırçayla çizilir; arkada kalan noktalar sonra elenir.
        depth, zbuf, px = (pts @ d)[order], np.full((S, S), -9.0), xy[order]
        for dx in range(-2, 3):
            for dy in range(-2, 3):
                x, y = (px[:, 0] + dx).clip(0, S - 1), (px[:, 1] + dy).clip(0, S - 1)
                np.maximum.at(zbuf, (y, x), depth) if (dx, dy) == (0, 0) else zbuf.__setitem__((y, x), np.maximum(zbuf[y, x], depth))
        seen = depth > zbuf[px[:, 1], px[:, 0]] - 0.03
        px, shown = px[seen], col[order][seen]
        for dx, dy in ((1, 1), (-1, 0), (0, -1), (1, 0), (0, 1), (0, 0)):
            img[(px[:, 1] + dy).clip(0, S - 1), (px[:, 0] + dx).clip(0, S - 1)] = shown
        tile = Image.fromarray(img)
        ImageDraw.Draw(tile).text((14, 10), label, fill=(60, 60, 60), font_size=24)
        sheet.paste(tile, (n % 2 * S, n // 2 * S))
    sheet.save(dest, quality=88)


def export(mesh, to):
    mesh = mesh.copy()
    if to == "glb":
        mesh.apply_scale(0.001)
    mesh.units = "mm"
    data = mesh.export(file_type=to)
    return data.encode() if isinstance(data, str) else data


def inspect(path: Path, out: Path, ext):
    """Döner: (modele verilecek metin, ölçüler)"""
    mesh, parts = load(path, ext)
    draw(mesh, out / "0.jpg")
    (out / "model.glb").write_bytes(export(mesh, "glb"))
    solid = bool(mesh.is_watertight and mesh.is_winding_consistent)
    info = {"size": [round(float(v), 3) for v in mesh.extents], "faces": len(mesh.faces), "parts": parts, "solid": solid,
            "volume": round(abs(float(mesh.volume)) / 1000, 3) if solid else None, "area": round(float(mesh.area) / 100, 2), "cad": ext in CAD}
    x, y, z = info["size"]
    text = (f"3B model ({ext.upper()}). Ölçüler: {x} x {y} x {z} mm (dosya birim taşımıyorsa mm varsayıldı). Üçgen: {info['faces']}. Parça: {parts}. "
            + (f"Kapalı gövde, hacim {info['volume']} cm³. " if solid else "Yüzey kapalı değil ya da hatalı: hacim hesaplanamaz, 3B baskıdan önce onarım gerekebilir. ")
            + f"Yüzey alanı {info['area']} cm². Görsel: 3B, ön, sağ ve üst görünüş. Kullanıcı dosyayı ön izleme penceresinden {', '.join(t.upper() for t in TARGETS)} biçimine çevirip indirebilir.")
    return text, info


def to_step(mesh, dest: Path):
    """Üçgenlerden yüzeyli gövde: CAD programında açılır ama parametrik değildir."""
    from OCP.BRep import BRep_Builder
    from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakePolygon, BRepBuilderAPI_MakeSolid, BRepBuilderAPI_Sewing
    from OCP.gp import gp_Pnt
    from OCP.TopAbs import TopAbs_SHELL
    from OCP.TopExp import TopExp_Explorer
    from OCP.TopoDS import TopoDS
    if len(mesh.faces) > MAX_STEP_FACES:
        raise ValueError("model_too_complex")
    sew = BRepBuilderAPI_Sewing(max(1e-6, float(mesh.extents.max()) * 1e-6))
    for a, b, c in mesh.triangles:
        poly = BRepBuilderAPI_MakePolygon(gp_Pnt(*map(float, a)), gp_Pnt(*map(float, b)), gp_Pnt(*map(float, c)), True)
        if poly.IsDone():
            face = BRepBuilderAPI_MakeFace(poly.Wire(), True)
            if face.IsDone():
                sew.Add(face.Face())
    sew.Perform()
    shape = sew.SewedShape()
    if mesh.is_watertight:
        ex, shells = TopExp_Explorer(shape, TopAbs_SHELL), []
        down = getattr(TopoDS, "Shell_s", None) or TopoDS.Shell
        while ex.More():
            shells.append(down(ex.Current()))
            ex.Next()
        if len(shells) == 1:
            shape = BRepBuilderAPI_MakeSolid(shells[0]).Solid()
    write_step(shape, dest)


def write_step(shape, dest):
    from OCP.IFSelect import IFSelect_RetDone
    from OCP.STEPControl import STEPControl_AsIs, STEPControl_Writer
    w = STEPControl_Writer()
    w.Transfer(shape, STEPControl_AsIs)
    if w.Write(str(dest)) != IFSelect_RetDone:
        raise ValueError("write")


def main():
    src, ext, dest, to = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3]), sys.argv[4]
    resource.setrlimit(resource.RLIMIT_CPU, (300, 300))
    resource.setrlimit(resource.RLIMIT_AS, (12 << 30, 12 << 30))
    if to == "step" and ext in CAD:
        return write_step(read_cad(src, ext), dest)
    mesh, _ = load(src, ext)
    if to == "step":
        to_step(mesh, dest)
    else:
        dest.write_bytes(export(mesh, to))


if __name__ == "__main__":
    main()

"""Lecture des modèles MakeHuman (CC0) : corps de base, morphologies, vêtements, squelette."""
import gzip, json, os, re, functools
import numpy as np

class MH:
    def __init__(self, root):
        self.root = root
        self.data = os.path.join(root, 'mpfb/mpfb/data')
        self.v, self.vt, self.groups = read_obj(os.path.join(self.data, '3dobjs/base.obj'))
        rig = json.load(open(os.path.join(self.data, 'rigs/standard/rig.game_engine.json')))
        self.bones = rig.get('bones', rig)
        w = json.load(open(os.path.join(self.data, 'rigs/standard/weights.game_engine.json')))['weights']
        self.bone_names = sorted(self.bones, key=lambda b: self.depth(b))
        self.bi = {b: i for i, b in enumerate(self.bone_names)}
        W = np.zeros((len(self.v), len(self.bone_names)))
        for b, l in w.items():
            for i, x in l:
                W[i, self.bi[b]] = x
        self.W = W
        self.vgroups = json.load(open(os.path.join(self.data, 'mesh_metadata/basemesh_vertex_groups.json')))

    def depth(self, b):
        d = 0
        while self.bones[b]['parent']:
            b = self.bones[b]['parent']; d += 1
        return d

    @functools.lru_cache(maxsize=None)
    def target(self, path):
        f = os.path.join(self.data, 'targets', path + '.target.gz')
        out = np.zeros_like(self.v)
        with gzip.open(f, 'rt') as fh:
            for l in fh:
                p = l.split()
                if len(p) == 4 and p[0][0] != '#':
                    out[int(p[0])] = [float(x) for x in p[1:]]
        return out

    def shape(self, sex, african=1.0, old=0.0, muscle=0.5, weight=0.5, extra=None, height=0.0, masked=None, cup=0.5):
        """Corps morphé. weight/muscle : 0 (min) … 0.5 (moyen) … 1 (max). masked : cibles limitées sous le cou."""
        v = self.v.copy()
        for race, rw in (('african', african), ('caucasian', 1 - african)):
            for age, aw in (('young', 1 - old), ('old', old)):
                if rw * aw > 0: v += rw * aw * self.target(f'macrodetails/{race}-{sex}-{age}')
        v += self.universal(sex, old, muscle, weight)
        if height:
            for age, aw in (('young', 1 - old), ('old', old)):
                if aw: v += abs(height) * aw * self.target(f'macrodetails/height/{sex}-{age}-averagemuscle-averageweight-{"max" if height>0 else "min"}height')
        for name, x in (extra or {}).items():
            if '|' in name:
                a, b = name.split('|'); name = b if x > 0 else a; x = abs(x)
            v += x * self.target(name)
        return v

    def universal(self, sex, old, muscle, weight):
        def parts(x, n):
            return ((f'min{n}', max(0, 1 - 2 * x)), (f'average{n}', 1 - abs(2 * x - 1)), (f'max{n}', max(0, 2 * x - 1)))
        d = 0
        for age, aw in (('young', 1 - old), ('old', old)):
            for m, mw in parts(muscle, 'muscle'):
                for w, ww in parts(weight, 'weight'):
                    k = aw * mw * ww
                    if k > 0: d = d + k * self.target(f'macrodetails/universal-{sex}-{age}-{m}-{w}')
        return d

    def joint(self, v, spec):
        if spec['strategy'] == 'CUBE':
            a, b = self.vgroups[spec['cube_name']][0]
            return v[a:b + 1].mean(0)
        if spec['strategy'] == 'MEAN':
            return v[spec['vertex_indices']].mean(0)
        if spec['strategy'] == 'VERTEX':
            return v[spec['vertex_index']]
        raise ValueError(spec)

    def skeleton(self, v):
        H = np.array([self.joint(v, self.bones[b]['head']) for b in self.bone_names])
        T = np.array([self.joint(v, self.bones[b]['tail']) for b in self.bone_names])
        P = [self.bi.get(self.bones[b]['parent'], -1) for b in self.bone_names]
        return H, T, P

    def faces(self, keep=lambda g: g == 'body'):
        out = []
        for g, fs in self.groups.items():
            if keep(g): out += fs
        return out


def read_obj(path):
    v, vt, groups, cur = [], [], {}, 'default'
    for l in open(path, encoding='utf-8', errors='ignore'):
        p = l.split()
        if not p: continue
        if p[0] == 'v': v.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': vt.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': cur = p[1] if len(p) > 1 else 'default'
        elif p[0] == 'f':
            f = []
            for c in p[1:]:
                q = c.split('/')
                f.append((int(q[0]) - 1, int(q[1]) - 1 if len(q) > 1 and q[1] else -1))
            groups.setdefault(cur, []).append(f)
    return np.array(v), np.array(vt) if vt else np.zeros((1, 2)), groups


class Clothes:
    """Vêtement ou coiffure ajusté au corps (fichier .mhclo)."""
    def __init__(self, path):
        self.dir = os.path.dirname(path)
        self.scale = {}; refs = []; dele = []; mode = None; obj = None; self.material = None
        for l in open(path, encoding='utf-8', errors='ignore'):
            p = l.split()
            if not p or p[0].startswith('#'): continue
            if p[0] in ('x_scale', 'y_scale', 'z_scale'):
                self.scale[p[0][0]] = (int(p[1]), int(p[2]), float(p[3])); continue
            if p[0] == 'obj_file': obj = p[1]; mode = None; continue
            if p[0] == 'material': self.material = p[1]; continue
            if p[0] in ('verts', 'vertices') or p[0].startswith('verts'): mode = 'v'; continue
            if p[0] == 'delete_verts': mode = 'd'; continue
            if mode == 'v' and re.match(r'^-?\d', p[0]):
                if len(p) == 1: refs.append(((int(p[0]),) * 3, (1, 0, 0), (0, 0, 0)))
                else: refs.append((tuple(int(x) for x in p[:3]), tuple(float(x) for x in p[3:6]), tuple(float(x) for x in p[6:9]) if len(p) >= 9 else (0, 0, 0)))
                continue
            if mode == 'd':
                i = 0
                while i < len(p):
                    if i + 2 < len(p) and p[i + 1] == '-':
                        dele += range(int(p[i]), int(p[i + 2]) + 1); i += 3
                    else:
                        if re.match(r'^\d+$', p[i]): dele.append(int(p[i]))
                        i += 1
                continue

        self.ref = np.array([r[0] for r in refs]); self.w = np.array([r[1] for r in refs], float); self.off = np.array([r[2] for r in refs], float)
        self.deleted = set(dele)
        v, self.vt, self.groups = read_obj(os.path.join(self.dir, obj))
        self.faces = [f for g in self.groups.values() for f in g]
        self.nobj = len(v)

    def fit(self, body):
        s = np.ones(3)
        for k, ax in (('x', 0), ('y', 1), ('z', 2)):
            if k in self.scale:
                a, b, d = self.scale[k]; s[ax] = abs(body[a, ax] - body[b, ax]) / d
        return (body[self.ref] * self.w[:, :, None]).sum(1) + self.off * s

    def weights(self, W):
        w = (W[self.ref] * np.clip(self.w, 0, None)[:, :, None]).sum(1)
        return w / np.maximum(w.sum(1, keepdims=True), 1e-9)


def triangulate(faces):
    """(sommet, uv) par triangle."""
    t = []
    for f in faces:
        for i in range(1, len(f) - 1): t.append((f[0], f[i], f[i + 1]))
    return np.array(t)

def vertex_normals(v, tris):
    n = np.zeros_like(v)
    fn = np.cross(v[tris[:, 1]] - v[tris[:, 0]], v[tris[:, 2]] - v[tris[:, 0]])
    for k in range(3): np.add.at(n, tris[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

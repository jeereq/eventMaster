"""Prépare les avatars (corps, tenues, têtes, coiffures) à partir des modèles MakeHuman CC0.
Sortie : maillages détaillés + textures, ensuite allégés par simplify.mjs."""
import sys, os, glob, json, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mhlib import *
from PIL import Image, ImageFilter
R, OUT = sys.argv[1], sys.argv[2]
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
os.makedirs(OUT + '/tex', exist_ok=True)
m = MH(R)
CUT = 6.3
SMILE = {'expression/units/african/mouth-corner-puller': .8, 'expression/units/african/eyebrows-left-inner-up': .35, 'expression/units/african/eyebrows-right-inner-up': .35, 'expression/units/african/eyebrows-left-up': .25, 'expression/units/african/eyebrows-right-up': .25}
def lr(p, x): a, b = p; return {f'{k[0]}/{s}-{k[1]}': x for k in [(p[0], p[1])] for s in 'lr'}
FACE_F = {'expression/units/african/mouth-corner-puller': .75, **lr(('eyes', 'eye-scale-incr'), .7), 'chin/chin-width-decr': .7, 'chin/chin-height-decr': .35, 'head/head-oval': .6, 'nose/nose-scale-horiz-decr': .45, 'nose/nose-scale-vert-decr': .3,
          'chin/chin-jaw-drop-decr': .5, 'chin/chin-bones-decr': .8, 'mouth/mouth-upperlip-volume-incr': .35, 'mouth/mouth-lowerlip-volume-incr': .35, 'forehead/forehead-nubian-decr': .3, 'eyebrows/eyebrows-trans-up': .3, 'nose/nose-width1-decr': .4}
FACE_M = {**SMILE}
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

base = {'F': m.shape('female', weight=.5, muscle=.42, extra={'torso/measure-shoulder-dist-decr': .45, 'neck/measure-neck-circ-decr': .35, 'arms/l-upperarm-fat-decr': .3, 'arms/r-upperarm-fat-decr': .3}), 'M': m.shape('male', weight=.5, muscle=.55)}
BASE_EXTRA = {'F': {'torso/measure-shoulder-dist-decr': .45, 'neck/measure-neck-circ-decr': .35, 'arms/l-upperarm-fat-decr': .3, 'arms/r-upperarm-fat-decr': .3}, 'M': {}}
SEX = {'F': 'female', 'M': 'male'}
canonY = m.shape('female')[:, 1]                 # repère commun aux deux sexes (même topologie)
FLOOR = {s: v[:13380, 1].min() - .12 for s, v in base.items()}   # semelle
bodyfaces = m.faces()
isHead = np.array([np.mean([canonY[p[0]] for p in f]) > CUT for f in bodyfaces])
def edge_ring():
    e = {}
    for f, h in zip(bodyfaces, isHead):
        for i in range(len(f)): e.setdefault(tuple(sorted((f[i][0], f[(i + 1) % len(f)][0]))), []).append(h)
    return sorted({v for k, s in e.items() if len(s) == 2 and s[0] != s[1] for v in k})
ring = edge_ring()
bodyTris = triangulate(bodyfaces)[:, :, 0]
canonN = {s: vertex_normals(v, bodyTris) for s, v in base.items()}

def body_variant(sex, **kw):
    """Corps plus rond ou plus mince sous le cou ; la jonction avec la tête ne bouge pas."""
    if not kw: return base[sex]
    v = m.shape(SEX[sex], extra=BASE_EXTRA[sex], **{'weight': .5, 'muscle': .55 if sex == 'M' else .42, **kw})
    k = 1 - smooth(5.7, 6.2, canonY)[:, None]
    return base[sex] + (v - base[sex]) * k

def head_variant(sex, extra, **kw):
    v = m.shape(SEX[sex], extra={**BASE_EXTRA[sex], **extra}, **{'weight': .5, 'muscle': .55 if sex == 'M' else .42, **kw})
    k = smooth(6.3, 6.95, canonY)[:, None]
    k[13380:] = (canonY[13380:, None] > 6.6)
    return base[sex] + (v - base[sex]) * k

# ---------------------------------------------------------------- textures
def srgb2lin(a): return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def lin2srgb(a): a = np.clip(a, 0, 1); return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)
def load(p, size=None, fill=False):
    im = Image.open(p).convert('RGBA')
    if fill and np.asarray(im)[..., 3].min() < 128:   # fond transparent : teinte moyenne, sans débordement sur les coutures
        q = np.asarray(im).copy(); o = q[..., 3] > 200; q[~o] = [*np.median(q[o][:, :3], 0), 255]; im = Image.fromarray(q)
    if size: im = im.resize((size, size) if isinstance(size, int) else size, Image.LANCZOS)
    return np.asarray(im, float) / 255
def blur(a, r):
    ch = [np.asarray(Image.fromarray((np.clip(a[..., i] if a.ndim == 3 else a, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), float) / 255 for i in range(a.shape[2] if a.ndim == 3 else 1)]
    return np.stack(ch, -1) if a.ndim == 3 else ch[0]
def save(name, a, q=82):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('uint8'))
    im.save(f'{OUT}/tex/{name}.webp', quality=q, method=6)

def raster(px, attr, W, H):
    """Projette des attributs de triangles dans une image (px : n×3×2 en pixels)."""
    out = np.zeros((H, W, attr.shape[2])); ok = np.zeros((H, W), bool)
    for t in range(len(px)):
        p = px[t]; x0, y0 = np.floor(p.min(0)).astype(int); x1, y1 = np.ceil(p.max(0)).astype(int)
        x0 = max(x0, 0); y0 = max(y0, 0); x1 = min(x1, W - 1); y1 = min(y1, H - 1)
        if x1 < x0 or y1 < y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        d = (p[1, 0] - p[0, 0]) * (p[2, 1] - p[0, 1]) - (p[2, 0] - p[0, 0]) * (p[1, 1] - p[0, 1])
        if abs(d) < 1e-9: continue
        a = ((p[1, 0] - X) * (p[2, 1] - Y) - (p[2, 0] - X) * (p[1, 1] - Y)) / d
        b = ((p[2, 0] - X) * (p[0, 1] - Y) - (p[0, 0] - X) * (p[2, 1] - Y)) / d
        c = 1 - a - b; i = (a >= -.02) & (b >= -.02) & (c >= -.02)
        if not i.any(): continue
        yy, xx = np.nonzero(i); w = np.stack([a[i], b[i], c[i]], 1)
        out[y0 + yy, x0 + xx] = w @ attr[t]; ok[y0 + yy, x0 + xx] = True
    return out, ok

# Peau de la tête : la zone du visage et du cuir chevelu, agrandie.
HU = (.632, 1.0); HV = (.148, .82)        # fenêtre UV de la tête (repère OBJ, v vers le haut)
HW, HH = 640, 1152
EYE = 104                                 # carré réservé à l'œil, dans un coin vide
headtris = triangulate([f for f, h in zip(bodyfaces, isHead) if h])
inwin = np.all((m.vt[headtris[:, :, 1]][:, :, 0] > HU[0] - .002) & (m.vt[headtris[:, :, 1]][:, :, 1] > HV[0]) & (m.vt[headtris[:, :, 1]][:, :, 1] < HV[1]), 1)
low = canonY[headtris[:, :, 0]].mean(1) < 6.85   # bas du cou, sur d'autres îlots : peau unie
FLAT = len(m.vt); m.vt = np.vstack([m.vt, [[HU[0] + (HU[1] - HU[0]) * .985, HV[0] + (HV[1] - HV[0]) * .985]]])
lowtris = headtris[~inwin & low].copy(); lowtris[:, :, 1] = FLAT
headtris = headtris[inwin]                # sans l'intérieur de la bouche ni des orbites
def head_uv(uv): return np.stack([(uv[..., 0] - HU[0]) / (HU[1] - HU[0]), (uv[..., 1] - HV[0]) / (HV[1] - HV[0])], -1)
def head_px(uv): q = head_uv(uv); return np.stack([q[..., 0] * HW, (1 - q[..., 1]) * HH], -1)

def eye_texture():
    a = load(R + '/sys/eyes/materials/brown_eye.png', EYE * 2)[..., :3]
    return np.asarray(Image.fromarray((a * 255).astype('uint8')).resize((EYE, EYE), Image.LANCZOS), float) / 255

def brow_alpha(v, brow, W=700, dens=1.0):
    """Masque des sourcils vu de face."""
    c = Clothes(f'{R}/sys/eyebrows/{brow}/{brow}.mhclo'); p = c.fit(v); t = triangulate(c.faces)
    f = glob.glob(f'{R}/sys/eyebrows/{brow}/*.png')[0]; tx = load(f, 512)
    lo = p[:, :2].min(0) - .1; hi = p[:, :2].max(0) + .1; s = W / (hi[0] - lo[0]); H = int((hi[1] - lo[1]) * s)
    px = np.stack([(p[t[:, :, 0]][:, :, 0] - lo[0]) * s, (p[t[:, :, 0]][:, :, 1] - lo[1]) * s], -1)
    uv, ok = raster(px, c.vt[t[:, :, 1]], W, H)
    u = np.clip((uv[..., 0] * 511).astype(int), 0, 511); w = np.clip(((1 - uv[..., 1]) * 511).astype(int), 0, 511)
    return tx[w, u, 3] * ok, lo, s

_um = {}
def uvmask(n):
    """Zones du visage (lèvres, paupières, oreilles) fournies avec le corps de base."""
    if n not in _um:
        im = Image.open(f'{m.data}/textures/mpfb_{n}.jpg').convert('L'); N = im.size[0]
        _um[n] = np.asarray(im.crop((int(HU[0] * N), int((1 - HV[1]) * N), int(HU[1] * N), int((1 - HV[0]) * N))).resize((HW, HH), Image.LANCZOS), float) / 255
    return _um[n]

def skin_head(name, src, v, sex, brow, lips=None, lipk=.6, lids=0., write=True, grey=0., beard=0., bald=0., soften=.0):
    """Carte de peau relative : 1 = teinte moyenne de la personne (la couleur vient de l'invité)."""
    im = Image.open(glob.glob(f'{R}/sys/skins/{src}/*.png')[0]).convert('RGB'); N = im.size[0]
    box = (int(HU[0] * N), int((1 - HV[1]) * N), int(HU[1] * N), int((1 - HV[0]) * N))
    lin = srgb2lin(np.asarray(im.crop(box).resize((HW, HH), Image.LANCZOS), float) / 255)
    pos, ok = raster(head_px(m.vt[headtris[:, :, 1]]), v[headtris[:, :, 0]], HW, HH)
    lum = lin @ [.2126, .7152, .0722]
    y0, y1 = 6.3, 8.6 if sex == 'F' else 8.6
    dy = v[ring, 1].mean() - base['F'][ring, 1].mean()
    X, Y, Z = pos[..., 0], pos[..., 1] - dy, pos[..., 2]
    neck = ok & (Y > 6.35) & (Y < 6.75); face = ok & (Y > 7) & (Y < 7.7) & (Z > .9) & (abs(X) > .25)
    mean = np.median(lin[face], 0) * .75 + np.median(lin[neck], 0) * .25
    rel = lin / mean
    hair = smooth(.62, .3, rel @ [.2126, .7152, .0722]) if False else 1 - smooth(.28, .62, blur(np.repeat((rel @ [.2126, .7152, .0722])[..., None], 1, 2) * .5, 2)[..., 0] * 2)
    hair = hair * ok * ((Y > 8.0) | (Z < .75)) * (Y > 6.5) * (1 - uvmask('ears'))
    # Trous de la chevelure peinte (sommet du crâne) : même teinte que les cheveux autour.
    dense = ok & (Y > 7.4) & (blur(hair, 14) / np.maximum(blur(ok.astype(float), 14), .05) > .7); lr = rel @ [.2126, .7152, .0722]
    if dense.any():
        tone = np.median(rel[dense], 0); lt = np.median(lr[dense]); hole = blur((dense & (lr > lt * 1.22)).astype(float), 3); hole = np.clip(hole * 3, 0, 1) * dense
        rel = rel * (1 - hole[..., None]) + tone * (1 + (np.random.default_rng(4).random((HH, HW, 1)) - .5) * .35) * hole[..., None]; hair = np.maximum(hair, hole)
    # Teintes : un peu moins de contraste, jamais plus de deux fois la moyenne.
    rel = np.where(hair[..., None] > .5, rel, 1 + (rel - 1) * (1 - soften))
    if grey > 0:
        g = np.clip(.55 + (rel @ [.2126, .7152, .0722])[..., None] * 1.2, 0, 1.6) * np.array([.8, 1.05, 1.35])
        rel = rel * (1 - hair[..., None] * grey) + g * hair[..., None] * grey
    if bald > 0:
        rel = rel * (1 - hair[..., None] * bald) + np.array([1.02, 1, 1]) * hair[..., None] * bald
    # Sourcils
    a, lo, s = brow_alpha(v, brow)
    ix = np.clip(((X - lo[0]) * s).astype(int), 0, a.shape[1] - 1); iy = np.clip(((pos[..., 1] - lo[1]) * s).astype(int), 0, a.shape[0] - 1)
    inb = ok & (X > lo[0]) & (X < lo[0] + a.shape[1] / s) & (pos[..., 1] > lo[1]) & (pos[..., 1] < lo[1] + a.shape[0] / s) & (Z > .8)
    ba = a[iy, ix] * inb * .92
    browc = np.array([.16, .15, .15]) if grey < .5 else np.array([.7, .8, 1.])
    rel = rel * (1 - ba[..., None]) + browc * ba[..., None]
    # Lèvres : la bouche est l'endroit le plus rouge du visage, on l'accentue.
    if lips is not None:
        k = uvmask('lips')[..., None] * lipk; l = (rel @ [.2126, .7152, .0722])[..., None]
        rel = rel * (1 - k) + np.array(lips) * np.clip(.55 + .45 * l, 0, 1.5) * k
    if lids > 0:
        k = uvmask('eyelids')[..., None] * lids * ok[..., None]; rel = rel * (1 - k * np.array([.45, .55, .5]))
    if beard > 0:
        rng = np.random.default_rng(3)
        L = ok & (uvmask('lips') > .5); lw = np.percentile(abs(X[L]), 99); mid = L & (abs(X) < .12); top = np.percentile(Y[mid], 98); bot = np.percentile(Y[mid], 2); cy = (top + bot) / 2
        ax = abs(X) / lw
        line = np.interp(ax, [0, .7, 1.1, 1.5, 1.8, 2.2], [bot - .06, bot - .03, cy + .02, cy + .28, cy + .6, cy + .75])
        b = 1 - smooth(line - .05, line + .06, Y)
        goat = (1 - smooth(1.12, 1.3, ax)) * smooth(.95, 1.08, ax) * smooth(bot - .1, bot, Y) * (1 - smooth(top + .12, top + .2, Y))
        mus = (1 - smooth(1.0, 1.25, ax)) * smooth(top - .01, top + .03, Y) * (1 - smooth(top + .13 - .05 * ax, top + .2 - .05 * ax, Y))
        b = np.maximum(b, goat)
        b = np.maximum(b, mus) * smooth(6.6, 6.72, Y) * smooth(.12, .34, Z) * ok * (1 - uvmask('ears')) * (1 - uvmask('lips'))
        n = blur(rng.random((HH, HW))[..., None], .7)[..., 0]
        b = b * beard * np.clip(.75 + (n - .5) * 2.4, 0, 1)
        rel = rel * (1 - b[..., None]) + np.array([.17, .16, .16]) * b[..., None]
    # Jonction avec le corps : la peau redevient unie.
    j = 1 - smooth(6.45, 6.95, Y); rel = rel * (1 - j[..., None] * ok[..., None]) + j[..., None] * ok[..., None]
    rel[~ok] = np.array([1., 1, 1])
    # Débord : les bords des îlots reprennent la couleur voisine.
    enc = lin2srgb(np.clip(rel, 0, 2) / 2)
    e2 = enc.copy(); wgt = ok.astype(float)
    for r in (2, 5, 9):
        num = blur(enc * ok[..., None], r); den = blur(wgt, r)
        fill = (~ok) & (den > .02); e2[fill] = np.where(True, (num / np.maximum(den, 1e-3)[..., None]), 0)[fill] if r == 2 else np.where((e2[fill] == enc[fill]), (num / np.maximum(den, 1e-3)[..., None])[fill], e2[fill])
    e2[:EYE, :EYE] = lin2srgb(srgb2lin(eye_texture()) * .9 / 2)
    if write: save('tete-' + name, e2, 80)
    return hair, (X, Y, Z, ok)

# ---------------------------------------------------------------- pièces de maillage
Z_SKIN, Z_OUT, Z_BOT, Z_HAIR, Z_EYE, Z_LEATHER, Z_ACC, Z_PLAIN = range(8)
class Mesh:
    def __init__(self): self.p = []; self.n = []; self.uv = []; self.z = []; self.w = []; self.t = []; self.c = 0
    def add(self, v, n, vt, tris, zone, W):
        """tris : n×3×2 (sommet, uv). Les sommets sont dédoublés aux coutures."""
        if len(tris) == 0: return
        key = tris.reshape(-1, 2); u, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1)
        self.p.append(v[u[:, 0]]); self.n.append(n[u[:, 0]]); self.uv.append(vt[u[:, 1]])
        z = zone[u[:, 0]] if isinstance(zone, np.ndarray) else np.full(len(u), zone)
        self.z.append(z); self.w.append(W[u[:, 0]]); self.t.append(inv.reshape(-1, 3) + self.c); self.c += len(u)
    def write(self, name, sex, meta):
        p, n, uv, z, w, t = (np.concatenate(x) for x in (self.p, self.n, self.uv, self.z, self.w, self.t))
        p = (p - [0, FLOOR[sex], 0]) * .1
        w = w.copy(); w[:, m.bi['pelvis']] += w[:, m.bi['Root']]; w = np.delete(w, m.bi['Root'], 1)
        idx = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, idx, 1); ww = ww / ww.sum(1, keepdims=True)
        q = np.floor(ww * 255 + .5).astype(int); q[:, 0] += 255 - q.sum(1)
        with open(f'{OUT}/{name}.hi', 'wb') as f:
            for a, ty in ((p, '<f4'), (n, '<f4'), (uv, '<f4'), (z, '<f4'), (idx, 'u1'), (q, 'u1'), (t, '<u4')): f.write(a.astype(ty).tobytes())
        json.dump({'v': len(p), 't': len(t), 'sex': sex, **meta}, open(f'{OUT}/{name}.json', 'w'))
        print(name, 'sommets', len(p), 'triangles', len(t))

def add_eyes(M, v):
    e = Clothes(R + '/sys/eyes/low-poly/low-poly.mhclo'); p = e.fit(v); t = triangulate(e.faces)
    vt = e.vt.copy(); vt[:, 0] = vt[:, 0] * EYE / HW; vt[:, 1] = 1 - (1 - vt[:, 1]) * EYE / HH
    M.add(p, vertex_normals(p, t[:, :, 0]), vt, t, Z_EYE, e.weights(m.W))

def add_lashes(M, v):
    """Cils : un trait fin le long des paupières, à partir des bandes d'aide du corps de base."""
    for g, k in (('helper-l-eyelashes-1', .5), ('helper-r-eyelashes-1', .5), ('helper-l-eyelashes-2', .5), ('helper-r-eyelashes-2', .5)):
        t = triangulate(m.groups[g]); ids = np.unique(t[:, :, 0]); q = v.copy(); lid = v[:13380]
        near = lid[(canonY[:13380] > 7.3) & (canonY[:13380] < 7.9)]
        for i in ids:
            d = np.linalg.norm(near - v[i], axis=1); j = np.argmin(d); q[i] = near[j] + (v[i] - near[j]) * k + [0, 0, .006]
        M.add(q, vertex_normals(q, t[:, :, 0]), m.vt, t, Z_LEATHER, m.W)

def head_weights(n): w = np.zeros((n, len(m.bone_names))); w[:, m.bi['head']] = 1; return w

HAIRS = {}
def hair_texture(name, path, size=512, lift=1.0, only_alpha=None):
    """Coiffure : luminance relative (la couleur vient de l'invité) et transparence."""
    if name in HAIRS: return
    HAIRS[name] = 1
    a = load(path, size); l = srgb2lin(a[..., :3]) @ [.2126, .7152, .0722]; op = a[..., 3] > .5
    r = np.clip(l / max(np.median(l[op]), 1e-4) * .5 * lift, 0, 1) ** .5     # racine : garde les mèches sombres
    out = np.stack([r, r, r, a[..., 3]], -1); save('coiffure-' + name, out, 78)

def grid(nu, nv, fn):
    """Surface paramétrée (u fait le tour)."""
    p = np.array([[fn(i / nu, j / (nv - 1)) for i in range(nu + 1)] for j in range(nv)]).reshape(-1, 3)
    uv = np.array([[i / nu, j / (nv - 1)] for j in range(nv) for i in range(nu + 1)], float)
    t = []
    for j in range(nv - 1):
        for i in range(nu):
            a = j * (nu + 1) + i; b = a + 1; c = a + nu + 1; d = c + 1
            t += [(a, b, d), (a, d, c)]
    return p, uv, np.array(t)
def add_surface(M, p, uv, t, zone, W=None, weld=True):
    n = vertex_normals(p, t)
    if weld:   # couture du tour : mêmes normales
        _, inv = np.unique(np.round(p, 4), axis=0, return_inverse=True); inv = inv.reshape(-1); s = np.zeros((inv.max() + 1, 3)); np.add.at(s, inv, n); n = s[inv]; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    M.add(p, n, uv, np.stack([t, t], -1), zone, head_weights(len(p)) if W is None else W)

def head_frame(v):
    """Centre et demi-axes du crâne."""
    y = canonY; c = (y[:13380] > 7.55); p = v[:13380][c]; lo, hi = p.min(0), p.max(0)
    cen = (lo + hi) / 2; cen[1] = hi[1] - (hi[1] - lo[1]) * .95; r = (hi - lo) / 2; r[1] = hi[1] - cen[1]
    return cen, r

def scalp_radius(v):
    """Distance du crâne au centre, par direction (sert à poser foulards et toques)."""
    cen, r = head_frame(v); q = v[:13380][canonY[:13380] > 7.0] - cen; d = np.linalg.norm(q, axis=1); u = q / d[:, None]
    def f(dirv):
        c = u @ dirv; k = np.exp((c - 1) * 260); return (k * d).sum() / max(k.sum(), 1e-9)
    return cen, f

def headwrap(M, v):
    cen, rad = scalp_radius(v)
    def rim(a):   # haut sur le front, sur le haut des oreilles, bas sur la nuque
        f = np.cos(a); return .06 + .40 * max(f, 0) ** 1.4 - .34 * max(-f, 0)
    def fn(u, w):
        a = u * 2 * np.pi; lo = rim(a); el = lo + (np.pi / 2 - lo) * w ** .9; aa = abs(((a + np.pi) % (2 * np.pi)) - np.pi)
        d = np.array([np.sin(a) * np.cos(el), np.sin(el), np.cos(a) * np.cos(el)]); r = rad(d)
        s = w * 3.7 + aa * 1.15 + (.5 if np.sin(a) > 0 else 0); pl = abs(np.sin(s * np.pi)) ** .6      # plis en V
        edge = smooth(0, .10, w); top = 1 - smooth(.72, 1, w)
        puff = .07 + edge * (.11 + .27 * np.sin(np.pi * min(w, 1) ** .8)) * (1 + .35 * (1 - np.cos(a)) * .5)
        q = cen + d * (r + puff + .05 - .13 * (1 - pl) * edge * (.35 + .65 * top))
        q[1] += .30 * smooth(.25, .95, w); q[2] -= .20 * smooth(.2, .9, w)
        if w <= 0: q = cen + d * (r + .03)
        return q
    p, uv, t = grid(72, 20, fn); add_surface(M, p, uv, t, Z_PLAIN)
    # Le lien : une bande qui serre le tissu au-dessus du front, et son pan rabattu sur le côté.
    a0 = .62; el = .86; d = np.array([np.sin(a0) * np.cos(el), np.sin(el), np.cos(a0) * np.cos(el)]); o = cen + d * (rad(d) + .34) + [0, .06, -.04]
    side = np.array([np.cos(a0), .25, -np.sin(a0)]); side /= np.linalg.norm(side); up = np.cross(d, side)
    def rose(u, w):   # rosette de tissu enroulé
        b = u * 2 * np.pi; r = .06 + .36 * w; lift = .20 * np.cos(w * np.pi * .5) + .06 * np.sin(b * 3 + w * 9)
        return o + side * r * np.cos(b) + up * r * np.sin(b) * .85 + d * lift
    p, uv, t = grid(24, 7, rose); add_surface(M, p, uv, t, Z_PLAIN)

def toque(M, v):
    cen, rad = scalp_radius(v)
    def fn(u, w):
        a = u * 2 * np.pi; f = np.cos(a); lo = .20 + .32 * max(f, 0) - .10 * max(-f, 0)
        d = np.array([np.sin(a) * np.cos(lo), np.sin(lo), np.cos(a) * np.cos(lo)]); b = cen + d * (rad(d) + .05)
        top = 1.30
        if w < .62:
            k = w / .62; y = b[1] + (cen[1] + top - b[1]) * k; s = 1 + .02 * k; bulk = .05 * np.sin(np.pi * k)
            dd = np.array([d[0], 0, d[2]]); dd /= np.linalg.norm(dd); q = b.copy(); q[1] = y
            r0 = np.hypot(b[0] - cen[0], b[2] - cen[2]); r = r0 * (1 - .10 * k ** 2) + bulk
            return np.array([cen[0] + dd[0] * r, y, cen[2] + dd[2] * r])
        k = (w - .62) / .38; dd = np.array([d[0], 0, d[2]]); dd /= np.linalg.norm(dd); r0 = np.hypot(b[0] - cen[0], b[2] - cen[2]) * .9
        r = r0 * (1 - k); return np.array([cen[0] + dd[0] * r, cen[1] + top + .10 * np.sin(k * np.pi / 2), cen[2] + dd[2] * r])
    p, uv, t = grid(40, 13, fn); add_surface(M, p, uv, t, Z_PLAIN)

def earrings(M, v):
    lobes = []
    for s in (1, -1):
        e = v[:13380][(canonY[:13380] > 7.0) & (canonY[:13380] < 7.45) & (np.sign(v[:13380, 0]) == s) & (v[:13380, 2] < .45) & (v[:13380, 2] > -.5)]
        e = e[np.argsort(-abs(e[:, 0]))[:60]]; k = e[np.argmin(e[:, 1])]; lobes.append(k)
    for k in lobes:
        c = k + [np.sign(k[0]) * .02, -.16, 0]
        def hoop(u, w):
            a = u * 2 * np.pi; b = w * 2 * np.pi; r = .15 + .018 * np.cos(b); return c + np.array([.018 * np.sin(b), r * np.sin(a), r * np.cos(a)])
        p, uv, t = grid(14, 5, hoop); add_surface(M, p, uv, t, Z_ACC)

def make_head(name, sex, skin, extra, hair=None, volume=0., wrap=None, rings=False, shape_kw=None, greyshell=False, hairscale=None):
    if ONLY and name not in ONLY: return
    v = head_variant(sex, extra, **(shape_kw or {}))
    src, sk = SKINS[skin]; h, (_, _, _, ok) = skin_head(skin, src, v, sex, write=False, **sk)
    vv = v.copy(); M = Mesh()
    ht = headtris
    if volume > 0:
        # Cheveux crépus : le cuir chevelu prend du volume, en gardant la texture peinte.
        hb = blur(h, 6) / np.maximum(blur(ok.astype(float), 6), .05); px = head_px(m.vt); acc = np.zeros(len(v)); cnt = np.zeros(len(v))
        for vi, ti in ht.reshape(-1, 2):
            x, y = px[ti]; acc[vi] += hb[min(max(int(y), 0), HH - 1), min(max(int(x), 0), HW - 1)]; cnt[vi] += 1
        k = acc / np.maximum(cnt, 1); k = smooth(.35, .95, k)
        n = vertex_normals(v, bodyTris); up = np.clip((canonY - 7.3) / 1.0, 0, 1)
        vv = v + n * (k * volume * (.35 + .65 * up))[:, None]
    tr = ht[:, :, 0]; n = vertex_normals(vv, bodyTris); n[ring] = canonN[sex][ring]
    M.add(vv, n, head_uv(m.vt), np.concatenate([ht, lowtris]), Z_SKIN, m.W)
    add_eyes(M, vv); tex = None
    if greyshell:   # cheveux blancs : une fine épaisseur teintée à part, la peau ne peut pas les éclaircir assez
        rngh = np.random.default_rng(5); hm = blur(h, 2); nz = blur(rngh.random((HH, HW))[..., None], .8)[..., 0]
        al = (hm > .35 + (nz - .5) * 1.6).astype(float); lm = np.clip(.62 + (nz - .5) * 1.1, 0, 1)
        save('coiffure-crepue', np.stack([lm, lm, lm, blur(al, .6)], -1)[::2, ::2], 70); tex = 'coiffure-crepue'
        px = head_px(m.vt[ht[:, :, 1]]).mean(1).astype(int); on = blur(h, 8)[np.clip(px[:, 1], 0, HH - 1), np.clip(px[:, 0], 0, HW - 1)] > .12
        M.add(vv + n * .045, n, head_uv(m.vt), ht[on], Z_HAIR, m.W)
    if sex == 'F': add_lashes(M, vv)
    if hair:
        c = Clothes(glob.glob(f'{R}/{hair}*/*.mhclo')[0]); p = c.fit(vv); t = triangulate(c.faces)
        if hairscale: cen, _ = head_frame(vv); p = cen + (p - cen) * hairscale
        mat = open(c.dir + '/' + c.material, errors='ignore').read(); d = re.search(r'diffuseTexture\s+(.+)', mat).group(1).strip()
        key = name.split('-', 1)[1]; hair_texture(key, c.dir + '/' + d); tex = 'coiffure-' + key
        W = c.weights(m.W); wh = W.copy(); below = np.clip((canonY[ring].mean() + (v[ring, 1].mean() - base['F'][ring, 1].mean()) + .6 - p[:, 1]) / .8, 0, 1)
        W = W * .5 + .5 * head_weights(len(p)) if False else wh
        M.add(p, vertex_normals(p, t[:, :, 0]), c.vt, t, Z_HAIR, W)
    if wrap == 'gele': headwrap(M, vv)
    if wrap == 'toque': toque(M, vv)
    if rings: earrings(M, vv)
    M.write(name, sex, {'kind': 'tete', 'mapA': 'tete-' + skin, 'mapB': tex})

# ---------------------------------------------------------------- tenues
def relief(path, size, k):
    """Plis : le relief du tissu devient une ombre douce venue du haut."""
    a = load(path, size); return 1 + k * ((a[..., 1] - .5) * 2) + k * .5 * ((a[..., 0] - .5) * 2)

def wax(size, seed, cells=9):
    """Motif façon pagne wax : médaillons et feuilles, deux teintes, raccord parfait."""
    N = size; y, x = np.mgrid[0:N, 0:N] / N * cells; u = x - np.floor(x) - .5; w = y - np.floor(y) - .5
    odd = (np.floor(x) + np.floor(y)) % 2; r = np.hypot(u, w); a = np.arctan2(w, u)
    petals = (r < .40 * (.62 + .38 * np.cos(a * 8) ** 2)) & (r > .13); core = r < .085; halo = abs(r - .455) < .022
    A = petals | core | halo
    q = np.maximum(abs(u), abs(w)); rot = abs(u) + abs(w)
    B = (abs(rot - .36) < .05) | (rot < .14) | ((abs(rot - .55) < .02))
    return np.where(odd > 0, A, B).astype(float)

def cloth_map(name, rgb, prim, acc, lumref=None, shade=None, size=1024, contrast=1.0, small=768, quality=58):
    lin = srgb2lin(rgb) @ [.2126, .7152, .0722]; out = np.ones_like(lin)
    neu = 1 - prim - acc
    for w in (prim, acc, neu):
        s = w > .5
        if s.sum() > 50: out[s] = lin[s] / max(np.median(lin[s]), 1e-4)
    out = np.clip(1 + (out - 1) * contrast, .25, 1.9)
    if shade is not None: out = out * np.clip(shade, .35, 1.6)
    a = np.stack([np.clip(out / 2, 0, 1), prim, acc], -1)
    if small: a = np.asarray(Image.fromarray((a * 255).astype('uint8')).resize((small, small), Image.LANCZOS), float) / 255
    save('tenue-' + name, a, quality)

def want(n): return not ONLY or n in ONLY
def want_map(name, *a, **k):
    if want(name): cloth_map(name, *a, **k)

def comp_ids(c):
    par = list(range(c.nobj))
    def find(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    for f in c.faces:
        for p in f[1:]: par[find(p[0])] = find(f[0][0])
    return np.array([find(i) for i in range(c.nobj)])

EXPOSED = []   # triangles de peau visibles (bras, mains, jambes) pour la carte de peau du corps
def worn(c, v, keep):
    t = triangulate(c.faces); return (t[keep(c, c.fit(v), t)] if keep else t)[:, :, 0]

TUCK = [None]
def uncovered(v, faces, cloths, reach, tris=None):
    """Retire la peau cachée juste sous le tissu : rien à dessiner, et rien qui dépasse quand on allège."""
    n = vertex_normals(v, bodyTris if tris is None else tris); ids = np.array(sorted({p[0] for f in faces for p in f if abs(v[p[0], 0]) < 2.9})); hid = np.zeros(len(v), bool)
    for p, t in cloths:
        A, B, C = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]; ce = (A + B + C) / 3
        for i in ids:
            o = v[i] - n[i] * .08; k = np.abs(ce - o).max(1) < reach + .5
            if not k.any(): continue
            e1, e2 = B[k] - A[k], C[k] - A[k]; h = np.cross(n[i], e2); a = (e1 * h).sum(1); ok = abs(a) > 1e-9; a = np.where(ok, a, 1)
            s = o - A[k]; u = (s * h).sum(1) / a; q = np.cross(s, e1); w = (q @ n[i]) / a; d = (e2 * q).sum(1) / a
            if (ok & (u >= -.02) & (w >= -.02) & (u + w <= 1.02) & (d > 0) & (d < reach + .08)).any(): hid[i] = True
    # une face n'est retirée que si elle et ses voisines sont cachées : la peau file un peu sous le bord du tissu
    near = np.zeros(len(v), bool)
    for f in faces:
        if not all(hid[p[0]] for p in f): near[[p[0] for p in f]] = True
    TUCK[0] = hid
    return [f for f in faces if not (all(hid[p[0]] for p in f) and not any(near[p[0]] for p in f))]

def make_body(name, sex, pieces, kw=None, shoes=None, shoezone=Z_LEATHER, extra=None, lift=.0, bare=None, cover=.5):
    """pieces : (dossier, zone(c, p) -> zones par sommet, filtre des faces)."""
    v = v0 = body_variant(sex, **(kw or {})); M = Mesh(); dele = set(); L = []
    for path, zone, keep in pieces + ([(shoes, lambda c, p: shoezone, None)] if shoes else []):
        c = Clothes(glob.glob(f'{R}/{path}*/*.mhclo')[0]); dele |= c.deleted; L.append((c, zone, keep))
    if bare: dele = {i for i in dele if i >= 13380 or not bare(v[i])}
    kf = [f for f, h in zip(bodyfaces, isHead) if not h and not any(p[0] in dele for p in f)]
    if cover: kf = uncovered(v, kf, [(c.fit(v), worn(c, v, k)) for c, _, k in (L[:-1] if shoes else L)], cover)
    if cover: hid = TUCK[0].copy(); hid[ring] = False; v = v - vertex_normals(v, bodyTris) * (hid[:, None] * .09)      # la peau restante rentre sous le tissu
    kt = triangulate(kf); EXPOSED.append(kt)
    if ONLY and name not in ONLY: return
    n = vertex_normals(v, bodyTris); n[ring] = canonN[sex][ring]
    M.add(v, n, m.vt, kt, Z_SKIN, m.W)
    for c, zone, keep in L:
        p = c.fit(v0); t = triangulate(c.faces)
        if keep: t = t[keep(c, p, t)]
        W = c.weights(m.W); z = zone(c, p)
        # Pantalon sous la veste : rien à dessiner, et rien qui la transperce une fois assis.
        if isinstance(z, np.ndarray) and (z == Z_BOT).any() and (z == Z_OUT).any():
            low = z[t[:, 0, 0]] == Z_BOT; under = {tuple(q[:, 0]) for q in triangulate(uncovered(p, [[tuple(k) for k in q] for q in t[low]], [(p, t[~low][:, :, 0])], .35, t[:, :, 0]))}
            t = np.array([q for q, l in zip(t, low) if not l or tuple(q[:, 0]) in under])
        if extra and c is L[0][0]: p, W = extra(c, p, W, v)
        nn = vertex_normals(p, t[:, :, 0]); M.add(p + nn * lift, nn, c.vt, t, z, W)
    M.write(name, sex, {'kind': 'corps', 'mapA': 'peau-corps', 'mapB': 'tenue-' + name})

def suit_zone(c, p):
    ids = comp_ids(c); z = np.full(len(p), Z_OUT)
    for i in np.unique(ids):
        s = ids == i; lo, hi = p[s].min(0), p[s].max(0)
        if hi[1] < 3.3 and lo[1] < -2.5 and hi[0] - lo[0] > 3: z[s] = Z_BOT
    return z
def drop_comp(test):
    def f(c, p, t):
        ids = comp_ids(c); bad = {i for i in np.unique(ids) if test(p[ids == i].min(0), p[ids == i].max(0), (ids == i).sum())}
        return np.array([ids[x] not in bad for x in t[:, 0, 0]])
    return f
SMALL = drop_comp(lambda lo, hi, n: (hi - lo).max() < .4 and n != 349)      # boutons : peints par la texture ou invisibles

def suit_maps(name, tex, norm=None, tie='red', contrast=.55):
    a = load(tex, 1024, True)[..., :3]; lum = a.mean(-1); sat = a.max(-1) - a.min(-1)
    shirt = (lum > .62) & (sat < .25 + (tie == 'female') * .1) if tie != 'female' else (lum > .75) & (sat < .2)
    if tie == 'red': acc = (a[..., 0] > a[..., 1] * 1.5) & (a[..., 0] > .45)
    elif tie == 'bow': acc = (a[..., 2] > a[..., 1] * 1.12) & (sat > .08) & (np.mgrid[0:1024, 0:1024][1] > 820) & (np.mgrid[0:1024, 0:1024][0] > 225) & (np.mgrid[0:1024, 0:1024][0] < 440)
    else: acc = np.zeros_like(shirt); Y, X = np.mgrid[0:1024, 0:1024] / 1024; acc = (X > .82) & (Y < .28); shirt |= (X > .55) & (Y < .55) & (lum > .7) & ~acc
    acc = blur(acc.astype(float), 1); shirt = np.clip(blur(shirt.astype(float), 1), 0, 1 - acc); prim = 1 - acc - shirt
    cloth_map(name, a, (prim > .5).astype(float), (acc > .5).astype(float), shade=relief(norm, 1024, .55) if norm else None, contrast=contrast)

if __name__ == '__main__':
    D = R + '/dress01/clothes/'; SU = R + '/suits01/clothes/'
    out = lambda c, p: Z_OUT
    make_body('m-costume', 'M', [('suits01/clothes/toigo_male_suit_3', suit_zone, SMALL)], shoes='sys/clothes/shoes03')
    make_body('m-smoking', 'M', [('suits01/clothes/toigo_suit_with_jacket', suit_zone, SMALL)], kw={'weight': .62}, shoes='sys/clothes/shoes03')
    def robe_h(c, p, W, v): return p, W
    nobelt = drop_comp(lambda lo, hi, n: hi[0] - lo[0] < 4 and hi[1] < 3.6)
    trousers = drop_comp(lambda lo, hi, n: not (hi[1] < 3.4 and lo[1] < -6))
    make_body('m-boubou', 'M', [('dress01/clothes/mindfront_kimono', out, nobelt), ('suits01/clothes/toigo_male_suit_3', suit_zone, trousers)], kw={'weight': .68}, shoes='sys/clothes/shoes03', bare=lambda q: abs(q[0]) < 1.5 and q[1] > 3.2 and q[2] > -.2)
    make_body('f-robe', 'F', [('dress01/clothes/toigo_halter_dress_midi', out, None)], lift=.035, cover=2.2, shoes='shoes01/clothes/toigo_mj_cloth_shoes', shoezone=Z_ACC)
    make_body('f-evasee', 'F', [('dress01/clothes/toigo_camisole', out, None)], lift=.05, cover=2.6, shoes='shoes01/clothes/toigo_mj_cloth_shoes', shoezone=Z_ACC)
    make_body('f-tunique', 'F', [('dress01/clothes/wdg', out, None)], lift=.03, cover=1.6, kw={'weight': .66}, shoes='shoes01/clothes/toigo_mj_cloth_shoes', shoezone=Z_ACC)
    make_body('f-tailleur', 'F', [('suits01/clothes/toigo_female_suit_2', suit_zone, SMALL)], shoes='shoes01/clothes/toigo_mj_cloth_shoes', shoezone=Z_LEATHER)
    make_body('f-boubou', 'F', [('dress01/clothes/mindfront_kimono', out, None)], kw={'weight': .70}, shoes='shoes01/clothes/toigo_mj_cloth_shoes', shoezone=Z_ACC)

    # Cartes des tenues
    N = 1024
    if want('m-costume'): suit_maps('m-costume', SU + 'toigo_male_suit_3/NewSuit3.png', SU + 'toigo_male_suit_3/NewSuit3-norm.png')
    if want('m-smoking'): suit_maps('m-smoking', glob.glob(SU + 'toigo_suit_with_jacket*/SuitBowtie-diff2.png')[0], None, 'bow', .3)
    if want('f-tailleur'): suit_maps('f-tailleur', SU + 'toigo_female_suit_2/Fsuit2.png', SU + 'toigo_female_suit_2/Fsuit2-norm.png', 'female')
    k = load(D + 'mindfront_kimono/F_Kimono_COL.png', N)[..., :3]; sh = relief(D + 'mindfront_kimono/F_Kimono_NRM.png', N, .8)
    band = ((k[..., 1] > .69) & (k[..., 0] > .8)).astype(float)
    want_map('m-boubou', np.ones_like(k) * .6, 1 - band, band, shade=sh)
    w = wax(N, 1, 14); w = np.where(band > .5, 1 - w, w); want_map('f-boubou', np.ones_like(k) * .6, 1 - w, w, shade=sh)
    y, x = np.mgrid[0:N, 0:N] / N
    d = load(D + 'toigo_halter_dress_midi/DressClothUV.png', N)[..., :3]
    fold = 1 + .10 * np.sin(x * 2 * np.pi * 19 + 1.5 * np.sin(y * 9)) * smooth(.35, .9, y)
    want_map('f-robe', np.ones_like(d) * .6, np.ones((N, N)), np.zeros((N, N)), shade=fold)
    d = load(glob.glob(D + 'toigo_camisole*/CamisoleDressUV.png')[0], N)[..., :3]; l = d.mean(-1); fl = (l > .52).astype(float) * .55
    want_map('f-evasee', np.ones_like(d) * .6, 1 - fl, fl)
    d = load(D + 'wdg_mycenaean_tunic/Mycenaean_Tunic_texture.png', N)[..., :3]; line = (blur((d.mean(-1) < .5).astype(float), 1.5) > .4).astype(float)
    w = wax(N, 2, 24); a = np.maximum(line, w * .9); want_map('f-tunique', np.ones_like(d) * .6, 1 - a, a)

    # Peau du corps : seulement ce que les tenues laissent voir.
    if not ONLY or 'peau' in ONLY:
        N = 1024; t = np.concatenate(EXPOSED); t = t[(canonY[t[:, :, 0]] < 5.9).any(1)]
        im = srgb2lin(load(glob.glob(R + '/sys/skins/young_african_female/*.png')[0], N)[..., :3])
        px = np.stack([m.vt[t[:, :, 1]][:, :, 0] * N, (1 - m.vt[t[:, :, 1]][:, :, 1]) * N], -1)
        pos, ok = raster(px, base['F'][t[:, :, 0]], N, N)
        limb = ok & ((abs(pos[..., 0]) > 2.1) | (pos[..., 1] < -3.2)); torso = ok & ~limb
        mean = np.median(im[limb & (abs(pos[..., 0]) > 2.3) & (pos[..., 1] > 1)], 0); rel = im / mean
        wl = smooth(1.9, 2.6, abs(pos[..., 0])) + smooth(-3.0, -4.0, pos[..., 1]); wl = np.clip(wl, 0, 1)[..., None] * ok[..., None]
        rel = 1 + (np.clip(rel, .5, 1.75) - 1) * wl
        save('peau-corps', lin2srgb(rel / 2), 80)

    HF = lambda **k: {**FACE_F, **k}
    HM = lambda **k: {**FACE_M, **k}
    # Peaux partagées par plusieurs têtes
    NAT, RED, PLUM = [1.25, .72, .72], [2.0, .42, .45], [1.35, .45, .62]
    SKINS = {
        'f-jeune': ('young_african_female', dict(brow='eyebrow001', lips=NAT, lipk=.5, lids=.25)),
        'f-fete': ('young_african_female', dict(brow='eyebrow002', lips=RED, lipk=.75, lids=.6)),
        'f-mure': ('middleage_african_female', dict(brow='eyebrow001', lips=PLUM, lipk=.65, lids=.4)),
        'm-jeune': ('young_african_male', dict(lips=NAT, lipk=.3, brow='eyebrow010')),
        'm-barbe': ('young_african_male', dict(lips=NAT, lipk=.3, brow='eyebrow011', beard=.9)),
        'm-mur': ('middleage_african_male', dict(lips=NAT, lipk=.3, brow='eyebrow012', beard=.4)),
        'm-ancien': ('old_african_male', dict(lips=NAT, lipk=.3, brow='eyebrow012', grey=.85)),
    }
    for k, (src, a) in SKINS.items():
        if not ONLY or 'p:' + k in ONLY: skin_head(k, src, head_variant('F' if k[0] == 'f' else 'M', FACE_F if k[0] == 'f' else FACE_M), 'F' if k[0] == 'f' else 'M', **a)
    hs = 'sys/hair/'; h1 = 'hair01/hair/'
    make_head('f-naturel', 'F', 'f-fete', HF(), volume=.16, rings=True)
    make_head('f-afro', 'F', 'f-jeune', HF(**{'nose/nose-scale-horiz-decr': .2, 'mouth/mouth-lowerlip-volume-incr': .6, 'head/head-round': .4, 'head/head-oval': .2}), volume=.62, rings=True)
    make_head('f-carre', 'F', 'f-fete', HF(**{'cheek/l-cheek-bones-incr': .5, 'cheek/r-cheek-bones-incr': .5, 'nose/nose-scale-horiz-decr': .7}), hair=h1 + 'toigo_curled_under_bob')
    make_head('f-long', 'F', 'f-jeune', HF(**{'chin/chin-triangle': .5, 'nose/nose-scale-vert-decr': .5}), hair=hs + 'long01', shape_kw={'african': .8})
    make_head('f-chignon', 'F', 'f-fete', HF(**{'head/head-oval': .9, 'eyes/l-eye-corner2-up': .5, 'eyes/r-eye-corner2-up': .5}), hair=h1 + 'rehmanpolanski', rings=True)
    make_head('f-tresses', 'F', 'f-jeune', HF(**{'head/head-round': .5, 'head/head-oval': .2, 'mouth/mouth-scale-horiz-incr': .3}), hair=hs + 'braid01', rings=True)
    make_head('f-foulard', 'F', 'f-mure', HF(**{'head/head-fat-incr': .5, 'head/head-oval': .2, 'head/head-round': .3}), wrap='gele', rings=True, shape_kw={'old': .12})
    make_head('m-ras', 'M', 'm-jeune', HM(), volume=.05)
    make_head('m-barbe', 'M', 'm-barbe', HM(**{'chin/chin-width-incr': .4, 'head/head-square': .3}), volume=.10)
    make_head('m-boucles', 'M', 'm-jeune', HM(**{'head/head-oval': .5, 'nose/nose-scale-horiz-decr': .4}), volume=.26)
    make_head('m-mur', 'M', 'm-mur', HM(**{'head/head-fat-incr': .6, 'head/head-round': .3}), volume=.04, shape_kw={'old': .3})
    make_head('m-ancien', 'M', 'm-ancien', HM(**{'head/head-rectangular': .3}), volume=.05, greyshell=True, shape_kw={'old': .75})
    make_head('m-toque', 'M', 'm-barbe', HM(**{'cheek/l-cheek-bones-incr': .4, 'cheek/r-cheek-bones-incr': .4, 'chin/chin-prominent-incr': .3}), wrap='toque', volume=.03)

    # Squelettes (mètres, sol à 0), sans l'os racine.
    names = [b for b in m.bone_names if b != 'Root']; sk = {'os': names, 'parents': [names.index(m.bones[b]['parent']) if m.bones[b]['parent'] in names else -1 for b in names]}
    for s in 'FM':
        H, T, P = m.skeleton(base[s]); i = [m.bi[b] for b in names]
        eyeb = base[s][14598:14742].mean(0)
        sk[s] = {'tete': ((H[i] - [0, FLOOR[s], 0]) * .1).round(4).tolist(), 'bout': ((T[i] - [0, FLOOR[s], 0]) * .1).round(4).tolist(), 'yeux': ((eyeb - [0, FLOOR[s], 0]) * .1).round(4).tolist()}
    json.dump(sk, open(OUT + '/squelette.json', 'w'))

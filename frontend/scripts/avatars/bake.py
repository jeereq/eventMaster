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
FACE_F = {'expression/units/african/mouth-corner-puller': .75, 'expression/units/african/eyebrows-left-inner-up': .25, 'expression/units/african/eyebrows-right-inner-up': .25, 'mouth/mouth-scale-horiz-decr': .35, 'expression/units/african/eye-left-slit': .12, 'expression/units/african/eye-right-slit': .12, **lr(('eyes', 'eye-scale-incr'), .7), 'chin/chin-width-decr': .7, 'chin/chin-height-decr': .35, 'head/head-oval': .6, 'nose/nose-scale-horiz-decr': .45, 'nose/nose-scale-vert-decr': .3,
          'chin/chin-jaw-drop-decr': .5, 'chin/chin-bones-decr': .8, 'mouth/mouth-upperlip-volume-incr': .15, 'mouth/mouth-lowerlip-volume-incr': .1, 'forehead/forehead-nubian-decr': .3, 'eyebrows/eyebrows-trans-up': .3, 'nose/nose-width1-decr': .4}
FACE_M = {**SMILE}
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# Carrures : la silhouette moyenne de MakeHuman est très large d'épaules.
BASE_EXTRA = {
    'F': {'torso/measure-shoulder-dist-decr': .95, 'neck/measure-neck-circ-decr': .5, 'arms/measure-upperarm-circ-decr': .45, **lr(('arms', 'upperarm-shoulder-muscle-decr'), .7), **lr(('arms', 'upperarm-fat-decr'), .4),
          'torso/measure-waist-circ-decr': .35, 'torso/torso-vshape-decr': .45, 'torso/torso-muscle-dorsi-decr': .5, 'breast/breast-point-decr': .6},
    'M': {'torso/measure-shoulder-dist-decr': .6, 'arms/measure-upperarm-circ-decr': .45, **lr(('arms', 'upperarm-shoulder-muscle-decr'), .8), 'torso/torso-vshape-decr': .35, 'torso/torso-muscle-dorsi-decr': .4},
}
MUSCLE = {'F': .36, 'M': .47}
SEX = {'F': 'female', 'M': 'male'}
base = {s: m.shape(SEX[s], weight=.5, muscle=MUSCLE[s], extra=BASE_EXTRA[s]) for s in 'FM'}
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
    v = m.shape(SEX[sex], extra=BASE_EXTRA[sex], **{'weight': .5, 'muscle': MUSCLE[sex], **kw})
    k = 1 - smooth(5.7, 6.2, canonY)[:, None]
    return base[sex] + (v - base[sex]) * k

def head_variant(sex, extra, **kw):
    v = m.shape(SEX[sex], extra={**BASE_EXTRA[sex], **extra}, **{'weight': .5, 'muscle': MUSCLE[sex], **kw})
    k = smooth(6.3, 6.7, canonY)[:, None]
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
    im.save(f'{OUT}/tex/{name}.webp', quality=q, method=6, exact=True, alpha_quality=80)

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
SCALP = len(m.vt); m.vt = np.vstack([m.vt, [[HU[0] + (HU[1] - HU[0]) * .94, HV[0] + (HV[1] - HV[0]) * .985]]])      # carré de cuir chevelu, à côté
lowtris = headtris[~inwin & low].copy(); lowtris[:, :, 1] = FLAT
neck = triangulate([f for f, h in zip(bodyfaces, isHead) if not h and np.mean([canonY[q[0]] for q in f]) > 6.05]); neck[:, :, 1] = FLAT
headtris = headtris[inwin]                # sans l'intérieur de la bouche ni des orbites
def head_uv(uv): return np.stack([(uv[..., 0] - HU[0]) / (HU[1] - HU[0]), (uv[..., 1] - HV[0]) / (HV[1] - HV[0])], -1)
def head_px(uv): q = head_uv(uv); return np.stack([q[..., 0] * HW, (1 - q[..., 1]) * HH], -1)

def eye_texture():
    a = load(R + '/sys/eyes/materials/brown_eye.png', EYE * 2)[..., :3]
    # L'iris d'origine tire sur le rouge : brun profond, et un blanc de l'œil ivoire, plus sombre sur les bords.
    y, x = (np.mgrid[0:EYE * 2, 0:EYE * 2] + .5) / (EYE * 2); lum = a.mean(-1, keepdims=True)
    r = np.minimum(np.hypot(x - .708, y - .298), np.hypot(x - .292, y - .710)); iris = (1 - smooth(.108, .118, r))[..., None]
    white = np.clip(lum * .95, 0, .84) * np.array([1, .95, .90]) * (1 - .45 * smooth(.13, .27, r))[..., None]
    brown = np.clip(.05 + lum * 1.25, 0, .55) * np.array([1.0, .66, .42]) * (.55 + .45 * (1 - smooth(.085, .112, r)))[..., None] * smooth(.036, .044, r)[..., None]
    a = white * (1 - iris) + brown * iris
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

def occlusion(v, reach=1.3):
    """Ombre douce de chaque sommet de la tête, vue comme un petit disque : creux des yeux, ailes du nez, dessous du menton."""
    t = bodyTris; c = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); area = np.zeros(len(v))
    for k in range(3): np.add.at(area, t[:, k], np.linalg.norm(c, axis=1) / 6)
    n = vertex_normals(v, bodyTris); src = np.nonzero((area > 0) & (canonY > 5.4))[0]; out = np.ones(len(v)); ids = np.unique(headtris[:, :, 0]); P, N, A = v[src], n[src], area[src]
    for part in np.array_split(ids, 24):
        d = P[None] - v[part][:, None]; r2 = (d * d).sum(-1); r = np.sqrt(r2 + 1e-9); see = np.maximum((d * n[part][:, None]).sum(-1) / r, 0); face = np.maximum(-(d * N[None]).sum(-1) / r, 0)
        out[part] = 1 - np.minimum((A * see * face / (np.pi * r2 + A) * np.clip(1 - r2 / reach ** 2, 0, 1)).sum(1), .9)
    return out

def skin_head(name, src, v, sex, brow, lips=None, lipk=.6, lids=0., write=True, beard=0., soften=.0, liner=0.):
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
    # Racine des cheveux : on garde la forme peinte, bord semé de poils au lieu d'un trait net.
    near = lambda a, r: blur(a, r) / np.maximum(blur(ok.astype(float), r), .05)
    rng = np.random.default_rng(3); grain = blur(rng.random((HH, HW))[..., None], .7)[..., 0]; grain = np.clip(.5 + (grain - .5) * 2.6, 0, 1)
    hair = smooth(.30, .70, near(hair, 9) + (grain - .5) * .42) * ok * (1 - uvmask('ears'))
    # Teintes : un peu moins de contraste, jamais plus de deux fois la moyenne.
    rel = np.where(hair[..., None] > .5, rel, 1 + (rel - 1) * (1 - soften))
    under = np.clip(near(hair, 12) * 1.5, 0, 1)[..., None]; rel = rel * (1 - under) + np.array([.86, .82, .82]) * under
    # Sourcils
    a, lo, s = brow_alpha(v, brow)
    # Le bout intérieur est remonté : tombant, il donne l'air fâché.
    By = pos[..., 1] - (.06 if sex == 'F' else .03) * (1 - smooth(.10, .38, abs(X)))
    ix = np.clip(((X - lo[0]) * s).astype(int), 0, a.shape[1] - 1); iy = np.clip(((By - lo[1]) * s).astype(int), 0, a.shape[0] - 1)
    inb = ok & (X > lo[0]) & (X < lo[0] + a.shape[1] / s) & (By > lo[1]) & (By < lo[1] + a.shape[0] / s) & (Z > .8)
    poil = np.maximum(hair, a[iy, ix] * inb * (.62 + .25 * smooth(.12, .34, abs(X))))
    # Lèvres : la bouche est l'endroit le plus rouge du visage, on l'accentue.
    if lips is not None:
        k = uvmask('lips')[..., None] * lipk; l = (rel @ [.2126, .7152, .0722])[..., None]
        rel = rel * (1 - k) + np.array(lips) * np.clip(.55 + .45 * l, 0, 1.5) * k
    if lids > 0:
        k = uvmask('eyelids')[..., None] * lids * ok[..., None]; rel = rel * (1 - k * np.array([.30, .42, .40]))
    if beard > 0:
        L = ok & (uvmask('lips') > .5); lw = np.percentile(abs(X[L]), 99); mid = L & (abs(X) < .12); top = np.percentile(Y[mid], 98); bot = np.percentile(Y[mid], 2); cy = (top + bot) / 2
        ax = abs(X) / lw
        line = np.interp(ax, [0, .7, 1.1, 1.5, 1.9, 2.2, 2.5], [bot - .05, bot - .02, cy, cy + .10, cy + .24, cy + .46, cy + .8])
        b = 1 - smooth(line - .05, line + .06, Y)
        goat = (1 - smooth(1.12, 1.3, ax)) * smooth(.95, 1.08, ax) * smooth(bot - .1, bot, Y) * (1 - smooth(top + .12, top + .2, Y))
        mus = (1 - smooth(1.0, 1.25, ax)) * smooth(top - .01, top + .03, Y) * (1 - smooth(top + .13 - .05 * ax, top + .2 - .05 * ax, Y))
        b = np.maximum(b, goat)
        b = np.maximum(b, mus) * smooth(6.33, 6.42, Y - .22 * (1 - smooth(.3, 1.1, Z))) * smooth(.12, .34, Z) * ok * (1 - uvmask('ears')) * (1 - uvmask('lips'))
        # Barbe courte : dense au menton, clairsemée en montant vers la joue.
        b = near(b * ok, 7) * ok * (1 - uvmask('lips')); poil = np.maximum(poil, beard * smooth(.34, .80, b + (grain - .5) * .75))
    if write:      # ombres douces du modelé, adoucies pour rester sous la lumière de la salle
        ao, _ = raster(head_px(m.vt[headtris[:, :, 1]]), occlusion(v)[headtris[:, :, 0]][..., None], HW, HH); ao = near(np.where(ok, ao[..., 0], 0), 3); ao = np.clip(ao / np.percentile(ao[face], 80), .35, 1.03) ** 1.4
        rel = rel * (1 - ok[..., None] * (1 - ao[..., None]) * np.array([.85, 1, 1.04]))
    # Jonction avec le corps : la peau redevient unie.
    j = 1 - smooth(6.32, 6.62, Y); rel = rel * (1 - j[..., None] * ok[..., None]) + j[..., None] * ok[..., None]
    rel[~ok] = np.array([1., 1, 1])
    # Débord : les bords des îlots reprennent la couleur voisine.
    enc = lin2srgb(np.clip(rel, 0, 2) / 2)
    e2 = enc.copy(); wgt = ok.astype(float)
    for r in (2, 5, 9):
        num = blur(enc * ok[..., None], r); den = blur(wgt, r)
        fill = (~ok) & (den > .02); e2[fill] = np.where(True, (num / np.maximum(den, 1e-3)[..., None]), 0)[fill] if r == 2 else np.where((e2[fill] == enc[fill]), (num / np.maximum(den, 1e-3)[..., None])[fill], e2[fill])
    e2[:EYE, :EYE] = lin2srgb(srgb2lin(eye_texture()) * .9 / 2)
    py, px = int(HH * .015), int(HW * .94); patch = np.s_[max(py - 12, 0):py + 12, px - 12:px + 12]; e2[patch] = lin2srgb(np.array([.36, .33, .32]))
    # Transparence : 1 = peau nue, 0,5 = poil dense. Jamais plus bas, pour ne pas abîmer la couleur de peau.
    poil = np.clip(np.where(ok, poil, near(poil * ok, 3)), 0, 1)      # déborde aussi : pas de raie claire à la couture du crâne
    poil[patch] = .36
    if write: save('tete-' + name, np.concatenate([e2, 1 - .5 * poil[..., None]], -1), 80)
    return hair, (X, Y, Z, ok)

# ---------------------------------------------------------------- pièces de maillage
Z_SKIN, Z_OUT, Z_BOT, Z_HAIR, Z_EYE, Z_LEATHER, Z_ACC, Z_PLAIN, Z_COIL = range(9)   # au-delà de Z_COIL : couches de cheveux crépus
class Mesh:
    def __init__(self): self.p = []; self.n = []; self.uv = []; self.z = []; self.w = []; self.t = []; self.e = []; self.c = 0
    def add(self, v, n, vt, tris, zone, W, E=None):
        """tris : n×3×2 (sommet, uv). Les sommets sont dédoublés aux coutures."""
        if len(tris) == 0: return
        key = tris.reshape(-1, 2); u, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1)
        self.p.append(v[u[:, 0]]); self.n.append(n[u[:, 0]]); self.uv.append(vt[u[:, 1]])
        z = zone[u[:, 0]] if isinstance(zone, np.ndarray) else np.full(len(u), zone)
        self.z.append(z); self.w.append(W[u[:, 0]]); self.e.append(np.zeros((len(u), 4)) if E is None else E[u[:, 0]]); self.t.append(inv.reshape(-1, 3) + self.c); self.c += len(u)
    def write(self, name, sex, meta):
        p, n, uv, z, w, t, e = (np.concatenate(x) for x in (self.p, self.n, self.uv, self.z, self.w, self.t, self.e))
        p = (p - [0, FLOOR[sex], 0]) * .1; e = e * [.1, .1, .1, 1]
        w = w.copy(); w[:, m.bi['pelvis']] += w[:, m.bi['Root']]; w = np.delete(w, m.bi['Root'], 1)
        idx = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, idx, 1); ww = ww / ww.sum(1, keepdims=True)
        q = np.floor(ww * 255 + .5).astype(int); q[:, 0] += 255 - q.sum(1)
        with open(f'{OUT}/{name}.hi', 'wb') as f:
            for a, ty in ((p, '<f4'), (n, '<f4'), (uv, '<f4'), (z, '<f4'), (idx, 'u1'), (q, 'u1'), (e, '<f4'), (t, '<u4')): f.write(a.astype(ty).tobytes())
        json.dump({'v': len(p), 't': len(t), 'sex': sex, **meta}, open(f'{OUT}/{name}.json', 'w'))
        print(name, 'sommets', len(p), 'triangles', len(t))

def add_eyes(M, v):
    e = Clothes(R + '/sys/eyes/low-poly/low-poly.mhclo'); p = e.fit(v); t = triangulate(e.faces)
    vt = e.vt.copy(); vt[:, 0] = vt[:, 0] * EYE / HW; vt[:, 1] = 1 - (1 - vt[:, 1]) * EYE / HH
    M.add(p, vertex_normals(p, t[:, :, 0]), vt, t, Z_EYE, e.weights(m.W))

def add_lashes(M, v, E):
    """Cils : un trait fin le long de la paupière du haut, à partir des bandes d'aide du corps de base."""
    rows = {g: v[np.unique(triangulate(m.groups[g])[:, :, 0]), 1].mean() for g in m.groups if 'eyelashes' in g}
    for g, k in ((max((x for x in rows if f'-{s}-' in x), key=rows.get), .30) for s in 'lr'):
        t = triangulate(m.groups[g]); ids = np.unique(t[:, :, 0]); q = v.copy(); e = E.copy(); lid = v[:13380]
        nid = np.nonzero((canonY[:13380] > 7.3) & (canonY[:13380] < 7.9))[0]; near = lid[nid]
        for i in ids:
            d = np.linalg.norm(near - v[i], axis=1); j = np.argmin(d); q[i] = near[j] + (v[i] - near[j]) * k + [0, 0, .006]; e[i] = E[nid[j]]
        M.add(q, vertex_normals(q, t[:, :, 0]), m.vt, t, Z_LEATHER, m.W, e)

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

def lumps(p, f, seed):
    """Bosses douces, pour qu'une coupe afro ne soit pas une boule parfaite."""
    g = np.random.default_rng(seed); k = g.normal(size=(9, 3)) * f; o = g.random(9) * 6.28
    return np.sin(p @ k.T + o).mean(1)

def coils(M, v, dens, volume, layers, lump=0., seed=1):
    """Cheveux crépus : des couches de plus en plus clairsemées au-dessus du crâne. La matière y découpe
    des boucles, serrées à la racine et libres en surface. uv = (hauteur de la couche, densité)."""
    n = vertex_normals(v, bodyTris); cen, _ = head_frame(v); out = v - cen; out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6)
    d = n * .4 + out * .6; d /= np.linalg.norm(d, axis=1, keepdims=True)
    k = smooth(.25, .9, dens); low = .35 if volume < .5 else .72; h = k * volume * (low + (1 - low) * np.clip((canonY - 7.3) / 1.0, 0, 1)) * (1 + lump * lumps(v, 1.7, seed) * 2.2)
    t = headtris[(k[headtris[:, :, 0]] > .04).any(1)]; ids = t[:, :, 0]
    for i in range(layers):
        r = (i + 1) / layers; p = v + d * (h * r + .010)[:, None]
        nn = vertex_normals(p, ids); nn = nn * .55 + d * .45; nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
        M.add(p, nn, np.stack([np.full(len(v), r), np.clip(k * 1.1, 0, 1)], -1), np.stack([ids, ids], -1), Z_COIL + i, m.W)

def puff(M, v, R, layers, el=1.02, seed=4):
    """Chignon afro : une boule de boucles serrée par un ruban, haut sur l'arrière du crâne."""
    cen, rad = scalp_radius(v); d = np.array([0, np.sin(el), -np.cos(el)]); o = cen + d * (rad(d) + R * .62); side = np.array([1., 0, 0]); up = np.cross(d, side)
    for i in range(layers):
        r = (i + 1) / layers; s = R * (.62 + .38 * r)
        def ball(u, w):
            a = u * 2 * np.pi; b = (w - .5) * np.pi; q = side * np.cos(a) * np.cos(b) * 1.12 + up * np.sin(a) * np.cos(b) * 1.05 + d * np.sin(b) * .86
            return o + q * s * (1 + .10 * lumps(q[None] * 2.2, 1.5, seed)[0])
        p, _, t = grid(36, 18, ball); n = vertex_normals(p, t); q = p - o; q /= np.linalg.norm(q, axis=1, keepdims=True)
        if (n * q).sum() < 0: t = t[:, ::-1]
        pole = np.tile([*(o - base['F'][14598:14742].mean(0) - [0, .45, -.95]), 3], (len(p), 1))      # les boucles partent du centre de la boule, pas du crâne
        M.add(p, q, np.stack([np.full(len(p), r), np.ones(len(p))], -1), np.stack([t, t], -1), Z_COIL + i, head_weights(len(p)), pole)
    base_ = cen + d * (rad(d) + .05)
    def band(u, w):
        a = u * 2 * np.pi; b = w * 2 * np.pi; r = R * .70 + .07 * np.cos(b); return base_ + (side * np.cos(a) + up * np.sin(a)) * r + d * (.05 + .07 * np.sin(b))
    p, uv, t = grid(24, 7, band); add_surface(M, p, uv, t, Z_PLAIN)

# ---------------------------------------------------------------- nattes
def braid_texture(name, W=384, H=1024, cross=52):
    """Trois nattes côte à côte : brins croisés en chevrons, creux sombres, bords dentelés. Teinte relative, comme les mèches."""
    if name in HAIRS: return
    HAIRS[name] = 1; rng = np.random.default_rng(11); y, x = np.mgrid[0:H, 0:W]; col = x // (W // 3); X = ((x % (W // 3)) + .5) / (W // 3) * 2 - 1
    ph = np.array([0, .37, .71])[col]; T = y / H * cross + ph + .5 * (X > 0) - .62 * abs(X); f = T - np.floor(T)
    lobe = np.sin(np.pi * np.clip(f, 0, 1)) ** .55; k = (np.floor(T).astype(int) * 7 + col * 31 + (X > 0) * 13) % 97; tone = rng.normal(1, .10, 97)[k]
    fib = np.sin((f * 5.5 + abs(X) * 1.2) * 2 * np.pi + tone * 40) * .07 + (blur(rng.random((H, W))[..., None], .8)[..., 0] - .5) * .5      # cheveux qui suivent le brin
    r = np.clip((.20 + .42 * lobe) * tone * (1 + fib) * (1 - .32 * smooth(.55, 1, abs(X))) * (1 - .22 * (1 - smooth(.0, .10, abs(X)))), 0, 1)
    a = 1 - smooth(.80 + .16 * lobe - .02, .80 + .16 * lobe + .03, abs(X)); save('coiffure-' + name, np.stack([r, r, r, a], -1), 80)

class Body:
    """Surface du corps et de la tête, pour poser les nattes dessus."""
    def __init__(self, v):
        self.v = v[:13380]; self.n = vertex_normals(v, bodyTris)[:13380]; k = np.isin(np.arange(13380), np.unique(bodyTris)) & (canonY[:13380] > 1.5) & (abs(self.v[:, 0]) < 2.4); self.v, self.n, self.c = self.v[k], self.n[k], canonY[:13380][k]
    def near(self, q, k=10):
        d = np.linalg.norm(self.v - q, axis=1); i = np.argpartition(d, k)[:k]; w = np.exp(-(d[i] / max(d[i].min(), .05)) ** 2); w /= w.sum(); n = w @ self.n[i]; n /= np.linalg.norm(n); return w @ self.v[i], n, d[i].min()

def strand(B, q, way, L, lift, step=.13, spread=0., keep=None, fall=1):
    """Une natte : elle suit le crâne dans la direction voulue, puis tombe et se pose sur l'épaule, devant (fall > 0) ou derrière."""
    P = [q.copy()]; s = 0; d = None; wide = .93 + spread * 5
    while s < L:
        c, n, _ = B.near(q); up = (q - c) @ n; g = np.array([0, -1., 0]) + way * np.exp(-s * 1.1) * (1 - smooth(8.1, 7.5, q[1])); hang = q[1] < 6.95
        if hang and n[1] > .45 and up < lift + .5: g = g + [0, 0, fall * .9]
        t = g - n * min(0, g @ n) if up > .16 or hang else g - n * (g @ n)
        t /= max(np.linalg.norm(t), 1e-6); d = t if d is None else d * .55 + t * .45; d /= np.linalg.norm(d); q = q + d * step; s += step
        c, n, _ = B.near(q); h = (q - c) @ n; m_ = .03 + (lift + spread) * smooth(0, .7, s) + .16 * smooth(6.5, 5.9, q[1])
        if q[1] < 7.0:      # sous la nuque : on tombe droit, sans glisser vers le bras
            e = np.array([n[0] * (.15 if q[1] < 6.5 else 1), n[1], n[2]]); e /= max(np.linalg.norm(e), 1e-6)
            if h < m_: q = q + e * min((m_ - h) * .8 / max(e @ n, .35), .25)
        elif h < m_: q = q + n * (m_ - h) * .8
        elif n[1] > .15 and q[1] > 7.4: q = q - n * (h - m_) * .7      # reste posée sur le dessus du crâne
        x = abs(q[0]); q[0] = np.sign(q[0]) * (x - max(0, x - wide) * .45 * smooth(8.0, 7.6, q[1]))
        if keep is not None: q = keep(q)
        P.append(q.copy())
    P = np.array(P)
    for _ in range(4): P[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
    return P

def resample(P, n, pw=1.0):
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); t = (np.linspace(0, 1, n) ** pw) * d[-1]; return np.stack([np.interp(t, d, P[:, k]) for k in range(3)], 1)

def lay_braids(M, B, paths, fixed):
    """Chaque natte est un ruban bombé (trois sommets par anneau). De loin, des rubans plats de moins en moins découpés.
    paths : (points, demi-largeur(t), v0, v1, colonne)."""
    head, chest = m.bi['head'], m.bi['spine_03']; cen = None
    for bi_, (P, wid, v0, v1, col) in enumerate(paths):
        n = len(P); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); c = np.array([B.near(p)[1] for p in P]); axis = np.stack([P[:, 0] * .8, np.zeros(n), P[:, 2] + .15], 1); axis /= np.maximum(np.linalg.norm(axis, axis=1, keepdims=True), 1e-6)
        k = smooth(7.0, 6.4, P[:, 1])[:, None] * .6; out = c * (1 - k) + axis * k
        for _ in range(3): out[1:-1] = (out[:-2] + 2 * out[1:-1] + out[2:]) / 4
        out -= T * (out * T).sum(1, keepdims=True); out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6); side = np.cross(T, out); w = np.array([wid(i / (n - 1)) for i in range(n)])[:, None]
        V = np.stack([P - side * w - out * w * .35, P + out * w * .55, P + side * w - out * w * .35], 1).reshape(-1, 3)
        N = np.stack([out * .45 - side * .89, out, out * .45 + side * .89], 1).reshape(-1, 3); vv = np.linspace(v0, v1, n); u0 = (col + .02) / 3; u1 = (col + .98) / 3
        UV = np.stack([np.tile([u0, (u0 + u1) / 2, u1], n), np.repeat(vv, 3)], 1)
        b = smooth(6.95, 6.0, V[:, 1]); W = np.zeros((len(V), len(m.bone_names))); W[:, head] = 1 - b; W[:, chest] = b
        full = [(a, b_, a + 3, b_ + 3) for r in range(n - 1) for a, b_ in ((r * 3, r * 3 + 1), (r * 3 + 1, r * 3 + 2))]
        quads = lambda Q: [t for a, b_, c_, d_ in Q for t in ((a, c_, b_), (b_, c_, d_))]
        ring = lambda ids: [(i * 3, i * 3 + 2, j * 3, j * 3 + 2) for i, j in zip(ids[:-1], ids[1:])]
        t = np.array(quads(full)); o = M.c; M.add(V, N, UV, np.stack([t, t], -1), Z_HAIR, W)
        assert M.c - o == len(V)
        fixed[0] += [int(o + i) for q in quads(full) for i in q]
        fixed[1] += [int(o + i) for q in quads(ring(sorted({round(x) for x in np.linspace(0, n - 1, max(3, n // 2))}))) for i in q]
        if bi_ % 2 == 0 or n < 8: fixed[2] += [int(o + i) for q in quads(ring(sorted({0, n // 3, 2 * n // 3, n - 1}))) for i in q]

def scalp_points(v, dens, gap, rng, floor=.55):
    """Départs de nattes, régulièrement espacés sur le cuir chevelu."""
    t = headtris[(dens[headtris[:, :, 0]] > floor).all(1)][:, :, 0]; a = np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1); i = rng.choice(len(t), 6000, p=a / a.sum()); b = rng.dirichlet([1, 1, 1], 6000)
    q = (v[t[i]] * b[..., None]).sum(1); keep = []
    for p in q[np.lexsort((-q[:, 1].round(1),))]:
        if all(np.linalg.norm(p - k) > gap(p) for k in keep): keep.append(p)
    return np.array(keep)

def box_braids(M, v, dens, fixed):
    """Longues nattes individuelles, raie au milieu."""
    B = Body(v); rng = np.random.default_rng(5); cen, r = head_frame(v)
    front = v[:13380][(canonY[:13380] > 7) & (canonY[:13380] < 7.8)]; paths = []
    gap = lambda p: .19 if p[1] > cen[1] + r[1] * .62 or p[2] > .45 else .30
    pts = scalp_points(v, dens, gap, rng, .44); top = pts[:, 1].max()
    def keep(q):    # le visage reste dégagé
        if q[2] > .35 and q[1] > 6.3:
            x = .84 + .06 * smooth(7.6, 6.6, q[1]); f = smooth(.35, .75, q[2]) * smooth(8.15, 7.75, q[1])
            if abs(q[0]) < x: q = q.copy(); q[0] = np.sign(q[0] or 1) * (abs(q[0]) + (x - abs(q[0])) * .5 * f); q[2] -= .05 * f
        return q
    for p in pts:
        s = np.sign(p[0]) if abs(p[0]) > .02 else rng.choice([-1, 1]); high = smooth(cen[1], top, p[1]); f = smooth(-.55, .35, p[2])      # f : devant 1, derrière 0
        way = np.array([s * (.25 + 1.75 * f), .2 * f, -(1 - f) * 1.3 - .45 * f * rng.uniform(.5, 1.3)]) * (.4 + .9 * high) + rng.normal(0, .06, 3)
        L = rng.uniform(5.2, 6.0) * (.80 + .20 * high); P = strand(B, p, way, L, .03 + .11 * high + rng.uniform(0, .05), keep=keep, spread=rng.uniform(0, .05), fall=1 if p[2] > .30 and rng.random() < .75 else -1); w = rng.uniform(.066, .080)
        paths.append((resample(P, 13, 1.15), lambda t, w=w: w * (1.05 - .30 * t ** 3) * (.45 + .55 * smooth(0, .06, t)), 0, min(1, L / 6.2), rng.integers(3)))
    lay_braids(M, B, paths, fixed)

def cornrows(M, v, dens, fixed):
    """Tresses collées ramenées en queue haute, la peau visible entre les rangs."""
    B = Body(v); rng = np.random.default_rng(8); cen, rad = scalp_radius(v); G = np.array([0, np.sin(.62), -np.cos(.62)]); paths = []
    ids = np.unique(headtris[:, :, 0]); q = v[ids] - cen; u = q / np.linalg.norm(q, axis=1, keepdims=True); dn = dens[ids]
    def density(d): c = u @ d; k = np.exp((c - 1) * 500); return (k * dn).sum() / max(k.sum(), 1e-9)
    side = np.array([1., 0, 0]); up = np.cross(G, side); up *= np.sign(up[1])
    for a in np.linspace(0, 2 * np.pi, 25)[:-1] + .001:
        t = up * np.cos(a) + side * np.sin(a); ang = np.arange(.24, 2.2, .03); D = [G * np.cos(x) + t * np.sin(x) for x in ang]; ok = [density(d) for d in D]; end = next((i for i, x in enumerate(ok) if x < .22 and i > 3), len(ang) - 1)
        P = np.array([cen + d * (rad(d) + .006 + .022 * smooth(0, .3, i / max(end, 1)) * smooth(1, .7, i / max(end, 1)) + .006) for i, d in enumerate(D[:end + 1])])[::-1]; L = np.linalg.norm(np.diff(P, axis=0), axis=1).sum()
        if L < .5: continue
        g = min(.098, .055 + .025 * L); paths.append((resample(P, 10 if L > 1.2 else 7), lambda t, g=g: g * (.16 + .84 * smooth(0, .22, t)) * (1 - .35 * smooth(.75, 1, t)), 0, min(1, L / 5.2), rng.integers(3)))
    n = len(paths); o = cen + G * (rad(G) + .12)
    for i in range(20):
        a = i * 2.399; r = .24 * np.sqrt((i + .5) / 20); q = o + (side * np.cos(a) + up * np.sin(a)) * r; L = rng.uniform(4.2, 4.9); way = G * 3.4 + (side * np.cos(a) + up * np.sin(a)) * 1.1
        P = [q]; d = way / np.linalg.norm(way); s = 0
        while s < L:
            d = d * .80 + np.array([0, -1, 0]) * .20 + np.array([0, 0, -.02]); d /= np.linalg.norm(d); q = q + d * .13; s += .13; c, nn, _ = B.near(q); h = (q - c) @ nn; mm = .10 + .16 * smooth(6.5, 5.9, q[1]) + r * .5
            if h < mm: q = q + nn * (mm - h) * .7
            P.append(q)
        P = np.array(P)
        for _ in range(5): P[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
        w = rng.uniform(.066, .080); paths.append((resample(P, 13, 1.35), lambda t, w=w: w * (1.05 - .3 * t ** 3) * (.35 + .65 * smooth(0, .07, t)), 0, L / 6.2, rng.integers(3)))
    print('rangs', n, 'nattes', len(paths) - n); lay_braids(M, B, paths, fixed)
    def band(u_, w):
        a = u_ * 2 * np.pi; b = w * 2 * np.pi; r = .27 + .06 * np.cos(b); return o + (side * np.cos(a) + up * np.sin(a)) * r + G * (.02 + .08 * np.sin(b))
    p, uv, t = grid(20, 6, band); add_surface(M, p, uv, t, Z_PLAIN)

def expressions(v):
    """Déplacements du visage : paupières qui se ferment (1), bouche qui s'entrouvre (2)."""
    k = smooth(6.3, 6.7, canonY)[:, None]; u = 'expression/units/african/'
    blink = (m.target(u + 'eye-left-closure') + m.target(u + 'eye-right-closure')) * k; talk = m.target(u + 'mouth-open') * .4 * k
    a, b = (np.linalg.norm(x, axis=1) for x in (blink, talk)); kind = np.where((a < 1e-5) & (b < 1e-5), 0, np.where(a >= b, 1, 2))
    return np.concatenate([np.where((kind == 1)[:, None], blink, np.where((kind == 2)[:, None], talk, 0)), kind[:, None]], 1)

def open_mouth(v, tris, E):
    """Retire l'intérieur des lèvres, caché quand la bouche est fermée : il s'étirerait en peau quand elle s'ouvre.
    Rend aussi la hauteur de la commissure et le profil avant des lèvres."""
    lm = uvmask('lips'); px = head_px(m.vt[tris[:, :, 1]]).mean(1).astype(int); on = lm[np.clip(px[:, 1], 0, HH - 1), np.clip(px[:, 0], 0, HW - 1)] > .4
    P = v[tris[:, :, 0]]; c = P.mean(1); lo, hi = c[on].min(0), c[on].max(0); near = (abs(c[:, 0]) < hi[0] + .12) & (c[:, 1] > lo[1] - .12) & (c[:, 1] < hi[1] + .12) & (c[:, 2] > lo[2] - .4)
    A, B, C = (P[near][:, k, :2] for k in range(3)); Z = P[near][:, :, 2]; D = (B[:, 0] - A[:, 0]) * (C[:, 1] - A[:, 1]) - (C[:, 0] - A[:, 0]) * (B[:, 1] - A[:, 1]); D = np.where(abs(D) < 1e-9, 1e-9, D)
    def front(q):
        a = ((B[:, 0] - q[0]) * (C[:, 1] - q[1]) - (C[:, 0] - q[0]) * (B[:, 1] - q[1])) / D; b = ((C[:, 0] - q[0]) * (A[:, 1] - q[1]) - (A[:, 0] - q[0]) * (C[:, 1] - q[1])) / D; g = 1 - a - b
        k = (a >= 0) & (b >= 0) & (g >= 0); return (a * Z[:, 0] + b * Z[:, 1] + g * Z[:, 2])[k].max() if k.any() else -9
    hid = np.zeros(len(tris), bool)
    for i in np.nonzero(near)[0]: hid[i] = front(c[i]) > c[i, 2] + .05
    ids = np.unique(tris[on & ~hid][:, :, 0]); low = ids[(E[ids, 3] == 2) & (abs(v[ids, 0]) < .08)]; seam = v[low, 1].max(); xs = np.linspace(-.24, .24, 13); fz = np.array([front((x, seam - .03)) for x in xs])
    return tris[~hid], seam, lambda x: np.interp(x, xs, fz)

def scalp_density(h, ok, v):
    """Densité des cheveux peints, rapportée aux sommets de la tête."""
    ht = headtris; hb = blur(h, 6) / np.maximum(blur(ok.astype(float), 6), .05); px = head_px(m.vt); acc = np.zeros(len(v)); cnt = np.zeros(len(v))
    for vi, ti in ht.reshape(-1, 2):
        x, y = px[ti]; acc[vi] += hb[min(max(int(y), 0), HH - 1), min(max(int(x), 0), HW - 1)]; cnt[vi] += 1
    dens = acc / np.maximum(cnt, 1); e = np.concatenate([ht[:, [0, 1], 0], ht[:, [1, 2], 0], ht[:, [2, 0], 0]]); e = np.concatenate([e, e[:, ::-1]])
    for _ in range(3):   # lisière régulière, sans touffe isolée sur le front
        s = np.bincount(e[:, 0], dens[e[:, 1]], len(v)); q = np.bincount(e[:, 0], minlength=len(v)); dens = np.where(q > 0, dens * .4 + .6 * s / np.maximum(q, 1), dens)
    return dens

def make_head(name, sex, skin, extra, hair=None, braids=None, volume=0., layers=0, lump=0., coil=2.2, wrap=None, bun=0., rings=False, shape_kw=None, hairscale=None):
    if ONLY and name not in ONLY: return
    v = head_variant(sex, extra, **(shape_kw or {}))
    src, sk = SKINS[skin]; h, (_, _, _, ok) = skin_head(skin, src, v, sex, write=False, **sk)
    M = Mesh(); ht = headtris; fixed = [[], [], []]; dens = scalp_density(h, ok, v) if layers or braids else None; n = vertex_normals(v, bodyTris); n[ring] = canonN[sex][ring]; E = expressions(v)
    if braids == 'collees': ht = ht.copy(); ht[(dens[ht[:, :, 0]] > .24).all(1), :, 1] = SCALP      # la peau se voit entre les rangs
    lipt, seam, prof = open_mouth(v, ht, E)
    M.add(v, n, head_uv(m.vt), np.concatenate([lipt, lowtris]), Z_SKIN, m.W, E)
    M.add(v - n * .09, n, head_uv(m.vt), neck, Z_SKIN, m.W)      # le cou se prolonge sous le corps : pas de jour à la jonction
    # Derrière les lèvres : un fond sombre et les dents du haut, visibles quand la personne parle.
    def back(u, w): x = (u - .5) * 2; h = np.sqrt(max(0, 1 - x * x)); return np.array([x * .21, seam + (w - .62) * .30 * h, prof(x * .21) - .16 - .05 * x * x])
    p, _, t = grid(10, 4, back); M.add(p, np.tile([0, 0, 1.], (len(p), 1)), np.zeros((len(p), 2)), np.stack([t, t], -1), Z_LEATHER, head_weights(len(p)))
    def teeth(u, w): x = (u - .5) * 2; return np.array([x * .15, seam - .045 + w * .12, prof(x * .15) - .125 - .05 * x * x])
    p, _, t = grid(8, 3, teeth); ivory = np.tile([(.708 - .165) * EYE / HW, 1 - .298 * EYE / HH], (len(p), 1)); M.add(p, np.tile([0, -.3, .95], (len(p), 1)), ivory, np.stack([t, t], -1), Z_EYE, head_weights(len(p)))
    add_eyes(M, v); tex = None
    if layers: coils(M, v, dens, volume, layers, lump, seed=len(name))
    if bun: puff(M, v, bun, layers)
    if braids: (box_braids if braids == 'longues' else cornrows)(M, v, dens, fixed); braid_texture('nattes'); tex = 'coiffure-nattes'
    if sex == 'F': add_lashes(M, v, E)
    if hair:
        c = Clothes(glob.glob(f'{R}/{hair}*/*.mhclo')[0]); p = c.fit(v); t = triangulate(c.faces); cen, _ = head_frame(v)
        if hairscale: p = cen + (p - cen) * hairscale
        mat = open(c.dir + '/' + c.material, errors='ignore').read(); d = re.search(r'diffuseTexture\s+(.+)', mat).group(1).strip()
        key = name.split('-', 1)[1]; hair_texture(key, c.dir + '/' + d); tex = 'coiffure-' + key
        # Mèches éclairées comme un seul volume, sinon chaque bande de cheveux accroche la lumière à part.
        q = p - cen; q[:, 1] *= np.where(q[:, 1] < 0, .12, 1); q /= np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-6); nn = vertex_normals(p, t[:, :, 0])
        nn = nn * np.sign((nn * q).sum(1, keepdims=True) + 1e-9) * .35 + q * .65; nn /= np.linalg.norm(nn, axis=1, keepdims=True)
        M.add(p, nn, c.vt, t, Z_HAIR, c.weights(m.W))
    if wrap == 'gele': headwrap(M, v)
    if wrap == 'toque': toque(M, v)
    if rings: earrings(M, v)
    M.write(name, sex, {'kind': 'tete', 'mapA': 'tete-' + skin, 'mapB': tex, 'coil': coil, **({'fixed': {Z_HAIR: fixed}} if braids else {})})

# ---------------------------------------------------------------- tenues
def relief(path, size, k):
    """Plis : le relief du tissu devient une ombre douce venue du haut."""
    a = load(path, size); return 1 + k * ((a[..., 1] - .5) * 2) + k * .5 * ((a[..., 0] - .5) * 2)

def wax(size, seed, cells=9):
    """Motif façon pagne wax : médaillons et feuilles, deux teintes, raccord parfait."""
    y, x = np.mgrid[0:size, 0:size] / size * cells; return wax_at(x, y)
def wax_at(x, y):
    u = x - np.floor(x) - .5; w = y - np.floor(y) - .5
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

def supple(p, t, W, v, rounds=26, hem=None, wide=1):
    """Emmanchures, coudes et bas de veste : l'influence des os passe en fondu d'une maille à l'autre.
    Celle reprise du corps saute du bras au buste sous l'aisselle, et la manche s'y déchirait bras levé."""
    H, _, _ = m.skeleton(v); e = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0); W = W.copy()
    k = np.zeros(len(p))
    for s in 'lr':
        A, B = H[m.bi[f'upperarm_{s}']], H[m.bi[f'lowerarm_{s}']]; pit = A + (0, -.75, 0)
        for c, r0, r1 in ((A, 1.0, 1.9), (pit, 1.2, 2.2), (B, .7, 1.35)): k = np.maximum(k, 1 - smooth(r0 * wide, r1 * wide, np.linalg.norm(p - c, axis=1)))
    k *= smooth(1.0, 1.8, abs(p[:, 0]))      # le devant suit la poitrine : rien ne doit la laisser voir
    if hem is not None: k = np.maximum(k, .8 * (1 - smooth(hem - .6, hem, p[:, 1])))
    deg = np.maximum(np.bincount(e.ravel(), minlength=len(p)), 1)[:, None]
    for _ in range(rounds):
        a = np.zeros_like(W); np.add.at(a, e[:, 0], W[e[:, 1]]); np.add.at(a, e[:, 1], W[e[:, 0]]); W += (a / deg - W) * (k * .8 * (deg[:, 0] > 1))[:, None]
    return W / W.sum(1, keepdims=True)

def make_body(name, sex, pieces, kw=None, shoes=None, shoezone=Z_LEATHER, extra=None, lift=.0, bare=None, cover=.5, vest=None, folds=None, unwrap=None, soft=None):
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
    if vest:   # Encolure en V : un dessous assorti couvre la poitrine.
        c = v[kt[:, :, 0]].mean(1); on = (c[:, 1] < vest) & (abs(c[:, 0]) < 2.2) & (c[:, 1] > 0); g = np.zeros(len(v), bool); g[kt[on][:, :, 0]] = True
        o = np.zeros(len(v), bool); o[kt[~on][:, :, 0]] = True; rim = g & o & (abs(v[:, 1] - vest) < .35) & (abs(v[:, 0]) < 2) & (v[:, 2] > 0); v = v.copy(); v[rim, 1] = vest      # encolure droite, sans dents de scie
        M.add(v + n * (g[:, None] * .05), n, m.vt, kt[on], Z_PLAIN, m.W); kt = kt[~on]
    M.add(v, n, m.vt, kt, Z_SKIN, m.W)
    for c, zone, keep in L:
        p = c.fit(v0); t = triangulate(c.faces)
        if keep: t = t[keep(c, p, t)]
        vt = c.vt
        if unwrap and c is L[0][0]: vt, t = unwrap(c, p, t)
        W = c.weights(m.W); z = zone(c, p)
        # Pantalon sous la veste : rien à dessiner, et rien qui la transperce une fois assis.
        if isinstance(z, np.ndarray) and (z == Z_BOT).any() and (z == Z_OUT).any():
            low = z[t[:, 0, 0]] == Z_BOT; under = {tuple(q[:, 0]) for q in triangulate(uncovered(p, [[tuple(k) for k in q] for q in t[low]], [(p, t[~low][:, :, 0])], .35, t[:, :, 0]))}
            t = np.array([q for q, l in zip(t, low) if not l or tuple(q[:, 0]) in under])
        if extra and c is L[0][0]: p, W = extra(c, p, W, v)
        if soft and c is L[0][0]: up = np.isin(t[:, 0, 0], np.flatnonzero(zone(c, p) != Z_BOT)) if soft == 'veste' else np.ones(len(t), bool); W = supple(p, t[up][:, :, 0], W, v, **({'hem': 2.6} if soft == 'veste' else {'wide': 1.35, 'rounds': 40}))
        nn = vertex_normals(p, t[:, :, 0]); M.add(p + nn * lift, nn, vt, t, z, W)
    M.write(name, sex, {'kind': 'corps', 'mapA': 'peau-corps', 'mapB': 'tenue-' + name, 'mapC': 'plis-' + (folds or name)})

LIMBS = [(a, b) for s in 'lr' for a, b in ((f'upperarm_{s}', f'lowerarm_{s}'), (f'lowerarm_{s}', f'hand_{s}'))]
def slim_sleeves(k, cap=.2):
    """Manches plus près du bras : celles des modèles sont gonflées."""
    def f(c, p, W, v):
        H, _, _ = m.skeleton(v); q = p.copy()
        for a, b in LIMBS:
            A, B = H[m.bi[a]], H[m.bi[b]]; d = (B - A) / np.linalg.norm(B - A); s = (p - A) @ d; ax = A + s[:, None] * d; t = np.clip(s / np.linalg.norm(B - A), 0, 1)
            x = W[:, m.bi[a]] * k * (smooth(.1, .4, t) if a[0] == 'u' else 1 - smooth(.62, .95, t)); q += (ax - p) * x[:, None]
            if a[0] == 'u': w = W[:, m.bi[a]]; q += (A - p) * (4 * w * (1 - w) * (t < .4) * cap)[:, None]      # tête de manche
        return q, W
    return f
def suit(c, p, W, v):
    """Costume : manches ajustées, cravate posée devant la chemise."""
    q, W = slim_sleeves(.26, .34)(c, p, W, v); ids = comp_ids(c); H, _, _ = m.skeleton(v)
    for i in np.unique(ids):
        s = ids == i; lo, hi = p[s].min(0), p[s].max(0)
        if hi[0] - lo[0] < .7 and hi[1] - lo[1] > 1.5: q[s, 2] += .05
        elif hi[0] - lo[0] < 2 and hi[1] > 7.8:      # chemise : rentrée sous la veste, sauf le col
            k = 1 - smooth(6.9, 7.3, p[s][:, 1]); q[s, 0] *= 1 - .05 * k; q[s, 2] -= .05 * k
        elif min(abs(lo[0]), abs(hi[0])) > 4 and s.sum() == 96:      # poignets de chemise : rentrés dans la manche
            z = 'l' if lo[0] > 0 else 'r'; A, B = H[m.bi[f'lowerarm_{z}']], H[m.bi[f'hand_{z}']]; d = (B - A) / np.linalg.norm(B - A); q[s] += (A + ((q[s] - A) @ d)[:, None] * d - q[s]) * .13
    return q, W

def white_shirt(tex):
    """L'intérieur du col de chemise empruntait la couleur du costume : tout le col devient blanc."""
    def f(c, p, t):
        a = load(tex, 512, True)[..., :3]; lum = a.mean(-1); ids = comp_ids(c); s = ids == ids[np.argmax(np.where(np.bincount(ids, minlength=len(p))[ids] < 900, p[:, 1], -99))]
        u = c.vt[t[:, :, 1]].mean(1); dark = lum[np.clip(((1 - u[:, 1]) * 511).astype(int), 0, 511), np.clip((u[:, 0] * 511).astype(int), 0, 511)] < .62
        t = t.copy(); t[s[t[:, 0, 0]] & dark, :, 1] = len(c.vt); return np.vstack([c.vt, [[.665, .74]]]), t
    return f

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
    elif tie == 'bow': Y, X = np.mgrid[0:1024, 0:1024] / 1024; acc = (X > .80) & (Y > .232) & (Y < .44); shirt = (X > .74) & (Y < .225)
    else: acc = np.zeros_like(shirt); Y, X = np.mgrid[0:1024, 0:1024] / 1024; acc = (X > .82) & (Y < .28); shirt |= (X > .55) & (Y < .55) & (lum > .7) & ~acc
    acc = blur(acc.astype(float), 1); shirt = np.clip(blur(shirt.astype(float), 1), 0, 1 - acc); prim = 1 - acc - shirt
    cloth_map(name, a, (prim > .5).astype(float), (acc > .5).astype(float), shade=relief(norm, 1024, .55) if norm else None, contrast=contrast)

if __name__ == '__main__':
    D = R + '/dress01/clothes/'; SU = R + '/suits01/clothes/'
    out = lambda c, p: Z_OUT
    make_body('m-costume', 'M', [('suits01/clothes/toigo_male_suit_3', suit_zone, SMALL)], shoes='sys/clothes/shoes03', bare=lambda q: abs(q[0]) < .58 and q[1] > 6.8 and q[2] > .3, extra=suit, unwrap=white_shirt(SU + 'toigo_male_suit_3/NewSuit3.png'), soft='veste')
    make_body('m-smoking', 'M', [('suits01/clothes/toigo_suit_with_jacket', suit_zone, SMALL)], kw={'weight': .58}, shoes='sys/clothes/shoes03', bare=lambda q: abs(q[0]) < .58 and q[1] > 6.8 and q[2] > .3, extra=slim_sleeves(.2, .36), soft='veste')
    nobelt = drop_comp(lambda lo, hi, n: hi[0] - lo[0] < 4 and hi[1] < 3.6)
    trousers = drop_comp(lambda lo, hi, n: not (hi[1] < 3.4 and lo[1] < -6))
    make_body('m-boubou', 'M', [('dress01/clothes/mindfront_kimono', out, nobelt), ('suits01/clothes/toigo_male_suit_3', out, trousers)], kw={'weight': .64}, extra=slim_sleeves(.12), shoes='sys/clothes/shoes03', vest=5.35, folds='boubou', bare=lambda q: abs(q[0]) < 1.5 and q[1] > 3.2 and q[2] > -.2, soft='boubou')
    make_body('f-robe', 'F', [('dress01/clothes/toigo_halter_dress_midi', out, None)], lift=.035, cover=2.2, shoes='shoes01/clothes/toigo_mj_cloth_shoes', shoezone=Z_ACC)
    make_body('f-evasee', 'F', [('dress01/clothes/toigo_camisole', out, None)], lift=.05, cover=2.6, shoes='shoes01/clothes/toigo_mj_cloth_shoes', shoezone=Z_ACC)
    make_body('f-tunique', 'F', [('dress01/clothes/wdg', out, None)], lift=.03, cover=1.6, kw={'weight': .58}, shoes='shoes01/clothes/toigo_mj_cloth_shoes', shoezone=Z_ACC)
    make_body('f-tailleur', 'F', [('suits01/clothes/toigo_female_suit_2', suit_zone, SMALL)], bare=lambda q: abs(q[0]) < .8 and q[1] > 5.6 and q[2] > .1, extra=slim_sleeves(.12), shoes='shoes01/clothes/toigo_mj_cloth_shoes', shoezone=Z_LEATHER, soft='veste')
    make_body('f-boubou', 'F', [('dress01/clothes/mindfront_kimono', out, None)], kw={'weight': .64}, shoes='shoes01/clothes/toigo_mj_cloth_shoes', shoezone=Z_ACC, vest=5.0, folds='boubou', soft='boubou')

    # Relief des tenues : plis du vêtement d'origine, ou plis tombants calculés.
    def folds(name, height, k=1.0, size=640):
        h = blur(height, 1.2) if height.max() <= 1 else height; gy, gx = np.gradient(np.asarray(Image.fromarray(h.astype('float32')).resize((size, size), Image.BICUBIC))); a = np.stack([-gx, gy], -1) * size / 26
        a = np.clip(a * k, -1, 1); save('plis-' + name, np.concatenate([a * .5 + .5, np.ones(a.shape[:2] + (1,)) * .5], -1), 72)
    def drape(seed, along=5, across=26, N=640):
        """Plis souples qui descendent le long du tissu, jamais réguliers."""
        g = np.random.default_rng(seed); y, x = np.mgrid[0:N, 0:N] / N; h = 0
        for i in range(14):
            f = np.round(g.uniform(.3, 1) * across); w = np.round(g.uniform(0, along)); h = h + np.sin(2 * np.pi * (x * f + np.sin(2 * np.pi * (y * w * .5 + g.random())) * .35) + g.random() * 6.28) * g.uniform(.2, 1) / 14
        return h * .5 + .5
    for n_, f_, k_ in (('m-costume', 'toigo_male_suit_3/NewSuit3-norm.png', 5), ('f-tailleur', 'toigo_female_suit_2/Fsuit2-norm.png', 6)):
        if want(n_): q = load(SU + f_, 640)[..., :2] * 2 - 1; gy, gx = np.gradient(drape(k_, 7, 9)); q = np.clip(q + np.stack([-gx, gy], -1) * 10, -1, 1); save('plis-' + n_, np.concatenate([q * .5 + .5, np.ones((640, 640, 1)) * .5], -1), 72)
    if want('m-boubou'):
        q = load(D + 'mindfront_kimono/F_Kimono_NRM.png', 640)[..., :2] * 2 - 1; h = drape(3, 4, 16); gy, gx = np.gradient(h); q = np.clip(q * 1.1 + np.stack([-gx, gy], -1) * 9, -1, 1)
        save('plis-boubou', np.concatenate([q * .5 + .5, np.ones((640, 640, 1)) * .5], -1), 72)
    if want('m-smoking'): folds('m-smoking', height=drape(5, 7, 9) * .45)
    if want('f-robe'): folds('f-robe', height=drape(7, 3, 22) * .5)
    if want('f-evasee'): folds('f-evasee', height=drape(8, 4, 20) * .5)
    if want('f-tunique'): folds('f-tunique', height=drape(9, 5, 12) * .4)

    # Cartes des tenues
    N = 1024
    if want('m-costume'): suit_maps('m-costume', SU + 'toigo_male_suit_3/NewSuit3.png', SU + 'toigo_male_suit_3/NewSuit3-norm.png')
    if want('m-smoking'): suit_maps('m-smoking', glob.glob(SU + 'toigo_suit_with_jacket*/SuitBowtie-diff2.png')[0], None, 'bow', .3)
    if want('f-tailleur'): suit_maps('f-tailleur', SU + 'toigo_female_suit_2/Fsuit2.png', SU + 'toigo_female_suit_2/Fsuit2-norm.png', 'female')
    k = load(D + 'mindfront_kimono/F_Kimono_COL.png', N)[..., :3]; sh = relief(D + 'mindfront_kimono/F_Kimono_NRM.png', N, .25)
    band = ((k[..., 1] > .69) & (k[..., 0] > .8)).astype(float)
    galon = band
    if want('m-boubou'):   # Sans ceinture, le galon s'arrête net sous le col au lieu de se déchiqueter jusqu'au sol.
        c = Clothes(glob.glob(D + 'mindfront_kimono/*.mhclo')[0]); t = triangulate(c.faces); pos, ok = raster(np.stack([c.vt[t[:, :, 1]][:, :, 0] * N, (1 - c.vt[t[:, :, 1]][:, :, 1]) * N], -1), c.fit(base['M'])[t[:, :, 0]], N, N)
        bas = blur((ok & (pos[..., 1] < 3.45) & (abs(pos[..., 0]) < 1.9)).astype(float), 3) > .02; galon = np.where(bas & ~(ok & (pos[..., 1] >= 3.45)), 0, band)
    y, x = np.mgrid[0:N, 0:N] / N; w = galon * (1 - .8 * wax_at(x * 34, y * 34)); want_map('m-boubou', np.ones_like(k) * .6, 1 - w, w, shade=sh)      # col brodé
    w = wax(N, 1, 14); w = np.where(band > .5, 1 - w, w); want_map('f-boubou', np.ones_like(k) * .6, 1 - w, w, shade=sh)
    y, x = np.mgrid[0:N, 0:N] / N
    d = load(D + 'toigo_halter_dress_midi/DressClothUV.png', N)[..., :3]
    fold = 1 + .10 * np.sin(x * 2 * np.pi * 19 + 1.5 * np.sin(y * 9)) * smooth(.35, .9, y)
    want_map('f-robe', np.ones_like(d) * .6, np.ones((N, N)), np.zeros((N, N)), shade=fold)
    # Bustier en pagne, ceinture et liseré assortis, jupe unie : un motif s'étirerait dans les plis.
    if want('f-evasee'): fl = np.where((y > .36) & (x < .77), (abs(y - .955) < .012) * 1., np.where(x > .85, 1, wax_at(x * 15, y * 15.5))); want_map('f-evasee', np.ones((N, N, 3)) * .6, 1 - fl, fl)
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
    NAT, RED, PLUM = [1.16, .76, .78], [1.32, .42, .48], [1.10, .48, .62]
    SKINS = {
        'f-jeune': ('young_african_female', dict(brow='eyebrow001', lips=NAT, lipk=.5, lids=.25, soften=.35)),
        'f-fete': ('young_african_female', dict(brow='eyebrow002', lips=RED, lipk=.52, lids=.6, soften=.35)),
        'f-mure': ('middleage_african_female', dict(brow='eyebrow001', lips=PLUM, lipk=.6, lids=.4, soften=.25)),
        'm-jeune': ('young_african_male', dict(lips=NAT, lipk=.3, brow='eyebrow010', soften=.25)),
        'm-barbe': ('young_african_male', dict(lips=NAT, lipk=.3, brow='eyebrow011', beard=.85, soften=.25)),
        'm-mur': ('middleage_african_male', dict(lips=NAT, lipk=.3, brow='eyebrow012', beard=.4)),
        'm-ancien': ('old_african_male', dict(lips=NAT, lipk=.3, brow='eyebrow012')),
    }
    for k, (src, a) in SKINS.items():
        if not ONLY or 'p:' + k in ONLY: skin_head(k, src, head_variant('F' if k[0] == 'f' else 'M', FACE_F if k[0] == 'f' else FACE_M), 'F' if k[0] == 'f' else 'M', **a)
    hs = 'sys/hair/'; h1 = 'hair01/hair/'
    make_head('f-naturel', 'F', 'f-fete', HF(), volume=.20, layers=6, lump=.05, coil=3.2, rings=True)
    make_head('f-afro', 'F', 'f-jeune', HF(**{'nose/nose-scale-horiz-decr': .2, 'mouth/mouth-lowerlip-volume-incr': .6, 'head/head-round': .4, 'head/head-oval': .2}), volume=.74, layers=11, lump=.07, coil=3.6, rings=True)
    make_head('f-carre', 'F', 'f-fete', HF(**{'cheek/l-cheek-bones-incr': .5, 'cheek/r-cheek-bones-incr': .5, 'nose/nose-scale-horiz-decr': .7}), hair=h1 + 'toigo_curled_under_bob')
    make_head('f-long', 'F', 'f-jeune', HF(**{'chin/chin-triangle': .5, 'nose/nose-scale-vert-decr': .5}), braids='longues', shape_kw={'african': .8})
    make_head('f-chignon', 'F', 'f-fete', HF(**{'head/head-oval': .9, 'eyes/l-eye-corner2-up': .5, 'eyes/r-eye-corner2-up': .5}), volume=.07, layers=6, coil=3.0, bun=.66, rings=True)
    make_head('f-tresses', 'F', 'f-jeune', HF(**{'head/head-round': .5, 'head/head-oval': .2, 'mouth/mouth-scale-horiz-incr': .3}), braids='collees', rings=True)
    make_head('f-foulard', 'F', 'f-mure', HF(**{'head/head-fat-incr': .5, 'head/head-oval': .2, 'head/head-round': .3}), wrap='gele', rings=True, shape_kw={'old': .12})
    make_head('m-ras', 'M', 'm-jeune', HM(), volume=.045, layers=3, coil=2.0)
    make_head('m-barbe', 'M', 'm-barbe', HM(**{'chin/chin-width-incr': .4, 'head/head-square': .3}), volume=.10, layers=4, coil=2.4)
    make_head('m-boucles', 'M', 'm-jeune', HM(**{'head/head-oval': .5, 'nose/nose-scale-horiz-decr': .4}), volume=.34, layers=8, lump=.10, coil=4.2)
    make_head('m-mur', 'M', 'm-mur', HM(**{'head/head-fat-incr': .6, 'head/head-round': .3}), volume=.035, layers=3, coil=2.0, shape_kw={'old': .3})
    make_head('m-ancien', 'M', 'm-ancien', HM(**{'head/head-rectangular': .3}), volume=.09, layers=4, coil=2.6, shape_kw={'old': .75})
    make_head('m-toque', 'M', 'm-barbe', HM(**{'cheek/l-cheek-bones-incr': .4, 'cheek/r-cheek-bones-incr': .4, 'chin/chin-prominent-incr': .3}), wrap='toque', volume=.05, layers=3, coil=2.0)

    # Squelettes (mètres, sol à 0), sans l'os racine.
    names = [b for b in m.bone_names if b != 'Root']; sk = {'os': names, 'parents': [names.index(m.bones[b]['parent']) if m.bones[b]['parent'] in names else -1 for b in names]}
    for s in 'FM':
        H, T, P = m.skeleton(base[s]); i = [m.bi[b] for b in names]
        eyeb = base[s][14598:14742].mean(0)
        sk[s] = {'tete': ((H[i] - [0, FLOOR[s], 0]) * .1).round(4).tolist(), 'bout': ((T[i] - [0, FLOOR[s], 0]) * .1).round(4).tolist(), 'yeux': ((eyeb - [0, FLOOR[s], 0]) * .1).round(4).tolist()}
    json.dump(sk, open(OUT + '/squelette.json', 'w'))

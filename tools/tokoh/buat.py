#!/usr/bin/env python3
"""Membangun tokoh manusia untuk Telapak dari data MakeHuman (CC0).

Sumber (tidak ikut repo, unduh dulu):
  --mpfb  https://github.com/makehumancommunity/mpfb2          mesh dasar hm08, target morf, rangka + bobot
  --data  https://github.com/makehuman-js/makehuman-data       kulit, rambut, pakaian, mata (aset resmi MakeHuman)

Hasil di assets/tokoh/:
  aset.json   rangka, topologi tiap bagian, daftar tokoh
  aset.bin    topologi bersama: indeks segitiga, uv, bobot kulit, peta las (untuk normal)
  <id>.bin    posisi titik tiap tokoh (int16), satu-satunya yang berbeda antar tokoh
  *.webp      tekstur

Semua tokoh memakai topologi yang sama, jadi yang disimpan per tokoh hanya posisi titiknya.
Jalankan: python3 tools/tokoh/buat.py --mpfb <dir mpfb2> --data <dir makehuman-data> [--out assets/tokoh]
Butuh numpy dan Pillow.
"""
import argparse, gzip, json, os, struct, sys
import numpy as np
from PIL import Image, ImageFilter, ImageChops

ap = argparse.ArgumentParser()
ap.add_argument('--mpfb', required=True)
ap.add_argument('--data', required=True)
ap.add_argument('--out', default='assets/tokoh')
A = ap.parse_args()
MP = os.path.join(A.mpfb, 'src/mpfb/data')
DT = os.path.join(A.data, 'public/data')
os.makedirs(A.out, exist_ok=True)

# ---------------------------------------------------------------- tokoh
# makro: gender 0 wanita..1 pria, age .5 = 25 th, 1 = 90 th, muscle, weight, proportions (0..1), ras (jumlah 1)
# detail: target wajah/badan tambahan {nama: bobot}; kulit: map kulit; warna_kulit/rambut: pengali warna saat tampil
def ras(a, c, f): return {'asian': a, 'caucasian': c, 'african': f}
TOKOH = {
  'pemain': dict(jk='m', tinggi=1.74, makro=dict(gender=1, age=.5, muscle=.62, weight=.47, proportions=.7, race=ras(.75, .2, .05)),
                 kulit='young_asian_male', rambut='short02', alis='eyebrow001', sepatu='shoes05',
                 detail={'head/head-oval': .3, 'nose/nose-width-incr': .2}),
  'tamu':   dict(jk='m', tinggi=1.72, makro=dict(gender=1, age=.52, muscle=.6, weight=.5, proportions=.6, race=ras(.6, .15, .25)),
                 kulit='young_asian_male', rambut='short04', alis='eyebrow003', sepatu='shoes06',
                 detail={'head/head-square': .35, 'chin/chin-width-incr': .3, 'nose/nose-width-incr': .3}),
  'cepat':  dict(jk='m', tinggi=1.75, makro=dict(gender=1, age=.5, muscle=.66, weight=.45, proportions=.75, race=ras(.7, .25, .05)),
                 kulit='young_asian_male', rambut='short03', alis='eyebrow002', sepatu='shoes05',
                 detail={'head/head-rectangular': .3, 'cheek/l-cheek-bones-incr': .3, 'cheek/r-cheek-bones-incr': .3}),
  'mesin':  dict(jk='m', tinggi=1.76, makro=dict(gender=1, age=.68, muscle=.5, weight=.62, proportions=.5, race=ras(.7, .2, .1)),
                 kulit='middleage_asian_male', rambut='short01', alis='eyebrow004', sepatu='shoes06',
                 detail={'head/head-round': .3, 'stomach/stomach-pregnant-incr': .12}),
  'rina':   dict(jk='f', tinggi=1.6, makro=dict(gender=0, age=.47, muscle=.55, weight=.42, proportions=.7, cupsize=.42, firmness=.6, race=ras(.85, .1, .05)),
                 kulit='young_asian_female', rambut='ponytail01', alis='eyebrow006', sepatu='shoes05',
                 detail={'head/head-oval': .4}),
  'bayu':   dict(jk='m', tinggi=1.77, makro=dict(gender=1, age=.53, muscle=.72, weight=.58, proportions=.6, race=ras(.45, .1, .45)),
                 kulit='young_african_male', rambut='afro01', alis='eyebrow005', sepatu='shoes06',
                 detail={'head/head-square': .3, 'nose/nose-width-incr': .4}),
  'dimas':  dict(jk='m', tinggi=1.82, makro=dict(gender=1, age=.48, muscle=.55, weight=.36, proportions=.8, race=ras(.65, .3, .05)),
                 kulit='young_asian_male', rambut='short03', alis='eyebrow002', sepatu='shoes05',
                 detail={'head/head-triangular': .35, 'chin/chin-height-incr': .3}),
  'sari':   dict(jk='f', tinggi=1.64, makro=dict(gender=0, age=.5, muscle=.62, weight=.45, proportions=.65, cupsize=.45, firmness=.6, race=ras(.6, .15, .25)),
                 kulit='young_asian_female', rambut='bob01', alis='eyebrow007', sepatu='shoes06',
                 detail={'head/head-diamond': .35}),
  'juara':  dict(jk='m', tinggi=1.7, makro=dict(gender=1, age=.74, muscle=.62, weight=.7, proportions=.45, race=ras(.75, .2, .05)),
                 kulit='old_asian_male', rambut='short01', alis='eyebrow004', sepatu='shoes06',
                 detail={'head/head-round': .45, 'head/head-fat-incr': .3, 'stomach/stomach-pregnant-incr': .2}),
}
PAKAIAN = {'m': 'male_casualsuit06', 'f': 'female_casualsuit02'}

# ---------------------------------------------------------------- mesh dasar
def muat_obj(path):
    v, vt, faces = [], [], {}
    g = None
    for line in open(path):
        if line.startswith('v '): v.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '): vt.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('g '): g = line.split()[1]
        elif line.startswith('f '):
            f = [[int(i) - 1 for i in t.split('/')[:2]] for t in line.split()[1:]]
            faces.setdefault(g, []).append(f)
    return np.array(v), np.array(vt), faces

V0, VT, FACES = muat_obj(os.path.join(MP, '3dobjs/base.obj'))
NV = len(V0)
NBODY = 13380
VG = json.load(open(os.path.join(MP, 'mesh_metadata/basemesh_vertex_groups.json')))
def grup_titik(nama): return np.concatenate([np.arange(a, b + 1) for a, b in VG[nama]])

_tcache = {}
def target(nama):
    if nama not in _tcache:
        p = os.path.join(MP, 'targets', nama + '.target.gz')
        idx, d = [], []
        if os.path.exists(p):
            for line in gzip.open(p, 'rt'):
                t = line.split()
                if len(t) == 4 and t[0][0] != '#': idx.append(int(t[0])); d.append([float(x) for x in t[1:]])
        elif 'averagemuscle-averageweight' not in nama and 'averagecup' not in nama: print('  target tidak ada:', nama)
        _tcache[nama] = (np.array(idx, dtype=int), np.array(d).reshape(-1, 3))
    return _tcache[nama]

MAKRO = json.load(open(os.path.join(MP, 'targets/macrodetails/macro.json')))['macrotargets']
def komponen(nama, nilai):
    out = []
    for p in MAKRO[nama]['parts']:
        lo, hi = p['lowest'], p['highest']
        if lo < nilai < hi:
            k = (nilai - lo) / (hi - lo)
            if p['low']: out.append((p['low'], 1 - k))
            if p['high']: out.append((p['high'], k))
    return out

def tumpukan(m):
    """Daftar (target, bobot) dari nilai makro; sama dengan TargetService MPFB."""
    m = {'gender': .5, 'age': .5, 'muscle': .5, 'weight': .5, 'proportions': .5, 'height': .5, 'cupsize': .5, 'firmness': .5, **m}
    c = {k: komponen(k, m[k]) for k in ['gender', 'age', 'muscle', 'weight', 'proportions', 'height', 'cupsize', 'firmness']}
    T = []
    for r, rw in m['race'].items():
        for a, aw in c['age']:
            for g, gw in c['gender']: T.append((f'macrodetails/{r}-{g}-{a}', rw * gw * aw))
    for g, gw in c['gender']:
        for a, aw in c['age']:
            for mu, mw in c['muscle']:
                for w, ww in c['weight']:
                    b = gw * aw * mw * ww
                    T.append((f'macrodetails/universal-{g}-{a}-{mu}-{w}', b))
                    for h, hw in c['height']: T.append((f'macrodetails/height/{g}-{a}-{mu}-{w}-{h}', b * hw))
                    if a != 'baby':
                        for p, pw in c['proportions']: T.append((f'macrodetails/proportions/{g}-{a}-{mu}-{w}-{p}', b * pw))
                    if g == 'female' and a != 'baby':
                        for cu, cw in c['cupsize']:
                            for fi, fw in c['firmness']:
                                if not (cu == 'averagecup' and fi == 'averagefirmness'): T.append((f'breast/female-{a}-{mu}-{w}-{cu}-{fi}', aw * mw * ww * cw * fw))
    return [(n, w) for n, w in T if w > .01]

def bentuk(spec):
    V = V0.copy()
    for nama, w in tumpukan(spec['makro']) + list(spec.get('detail', {}).items()):
        idx, d = target(nama)
        if len(idx): V[idx] += w * d
    return V

# ---------------------------------------------------------------- rangka
RIG = json.load(open(os.path.join(MP, 'rigs/standard/rig.default.json')))
WJS = json.load(open(os.path.join(MP, 'rigs/standard/weights.default.json')))['weights']
def sisi(pola): return [pola.replace('#', 'L'), pola.replace('#', 'R')]
SIMPAN = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'head', 'jaw']
for s in 'LR':
    SIMPAN += [f'eye.{s}', f'orbicularis03.{s}', f'orbicularis04.{s}']
    SIMPAN += [f'{b}.{s}' for b in ['clavicle', 'shoulder01', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist']]
    SIMPAN += [f'finger{i}-{j}.{s}' for i in range(1, 6) for j in range(1, 4)]
    SIMPAN += [f'{b}.{s}' for b in ['upperleg01', 'upperleg02', 'lowerleg01', 'lowerleg02', 'foot', 'toe1-1']]
def leluhur(n):
    while n not in SIMPAN:
        if n.startswith('toe') and n[-1] in 'LR': return 'toe1-1.' + n[-1]
        n = RIG[n]['parent']
    return n
# urutan: induk selalu sebelum anak
def kedalaman(n): return 0 if n == 'root' else 1 + kedalaman(leluhur(RIG[n]['parent']))
TULANG = sorted(SIMPAN, key=lambda n: (kedalaman(n), SIMPAN.index(n)))
BI = {n: i for i, n in enumerate(TULANG)}
INDUK = [-1 if n == 'root' else BI[leluhur(RIG[n]['parent'])] for n in TULANG]

W0 = np.zeros((NV, len(TULANG)), dtype=np.float32)  # bobot kulit mesh dasar pada rangka ringkas
for b, lst in WJS.items():
    if not lst: continue
    a = np.array(lst)
    np.add.at(W0[:, BI[leluhur(b)]], a[:, 0].astype(int), a[:, 1].astype(np.float32))
W0 /= np.maximum(W0.sum(1, keepdims=True), 1e-9)

def titik_rig(e, V):
    s = e['strategy']
    if s == 'CUBE': return V[grup_titik(e['cube_name'])].mean(0)
    if s == 'VERTEX': return V[e['vertex_index']]
    return V[e['vertex_indices']].mean(0)
def rangka(V):
    kepala = np.array([titik_rig(RIG[n]['head'], V) for n in TULANG])
    ekor = np.array([titik_rig(RIG[n]['tail'], V) for n in TULANG])
    return kepala, ekor

def top4(W):
    idx = np.argsort(-W, axis=1)[:, :4]
    w = np.take_along_axis(W, idx, 1)
    w = w / np.maximum(w.sum(1, keepdims=True), 1e-9)
    q = np.round(w * 255).astype(int)
    q[:, 0] += 255 - q.sum(1)  # jumlah tepat 255
    idx[q == 0] = 0
    return idx.astype(np.uint8), q.astype(np.uint8)

# ---------------------------------------------------------------- proksi (rambut, pakaian, mata, ...)
Y_PINGGUL = V0[grup_titik('joint-l-upper-leg')].mean(0)[1]; Y_LUTUT = V0[grup_titik('joint-l-knee')].mean(0)[1]
_pcache = {}
def proksi(jenis, nama):
    k = jenis + '/' + nama
    if k not in _pcache:
        d = json.load(open(os.path.join(DT, 'proxies', jenis, nama, nama + '.json')))
        F = np.array(d['faces']).reshape(-1, 10)
        assert (F[:, 0] == 11).all()
        m = d['metadata']
        _pcache[k] = dict(ref=np.array(m['ref_vIdxs']), w=np.array(m['weights']), off=np.array(m['offsets']), quad=F[:, 1:5], quv=F[:, 6:10],
                          uv=np.array(d['uvs'][0]).reshape(-1, 2), hapus=np.array(m['deleteVerts'], dtype=bool), rest=np.array(d['vertices']).reshape(-1, 3),
                          bahan=d['materials'][0], dir=os.path.join(DT, 'proxies', jenis, nama))
        P = _pcache[k]
        if jenis == 'eyes': buang_kornea(P)
        if nama == 'male_casualsuit06':  # celana panjang -> celana pendek olahraga, dipotong di pertengahan paha
            rest = pasang(P, V0); komp = komponen_quad(len(rest), P['quad'])
            bawah = np.zeros(len(rest), dtype=bool)
            for c in np.unique(komp):
                if rest[komp == c, 1].mean() < Y_PINGGUL + .6: bawah |= komp == c
            potong(P, Y_PINGGUL - .5 * (Y_PINGGUL - Y_LUTUT), bawah)
            P['hapus'] = P['hapus'] & ~((V0[:, 1] < Y_PINGGUL - .5 * (Y_PINGGUL - Y_LUTUT) + .25) & (V0[:, 1] > Y_LUTUT - 5))  # paha bawah, lutut, betis terlihat lagi
    return _pcache[k]
def pasang(P, V):
    p = (V[P['ref']] * P['w'][:, :, None]).sum(1) + P['off']
    if 'campur' in P: i, j, t = P['campur']; p[i] = p[i] + (p[j] - p[i]) * t[:, None]  # titik yang digeser ke garis potong
    return p
def bobot_proksi(P):
    w = (W0[P['ref']] * P['w'][:, :, None].astype(np.float32)).sum(1)
    if 'campur' in P: i, j, t = P['campur']; w[i] = w[i] + (w[j] - w[i]) * t[:, None].astype(np.float32)
    return w

def komponen_quad(n, quad):
    p = np.arange(n)
    def cari(a):
        while p[a] != a: p[a] = p[p[a]]; a = p[a]
        return a
    for q in quad:
        a = cari(q[0])
        for b in q[1:]: p[cari(b)] = a
    return np.array([cari(i) for i in range(n)])

def buang_kornea(P):
    """Mata resmi MakeHuman dua lapis: bola mata + kornea bening (uv di pojok tekstur). Tanpa transparansi, kornea dibuang."""
    simpan = P['uv'][P['quv']][:, :, 0].max(1) < .8
    P['quad'], P['quv'] = P['quad'][simpan], P['quv'][simpan]

def potong(P, y_potong, sebagian):
    """Potong mesh di bidang y = y_potong (ruang mesh dasar): quad di bawahnya dibuang, quad yang terpotong
    ditarik ke bidang itu sepanjang rusuknya supaya ujungnya rapi. sebagian: topeng titik yang boleh dipotong."""
    rest = pasang(P, V0); y = rest[:, 1]
    bawah = sebagian & (y < y_potong)
    quad, quv = P['quad'], P['quv']
    nb = bawah[quad].sum(1)
    simpan = nb < 4
    tetangga = {}  # titik bawah -> (titik atas paling tegak, uv keduanya di quad itu)
    for q, u in zip(quad[simpan & (nb > 0)], quv[simpan & (nb > 0)]):
        for k in range(4):
            a = q[k]
            if not bawah[a]: continue
            for kk in ((k + 1) % 4, (k + 3) % 4):
                b = q[kk]
                if bawah[b]: continue
                d = np.hypot(rest[a, 0] - rest[b, 0], rest[a, 2] - rest[b, 2])
                if a not in tetangga or d < tetangga[a][0]: tetangga[a] = (d, b, u[k], u[kk])
    # titik bawah tanpa tetangga atas di rusuk (pojok diagonal): pakai titik atas terdekat
    atas = np.where(sebagian & ~bawah)[0]
    for q in quad[simpan & (nb > 0)]:
        for a in q:
            if bawah[a] and a not in tetangga:
                b = atas[np.argmin(((rest[atas] - rest[a]) ** 2).sum(1))]; tetangga[a] = (0, b, None, None)
    ia = np.array(sorted(tetangga)); ib = np.array([tetangga[a][1] for a in ia])
    t = np.clip((y_potong - y[ia]) / np.maximum(y[ib] - y[ia], 1e-6), 0, 1)
    uv = list(P['uv']); quv = quv.copy(); baru = {}
    for a, tt in zip(ia, t):
        _, b, ua, ub = tetangga[a]
        if ua is None: continue
        baru[(a, ua)] = len(uv); uv.append(P['uv'][ua] + (P['uv'][ub] - P['uv'][ua]) * tt)
    for qi in np.where(simpan & (nb > 0))[0]:
        for k in range(4):
            kk = (int(quad[qi, k]), int(quv[qi, k]))
            if kk in baru: quv[qi, k] = baru[kk]
    P['quad'], P['quv'], P['uv'], P['campur'] = quad[simpan], quv[simpan], np.array(uv), (ia, ib, t)
    return rest

# ---------------------------------------------------------------- topologi
class Bin:
    def __init__(self): self.b = bytearray()
    def add(self, arr):
        while len(self.b) % 4: self.b.append(0)
        o = len(self.b); self.b += np.ascontiguousarray(arr).tobytes(); return o

def segitiga(quad, quv):
    """Quad (titik, uv) -> titik render unik (titik, uv) + segitiga."""
    kunci = {}
    tri = []
    vs, us = [], []
    for q, u in zip(quad, quv):
        ids = []
        for a, b in zip(q, u):
            k = (int(a), int(b))
            if k not in kunci: kunci[k] = len(vs); vs.append(k[0]); us.append(k[1])
            ids.append(kunci[k])
        tri.append([ids[0], ids[1], ids[2]])
        if len(ids) == 4 and ids[3] != ids[0]: tri.append([ids[0], ids[2], ids[3]])
    return np.array(vs), np.array(us), np.array(tri)

LENGAN = {s: [BI[f'{b}.{s}'] for b in ['shoulder01', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist']] + [BI[f'finger{i}-{j}.{s}'] for i in range(1, 6) for j in range(1, 4)] for s in 'LR'}
def grup_lengan(W, tri, s):
    a = W[:, LENGAN[s]].sum(1) >= .5
    return tri[a[tri].all(1)]

bin_aset = Bin()
ASET = {'tulang': TULANG, 'induk': INDUK, 'bagian': {}, 'tokoh': {}}
def simpan_bagian(nama, vs, us, uv, W, grup, las=None):
    """vs: titik sumber tiap titik render (untuk las normal), W: bobot per titik sumber, grup: {nama: tri}."""
    las = vs if las is None else las
    _, las = np.unique(las, return_inverse=True)
    si, sw = top4(W[vs])
    uvq = np.round(np.clip(uv[us], 0, 1) * 65535).astype(np.uint16)
    e = {'nv': len(vs), 'uv': bin_aset.add(uvq), 'si': bin_aset.add(si), 'sw': bin_aset.add(sw), 'las': bin_aset.add(las.astype(np.uint16)), 'nlas': int(las.max()) + 1, 'grup': {}}
    for g, tri in grup.items(): e['grup'][g] = [bin_aset.add(tri.astype(np.uint16)), int(tri.size)]
    ASET['bagian'][nama] = e
    return e

# badan: grup terlihat tergantung pakaian (titik di balik pakaian dibuang supaya tidak tembus)
bq = np.array([[p[0] for p in f] for f in FACES['body']]); bu = np.array([[p[1] for p in f] for f in FACES['body']])
B_vs, B_us, B_tri = segitiga(bq, bu)

def grup_badan(jk):
    hapus = np.zeros(NV, dtype=bool)
    for jenis, nama in [('clothes', PAKAIAN[jk]), ('clothes', 'shoes05')]: hapus |= proksi(jenis, nama)['hapus']
    return B_tri[~hapus[B_vs][B_tri].any(1)]
gb = {}
for jk in 'mf':
    t = grup_badan(jk); gb[jk] = t
    for s in 'LR': gb[f'{jk}.{s}'] = grup_lengan(W0[B_vs], t, s)
simpan_bagian('badan', B_vs, B_us, VT, W0, gb)

def bagian_proksi(nama_bagian, jenis, nama, pisah=None):
    """Simpan topologi proksi. pisah(P, vs) -> {grup: topeng titik render} untuk memecah (kaus/celana)."""
    P = proksi(jenis, nama)
    vs, us, tri = segitiga(P['quad'], P['quv'])
    W = bobot_proksi(P)
    if nama_bagian not in ASET['bagian']:
        grup = {'semua': tri}
        if pisah: grup = pisah(P, vs, tri, W)
        simpan_bagian(nama_bagian, vs, us, P['uv'], W, grup)
    return P, vs

def pisah_pakaian(P, vs, tri, W):
    # kaus dan celana = komponen terpisah; dibedakan dari tinggi rata-rata
    komp = komponen_quad(len(P['rest']), P['quad'])
    y = pasang(P, V0)[:, 1]
    atas = np.zeros(len(P['rest']), dtype=bool)
    for k in np.unique(komp):
        m = komp == k
        if y[m].mean() > Y_PINGGUL + .6: atas |= m
    a = atas[vs]
    g = {'kaus': tri[a[tri].all(1)], 'celana': tri[(~a)[tri].all(1)]}
    for s in 'LR': g['kaus.' + s] = grup_lengan(W[vs], g['kaus'], s)
    return g

# ---------------------------------------------------------------- tekstur
def webp(im, nama, q=86, ukuran=None):
    if ukuran and im.size[0] != ukuran: im = im.resize((ukuran, ukuran), Image.LANCZOS)
    p = os.path.join(A.out, nama + '.webp'); im.save(p, 'WEBP', quality=q, method=6); return nama + '.webp'
TEKS = {}
def tekstur(kunci, buat):
    if kunci not in TEKS: TEKS[kunci] = buat()
    return TEKS[kunci]
def gambar_bahan(P, kunci='mapDiffuse'): return Image.open(os.path.join(P['dir'], P['bahan'][kunci]))

# ---------------------------------------------------------------- bangun tiap tokoh
for tid, spec in TOKOH.items():
    jk = spec['jk']
    V = bentuk(spec)
    # skala ke tinggi yang diminta (dm -> m), telapak sepatu di y = 0
    Ps, vs_s = bagian_proksi('sepatu', 'clothes', 'shoes05')
    sep = pasang(Ps, V)
    y0 = sep[:, 1].min(); tinggi = V[:NBODY, 1].max() - y0
    k = spec['tinggi'] / tinggi
    def dunia(p): return (p - [0, y0, 0]) * k
    kepala, ekor = rangka(V)
    bag = []
    def tambah(aset, grup, bahan, pos_sumber, vs, **lain): bag.append(dict(aset=aset, grup=grup, bahan=bahan, _pos=dunia(pos_sumber)[vs], **lain))
    tambah('badan', jk, 'kulit', V, B_vs)
    Pp, vs_p = bagian_proksi('pakaian_' + jk, 'clothes', PAKAIAN[jk], pisah_pakaian)
    pk = pasang(Pp, V)
    tambah('pakaian_' + jk, 'kaus', 'kaus', pk, vs_p); tambah('pakaian_' + jk, 'celana', 'celana', pk, vs_p)
    tambah('sepatu', 'semua', 'sepatu', sep, vs_s)
    for nb, jenis, nama, bahan in [('mata', 'eyes', 'HighPolyEyes', 'mata'), (spec['alis'], 'eyebrows', spec['alis'], 'alis'), ('bulumata', 'eyelashes', 'eyelashes02', 'bulumata'), (spec['rambut'], 'hair', spec['rambut'], 'rambut')]:
        Px, vx = bagian_proksi(nb, jenis, nama)
        tambah(nb, 'semua', bahan, pasang(Px, V), vx)
    # posisi int16 dalam kotak pembatas tokoh
    semua = np.concatenate([b['_pos'] for b in bag])
    lo, hi = semua.min(0), semua.max(0)
    bn = Bin()
    for b in bag:
        q = np.round((b.pop('_pos') - lo) / (hi - lo) * 65535).astype(np.uint16); b['pos'] = bn.add(q)
    open(os.path.join(A.out, tid + '.bin'), 'wb').write(bn.b)
    r = lambda a: [round(float(x), 5) for x in a]
    Ph = proksi('hair', spec['rambut'])
    ASET['tokoh'][tid] = dict(jk=jk, tinggi=spec['tinggi'], lo=r(lo), hi=r(hi), kepala=[r(dunia(p)) for p in kepala], ekor=[r(dunia(p)) for p in ekor], bagian=bag,
        tekstur=dict(
            kulit=tekstur('kulit_' + spec['kulit'], lambda: webp(Image.open(os.path.join(DT, 'skins', spec['kulit'], json.load(open(os.path.join(DT, 'skins', spec['kulit'], spec['kulit'] + '.json')))['mapDiffuse'])).convert('RGB'), 'kulit_' + spec['kulit'], 90)),
            rambut=tekstur('rambut_' + spec['rambut'], lambda: webp(gambar_bahan(Ph).convert('RGBA'), 'rambut_' + spec['rambut'], 88)),
            alis=tekstur(spec['alis'], lambda: webp(gambar_bahan(proksi('eyebrows', spec['alis'])).convert('RGBA'), spec['alis'], 88, 256)),
            bulumata=tekstur('bulumata', lambda: webp(gambar_bahan(proksi('eyelashes', 'eyelashes02')).convert('RGBA'), 'bulumata', 88, 256)),
            mata=tekstur('mata', lambda: webp(Image.open(os.path.join(DT, 'proxies/eyes/HighPolyEyes/textures/brown_eye.png')).convert('RGB'), 'mata', 90, 256)),
            sepatu=tekstur('sepatu', lambda: webp(gambar_bahan(Ps).convert('RGB'), 'sepatu', 86)),
            pakaian=tekstur('pakaian_' + jk, lambda: webp(gambar_bahan(Pp, 'mapAO').convert('L'), 'pakaian_' + jk, 88)),
            pakaian_n=tekstur('pakaian_n_' + jk, lambda: webp(gambar_bahan(Pp, 'mapNormal').convert('RGB'), 'pakaian_n_' + jk, 90)),
        ))
    print(f'{tid}: {sum(ASET["bagian"][b["aset"]]["nv"] for b in bag)} titik, {len(bn.b) // 1024} KB')

open(os.path.join(A.out, 'aset.bin'), 'wb').write(bin_aset.b)
json.dump(ASET, open(os.path.join(A.out, 'aset.json'), 'w'), separators=(',', ':'))
print('aset.bin', len(bin_aset.b) // 1024, 'KB; tulang', len(TULANG))

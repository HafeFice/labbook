# Laborbuch-App: Auswertung von LC-MS und Bild eines NMR-Spektrums für Claude (Werkzeuge lcms_auswerten und
# nmr_auswerten, src/main/auswertung.ts). Auftrag aus der Auswertung der Chat-Gespräche vom 11.11.2026: Claude schrieb
# für jede Messung neue Skripte über die Shell, die Hälfte der Fehler kam daher. Dieses Skript ist fest, wird von der App
# mit einer Eingabedatei aufgerufen und schreibt Bilder und ergebnis.json in den Ausgabeordner. Es liest nur; nichts geht
# nach außen.
#
#   python -X utf8 auswertung.py <eingabe.json>
#
# LC-MS: Agilent .D (UV über rainbow-api, MS mit eigenem Leser wie in den LC-MS-Skripten des Nutzers, Roh-m/z), Thermo .raw
# (fisher-py) und die offenen Formate mzML und mzXML (eigener Leser, ohne weitere Pakete; dorthin lassen sich die Daten
# aller Hersteller mit ProteoWizard umwandeln). Reinheit nach den Regeln in Gemeinsam/Methoden.md („Integrale immer zeigen“): Basislinie aus der Spur
# außerhalb der Peaks, unter Peaks überbrückt (asymmetrische kleinste Quadrate, folgt dem Gradientenbuckel), jeder Peak
# bis zur Basislinie, Nachbarn senkrecht am Tal getrennt; Bild mit Basislinie, Grenzen und Prozent je Wellenlänge.
# NMR: die App verarbeitet und wertet aus (Phase, Basislinie, Integrale, Multipletts wie im NMR-Fenster), hier entsteht
# nur das Bild im festen Layout für Laborbücher (Spur, Integrale, Peakliste, Ausschnitte).
import json
import os
import re
import struct
import sys
import traceback


def fehlt(paket, pip):
    raise SystemExit(json.dumps({'fehler': f'Python-Paket {paket} fehlt. Installieren mit: python -m pip install {pip}'}, ensure_ascii=False))


try:
    import numpy as np
except ImportError:
    fehlt('numpy', 'numpy')
try:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib import rcParams
except ImportError:
    fehlt('matplotlib', 'matplotlib')

rcParams['font.family'] = 'Arial'
rcParams['mathtext.fontset'] = 'custom'
rcParams['mathtext.rm'] = 'Arial'
BLAU = '#3c3cf0'
HELL = ['#cfe0f7', '#f7dccf', '#d7efd2', '#eadcf3', '#f4efc8', '#d3eeee']

# ---------------------------------------------------------------------------------------------------------------------
# LC-MS lesen

_POW8 = np.array([1, 8, 64, 512], dtype=np.uint32)


def agilent_ms(pfad):
    """MSD1.MS (LC, ChemStation) mit Roh-m/z in 0,05er Schritten; wie rainbow.agilent.chemstation.parse_ms."""
    with open(pfad, 'rb') as f:
        su = struct.Struct('>H').unpack
        iu = struct.Struct('>I').unpack
        if iu(f.read(4))[0] != 0x01320000:
            raise ValueError('MSD1.MS hat ein unbekanntes Format')
        f.seek(0x116)
        n = iu(f.read(4))[0]
        f.seek(0x10A)
        f.seek(su(f.read(2))[0] * 2 - 2)
        scans = []
        for _ in range(n):
            f.read(2)
            t = iu(f.read(4))[0] / 60000
            f.read(6)
            pc = su(f.read(2))[0]
            f.read(4)
            b = f.read(pc * 4)
            f.read(10)
            if len(b) < pc * 4:
                break
            mz = np.ndarray(pc, '>H', b, 0, 4) / 20.0
            enc = np.ndarray(pc, '>H', b, 2, 4)
            it = (_POW8[enc >> 14] * (enc & 0x3fff)).astype(float)
            o = np.argsort(mz)
            scans.append((t, mz[o], it[o]))
    return scans


def agilent_signale(ddir):
    """Signalbeschriftung je .ch-Datei (z. B. „DAD1 A, Sig=210,4 Ref=off“): Wellenlänge, Bandbreite, Referenz."""
    aus = {}
    for name in sorted(os.listdir(ddir)):
        if not name.lower().endswith('.ch'):
            continue
        try:
            with open(os.path.join(ddir, name), 'rb') as f:
                kopf = f.read(6144).decode('latin1', 'ignore').replace('\x00', '')
        except OSError:
            continue
        m = re.search(r'Sig=(\d+),(\d+)\s+Ref=(off|\d+,\d+|\d+)', kopf, re.I)
        if m:
            aus[name] = {'nm': int(m.group(1)), 'breite': int(m.group(2)), 'referenz': m.group(3)}
    return aus


def lies_agilent(ddir):
    try:
        import rainbow as rb
    except ImportError:
        fehlt('rainbow-api', 'rainbow-api')
    uv = {}
    ds = rb.read(ddir)
    for df in ds.datafiles:
        if df.detector == 'UV':
            for k, lab in enumerate(df.ylabels):
                try:
                    nm = int(float(lab))
                except (TypeError, ValueError):
                    continue
                uv.setdefault(nm, (np.asarray(df.xlabels, float), np.asarray(df.data[:, k], float)))
    ms = os.path.join(ddir, 'MSD1.MS')
    scans = agilent_ms(ms) if os.path.exists(ms) else []
    return uv, scans, agilent_signale(ddir)


def lies_thermo(pfad, polaritaet):
    try:
        from fisher_py import RawFile
    except ImportError:
        fehlt('fisher-py', 'fisher-py')
    raw = RawFile(pfad)
    scans = []
    gesehen = set()
    for s in range(raw.first_scan, raw.last_scan + 1):
        mz, it, _ch, ev = raw.get_scan_from_scan_number(s)
        text = str(ev)
        pol = '-' if re.search(r'(^|\s)-\s', text) or ' - ' in text else '+'
        gesehen.add(pol)
        if pol != polaritaet:
            continue
        rt = raw.get_retention_time_from_scan_number(s)
        mz = np.asarray(mz, float)
        o = np.argsort(mz)
        scans.append((rt, mz[o], np.asarray(it, float)[o]))
    return {}, scans, {}, sorted(gesehen)


# offene Formate: mzML (PSI) und mzXML. Gelesen werden die MS1-Spektren der gewählten Polarität und, wenn die Datei
# UV-Spektren eines Diodenarrays enthält (Wellenlängen-Feld), Spuren bei den gewünschten Wellenlängen.
_FEIN = {'MS:1000079', 'MS:1000084', 'MS:1000484'}  # FT-ICR, Flugzeit, Orbitrap: genaue Masse
_NUMPRESS = {'MS:1002312', 'MS:1002313', 'MS:1002314', 'MS:1002746', 'MS:1002747', 'MS:1002748'}


def _xmlname(el):
    return el.tag.rsplit('}', 1)[-1]


def _zahlenfeld(text, bits, gepackt, gross=False):
    import base64
    import zlib
    b = base64.b64decode(text or '')
    if gepackt and b:
        b = zlib.decompress(b)
    return np.frombuffer(b, dtype=('>' if gross else '<') + ('f8' if bits == 64 else 'f4')).astype(float)


def _uv_aus_spektren(pda, wunsch):
    """UV-Spuren aus den Spektren eines Diodenarrays: je Wellenlänge der Wert, zwischen den Kanälen interpoliert."""
    uv = {}
    if not pda:
        return uv
    lo = max(float(w.min()) for _, w, _ in pda if len(w))
    hi = min(float(w.max()) for _, w, _ in pda if len(w))
    for nm in (wunsch or [210, 254, 280]):
        nm = int(round(float(nm)))
        if lo <= nm <= hi:
            t = np.array([x[0] for x in pda])
            y = np.array([float(np.interp(nm, w[np.argsort(w)], i[np.argsort(w)])) for _, w, i in pda])
            o = np.argsort(t)
            uv[nm] = (t[o], y[o])
    return uv


def lies_mzml(pfad, polaritaet, wunsch_nm=None):
    import xml.etree.ElementTree as ET
    gruppen = {}
    scans, pda = [], []
    gesehen = set()
    fein = False
    andere = 0
    ohne_einheit = False

    def angaben(el):
        aus = []
        for k in el:
            n = _xmlname(k)
            if n == 'cvParam':
                aus.append((k.get('accession'), k.get('value'), k.get('unitAccession')))
            elif n == 'referenceableParamGroupRef':
                aus.extend(gruppen.get(k.get('ref'), []))
        return aus

    for _, el in ET.iterparse(pfad, events=('end',)):
        n = _xmlname(el)
        if n == 'referenceableParamGroup':
            gruppen[el.get('id')] = angaben(el)
        elif n == 'analyzer':
            if any(a in _FEIN for a, _, _ in angaben(el)):
                fein = True
        elif n == 'chromatogram':
            el.clear()
        elif n == 'spectrum':
            acc = {a: v for a, v, _ in angaben(el)}
            t = None
            felder = {}
            for k in el.iter():
                kn = _xmlname(k)
                if kn == 'scan' and t is None:
                    for a, v, u in angaben(k):
                        if a == 'MS:1000016' and v not in (None, ''):
                            t = float(v) / (60.0 if u == 'UO:0000010' else 1.0)
                            ohne_einheit = ohne_einheit or not u
                elif kn == 'binaryDataArray':
                    bp = {a for a, _, _ in angaben(k)}
                    if bp & _NUMPRESS:
                        raise ValueError('mzML mit Numpress-Kompression wird nicht gelesen; bitte ohne Numpress umwandeln (msconvert --zlib)')
                    art = 'mz' if 'MS:1000514' in bp else 'int' if 'MS:1000515' in bp else 'nm' if 'MS:1000617' in bp else None
                    if art:
                        text = next((x.text for x in k if _xmlname(x) == 'binary'), '')
                        felder[art] = _zahlenfeld(text, 64 if 'MS:1000523' in bp else 32, 'MS:1000574' in bp)
            if t is not None and 'int' in felder:
                if 'nm' in felder and len(felder['nm']) == len(felder['int']):
                    pda.append((t, felder['nm'], felder['int']))
                elif 'mz' in felder and len(felder['mz']) == len(felder['int']):
                    if str(acc.get('MS:1000511', '1')) != '1':
                        andere += 1
                    else:
                        pol = '-' if 'MS:1000129' in acc else '+' if 'MS:1000130' in acc else None
                        gesehen.add(pol or '?')
                        if pol in (None, polaritaet):
                            o = np.argsort(felder['mz'])
                            scans.append((t, felder['mz'][o], felder['int'][o]))
            el.clear()
    scans.sort(key=lambda x: x[0])
    hinweise = [f'{andere} Spektren höherer Stufe (MS/MS) übergangen'] if andere else []
    if ohne_einheit:
        hinweise.append('Scanzeiten ohne Einheit in der Datei: als Minuten gelesen')
    return _uv_aus_spektren(pda, wunsch_nm), scans, sorted(gesehen), fein, hinweise


def lies_mzxml(pfad, polaritaet):
    import base64
    import zlib
    import xml.etree.ElementTree as ET
    scans = []
    gesehen = set()
    fein = False
    andere = 0
    for _, el in ET.iterparse(pfad, events=('end',)):
        n = _xmlname(el)
        if n == 'msMassAnalyzer':
            v = (el.get('value') or '').lower()
            fein = fein or any(x in v for x in ('tof', 'orbitrap', 'ft'))
        elif n == 'scan':
            if (el.get('msLevel') or '1') != '1':
                andere += 1
                continue
            m = re.match(r'PT([\d.]+)([SM])', el.get('retentionTime') or '')
            peaks = next((k for k in el if _xmlname(k) == 'peaks'), None)
            if not m or peaks is None:
                continue
            t = float(m.group(1)) / (60.0 if m.group(2) == 'S' else 1.0)
            pol = el.get('polarity') if el.get('polarity') in ('+', '-') else None
            gesehen.add(pol or '?')
            if pol not in (None, polaritaet):
                continue
            b = base64.b64decode(peaks.text or '')
            if (peaks.get('compressionType') or 'none') == 'zlib' and b:
                b = zlib.decompress(b)
            a = np.frombuffer(b, dtype='>f8' if (peaks.get('precision') or '32') == '64' else '>f4').astype(float)
            mz, it = a[0::2], a[1::2]
            o = np.argsort(mz)
            scans.append((t, mz[o], it[o]))
    scans.sort(key=lambda x: x[0])
    hinweise = [f'{andere} Spektren höherer Stufe (MS/MS) übergangen'] if andere else []
    return {}, scans, sorted(gesehen), fein, hinweise


def lies_offen(pfad, polaritaet, wunsch_nm=None):
    return lies_mzxml(pfad, polaritaet) if pfad.lower().endswith('.mzxml') else lies_mzml(pfad, polaritaet, wunsch_nm)


# ---------------------------------------------------------------------------------------------------------------------
# LC-MS auswerten

def basislinie(y, lam=1e6, p=0.005, runden=12):
    """Asymmetrische kleinste Quadrate (Eilers): glatt, unter den Peaks, folgt dem Gradientenbuckel."""
    from scipy import sparse
    from scipy.sparse.linalg import spsolve
    n = len(y)
    if n < 10:
        return np.full(n, float(np.min(y)))
    d = sparse.diags([1, -2, 1], [0, -1, -2], shape=(n, n - 2))
    dd = lam * d.dot(d.transpose())
    w = np.ones(n)
    z = y
    for _ in range(runden):
        wm = sparse.spdiags(w, 0, n, n)
        z = spsolve((wm + dd).tocsc(), w * y)
        w = p * (y > z) + (1 - p) * (y < z)
    return np.asarray(z)


def uv_peaks(x, y, von, bis, schwelle, grenzen):
    """Peaks einer UV-Spur mit lokaler Basislinie (HPLC_Anlagen.md: „Reinheiten mit lokaler Basislinie integrieren“).
    Gefunden werden sie auf der Spur minus einer weichen Basislinie (folgt dem Gradientenbuckel); integriert wird jede
    Gruppe aneinanderstoßender Peaks über einer Geraden von ihrem Anfang zu ihrem Ende, Nachbarn senkrecht am Tal
    getrennt. Am 11.11.2026 gab eine durchgehende Basislinie unter dem Buckel bei 210 nm einen Scheinpeak mit 12 %."""
    from scipy.signal import find_peaks, savgol_filter
    m = (x >= von) & (x <= bis)
    idx = np.where(m)[0]
    if len(idx) < 20:
        return [], [], []
    ys = savgol_filter(y, 7, 2) if len(y) > 9 else y.copy()
    dt = float(np.median(np.diff(x))) if len(x) > 1 else 0.01
    weich = np.zeros_like(ys)
    weich[idx] = basislinie(ys[idx], lam=max(1e3, min((0.1 / max(dt, 1e-4)) ** 4, 1e10)), p=0.01)
    sig = ys - weich
    hinweise = []
    if grenzen:
        bereiche = []
        for a, b in grenzen:
            i0 = int(np.searchsorted(x, min(a, b)))
            i1 = int(np.searchsorted(x, max(a, b))) - 1
            if i1 > i0:
                bereiche.append((i0, i1))
        bereiche.sort()
        hinweise.append('Peakgrenzen von Hand vorgegeben')
    else:
        hoch = float(np.max(sig[idx]))
        rausch = float(np.median(np.abs(np.diff(sig[idx])))) * 1.5 + 1e-9
        pk, _ = find_peaks(np.where(m, sig, -np.inf), prominence=max(schwelle * hoch, 6 * rausch), width=2)
        bereiche = []
        for p in pk:
            hoehe = sig[p]
            lo = p
            while lo > idx[0] and sig[lo - 1] < sig[lo] and sig[lo] > 0.005 * hoehe:
                lo -= 1
            hi = p
            while hi < idx[-1] and sig[hi + 1] < sig[hi] and sig[hi] > 0.005 * hoehe:
                hi += 1
            bereiche.append((lo, hi))
        bereiche.sort()
        # überlappende Nachbarn am Tal senkrecht trennen
        for k in range(1, len(bereiche)):
            a0, a1 = bereiche[k - 1]
            b0, b1 = bereiche[k]
            if b0 < a1:
                lo_, hi_ = max(a0, b0), min(a1, b1)
                tal = lo_ + int(np.argmin(ys[lo_:hi_ + 1])) if hi_ > lo_ else b0
                bereiche[k - 1] = (a0, tal)
                bereiche[k] = (tal, b1)
    # Gruppen aneinanderstoßender Peaks: eine Gerade von Anfang bis Ende der Gruppe
    gruppen = []
    for b in bereiche:
        if gruppen and b[0] <= gruppen[-1][-1][1]:
            gruppen[-1].append(b)
        else:
            gruppen.append([b])
    peaks = []
    linien = []
    for g in gruppen:
        s, e = g[0][0], g[-1][1]
        if e <= s:
            continue
        gerade = ys[s] + (ys[e] - ys[s]) * (x[s:e + 1] - x[s]) / (x[e] - x[s])
        linien.append((s, e, gerade))
        for lo, hi in g:
            if hi <= lo:
                continue
            seg = ys[lo:hi + 1] - gerade[lo - s:hi - s + 1]
            flaeche = float(np.trapezoid(np.clip(seg, 0, None), x[lo:hi + 1]))
            p = lo + int(np.argmax(seg))
            peaks.append({'rt': round(float(x[p]), 3), 'von': round(float(x[lo]), 3), 'bis': round(float(x[hi]), 3), 'hoehe': round(float(seg[p - lo]), 1), 'roh_max': round(float(y[p]), 1), 'flaeche': flaeche, '_i': (lo, hi, p, s)})
    gesamt = sum(p['flaeche'] for p in peaks) or 1.0
    for p in peaks:
        p['prozent'] = round(100 * p['flaeche'] / gesamt, 1)
        p['flaeche'] = round(p['flaeche'], 2)
    if any(p['roh_max'] > 2000 for p in peaks):
        hinweise.append('Peak über 2000 mAU: Fläche gestaucht, die Reinheit ist nur eine Untergrenze; verdünnt nachmessen')
    return peaks, linien, hinweise


def eic(scans, mz, tol):
    t = np.array([s[0] for s in scans])
    y = np.array([float(s[2][(s[1] >= mz - tol) & (s[1] <= mz + tol)].sum()) for s in scans])
    return t, y


def spektrum(scans, t0, t1, bg=None, binw=0.1):
    lo = min((float(s[1][0]) for s in scans if len(s[1])), default=100.0)
    hi = max((float(s[1][-1]) for s in scans if len(s[1])), default=1000.0)
    kanten = np.arange(np.floor(lo) - binw / 2, np.ceil(hi) + binw, binw)

    def summe(a, b):
        h = np.zeros(len(kanten) - 1)
        k = 0
        for t, mz, it in scans:
            if a <= t <= b:
                h += np.histogram(mz, kanten, weights=it)[0]
                k += 1
        return h, k

    h, k = summe(t0, t1)
    if not k:
        return []
    h = h / k
    if bg:
        hb = np.zeros_like(h)
        kb = 0
        for a, b in bg:
            x, kk = summe(a, b)
            hb += x
            kb += kk
        if kb:
            h = np.clip(h - hb / kb, 0, None)
    x = kanten[:-1] + binw / 2
    # benachbarte Klassen zu Zentroiden
    idx = np.where(h > 0)[0]
    if not len(idx):
        return []
    gruppen = np.split(idx, np.where(np.diff(idx) > max(1, int(round(0.6 / binw))))[0] + 1)
    peaks = [(float((x[g] * h[g]).sum() / h[g].sum()), float(h[g].sum())) for g in gruppen]
    mx = max(p[1] for p in peaks)
    return sorted([p for p in peaks if p[1] >= 0.03 * mx], key=lambda p: -p[1])


def lcms(e):
    pfad = e['datei']
    aus = e['aus']
    stamm = e.get('name') or 'LCMS'
    offen = pfad.lower().endswith(('.mzml', '.mzxml'))
    thermo = pfad.lower().endswith('.raw')
    # fein: genaue Masse (Thermo; bei mzML und mzXML nach dem Analysator in der Datei)
    fein = thermo
    hinweise = []
    if offen:
        uv, scans, polaritaeten, fein, hin = lies_offen(pfad, e.get('polaritaet') or '+', e.get('wellenlaengen'))
        signale = {}
        hinweise += hin
        hinweise.append('mzML/mzXML: m/z-Fenster ' + ('für genaue Masse' if fein else 'für Einheitsauflösung') + ' nach dem Analysator in der Datei gewählt; mit toleranz anpassen, wenn es nicht passt')
        if len([x for x in polaritaeten if x != '?']) > 1:
            hinweise.append(f"Datei hat beide Polaritäten; ausgewertet: {e.get('polaritaet') or '+'}")
        if not scans:
            hinweise.append('Keine MS1-Spektren der gewählten Polarität in der Datei')
        if not uv:
            hinweise.append('Keine UV-Spektren in der Datei (oder die gewünschten Wellenlängen liegen außerhalb)')
    elif thermo:
        uv, scans, signale, polaritaeten = lies_thermo(pfad, e.get('polaritaet') or '+')
        hinweise.append('Thermo: UV wird nicht gelesen, nur MS')
        if len(polaritaeten) > 1:
            hinweise.append(f"Datei hat beide Polaritäten; ausgewertet: {e.get('polaritaet') or '+'}")
    else:
        uv, scans, signale = lies_agilent(pfad)
        for name, s in signale.items():
            if str(s['referenz']).lower() != 'off':
                hinweise.append(f"{name}: Referenzwellenlänge an ({s['referenz']}); Spuren bei Absorption um die Referenz verfälscht")
    tol = float(e.get('toleranz') or (0.01 if fein else 0.5))
    verz = float(e['verzoegerung']) if e.get('verzoegerung') is not None else (0.0 if thermo or offen else 0.045)
    alle_nm = sorted(uv)
    if e.get('wellenlaengen'):
        nm = []
        for w in e['wellenlaengen']:
            if alle_nm:
                b = min(alle_nm, key=lambda k: abs(k - w))
                if abs(b - w) <= 4 and b not in nm:
                    nm.append(b)
                elif abs(b - w) > 4:
                    hinweise.append(f'{w} nm nicht gemessen (da: {", ".join(map(str, alle_nm))} nm)')
    else:
        nm = alle_nm[:4]
    if alle_nm and len(nm) < 2 and len(alle_nm) >= 2:
        hinweise.append('Nur eine Wellenlänge ausgewertet; für die Reinheit mindestens zwei zeigen')
    tmax = max([float(uv[k][0][-1]) for k in nm] + [float(scans[-1][0]) if scans else 0.0])
    # ohne Angabe ab 0,6 min: davor stört die Injektion (am 11.11.2026 ein Buckel bei 0,4 min mit 6 %)
    von, bis = (e.get('zeit') or [0.6, tmax])[:2]
    hinweise.append('Kleine Peaks und Wellen auf dem Gradientenbuckel (bei 210 nm vor allem gegen Ende) können Artefakte sein: mit einem Leerlauf derselben Methode vergleichen (leer)')
    if von < 1.6:
        hinweise.append('Totvolumen bis etwa 1,6 min: Peaks dort (Salze, Sulfonsäuren, Injektion) mit einem Leerlauf vergleichen')
    leer_uv = {}
    if e.get('leer') and not thermo:
        leer_uv = lies_offen(e['leer'], e.get('polaritaet') or '+', e.get('wellenlaengen'))[0] if e['leer'].lower().endswith(('.mzml', '.mzxml')) else lies_agilent(e['leer'])[0]
        hinweise.append(f"Leerlauf abgezogen: {os.path.basename(e['leer'].rstrip(chr(92) + '/'))}")
    ergebnis = {'datei': os.path.basename(pfad.rstrip('\\/')), 'wellenlaengen_da': alle_nm, 'verzoegerung_min': verz, 'toleranz_mz': tol, 'zeit': [von, bis], 'uv': [], 'ionen': [], 'spektren': [], 'bilder': [], 'hinweise': hinweise}
    # UV: je Wellenlänge Spur, Basislinie, Grenzen, Prozent
    if nm:
        fig, axs = plt.subplots(len(nm), 1, figsize=(11, 3.1 * len(nm) + 0.6), squeeze=False)
        for k, w in enumerate(nm):
            x, y = uv[w]
            if w in leer_uv:
                xb, yb = leer_uv[w]
                y = y - np.interp(x, xb, yb)
            elif leer_uv:
                ergebnis['hinweise'].append(f'{w} nm: im Leerlauf nicht gemessen, nicht abgezogen')
            peaks, linien, hw = uv_peaks(x, y, von, bis, float(e.get('schwelle') or 0.005), e.get('grenzen'))
            ergebnis['hinweise'] += [f'{w} nm: {h}' for h in hw]
            a = axs[k][0]
            m = (x >= von) & (x <= bis)
            a.plot(x[m], y[m], color='k', lw=0.7)
            for s_, e_, g in linien:
                a.plot(x[s_:e_ + 1], g, color='#666666', lw=0.8, ls='--')
            hoch = float(np.max(y[m])) if m.any() else 1.0
            tief = float(np.min(y[m])) if m.any() else 0.0
            zuletzt = (-1e9, 0)
            for j, p in enumerate(sorted(peaks, key=lambda q: q['rt'])):
                lo, hi, ip, s_ = p.pop('_i')
                g = next(l_[2] for l_ in linien if l_[0] == s_)
                unten = g[lo - s_:hi - s_ + 1]
                a.fill_between(x[lo:hi + 1], unten, y[lo:hi + 1], color=HELL[j % len(HELL)], lw=0)
                for gi in (lo, hi):
                    a.plot([x[gi], x[gi]], [g[gi - s_], y[gi]], color='#555555', lw=0.6)
                if p['prozent'] < 0.5:
                    continue
                # Beschriftungen, die sich überdecken würden, versetzt
                stufe = zuletzt[1] + 1 if x[ip] - zuletzt[0] < 0.035 * (bis - von) else 0
                zuletzt = (x[ip], stufe)
                a.text(x[ip], y[ip] + (0.03 + 0.11 * stufe) * (hoch - min(tief, 0)), f"{p['rt']:.2f}\n{p['prozent']:.1f} %", ha='center', va='bottom', fontsize=7.5)
            peaks.sort(key=lambda q: q['rt'])
            a.set_xlim(von, bis)
            a.set_ylim(min(0.0, tief) - 0.03 * (hoch - min(tief, 0)), hoch + 0.42 * (hoch - min(tief, 0)))
            info = signale.get(next((n for n, s in signale.items() if s['nm'] == w), ''), {})
            a.set_title(f"{w} nm" + (f" (Bandbreite {info['breite']} nm, Referenz {info['referenz']})" if info else ''), fontsize=9, loc='left')
            a.set_ylabel('mAU', fontsize=9)
            a.tick_params(labelsize=8)
            for s in ('top', 'right'):
                a.spines[s].set_visible(False)
            ergebnis['uv'].append({'nm': w, 'peaks': peaks})
        axs[-1][0].set_xlabel('t (min)', fontsize=9)
        fig.suptitle(f"{e.get('titel') or ergebnis['datei']}: UV mit lokaler Basislinie (gestrichelt), Peakgrenzen und Flächenprozent", fontsize=10, x=0.01, ha='left')
        fig.tight_layout()
        datei = os.path.join(aus, f'{stamm}_UV.png')
        fig.savefig(datei, dpi=170, facecolor='white')
        plt.close(fig)
        ergebnis['bilder'].append(datei)
    elif not thermo and not offen:
        hinweise.append('Keine UV-Spur in der Datei')
    # MS: TIC, Ionenspuren der erwarteten Massen, Spektren an den Hauptpeaks
    if scans:
        ts = np.array([s[0] for s in scans])
        tic = np.array([float(s[2].sum()) for s in scans])
        massen = e.get('massen') or []
        # gemessener Bereich: kleinstes und größtes m/z in allen Spektren. Ionen außerhalb melden wir als „außerhalb“,
        # nicht als Intensität 0, die wie „nicht vorhanden“ aussieht (Auswertung der Chats vom 19.11.2026, Fund B 4.6:
        # [M+H]+ 167 bei einer Methode ab m/z 200 stand als „max. 0.00e+0“ da)
        mz_lo = min((float(s[1][0]) for s in scans if len(s[1])), default=None)
        mz_hi = max((float(s[1][-1]) for s in scans if len(s[1])), default=None)
        if mz_lo is not None and mz_hi is not None:
            ergebnis['mz_bereich'] = [round(mz_lo, 1), round(mz_hi, 1)]
        fig, axs = plt.subplots(len(massen) + 1, 1, figsize=(11, 1.9 * (len(massen) + 1) + 0.8), squeeze=False, sharex=True)
        a = axs[0][0]
        a.plot(ts, tic, color='k', lw=0.7)
        a.set_title('TIC', fontsize=9, loc='left')
        uv_rt = [p['rt'] for p in (ergebnis['uv'][0]['peaks'] if ergebnis['uv'] else [])]
        # Verzögerung MS nach UV aus dieser Messung geschätzt (berechnet, nur ein Anhaltspunkt): an bis zu fünf der
        # größten UV-Peaks die Ionenspur des dort stärksten Ions (Untergrund abgezogen), Abstand ihres Gipfels zum
        # UV-Peak, davon der Median. Der TIC am größten Peak allein streute an echten Läufen zu stark (überladene
        # Peaks, Nachbarn). Peaks ohne klares Ion oder mit dem Gipfel am Rand des Suchfensters zählen nicht.
        if ergebnis['uv'] and ergebnis['uv'][0]['peaks'] and len(ts) > 20:
            werte = []
            for p in sorted(ergebnis['uv'][0]['peaks'], key=lambda q: -q['flaeche'])[:5]:
                sp = spektrum(scans, p['rt'], p['rt'] + 0.09, [(p['von'] - 0.06, p['von'] - 0.02), (p['bis'] + 0.06, p['bis'] + 0.10)], binw=0.01 if fein else 0.1)
                if not sp:
                    continue
                t_, y_ = eic(scans, sp[0][0], tol)
                fen = np.nonzero((t_ >= p['rt'] - 0.1) & (t_ <= p['rt'] + 0.25))[0]
                if len(fen) < 5:
                    continue
                j = int(fen[int(np.argmax(y_[fen]))])
                if j in (int(fen[0]), int(fen[-1])) or y_[j] <= 5 * max(float(np.median(y_)), 1.0):
                    continue
                # Scheitel der Parabel durch den Gipfel und seine Nachbarn: feiner als der Abstand der Spektren
                tj = float(t_[j])
                y0, y1, y2 = float(y_[j - 1]), float(y_[j]), float(y_[j + 1])
                nen = y0 - 2 * y1 + y2
                if nen < 0:
                    tj += 0.5 * (y0 - y2) / nen * float(t_[j + 1] - t_[j - 1]) / 2
                werte.append(tj - p['rt'])
            if werte:
                ergebnis['verzoegerung_geschaetzt'] = round(float(np.median(werte)), 3)
                ergebnis['verzoegerung_geschaetzt_aus'] = [round(float(w), 3) for w in sorted(werte)]
        for k, mm in enumerate(massen):
            t, y = eic(scans, float(mm['mz']), tol)
            i = int(np.argmax(y)) if len(y) else 0
            fl = (t >= von) & (t <= bis)
            ion = {'name': mm.get('name', ''), 'mz': mm['mz'], 'rt_max': round(float(t[i]), 3) if len(t) else None, 'intensitaet_max': float(y[i]) if len(y) else 0.0}
            if mz_lo is not None and mz_hi is not None and (float(mm['mz']) < mz_lo - tol or float(mm['mz']) > mz_hi + tol):
                ion['ausserhalb'] = [round(mz_lo, 1), round(mz_hi, 1)]
            if fein and len(y) and y[i] > 0:
                # genaue Masse am Gipfel der Ionenspur: Zentroid im Fenster, Abweichung in ppm
                t0 = t[i]
                sp = [(mz_, it_) for tt, mzs, its in scans if abs(tt - t0) < 0.03 for mz_, it_ in zip(mzs, its) if abs(mz_ - mm['mz']) <= tol]
                if sp:
                    w_ = np.array([q[1] for q in sp])
                    mzq = float(np.sum(np.array([q[0] for q in sp]) * w_) / np.sum(w_))
                    ion['mz_gemessen'] = round(mzq, 5)
                    ion['ppm'] = round((mzq - mm['mz']) / mm['mz'] * 1e6, 1)
            ergebnis['ionen'].append(ion)
            a = axs[k + 1][0]
            a.plot(t, y, color=BLAU, lw=0.8)
            if 'ausserhalb' in ion:
                a.set_title(f"EIC {mm.get('name', '')} m/z {mm['mz']:.{4 if fein else 1}f}: außerhalb des gemessenen Bereichs (m/z {mz_lo:.0f} bis {mz_hi:.0f})", fontsize=9, loc='left')
                ergebnis['hinweise'].append(f"{mm.get('name', '')} m/z {mm['mz']}: außerhalb des gemessenen Bereichs (m/z {mz_lo:.1f} bis {mz_hi:.1f}), also keine Aussage, ob es da ist")
            else:
                a.set_title(f"EIC {mm.get('name', '')} m/z {mm['mz']:.{4 if fein else 1}f} ± {tol:g}   (max. {ion['intensitaet_max']:.2e} bei {ion['rt_max']} min)", fontsize=9, loc='left')
            if 'ausserhalb' not in ion and (not fl.any() or ion['intensitaet_max'] <= 0):
                ergebnis['hinweise'].append(f"{mm.get('name', '')} m/z {mm['mz']}: kein Signal")
        for r in axs:
            r[0].tick_params(labelsize=8)
            for s in ('top', 'right'):
                r[0].spines[s].set_visible(False)
            for rt in uv_rt:
                r[0].axvline(rt + verz, color='#bbbbbb', lw=0.5, ls=':')
        axs[-1][0].set_xlabel('t (min)' + (f'; gepunktet: UV-Peaks + {verz} min' if uv_rt else ''), fontsize=9)
        axs[-1][0].set_xlim(von, bis)
        fig.tight_layout()
        datei = os.path.join(aus, f'{stamm}_EIC.png')
        fig.savefig(datei, dpi=150, facecolor='white')
        plt.close(fig)
        ergebnis['bilder'].append(datei)
        # Spektren: an den vier größten UV-Peaks der ersten Wellenlänge, sonst an den Gipfeln der Ionenspuren
        stellen = []
        if ergebnis['uv']:
            gross = sorted(ergebnis['uv'][0]['peaks'], key=lambda p: -p['flaeche'])[:4]
            for p in sorted(gross, key=lambda p: p['rt']):
                stellen.append((p['rt'] + verz, f"UV {p['rt']:.2f} min ({p['prozent']:.1f} %)", (p['von'] + verz, p['bis'] + verz)))
        else:
            for ion in ergebnis['ionen'][:4]:
                if ion['rt_max'] is not None and ion['intensitaet_max'] > 0:
                    stellen.append((ion['rt_max'], f"Gipfel {ion['name']} {ion['rt_max']:.2f} min", None))
        if stellen:
            fig, axs = plt.subplots(len(stellen), 1, figsize=(11, 2.3 * len(stellen) + 0.5), squeeze=False)
            for k, (tm, titel, grenzen) in enumerate(stellen):
                breit = 0.025 if not fein else 0.02
                bg = [(grenzen[0] - 0.06, grenzen[0] - 0.02), (grenzen[1] + 0.02, grenzen[1] + 0.06)] if grenzen else None
                sp = spektrum(scans, tm - breit, tm + breit, bg, binw=0.01 if fein else 0.1)
                a = axs[k][0]
                eintrag = {'bei_min': round(tm, 3), 'titel': titel, 'ionen': [{'mz': round(m_, 4 if fein else 1), 'rel': round(100 * i_ / sp[0][1], 1)} for m_, i_ in sp[:12]] if sp else []}
                ergebnis['spektren'].append(eintrag)
                if sp:
                    mx = sp[0][1]
                    a.vlines([q[0] for q in sp], 0, [100 * q[1] / mx for q in sp], color='k', lw=0.8)
                    for m_, i_ in sp[:8]:
                        erwartet = any(abs(m_ - float(mm['mz'])) <= max(tol, 0.3 if not fein else tol) for mm in massen)
                        a.text(m_, 100 * i_ / mx + 2, f"{m_:.{4 if fein else 1}f}", ha='center', va='bottom', fontsize=7, color=('#c04f15' if erwartet else 'k'), fontweight=('bold' if erwartet else 'normal'))
                    a.set_ylim(0, 118)
                a.set_title(f'MS bei {tm:.2f} min, {titel}' + (' (Untergrund vor und nach dem Peak abgezogen)' if bg else ''), fontsize=9, loc='left')
                a.set_ylabel('rel. %', fontsize=8)
                a.tick_params(labelsize=8)
                for s in ('top', 'right'):
                    a.spines[s].set_visible(False)
            axs[-1][0].set_xlabel('m/z (erwartete Ionen orange)', fontsize=9)
            fig.tight_layout()
            datei = os.path.join(aus, f'{stamm}_MS.png')
            fig.savefig(datei, dpi=150, facecolor='white')
            plt.close(fig)
            ergebnis['bilder'].append(datei)
    else:
        ergebnis['hinweise'].append('Keine MS-Daten in der Datei')
    return ergebnis


# ---------------------------------------------------------------------------------------------------------------------
# NMR-Bild nach der Vorlage der Arbeitsgruppe (Daten, Bereiche und Integrale kommen aus der App)

def _verteile(px, abstand):
    lx = np.array(px, float)
    for _ in range(800):
        bewegt = False
        for j in range(1, len(lx)):
            if lx[j] - lx[j - 1] < abstand:
                d = (abstand - (lx[j] - lx[j - 1])) / 2
                lx[j] += d
                lx[j - 1] -= d
                bewegt = True
        if not bewegt:
            break
    return lx


TINTE = '#1f2328'  # Schrift und Klammern: fast schwarz, weicher als reines Schwarz
FEIN = '#5b6370'  # Hinweislinien, Achsen
LEISE = '#8a929e'  # Lösungsmittel und Wasser
FLAECHE = '#eef1f8'  # Hintergrund der Ausschnitte und ihr Bereich im Spektrum


def _beschrifte(a, px, txt, abstand, y0, y1, y2, ytxt, fs, leise=()):
    if not px:
        return
    o = np.argsort(px)
    px = np.array(px)[o]
    txt = [txt[i] for i in o]
    still = [i in leise for i in o]
    lx = _verteile(px, abstand)
    for p, l, t, st in zip(px, lx, txt, still):
        a.plot([p, p, l, l], [y0, y1, y2, ytxt], color=LEISE if st else FEIN, lw=0.4, clip_on=False, solid_joinstyle='round')
        a.text(l, ytxt, ' ' + t, rotation=90, ha='center', va='bottom', fontsize=fs, clip_on=False, color=LEISE if st else TINTE, style='italic' if st else 'normal')


def _klammer(a, hi, lo, y, h, wert, fs, text=None):
    # Klammer nach oben offen (die Enden zeigen zum Signal), Zahl mittig darunter
    a.plot([hi, hi, lo, lo], [y + h, y, y, y + h], color=TINTE, lw=0.6, clip_on=False, solid_joinstyle='miter')
    a.text((hi + lo) / 2, y - max(1.6 * h, abs(y) * 0.35), text or f'{wert:.2f}', rotation=90, ha='center', va='top', fontsize=fs, clip_on=False, color=TINTE)


def _tief(name):
    # Ziffern hinter Buchstaben tiefgestellt (H2O, DMSO-d6), mit mathtext: Arial hat keine tiefgestellten Unicode-Ziffern
    return re.sub(r'(?<=[A-Za-z])(\d+)', lambda m: '$_{' + m.group(1) + '}$', name)


def _kurve(a, x, y, hi, lo, ybasis, hh):
    m = (x < hi) & (x > lo)
    if m.sum() < 2:
        return
    c = np.cumsum(y[m][::-1])[::-1]
    if c[0] == 0:
        return
    c = c / c[0]
    a.plot(x[m], ybasis + hh * (1 - c), color=TINTE, lw=0.65, clip_on=False, solid_capstyle='round')


def _achsen(a, exp):
    a.spines['top'].set_visible(False)
    a.spines['left'].set_visible(False)
    for s_ in ('bottom', 'right'):
        a.spines[s_].set_color(FEIN)
        a.spines[s_].set_linewidth(0.7)
    a.yaxis.tick_right()
    a.yaxis.set_label_position('right')
    a.set_ylabel(f'Intensity (×10$^{{{exp}}}$)', fontsize=10, labelpad=8, color=TINTE)
    a.tick_params(axis='both', labelsize=9, direction='out', color=FEIN, labelcolor=TINTE, width=0.7, length=4)
    a.set_xlabel('δ (ppm)', fontsize=10, color=TINTE, labelpad=4)


def nmr_bild(e):
    x = np.asarray(e['x'], float)
    y = np.asarray(e['y'], float)
    kern = e.get('kern', '1H')
    links, rechts = e['bereich']
    m = (x <= links) & (x >= rechts)
    if m.sum() < 10:
        raise ValueError('Im gewählten Bereich liegen keine Daten')
    # oben: Höhe nach der Verbindung, Lösungsmittel darüber gekürzt (die App entscheidet und beschriftet es)
    ymax = float(e['oben']) if e.get('oben') else float(np.max(y[m]))
    exp = int(np.floor(np.log10(max(ymax, 1e-12) / (50 if kern == '13C' else 26))))
    ys = y / 10.0 ** exp
    top = ymax / 10.0 ** exp
    fig = plt.figure(figsize=(13, 8.6))
    a = fig.add_axes([0.03, 0.08, 0.90, 0.90])
    a.plot(x[m], ys[m], color=BLAU, lw=0.5 if kern == '13C' else 0.6, solid_joinstyle='round')
    a.set_xlim(links, rechts)
    breite = links - rechts
    integrale = e.get('integrale') or []
    a.set_ylim(-(0.11 if integrale else 0.03) * top, (1.34 if integrale else 1.30) * top)
    _achsen(a, exp)
    gross = 10 if breite > 100 else 5 if breite > 40 else 2 if breite > 20 else 1 if breite > 13 else 0.5 if breite > 4 else 0.1
    a.xaxis.set_major_locator(plt.MultipleLocator(gross))
    a.xaxis.set_minor_locator(plt.MultipleLocator(gross / 5))
    a.tick_params(axis='x', which='minor', length=2, color=FEIN, width=0.6)
    for b in integrale:
        _klammer(a, b['von'], b['bis'], -0.035 * top, 0.0055 * top, b['wert'], 7.5, b.get('text'))
        _kurve(a, x, ys, b['von'], b['bis'], 1.03 * top, 0.06 * top)
    # Peakliste oben: Signale der Verbindung mit ppm, Lösungsmittel und Wasser nur mit Namen
    px = [p for p in e.get('peaks') or [] if rechts < p < links]
    tx = [f"{p:.{1 if kern == '13C' else 2}f}" for p in px]
    leise = set()
    for lm in e.get('lm') or []:
        if rechts < lm['ppm'] < links:
            leise.add(len(px))
            px.append(lm['ppm'])
            tx.append(_tief(lm['name']))
    if integrale:
        _beschrifte(a, px, tx, breite * 0.0096, 1.11 * top, 1.125 * top, 1.16 * top, 1.17 * top, 6.8, leise)
    else:
        _beschrifte(a, px, tx, breite * 0.0098, 1.06 * top, 1.075 * top, 1.11 * top, 1.12 * top, 7.2, leise)
    # Ausschnitte (1H): nur Spur, Achse und Integrale, oben in Lücken des Spektrums
    aus = e.get('ausschnitte') or []
    yl = a.get_ylim()

    def hoehe_unter(f0, f1):
        unter = (x <= links - f0 * breite) & (x >= links - f1 * breite)
        return float(np.max(ys[unter])) / top if unter.any() else 0.0

    # Plätze über niedrigen Stellen des Spektrums (dort, wo es höchstens 55 % der Höhe erreicht), ohne Überlappung,
    # erst breit, dann schmaler; ohne freien Platz fällt ein Ausschnitt weg (gemeldet), statt ein Signal zu verdecken
    hinweise = []
    plaetze = []
    breit = 0.40
    for breit in ((0.40, 0.33, 0.27) if len(aus) == 2 else (0.45, 0.36, 0.28)):
        kand = sorted(((hoehe_unter(f, f + breit), f) for f in np.arange(0.01, 0.99 - breit + 1e-9, 0.01)))
        plaetze = []
        for h_, f in kand:
            if h_ <= 0.55 and all(abs(f - g) >= breit + 0.02 for g, _ in plaetze):
                plaetze.append((f, h_))
            if len(plaetze) == len(aus):
                break
        if len(plaetze) == len(aus):
            break
    plaetze = sorted(plaetze)
    bereiche_aus = sorted([(min(s['von'], s['bis']), max(s['von'], s['bis'])) for s in aus], key=lambda r: -r[1])
    if len(plaetze) < len(bereiche_aus):
        weg = bereiche_aus[len(plaetze):]
        bereiche_aus = bereiche_aus[:len(plaetze)]
        hinweise += [f'Ausschnitt {lo:.2f} bis {hi:.2f} ppm weggelassen: kein freier Platz über dem Spektrum' for lo, hi in weg]
    for (lo_ppm, hi_ppm), (f0, h) in zip(bereiche_aus, plaetze):
        f1 = f0 + breit
        fy0 = max(0.42, h + 0.06)
        y0 = fy0 * top
        y1 = 0.97 * top
        b = a.inset_axes([f0, (y0 - yl[0]) / (yl[1] - yl[0]), f1 - f0, (y1 - y0) / (yl[1] - yl[0])])
        mm = (x > lo_ppm) & (x < hi_ppm)
        if mm.sum() < 3:
            continue
        lokal = float(np.max(ys[mm])) or 1.0
        # derselbe leise Grund im Ausschnitt und unter seinem Bereich im Spektrum: so sieht man, woher er stammt
        a.axvspan(lo_ppm, hi_ppm, ymin=0.0, ymax=0.014, color='#c9d2e6', lw=0, zorder=0)  # schmaler Streifen an der ppm-Achse
        b.plot(x[mm], ys[mm] / lokal, color=BLAU, lw=0.65, solid_joinstyle='round')
        b.set_xlim(hi_ppm, lo_ppm)
        b.set_ylim(-0.235, 1.04)
        for s in ('top', 'right', 'left'):
            b.spines[s].set_visible(False)
        b.spines['bottom'].set_color(FEIN)
        b.spines['bottom'].set_linewidth(0.6)
        b.set_yticks([])
        b.tick_params(axis='x', labelsize=8, direction='out', pad=1, color=FEIN, labelcolor=TINTE, width=0.6, length=3)
        b.xaxis.set_major_locator(plt.MultipleLocator(0.1 if hi_ppm - lo_ppm < 1.2 else 0.2))
        b.patch.set_facecolor(FLAECHE)
        b.patch.set_alpha(0.55)
        for ib in integrale:
            if ib['von'] <= hi_ppm and ib['bis'] >= lo_ppm:
                _klammer(b, ib['von'], ib['bis'], -0.045, 0.012, ib['wert'], 7, ib.get('text'))
    # Kopfzeile oben links: Kern, Frequenz, Lösungsmittel (aus der App), darunter der Titel
    zeile = 1.0
    if e.get('kopf'):
        a.text(0.0, zeile, re.sub(r'^(\d+)([A-Z][a-z]?)', r'$^{\1}$\2', _tief(e['kopf'])), transform=a.transAxes, fontsize=11, ha='left', va='top', color=TINTE, fontweight='bold')
        zeile -= 0.035
    if e.get('titel'):
        a.text(0.0, zeile, e['titel'], transform=a.transAxes, fontsize=9, ha='left', va='top', color=FEIN)
    datei = e['datei']
    fig.savefig(datei, dpi=170, facecolor='white')
    plt.close(fig)
    return {'bilder': [datei], 'hinweise': hinweise}


def main():
    with open(sys.argv[1], encoding='utf-8') as f:
        e = json.load(f)
    os.makedirs(e['aus'], exist_ok=True)
    try:
        if e['art'] == 'lcms':
            r = lcms(e)
        elif e['art'] == 'nmr_bild':
            r = nmr_bild(e)
        else:
            r = {'fehler': f"unbekannte Art {e['art']}"}
    except SystemExit:
        raise
    except Exception as ex:  # noqa: BLE001 (die App zeigt Claude den Fehler)
        r = {'fehler': f'{type(ex).__name__}: {ex}', 'verlauf': traceback.format_exc()[-1500:]}
    with open(os.path.join(e['aus'], 'ergebnis.json'), 'w', encoding='utf-8') as f:
        json.dump(r, f, ensure_ascii=False)
    print(json.dumps({'ok': 'fehler' not in r}))


if __name__ == '__main__':
    main()

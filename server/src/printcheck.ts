export interface PrintCheck {
  dims: [number, number, number];
  triangles: number;
  volumeCm3: number | null;
  watertight: boolean | null;
  openEdges: number;
  warnings: string[];
}

const EDGE_CHECK_LIMIT = 3_000_000;
const QUANT = 1e4;

/** pos: 9 numbers per triangle. */
function analyzeTriangles(pos: ArrayLike<number>, n: number): Omit<PrintCheck, 'warnings'> {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let vol6 = 0;
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    for (let k = 0; k < 3; k++) {
      const x = pos[o + k * 3], y = pos[o + k * 3 + 1], z = pos[o + k * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const ax = pos[o], ay = pos[o + 1], az = pos[o + 2];
    const bx = pos[o + 3], by = pos[o + 4], bz = pos[o + 5];
    const cx = pos[o + 6], cy = pos[o + 7], cz = pos[o + 8];
    vol6 += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const dims: [number, number, number] = n
    ? [r2(maxX - minX), r2(maxY - minY), r2(maxZ - minZ)]
    : [0, 0, 0];
  const volumeCm3 = Math.round((Math.abs(vol6) / 6 / 1000) * 10) / 10;

  let watertight: boolean | null = null;
  let openEdges = 0;
  if (n <= EDGE_CHECK_LIMIT) {
    const ids = new Map<string, number>();
    const idx = new Int32Array(n * 3);
    for (let i = 0; i < n * 3; i++) {
      const o = i * 3;
      const key = `${Math.round(pos[o] * QUANT)},${Math.round(pos[o + 1] * QUANT)},${Math.round(pos[o + 2] * QUANT)}`;
      let id = ids.get(key);
      if (id === undefined) { id = ids.size; ids.set(key, id); }
      idx[i] = id;
    }
    ids.clear();
    const SH = 67108864; // 2^26; vertex ids stay far below this
    const edges = new Map<number, number>();
    for (let t = 0; t < n; t++) {
      for (let k = 0; k < 3; k++) {
        const a = idx[t * 3 + k], b = idx[t * 3 + ((k + 1) % 3)];
        if (a === b) continue;
        const key = a < b ? a * SH + b : b * SH + a;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    for (const c of edges.values()) if (c !== 2) openEdges++;
    watertight = openEdges === 0;
  }
  return { dims, triangles: n, volumeCm3, watertight, openEdges };
}

export function checkPrint(
  c: Omit<PrintCheck, 'warnings'>,
  bed = { x: 220, y: 220, z: 250 },
): string[] {
  const w: string[] = [];
  const d = c.dims;
  if (d.some((v) => v < 0.5)) w.push('Sehr klein: Maße prüfen (in Millimetern exportiert?)');
  const a = [...d].sort((p, q) => p - q);
  const b = [bed.x, bed.y, bed.z].sort((p, q) => p - q);
  if (!(a[0] <= b[0] && a[1] <= b[1] && a[2] <= b[2])) {
    w.push(`Passt nicht auf das Druckbett (${bed.x} × ${bed.y} × ${bed.z} mm)`);
  }
  if (a[2] > 1000) w.push('Sehr groß: vielleicht in Zentimetern statt Millimetern exportiert?');
  if (c.watertight === false) {
    w.push(`Nicht geschlossen: ${c.openEdges} offene Kanten. Der Slicer kann Fehler machen.`);
  }
  if (c.triangles > 1_000_000) w.push('Sehr viele Dreiecke: Export mit gröberer Auflösung wiederholen');
  return w;
}

function finish(c: Omit<PrintCheck, 'warnings'>): PrintCheck {
  return { ...c, warnings: checkPrint(c) };
}

export function analyzeStl(buf: Buffer): PrintCheck {
  const bad = () => new Error('STL nicht lesbar.');
  if (buf.length >= 84) {
    const n = buf.readUInt32LE(80);
    if (84 + 50 * n === buf.length) {
      if (n === 0) throw bad();
      const pos = new Float64Array(n * 9);
      for (let t = 0; t < n; t++) {
        const o = 84 + t * 50 + 12;
        for (let i = 0; i < 9; i++) pos[t * 9 + i] = buf.readFloatLE(o + i * 4);
      }
      return finish(analyzeTriangles(pos, n));
    }
  }
  const text = buf.toString('latin1');
  if (/^\s*solid/i.test(text) && /facet/.test(text) && /vertex/.test(text)) {
    const nums: number[] = [];
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) nums.push(Number(m[1]), Number(m[2]), Number(m[3]));
    if (nums.length === 0 || nums.length % 9 !== 0 || nums.some((v) => !Number.isFinite(v))) throw bad();
    return finish(analyzeTriangles(nums, nums.length / 9));
  }
  throw bad();
}

export function analyzeObj(text: string): PrintCheck {
  const verts: number[] = [];
  const tris: number[] = [];
  let nv = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('v ')) {
      const p = line.split(/\s+/);
      verts.push(Number(p[1]), Number(p[2]), Number(p[3]));
      nv++;
    } else if (line.startsWith('f ')) {
      const ix: number[] = [];
      for (const tok of line.split(/\s+/).slice(1)) {
        const i = parseInt(tok.split('/')[0], 10);
        if (!Number.isFinite(i) || i === 0) throw new Error('OBJ nicht lesbar.');
        const j = i < 0 ? nv + i : i - 1;
        if (j < 0 || j >= nv) throw new Error('OBJ nicht lesbar.');
        ix.push(j);
      }
      for (let k = 1; k + 1 < ix.length; k++) {
        for (const v of [ix[0], ix[k], ix[k + 1]]) tris.push(verts[v * 3], verts[v * 3 + 1], verts[v * 3 + 2]);
      }
    }
  }
  const n = tris.length / 9;
  if (n === 0 || tris.some((v) => !Number.isFinite(v))) throw new Error('OBJ nicht lesbar.');
  return finish(analyzeTriangles(tris, n));
}

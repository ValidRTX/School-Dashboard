import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeStl, analyzeObj } from '../src/printcheck.js';

type V = [number, number, number];
function boxTris(x: number, y: number, z: number): V[][] {
  const p: V[] = [
    [0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0],
    [0, 0, z], [x, 0, z], [x, y, z], [0, y, z],
  ];
  const q = [
    [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
    [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5],
    [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7],
  ];
  return q.map((t) => t.map((i) => p[i]));
}
function binStl(tris: V[][]): Buffer {
  const b = Buffer.alloc(84 + 50 * tris.length);
  b.writeUInt32LE(tris.length, 80);
  tris.forEach((t, i) => {
    const o = 84 + i * 50 + 12;
    t.flat().forEach((v, k) => b.writeFloatLE(v, o + k * 4));
  });
  return b;
}
function asciiStl(tris: V[][]): Buffer {
  let s = 'solid box\n';
  for (const t of tris) {
    s += 'facet normal 0 0 0\n outer loop\n';
    for (const v of t) s += `  vertex ${v[0]} ${v[1]} ${v[2]}\n`;
    s += ' endloop\nendfacet\n';
  }
  return Buffer.from(s + 'endsolid box\n');
}

test('binary box', () => {
  const r = analyzeStl(binStl(boxTris(20, 10, 5)));
  assert.deepEqual(r.dims, [20, 10, 5]);
  assert.equal(r.triangles, 12);
  assert.equal(r.volumeCm3, 1.0);
  assert.equal(r.watertight, true);
  assert.equal(r.openEdges, 0);
  assert.deepEqual(r.warnings, []);
});

test('ascii box', () => {
  const r = analyzeStl(asciiStl(boxTris(20, 10, 5)));
  assert.deepEqual(r.dims, [20, 10, 5]);
  assert.equal(r.triangles, 12);
  assert.equal(r.volumeCm3, 1.0);
  assert.equal(r.watertight, true);
  assert.deepEqual(r.warnings, []);
});

test('missing triangle', () => {
  const r = analyzeStl(binStl(boxTris(20, 10, 5).slice(1)));
  assert.equal(r.watertight, false);
  assert.equal(r.openEdges, 3);
  assert.ok(r.warnings.some((w) => w.startsWith('Nicht geschlossen: 3 offene Kanten')));
});

test('too large for bed', () => {
  const r = analyzeStl(binStl(boxTris(300, 10, 5)));
  assert.ok(r.warnings.some((w) => w.includes('Passt nicht auf das Druckbett (220 × 220 × 250 mm)')));
});

test('garbage throws', () => {
  assert.throws(() => analyzeStl(Buffer.from('hello world')), /STL nicht lesbar/);
});

test('obj cube with quads, slash indices and negative index', () => {
  const v = ['0 0 0', '10 0 0', '10 10 0', '0 10 0', '0 0 10', '10 0 10', '10 10 10', '0 10 10'];
  const f = [
    '1/1/1 4/2/1 3/3/1 2/4/1', '5/1/2 6/2/2 7/3/2 8/4/2',
    '1/1/3 2/2/3 6/3/3 5/4/3', '2/1/4 3/2/4 7/3/4 6/4/4',
    '3/1/5 4/2/5 8/3/5 7/4/5', '4 1 5 8',
  ];
  // last face rewritten with negative indices: 4 1 5 8 -> -5 -8 -4 -1
  f[5] = '-5//1 -8//1 -4//1 -1//1';
  const text = v.map((s) => `v ${s}`).join('\n') + '\n' + f.map((s) => `f ${s}`).join('\n') + '\n';
  const r = analyzeObj(text);
  assert.equal(r.triangles, 12);
  assert.equal(r.watertight, true);
  assert.equal(r.volumeCm3, 1.0);
});

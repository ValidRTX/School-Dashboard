// Erzeugt die Beispiel-3MF-Dateien für „Komplette Umgebung testen“ (server/seed/modelle).
// Aufruf: node --import tsx scripts/beispielmodelle.ts
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeZip } from '../server/src/zip.ts';

const OUT = path.join(import.meta.dirname, '../server/seed/modelle');
const clean = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position') n.deleteAttribute(k); return n; };
const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map(clean))!;
const box = (w: number, d: number, h: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, d, h).translate(x, y, z + h / 2);

function to3mf(geo: THREE.BufferGeometry): Buffer {
  const p = clean(geo).attributes.position;
  const v: string[] = [], t: string[] = [];
  for (let i = 0; i < p.count; i++) v.push(`<vertex x="${p.getX(i).toFixed(3)}" y="${p.getY(i).toFixed(3)}" z="${p.getZ(i).toFixed(3)}"/>`);
  for (let i = 0; i < p.count; i += 3) t.push(`<triangle v1="${i}" v2="${i + 1}" v3="${i + 2}"/>`);
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`;
  return makeZip([
    { name: '[Content_Types].xml', data: Buffer.from('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>') },
    { name: '_rels/.rels', data: Buffer.from('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
    { name: '3D/3dmodel.model', data: Buffer.from(model) },
  ]);
}

const models: Record<string, THREE.BufferGeometry> = {};

// Handyhalter: Keil mit Ablage
{ const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(70, 0); s.lineTo(70, 8); s.lineTo(30, 8); s.lineTo(60, 70); s.lineTo(52, 72); s.lineTo(20, 10); s.lineTo(12, 10); s.lineTo(12, 18); s.lineTo(4, 18); s.lineTo(0, 10); s.lineTo(0, 0);
  models['Handyhalter'] = new THREE.ExtrudeGeometry(s, { depth: 60, bevelEnabled: true, bevelSize: 1.5, bevelThickness: 1.5 }).rotateX(Math.PI / 2); }

// Box mit Deckel: Wanne und Deckel nebeneinander
models['Box-mit-Deckel'] = merge([box(60, 40, 3), box(60, 3, 30, 0, -18.5), box(60, 3, 30, 0, 18.5), box(3, 40, 30, -28.5), box(3, 40, 30, 28.5),
  box(60, 40, 3, 72, 0, 0), box(53, 33, 3, 72, 0, 3), box(14, 6, 5, 72, 0, 3)]);

// Stiftehalter: drei Becher
{ const cup = (r: number, h: number) => new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(r, 0), new THREE.Vector2(r, h), new THREE.Vector2(r - 2.5, h), new THREE.Vector2(r - 2.5, 3), new THREE.Vector2(0, 3)], 48).rotateX(Math.PI / 2);
  models['Stiftehalter'] = merge([cup(18, 90), cup(14, 65).translate(30, 6, 0), cup(12, 45).translate(10, 28, 0), box(70, 55, 4, 12, 10)]); }

// Raspberry-Pi-Gehäuse: abgerundete Schale mit Lüftungsschlitzen
{ const r = new THREE.Shape(); const W = 92, D = 62, R = 6; r.moveTo(R, 0); r.lineTo(W - R, 0); r.quadraticCurveTo(W, 0, W, R); r.lineTo(W, D - R); r.quadraticCurveTo(W, D, W - R, D); r.lineTo(R, D); r.quadraticCurveTo(0, D, 0, D - R); r.lineTo(0, R); r.quadraticCurveTo(0, 0, R, 0);
  for (let i = 0; i < 6; i++) { const h = new THREE.Path(); h.moveTo(20 + i * 9, 18); h.lineTo(24 + i * 9, 18); h.lineTo(24 + i * 9, 44); h.lineTo(20 + i * 9, 44); h.lineTo(20 + i * 9, 18); r.holes.push(h); }
  models['Raspberry-Pi-Gehaeuse'] = new THREE.ExtrudeGeometry(r, { depth: 26, bevelEnabled: true, bevelSize: 2, bevelThickness: 2, curveSegments: 8 }); }

// Kabelmanager: Clip mit Schlitz
{ const s = new THREE.Shape(); s.absarc(0, 0, 18, 0.35, Math.PI * 2 - 0.35, false); const inner = new THREE.Path(); inner.absarc(0, 0, 11, Math.PI * 2 - 0.55, 0.55, true);
  s.lineTo(Math.cos(-0.55) * 11, Math.sin(-0.55) * 11); s.absarc(0, 0, 11, -0.55, -Math.PI * 2 + 0.55, true); s.lineTo(Math.cos(0.35) * 18, Math.sin(0.35) * 18);
  const clip = new THREE.ExtrudeGeometry(s, { depth: 14, bevelEnabled: true, bevelSize: 1, bevelThickness: 1, curveSegments: 32 });
  models['Kabelmanager'] = merge([clip, box(40, 14, 4, -24, 0, -3).rotateZ(0)]); void inner; }

fs.mkdirSync(OUT, { recursive: true });
for (const [name, g] of Object.entries(models)) { fs.writeFileSync(path.join(OUT, `${name}.3mf`), to3mf(g)); console.log(name); }

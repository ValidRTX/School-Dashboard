// 3D-Vitrine auf dem Fernseher: ein gemeinsamer WebGL-Renderer, schönes Licht und ein
// Modell-Lader, der glatt schattiert, Farben behält und den Hauptthread nicht lange blockiert.
import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ModelType } from './models';

/** Dem Browser kurz die Kontrolle zurückgeben (Animationen laufen weiter). */
export const pause = () => new Promise<void>((r) => setTimeout(r, 0));

export interface SharedRenderer {
  renderer: THREE.WebGLRenderer;
  /** Umgebungslicht für Spiegelungen (nur mit Grafikkarte), wird nie entsorgt. */
  env: THREE.Texture | null;
  hq: boolean;
}

let shared: SharedRenderer | null = null;

/**
 * Ein WebGL-Renderer für alle Vitrinen: Die Komponente wird bei jeder Gruppe neu eingehängt,
 * ein neuer WebGL-Kontext (plus Shader und Umgebungslicht) kostet jedes Mal spürbar Zeit.
 * hq = echte Grafikkarte: Schatten und Spiegelungen.
 */
export function showcaseRenderer(hq: boolean): SharedRenderer {
  if (shared && (shared.hq !== hq || shared.renderer.getContext().isContextLost())) {
    try { shared.renderer.dispose(); } catch { /* egal */ }
    shared = null;
  }
  if (shared) return shared;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = hq;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  let env: THREE.Texture | null = null;
  if (hq) {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      env = pmrem.fromScene(room, 0.04).texture;
      room.dispose();
      pmrem.dispose();
    } catch { env = null; }
  }
  const me: SharedRenderer = { renderer, env, hq };
  renderer.domElement.addEventListener('webglcontextlost', () => { if (shared === me) shared = null; });
  shared = me;
  return me;
}

/** Leinwand aus der Seite nehmen; der Renderer bleibt für die nächste Projektschau erhalten. */
export function releaseRenderer(r: SharedRenderer) {
  try {
    r.renderer.renderLists.dispose();
    r.renderer.setScissorTest(false);
    r.renderer.setClearColor(0x000000, 0);
    r.renderer.clear();
  } catch { /* Kontext weg: egal */ }
  r.renderer.domElement.remove();
}

/** Geometrien, Materialien, Texturen und Schattenpuffer einer Szene freigeben. */
export function disposeObject(root: THREE.Object3D, keep: (THREE.Texture | null)[] = []) {
  const done = new Set<unknown>(keep);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !done.has(m.geometry)) { done.add(m.geometry); m.geometry.dispose(); }
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      if (done.has(mat)) continue;
      done.add(mat);
      for (const v of Object.values(mat)) {
        const t = v as THREE.Texture;
        if (t?.isTexture && !done.has(t)) { done.add(t); t.dispose(); }
      }
      mat.dispose();
    }
    const l = o as THREE.DirectionalLight;
    if (l.isLight && l.shadow) l.shadow.dispose();
  });
}

const CREASE = (30 * Math.PI) / 180; // Kanten über 30° bleiben hart, Rundungen werden glatt
const MAX_CREASE_TRIS = 1_500_000; // darüber: zu teuer, Normalen so lassen
const MAX_MERGE_VERTS = 300_000; // mergeVertices arbeitet mit Text-Schlüsseln, nur für kleinere Netze

/**
 * Facettiertes Netz (STL/3MF) glatt schattieren: Normalen neu, harte Kanten bleiben hart.
 * Gerechnet wird in einer festen Größe, weil toCreasedNormals Punkte auf 0,01 Einheiten rundet.
 */
function smoothGeometry(src: THREE.BufferGeometry, maxTris = MAX_CREASE_TRIS): THREE.BufferGeometry {
  const pos = src.getAttribute('position');
  if (!pos) return src;
  const tris = (src.index ? src.index.count : pos.count) / 3;
  if (tris < 1 || tris > maxTris) {
    if (!src.getAttribute('normal')) src.computeVertexNormals();
    return src;
  }
  src.computeBoundingBox();
  const size = src.boundingBox!.getSize(new THREE.Vector3());
  const k = 1000 / (Math.max(size.x, size.y, size.z) || 1);
  src.deleteAttribute('normal');
  src.scale(k, k, k);
  let g = toCreasedNormals(src, CREASE);
  if (g !== src) src.dispose();
  if (g.getAttribute('position').count <= MAX_MERGE_VERTS) {
    const merged = mergeVertices(g, 1e-3); // gleiche Position und gleiche Normale -> ein Punkt (weniger Speicher)
    if (merged !== g) { g.dispose(); g = merged; }
  }
  g.scale(1 / k, 1 / k, 1 / k);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

const WHITE = 0xffffff;

/** Material des Modells übernehmen (Farbe, Vertex-Farben, Textur), aber als glattes PBR-Material. */
function convertMaterial(old: THREE.Material, geo: THREE.BufferGeometry, typ: ModelType, fallback: THREE.Material): THREE.Material {
  const src = old as THREE.MeshStandardMaterial & { shininess?: number };
  const hasVc = !!geo.getAttribute('color') && (!!src.vertexColors || (typ === 'stl' && !!(geo as { hasColors?: boolean }).hasColors));
  const map = src.map ?? null;
  const plain = !hasVc && !map && (!src.color || src.name === THREE.Loader.DEFAULT_MATERIAL_NAME || src.color.getHex() === WHITE);
  if (plain) return fallback;
  return new THREE.MeshStandardMaterial({
    color: hasVc || map ? WHITE : src.color,
    vertexColors: hasVc,
    map,
    roughness: typeof src.roughness === 'number' ? Math.max(0.25, src.roughness) : 0.45,
    metalness: typeof src.metalness === 'number' ? Math.min(0.6, src.metalness) : 0.05,
    transparent: !!src.transparent && src.opacity < 1,
    opacity: src.opacity ?? 1,
    side: src.side ?? THREE.FrontSide,
  });
}

export interface ShowcaseModel {
  root: THREE.Group;
  /** Dreiecke insgesamt (für die Leistungsplanung der Übersicht) */
  tris: number;
  /** Radius, den das Modell beim Drehen überstreicht */
  radius: number;
  height: number;
}

/**
 * Lädt ein Modell für die Vitrine: Y-up, mittig auf dem Teller, Boden bei y=0, passt auf den Teller.
 * Zwischen Laden, Parsen und jedem Netz wird kurz pausiert, damit der Fernseher nicht ruckelt.
 */
export async function loadShowcaseModel(url: string, typ: ModelType, signal?: AbortSignal,
  opts: { maxCreaseTris?: number } = {}): Promise<ShowcaseModel> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Modell nicht ladbar (${res.status})`);
  const buf = await res.arrayBuffer();
  await pause();
  signal?.throwIfAborted();

  let obj: THREE.Object3D;
  if (typ === 'stl') obj = new THREE.Mesh(new STLLoader().parse(buf));
  else if (typ === '3mf') obj = new ThreeMFLoader().parse(buf); // Z-up wie im CAD
  else if (typ === 'obj') obj = new OBJLoader().parse(new TextDecoder().decode(buf));
  else obj = (await new GLTFLoader().parseAsync(buf, '')).scene; // glTF ist schon Y-up und PBR
  await pause();

  const fallback = new THREE.MeshStandardMaterial({ color: '#d9d5cd', roughness: 0.42, metalness: 0.04 });
  let usedFallback = false;
  const meshes: THREE.Mesh[] = [];
  obj.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  try {
    for (const mesh of meshes) {
      signal?.throwIfAborted();
      if (typ !== 'glb') {
        mesh.geometry = smoothGeometry(mesh.geometry, opts.maxCreaseTris);
        const olds = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const news = olds.map((m) => convertMaterial(m, mesh.geometry, typ, fallback));
        olds.forEach((m, i) => { if (news[i] !== m) m.dispose(); }); // Texturen (map) werden weiterbenutzt
        if (news.includes(fallback)) usedFallback = true;
        mesh.material = Array.isArray(mesh.material) ? news : news[0];
        await pause();
      }
      mesh.castShadow = true;
    }
  } catch (err) {
    disposeObject(obj);
    if (!usedFallback) fallback.dispose();
    throw err;
  }
  if (!usedFallback) fallback.dispose();
  if (typ !== 'glb') obj.rotation.x = -Math.PI / 2; // Z-up -> Y-up

  // mittig, Boden auf y=0, größte Kante 0,95 und Grundfläche passt beim Drehen auf den Teller (r 0,78)
  const root = new THREE.Group();
  root.add(obj);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root, true);
  const size = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  obj.position.set(-c.x, -box.min.y, -c.z);
  const sweep = Math.hypot(size.x, size.z) / 2 || 1;
  const s = Math.min(0.95 / (Math.max(size.x, size.y, size.z) || 1), 0.74 / sweep);
  root.scale.setScalar(s);
  root.updateMatrixWorld(true);
  let tris = 0;
  for (const m of meshes) { const g = m.geometry; tris += (g.index ? g.index.count : g.getAttribute('position')?.count ?? 0) / 3; }
  return { root, tris, radius: sweep * s, height: size.y * s };
}

/** Runder, weicher Schatten direkt unter dem Modell (auch ohne Schattenberechnung). */
export function contactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.6)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.25)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

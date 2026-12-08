// Projektschau auf dem Fernseher: alle 3D-Modelle gleichzeitig, jedes auf einem kleinen Drehteller.
// Ein einziger WebGL-Renderer (der gemeinsame aus showcase3d) zeichnet alle Kacheln per Viewport/Scissor.
// Die Modelle werden im Hintergrund vorbereitet (laden, glätten, Shader bauen, Puffer hochladen),
// solange die normale Tafel läuft, und über die Durchläufe hinweg im Speicher gehalten.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Submission } from '../../../shared/types';
import type { ModelType } from './models';
import { contactShadowTexture, disposeObject, loadShowcaseModel, pause, showcaseRenderer, type ShowcaseModel } from './showcase3d';

export interface OverviewItem {
  groupId: number;
  nummer: number;
  name: string; // „Mia & Leon“ bzw. Gruppenname
  projekt: string;
  farbe: string;
  model: Submission;
}

/** Seitenverhältnis (Breite/Höhe) des 3D-Bereichs jeder Kachel. Fest, damit Kamera und Shader vorab fertig sind. */
export const CELL_ASPECT = 1.2;
/** Über dieser Dreieckszahl wird ein Netz für die Übersicht nicht mehr geglättet (zu teuer, Kachel ist klein). */
const GRID_CREASE_TRIS = 250_000;

export interface Cell {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  turn: THREE.Group;
  tris: number;
  own: THREE.Material[]; // Materialien in Gruppenfarbe (Rest ist geteilt oder gehört zum Modell)
  model: THREE.Object3D;
}

const BASE_ROT = -0.55; // schöne Schrägansicht zu Beginn
const cache = new Map<string, Cell>(); // Schlüssel: Abgabe-ID + Farbe → neue Version = neue Abgabe-ID
const failed = new Set<string>();
const keyOf = (it: OverviewItem) => `${it.model.id}|${it.farbe}`;
const hex = (f: string) => (/^#[0-9a-f]{6}$/i.test(f) ? f : '#8fb4ff');

/** Teile, die alle Teller gemeinsam nutzen (werden nie entsorgt). */
let parts: {
  disc: THREE.CylinderGeometry; discMat: THREE.MeshStandardMaterial; rim: THREE.TorusGeometry;
  ticks: THREE.BufferGeometry; contact: THREE.PlaneGeometry; contactMat: THREE.MeshBasicMaterial;
} | null = null;

function sharedParts() {
  if (parts) return parts;
  // 24 Markierungen zu einem Netz zusammengefasst: ein Zeichenaufruf statt 24 je Teller
  const ticks: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 24; i++) {
    const g = new THREE.BoxGeometry(0.008, 0.002, i % 6 === 0 ? 0.09 : 0.045);
    const a = (i / 24) * Math.PI * 2;
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(a).setPosition(Math.sin(a) * 0.72, 0.001, Math.cos(a) * 0.72));
    ticks.push(g);
  }
  const merged = mergeGeometries(ticks) ?? new THREE.BufferGeometry();
  ticks.forEach((g) => g.dispose());
  parts = {
    disc: new THREE.CylinderGeometry(0.78, 0.82, 0.09, 72),
    discMat: new THREE.MeshStandardMaterial({ color: '#141a2c', metalness: 0.7, roughness: 0.32 }),
    rim: new THREE.TorusGeometry(0.79, 0.009, 6, 96),
    ticks: merged,
    contact: new THREE.PlaneGeometry(1, 1),
    contactMat: new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.6 }),
  };
  return parts;
}

function buildCell(it: OverviewItem, m: ShowcaseModel, env: THREE.Texture | null): Cell {
  const p = sharedParts();
  const color = new THREE.Color(hex(it.farbe));
  const scene = new THREE.Scene();
  scene.environment = env;
  scene.environmentIntensity = 0.6;

  const turn = new THREE.Group();
  const disc = new THREE.Mesh(p.disc, p.discMat);
  disc.position.y = -0.045;
  // Leuchtende Teile ohne Tonemapping, damit die Gruppenfarbe kräftig bleibt
  const rimMat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const rim = new THREE.Mesh(p.rim, rimMat);
  rim.rotation.x = Math.PI / 2;
  const lowMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, toneMapped: false });
  const rimLow = new THREE.Mesh(p.rim, lowMat);
  rimLow.rotation.x = Math.PI / 2;
  rimLow.position.y = -0.09;
  rimLow.scale.setScalar(1.035);
  const tickMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, toneMapped: false });
  const ticks = new THREE.Mesh(p.ticks, tickMat);
  const contact = new THREE.Mesh(p.contact, p.contactMat);
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.003;
  const r = Math.max(0.15, m.radius * 1.25);
  contact.scale.set(r * 2, r * 2, 1);
  m.root.traverse((o) => { o.castShadow = false; }); // keine Schattenpässe in der Übersicht
  turn.add(disc, rim, rimLow, ticks, contact, m.root);
  turn.rotation.y = BASE_ROT;
  scene.add(turn);

  // Licht wie in der großen Vitrine, aber ohne Schattenkarte (20 Schattenpässe wären zu teuer)
  scene.add(new THREE.HemisphereLight(0xf2f5ff, 0x1a1f2e, env ? 0.7 : 1.1));
  const key = new THREE.DirectionalLight(0xfff3e6, 2.5);
  key.position.set(1.6, 3.4, 2.2);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7);
  fill.position.set(-2.6, 1.3, 1.6);
  const back = new THREE.DirectionalLight(new THREE.Color(0xffffff).lerp(color, 0.35), 1.8);
  back.position.set(-0.6, 2.0, -3.2);
  scene.add(key, fill, back);

  // Kamera: Teller und Modell (als Kugel um die Drehachse) passen in die Kachel
  const camera = new THREE.PerspectiveCamera(30, CELL_ASPECT, 0.05, 30);
  const R = Math.max(0.84, m.radius);
  const y0 = -0.1, y1 = Math.max(0.2, m.height);
  const cy = (y0 + y1) / 2;
  const sphere = Math.hypot(R, (y1 - y0) / 2);
  const vHalf = (camera.fov * Math.PI) / 360;
  const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
  const dist = (sphere / Math.sin(Math.min(vHalf, hHalf))) * 0.96;
  const elev = (14 * Math.PI) / 180;
  camera.position.set(0, cy + Math.sin(elev) * dist, Math.cos(elev) * dist);
  camera.lookAt(0, cy, 0);
  camera.near = dist / 50;
  camera.far = dist * 4;
  camera.updateProjectionMatrix();
  scene.updateMatrixWorld(true);
  return { scene, camera, turn, tris: m.tris, own: [rimMat, lowMat, tickMat], model: m.root };
}

function disposeCell(c: Cell) {
  disposeObject(c.model);
  c.own.forEach((m) => m.dispose());
}

/** Dem Browser Luft lassen: am liebsten in einer Leerlaufphase weiterrechnen. */
const idle = () => new Promise<void>((r) => {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(() => r(), { timeout: 400 });
  else setTimeout(r, 30);
});

/** Drehung einer Kachel setzen: t = 0…1 einer Umdrehung, weich an- und auslaufend. */
export function spinCell(c: Cell, t: number) {
  const x = Math.min(1, Math.max(0, t));
  const e = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  c.turn.rotation.y = BASE_ROT + e * Math.PI * 2;
  c.turn.updateMatrixWorld(true);
}

/** Vorbereitete Kachel (oder undefined, wenn noch nicht fertig bzw. nicht ladbar). */
export const cellFor = (it: OverviewItem) => cache.get(keyOf(it));

/** Sind alle Modelle fertig (oder endgültig nicht ladbar)? */
export const allPrepared = (items: OverviewItem[]) => items.every((it) => cache.has(keyOf(it)) || failed.has(keyOf(it)));

/**
 * Bereitet alle fehlenden Modelle nacheinander vor und entsorgt nicht mehr gebrauchte.
 * Nie während die Übersicht läuft aufrufen (sie benutzt die Kacheln).
 */
export async function prepareOverview(items: OverviewItem[], signal: AbortSignal, onCell?: () => void) {
  const want = new Set(items.map(keyOf));
  for (const [k, c] of cache) if (!want.has(k)) { disposeCell(c); cache.delete(k); }
  const todo = items.filter((it) => !cache.has(keyOf(it)) && !failed.has(keyOf(it)));
  if (!todo.length) return;
  const shared = showcaseRenderer(true);
  const { renderer } = shared;
  for (const it of todo) {
    await idle();
    if (signal.aborted) return;
    const k = keyOf(it);
    let cell: Cell | null = null;
    try {
      const m = await loadShowcaseModel(`/api/files/${it.model.id}/model`, it.model.typ as ModelType, signal, { maxCreaseTris: GRID_CREASE_TRIS });
      if (signal.aborted) { disposeObject(m.root); return; }
      await pause();
      cell = buildCell(it, m, shared.env);
      // Shader vorab bauen (parallel, wenn der Treiber es kann) …
      try { await renderer.compileAsync(cell.scene, cell.camera); } catch { renderer.compile(cell.scene, cell.camera); }
      if (signal.aborted) { disposeCell(cell); return; }
      await idle();
      // … und einmal klein zeichnen, damit alle Puffer schon auf der Grafikkarte liegen
      renderer.setScissorTest(false);
      renderer.setPixelRatio(1);
      renderer.setSize(48, 40, false);
      renderer.render(cell.scene, cell.camera);
      cache.set(k, cell);
      onCell?.();
    } catch {
      if (cell) disposeCell(cell);
      if (signal.aborted) return;
      failed.add(k); // kaputte Datei: nicht bei jedem Durchlauf neu versuchen
      onCell?.();
    }
    await pause();
  }
}

/** Vorschaubilder für den Sparmodus vorab laden und dekodieren (kein Nachladen beim Einblenden). */
const decoded = new Set<number>();
export async function preloadPreviews(items: OverviewItem[], signal: AbortSignal) {
  for (const it of items) {
    if (signal.aborted) return;
    if (decoded.has(it.model.id) || !it.model.hasPreview) continue;
    const img = new Image();
    img.src = `/api/files/${it.model.id}/preview.png`;
    try { await img.decode(); decoded.add(it.model.id); } catch { /* Bild fehlt: Kachel bleibt leer */ }
    await idle();
  }
}

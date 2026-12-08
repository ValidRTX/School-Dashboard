import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';

export type ModelType = 'stl' | '3mf' | 'glb' | 'obj';
export const PREVIEWABLE: ModelType[] = ['stl', '3mf', 'glb', 'obj'];

/** Lädt ein Modell; Ergebnis: Y-up, zentriert auf XZ, Boden bei y=0, größte Kante = 1. */
export async function loadModel(url: string, typ: ModelType): Promise<THREE.Object3D> {
  let obj: THREE.Object3D;
  if (typ === 'stl') {
    const geo = await new STLLoader().loadAsync(url);
    obj = new THREE.Mesh(geo);
  } else if (typ === '3mf') {
    obj = await new ThreeMFLoader().loadAsync(url); // liefert Z-up, keine eigene Rotation
  } else if (typ === 'obj') {
    obj = await new OBJLoader().loadAsync(url);
  } else {
    obj = (await new GLTFLoader().loadAsync(url)).scene; // glTF ist bereits Y-up
  }
  if (typ !== 'glb') {
    const mat = new THREE.MeshStandardMaterial({ color: '#d9d6d0', roughness: 0.55, metalness: 0.05 });
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const old = m.material;
        (Array.isArray(old) ? old : [old]).forEach((x) => x.dispose?.());
        m.material = mat;
      }
    });
    obj.rotation.x = -Math.PI / 2; // Z-up (CAD) -> Y-up
  }
  const root = new THREE.Group();
  root.add(obj);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  obj.position.set(-c.x, -box.min.y, -c.z);
  root.scale.setScalar(1 / (Math.max(size.x, size.y, size.z) || 1));
  return root;
}

export function makeStage(canvas: HTMLCanvasElement, opts: { transparent?: boolean; preserve?: boolean } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: !!opts.transparent, preserveDrawingBuffer: !!opts.preserve });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  if (opts.transparent) renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a90, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2, 3, 2.5);
  const fill = new THREE.DirectionalLight(0xdde6ff, 0.7);
  fill.position.set(-3, 1, -2);
  scene.add(key, fill);

  function frame(obj: THREE.Object3D) {
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).length() / 2 || 1;
    const dist = (r / Math.sin((camera.fov * Math.PI) / 360)) * 1.05;
    camera.position.copy(c).add(new THREE.Vector3(0.75, 0.55, 1).normalize().multiplyScalar(dist));
    camera.near = dist / 100;
    camera.far = dist * 20;
    camera.lookAt(c);
    camera.updateProjectionMatrix();
  }

  function dispose() {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material;
      (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => {
        Object.values(x).forEach((v) => (v as THREE.Texture)?.isTexture && (v as THREE.Texture).dispose());
        x.dispose();
      });
    });
    renderer.dispose();
  }
  return { renderer, scene, camera, frame, dispose };
}

export async function renderThumbnail(url: string, typ: ModelType, size = 512): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const stage = makeStage(canvas, { transparent: true, preserve: true });
  try {
    const obj = await loadModel(url, typ);
    stage.scene.add(obj);
    stage.renderer.setSize(size, size, false);
    stage.camera.aspect = 1;
    stage.frame(obj);
    stage.renderer.render(stage.scene, stage.camera);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob fehlgeschlagen'))), 'image/png'));
  } finally {
    stage.dispose();
  }
}

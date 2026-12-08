import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadModel, makeStage, type ModelType } from '../lib/models';

export function ModelViewer({ url, typ, autoRotate = true, className = '' }: { url: string; typ: ModelType; autoRotate?: boolean; className?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');

  useEffect(() => {
    const root = rootRef.current!;
    const stage = makeStage(canvasRef.current!, { transparent: true });
    const { renderer, scene, camera } = stage;
    setState('loading');
    let alive = true;
    let raf = 0;
    let resume: ReturnType<typeof setTimeout> | undefined;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 1.2;
    controls.enablePan = false;
    const onStart = () => { controls.autoRotate = false; clearTimeout(resume); };
    const onEnd = () => { clearTimeout(resume); resume = setTimeout(() => { controls.autoRotate = autoRotate; }, 5000); };
    controls.addEventListener('start', onStart);
    controls.addEventListener('end', onEnd);

    // Boden: dünner Kreis + Ringe bei y=0
    const pts = (r: number) => Array.from({ length: 97 }, (_, i) => new THREE.Vector3(Math.cos((i / 96) * Math.PI * 2) * r, 0, Math.sin((i / 96) * Math.PI * 2) * r));
    const lineMat = new THREE.LineBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.35 });
    [0.9, 0.6, 0.3].forEach((r) => scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts(r)), lineMat)));

    const resize = () => {
      const w = root.clientWidth, h = root.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(root);
    resize();

    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    loadModel(url, typ)
      .then((obj) => {
        if (!alive) return;
        scene.add(obj);
        stage.frame(obj);
        controls.target.set(0, 0.5, 0);
        controls.target.copy(new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3()));
        controls.update();
        setState('ok');
      })
      .catch(() => alive && setState('error'));

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearTimeout(resume);
      ro.disconnect();
      controls.dispose();
      lineMat.dispose();
      stage.dispose();
    };
  }, [url, typ, autoRotate]);

  return (
    <div ref={rootRef} data-testid="model-viewer" data-loaded={state === 'ok' ? 'true' : undefined} className={`relative h-full w-full overflow-hidden ${className}`}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      {state !== 'ok' && (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-[var(--text-3)]">
          {state === 'loading' ? 'Modell wird geladen' : 'Modell konnte nicht geladen werden'}
        </div>
      )}
    </div>
  );
}

// Erkennt, ob der Browser ohne Grafikkarte rendert (z. B. Mini-PC ohne Intel-Grafiktreiber).
// Dann laufen Effekte auf der CPU und der ganze PC ruckelt. ?spar=1 / ?spar=0 erzwingt den Modus.
function detect(): { spar: boolean; renderer: string } {
  const q = new URLSearchParams(location.search).get('spar');
  let renderer = 'unbekannt';
  try {
    const gl = document.createElement('canvas').getContext('webgl') as WebGLRenderingContext | null;
    if (!gl) renderer = 'kein WebGL';
    else {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { renderer = 'Fehler'; }
  if (q === '1') return { spar: true, renderer };
  if (q === '0') return { spar: false, renderer };
  return { spar: /swiftshader|basic render|llvmpipe|software|kein webgl|fehler/i.test(renderer), renderer };
}
export const perf = detect();

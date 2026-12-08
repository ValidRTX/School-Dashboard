// Macht das CSS auch für ältere Browser lesbar (z. B. Edge auf Windows Server 2022 ohne Updates).
// Tailwind 4 setzt Chrome 111+ voraus: @layer (Chrome 99), oklch, translate-Eigenschaft (Chrome 104).
import { transform } from 'lightningcss';

const TARGETS = { chrome: 87 << 16, edge: 87 << 16, firefox: 85 << 16, safari: 14 << 16 };

/** @layer-Blöcke auflösen, Reihenfolge bleibt erhalten (Utilities stehen weiter am Ende). */
export function unwrapLayers(css: string): string {
  let out = '', i = 0;
  while (i < css.length) {
    const at = css.indexOf('@layer', i);
    if (at < 0) { out += css.slice(i); break; }
    out += css.slice(i, at);
    const semi = css.indexOf(';', at), brace = css.indexOf('{', at);
    if (semi >= 0 && (brace < 0 || semi < brace)) { i = semi + 1; continue; } // „@layer a, b;“ entfernen
    // passenden schließenden Block suchen und nur den Inhalt behalten
    let depth = 1, j = brace + 1;
    while (j < css.length && depth) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
    out += unwrapLayers(css.slice(brace + 1, j - 1));
    i = j;
  }
  return out;
}

export function legacyCss(css: string): string {
  const flat = unwrapLayers(css)
    // translate: X Y  →  transform: translate(X, Y)  (nur bei Elementen ohne andere Transformation genutzt)
    .replace(/(^|[;{])translate:([^;}]+)/g, (_m, pre, v) => `${pre}transform:translate(${v.trim().split(/\s+(?![^(]*\))/).join(',')})`);
  const { code } = transform({ filename: 'app.css', code: Buffer.from(flat), minify: true, targets: TARGETS });
  return code.toString();
}

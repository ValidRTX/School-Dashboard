import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { PrintCheckInfo } from '../../../shared/types';

const mm = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: n < 10 ? 1 : 0 });

/** 3D-Druck-Check: Maße, Volumen, geschlossen, Hinweise. Nutzt die Farb-Tokens der Seite. */
export function PrintCheck({ check, compact = false }: { check: PrintCheckInfo; compact?: boolean }) {
  const [x, y, z] = check.dims;
  return (
    <div data-testid="printcheck" className="text-sm">
      <p className="font-mono text-[var(--text-3)]">
        {mm(x)} × {mm(y)} × {mm(z)} mm{check.volumeCm3 !== null && ` · ${check.volumeCm3.toLocaleString('de-DE')} cm³`}
        {!compact && ` · ${check.triangles.toLocaleString('de-DE')} Dreiecke`}
      </p>
      {check.warnings.length === 0 ? (
        <p className="mt-1 flex items-center gap-1.5 text-[var(--text-2)]"><CheckCircle2 className="size-4 text-[var(--ok)]" strokeWidth={1.75} />Bereit für den 3D-Druck</p>
      ) : check.warnings.map((w) => (
        <p key={w} className="mt-1 flex items-start gap-1.5 text-[var(--text-2)]"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />{w}</p>
      ))}
    </div>
  );
}

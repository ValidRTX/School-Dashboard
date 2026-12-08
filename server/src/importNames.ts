export interface ParsedName { vorname: string; initial: string }

const clean = (s: string) => s.replace(/^["']|["']$/g, '').trim();
const cap = (s: string) => (s ? s.charAt(0).toLocaleUpperCase('de-DE') + s.slice(1) : s);

/**
 * Liest eine Namensliste: eine Zeile pro Name ("Max Mustermann" oder "Max")
 * oder CSV mit ; , oder Tab. Gespeichert wird nur der Vorname und der
 * Anfangsbuchstabe des Nachnamens.
 */
export function parseNames(text: string): ParsedName[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const delim = [';', '\t', ','].find((d) => lines[0].includes(d));
  const out: ParsedName[] = [];
  if (delim) {
    let vi = 0, ni = 1, start = 0;
    const head = lines[0].split(delim).map((c) => clean(c).toLowerCase());
    const hv = head.findIndex((h) => h.includes('vorname'));
    if (hv >= 0) {
      vi = hv;
      ni = head.findIndex((h, i) => i !== hv && (h.includes('nachname') || h === 'name'));
      start = 1;
    } else if (head.some((h) => h.includes('nachname'))) {
      // "Nachname;Vorname"
      ni = head.findIndex((h) => h.includes('nachname'));
      vi = ni === 0 ? 1 : 0;
      start = 1;
    }
    for (const line of lines.slice(start)) {
      const cols = line.split(delim).map(clean);
      const v = cols[vi] ?? '';
      if (!v) continue;
      out.push({ vorname: cap(v.split(/\s+/)[0]), initial: cap((ni >= 0 ? cols[ni] ?? '' : '').charAt(0)) });
    }
  } else {
    for (const line of lines) {
      const parts = line.split(/\s+/).map(clean).filter(Boolean);
      if (!parts.length) continue;
      out.push({ vorname: cap(parts[0]), initial: parts.length > 1 ? cap(parts[parts.length - 1].charAt(0)) : '' });
    }
  }
  return out.filter((n) => n.vorname.length > 0 && n.vorname.length <= 40);
}

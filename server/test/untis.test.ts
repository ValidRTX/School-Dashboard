// WebUntis gegen einen nachgebauten JSON-RPC-Server testen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

process.env.PROJEKTWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'projektwerk-untis-'));
process.env.PROJEKTWERK_UNTIS_HTTP = '1';
const { localDate } = await import('../src/progress.js');
const { saveUntisSettings, refreshUntis, timetable, untisSettings, isProjectSubject, parseIcal, totp } = await import('../src/untis.js');

const d = (offset: number) => { const x = new Date(); x.setDate(x.getDate() + offset); return Number(localDate(x).replaceAll('-', '')); };
const calls: string[] = [];
const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    if (req.url?.startsWith('/kalender.ics')) {
      const ics = (o: number, h: string) => `${d(o)}T${h}00`;
      return res.end(['BEGIN:VCALENDAR', 'BEGIN:VEVENT', `DTSTART;TZID=Europe/Berlin:${ics(1, '0800')}`, `DTEND;TZID=Europe/Berlin:${ics(1, '0930')}`, 'SUMMARY:CAD', 'END:VEVENT',
        'BEGIN:VEVENT', `DTSTART:${ics(1, '0945')}`, `DTEND:${ics(1, '1115')}`, 'SUMMARY:Deu', ' tsch', 'STATUS:CANCELLED', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'));
    }
    if (req.url?.startsWith('/WebUntis/jsonrpc_intern.do')) {
      const { params: [{ auth }] } = JSON.parse(body);
      if (auth.user !== 'schueler' || auth.otp !== totp('JBSWY3DPEHPK3PXP', auth.clientTime)) return res.end(JSON.stringify({ jsonrpc: '2.0', id: '1', error: { message: 'bad otp' } }));
      res.setHeader('Set-Cookie', 'JSESSIONID=abc; Path=/WebUntis; HttpOnly');
      return res.end(JSON.stringify({ jsonrpc: '2.0', id: '1', result: { userData: {} } }));
    }
    if (req.url?.startsWith('/WebUntis/api/app/config')) {
      assert.match(req.headers.cookie ?? '', /^JSESSIONID=abc; schoolname=_/);
      return res.end(JSON.stringify({ data: { loginServiceConfig: { user: { personId: 42, persons: [{ id: 42, type: 5 }] } } } }));
    }
    const { method, params } = JSON.parse(body);
    calls.push(method);
    const ok = (result: unknown) => res.end(JSON.stringify({ jsonrpc: '2.0', id: '1', result }));
    if (method === 'authenticate') {
      if (params.password !== 'richtig') return res.end(JSON.stringify({ jsonrpc: '2.0', id: '1', error: { code: -8504, message: 'bad credentials' } }));
      return ok({ sessionId: 'abc', personType: 5, personId: 42 });
    }
    assert.match(req.headers.cookie ?? '', /^JSESSIONID=abc;/);
    if (method === 'getTimetable') return ok([
      { date: d(1), startTime: 800, endTime: 930, su: [{ id: 1 }] },
      { date: d(1), startTime: 945, endTime: 1115, su: [{ id: 2 }] },
      { date: d(2), startTime: 800, endTime: 930, su: [{ id: 2 }], code: 'cancelled' },
      { date: d(3), startTime: 1130, endTime: 1300, su: [{ id: 2 }] },
    ]);
    if (method === 'getSubjects') return ok([{ id: 1, name: 'Mathe' }, { id: 2, name: 'CAD' }]);
    if (method === 'logout') return ok(null);
    res.end(JSON.stringify({ jsonrpc: '2.0', id: '1', error: { message: 'unknown' } }));
  });
});
await new Promise<void>((r) => fake.listen(0, r));
const port = (fake.address() as { port: number }).port;
test.after(() => fake.close());

test('Projektfach-Erkennung', () => {
  assert.ok(isProjectSubject('CAD-Konstruktion', 'cad, tz'));
  assert.ok(!isProjectSubject('Mathe', 'cad, tz'));
  assert.ok(!isProjectSubject('CAD', ''));
});

test('Falsches Passwort: verständlicher Fehler, manueller Plan bleibt aktiv', async () => {
  saveUntisSettings({ enabled: true, server: `localhost:${port}`, school: 'test', username: 'lehrer', password: 'falsch', projectSubjects: 'CAD' });
  await refreshUntis(() => {}, true);
  assert.equal(untisSettings().lastError, 'WebUntis: Benutzername oder Passwort falsch');
  const t = timetable();
  assert.equal(t.source, 'manual');
  assert.match(t.error!, /manueller Stundenplan aktiv/);
});

test('Abruf: nächste Projektstunde überspringt Ausfall, Passwort bleibt geheim', async () => {
  saveUntisSettings({ password: 'richtig' });
  await refreshUntis(() => {}, true);
  const t = timetable();
  assert.equal(t.source, 'untis');
  assert.equal(t.error, null);
  assert.equal(t.upcoming[0].subject, 'Mathe');
  assert.equal(t.nextProject?.start, '09:45'); // morgen 2. Stunde CAD
  assert.ok(t.upcoming.some((l) => l.cancelled));
  assert.ok(calls.includes('logout'));
  assert.equal(t.day?.lessons.length, 2); // ganzer Plan des nächsten Schultags
  assert.deepEqual(t.day?.lessons.map((l) => l.subject), ['Mathe', 'CAD']);
  assert.ok(!JSON.stringify(untisSettings()).includes('richtig'));
});

test('Kalender-Link (iCal): gefaltete Zeilen, Ausfall, hat Vorrang vor Login', async () => {
  saveUntisSettings({ icalUrl: `http://localhost:${port}/kalender.ics?key=geheim` });
  await refreshUntis(() => {}, true);
  const t = timetable();
  assert.equal(untisSettings().lastError, null);
  assert.deepEqual(t.day?.lessons.map((l) => [l.start, l.subject, l.cancelled]), [['08:00', 'CAD', false], ['09:45', 'Deutsch', true]]);
  assert.equal(t.nextProject?.subject, 'CAD');
  assert.ok(!JSON.stringify(untisSettings()).includes('geheim'));
});

test('iCal-Parser ignoriert Vergangenes', () => {
  const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20200101T080000\nDTEND:20200101T090000\nSUMMARY:Alt\nEND:VEVENT\nEND:VCALENDAR';
  assert.equal(parseIcal(ics, '').length, 0);
});

test('TOTP nach RFC 6238 (Testvektor)', () => {
  // Geheimnis "12345678901234567890", Zeit 59 s -> 94287082 (8 Stellen), 6 Stellen = 287082
  assert.equal(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000), '287082');
});

test('QR-Code-Schlüssel: Login wie die Untis-App, Schlüssel bleibt geheim', async () => {
  saveUntisSettings({ icalUrl: '-', appKey: `untis://setschool?url=localhost:${port}&school=test&user=schueler&key=JBSWY3DPEHPK3PXP&schoolNumber=1` });
  const st = untisSettings();
  assert.equal(st.username, 'schueler');
  assert.equal(st.server, `localhost:${port}`);
  await refreshUntis(() => {}, true);
  assert.equal(untisSettings().lastError, null);
  assert.equal(timetable().source, 'untis');
  assert.ok(!JSON.stringify(untisSettings()).includes('JBSWY3DPEHPK3PXP'));
  assert.throws(() => saveUntisSettings({ appKey: 'kein schlüssel!' }), /Buchstaben/);
});

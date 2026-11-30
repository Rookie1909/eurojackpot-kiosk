// Offline-Test der Code-Nodes (aus den erzeugten Workflow-JSONs) mit echten, gespeicherten Antworten.
// Aufruf:  node test/test.mjs                  (testen)
//          node test/test.mjs --write-example  (zusätzlich data.example.json neu erzeugen)
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8').replace(/^﻿/, ''));
const wfA = load('../n8n/workflow-a-tipps-erfassen.json');
const wfB = load('../n8n/workflow-b-freitagsziehung.json');

// Führt einen Code-Node mit nachgebildetem $input / $() aus.
function run(wf, nodeName, inputItems, refs = {}) {
  const js = wf.nodes.find((n) => n.name === nodeName).parameters.jsCode;
  const wrap = (items) => ({ first: () => items[0], all: () => items });
  const $ = (name) => wrap(refs[name] ?? assert.fail(`Referenz fehlt: ${name}`));
  return new Function('$input', '$', js)(wrap(inputItems), $);
}

let passed = 0;
const test = (title, fn) => { fn(); passed++; console.log(`ok  ${title}`); };

const form = (over = {}) => ({
  name: 'Tipprunde', startdatum: '2026-10-30', laufzeit: 8,
  tipp1_haupt: '5 20 23 26 41', tipp1_euro: '3 11', ...over,
});
const check = (over) => run(wfA, 'Tipps prüfen', [{ json: form(over) }])[0].json;

function addTicket(data, over) {
  const checked = check(over);
  assert.equal(checked.ok, true, checked.errorText);
  const out = run(wfA, 'Tipps einfügen', [], {
    'JSON lesen': [{ json: { data: structuredClone(data), sha: 'sha-a' } }],
    'Tipps prüfen': [{ json: checked }],
  })[0].json;
  return { data: JSON.parse(out.content), ...out };
}

const empty = { schemaVersion: 1, updatedAt: null, currency: 'EUR', weeks: [] };

test('gültiges Formular rollt 8 Freitage aus (auch über die Zeitumstellung)', () => {
  const r = check();
  assert.equal(r.ticket.dates.length, 8);
  assert.equal(r.ticket.dates[0], '2026-10-30');
  assert.equal(r.ticket.dates[7], '2026-12-18');
  assert.ok(r.ticket.dates.every((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 5));
});

test('verschiedene Trennzeichen werden verstanden und sortiert', () => {
  const r = check({ tipp1_haupt: '41,5; 26-23/20', tipp1_euro: '11+3' });
  assert.deepEqual(r.ticket.tips[0], { nr: 1, main: [5, 20, 23, 26, 41], euro: [3, 11] });
});

test('Feldbezeichnungen funktionieren als Fallback (ältere Form-Versionen)', () => {
  const r = run(wfA, 'Tipps prüfen', [{ json: {
    'Spieler- / Schein-Name': 'Müller', 'Startdatum (erster Freitag)': '2026-12-04',
    'Tipp 1 – Hauptzahlen (5 aus 50)': '1 2 3 4 5', 'Tipp 1 – Eurozahlen (2 aus 12)': '1 2',
  } }])[0].json;
  assert.equal(r.ok, true, r.errorText);
  assert.equal(r.ticket.ticketId, 'mueller-2026-12-04');
  assert.equal(r.ticket.dates.length, 8);
});

for (const [title, over, pattern] of [
  ['kein Freitag', { startdatum: '2026-11-28' }, /kein Freitag/],
  ['unmögliches Datum', { startdatum: '2026-02-30' }, /ungültig/],
  ['Zahl > 50', { tipp1_haupt: '1 2 3 4 51' }, /außerhalb/],
  ['Eurozahl 0', { tipp1_euro: '0 4' }, /außerhalb/],
  ['doppelte Zahl', { tipp1_haupt: '1 1 3 4 5' }, /doppelte/],
  ['zu wenige Zahlen', { tipp1_haupt: '1 2 3 4' }, /genau 5/],
  ['Buchstaben', { tipp1_haupt: '1 2 3 4 x5' }, /nur Zahlen/],
  ['halbes Tippfeld', { tipp2_haupt: '1 2 3 4 5' }, /UND/],
  ['identische Tipps', { tipp2_haupt: '41 26 23 20 5', tipp2_euro: '11 3' }, /identisch/],
  ['Laufzeit 0', { laufzeit: 0 }, /Laufzeit/],
  ['ohne Tipps', { tipp1_haupt: '', tipp1_euro: '' }, /Mindestens/],
  ['ohne Namen', { name: ' <> ' }, /Namen/],
]) {
  test(`Validierung: ${title}`, () => {
    const r = check(over);
    assert.equal(r.ok, false);
    assert.match(r.errorText, pattern);
  });
}

test('erneutes Absenden ersetzt den Schein, kürzere Laufzeit räumt Wochen auf', () => {
  const first = addTicket(empty).data;
  const second = addTicket(first, { laufzeit: 4 });
  assert.equal(second.data.weeks.length, 4);
  assert.ok(second.data.weeks.every((w) => w.tickets.length === 1));
  assert.match(second.message, /aktualisiert/);
});

// ---------- Workflow B ----------
const DATES = ['2026-10-30', '2026-11-06', '2026-11-13', '2026-11-20', '2026-11-27'];
const responses = DATES.map((d) => ({ json: load(`./fixtures/${d}.json`) }));

let data = addTicket(empty, {
  tipp2_haupt: '4 15 28 34 45', tipp2_euro: '7 12',
  tipp3_haupt: '9 17 21 36 50', tipp3_euro: '2 9',
}).data;
data = addTicket(data, { name: 'Bonusschein', tipp1_haupt: '2 20 21 25 48', tipp1_euro: '3 9' }).data;

const open = run(wfB, 'Offene Freitage', [{ json: { data } }]);
test('Offene Freitage: nur vergangene Wochen', () => {
  const today = open[0]?.json.today ?? new Date().toISOString().slice(0, 10);
  assert.ok(open.every((i) => i.json.date <= today));
});

// Heutiges Datum für den Test fixieren, damit er unabhängig von der Systemuhr ist.
const requested = DATES.map((date) => ({ json: { date, today: '2026-11-28' } }));
const evaluateRun = (d, items, req = requested) => run(wfB, 'Auswerten', items, {
  'JSON lesen': [{ json: { data: structuredClone(d), sha: 'sha-b' } }],
  'Offene Freitage': req,
});

const result = evaluateRun(data, [...responses].reverse())[0].json;
const after = JSON.parse(result.content);

test('Zahlen und 12 Quotenklassen werden korrekt zugeordnet', () => {
  const w = after.weeks.find((x) => x.date === '2026-11-27');
  assert.deepEqual(w.draw.main, [20, 21, 23, 25, 26]);
  assert.deepEqual(w.draw.euro, [3, 9]);
  assert.equal(w.draw.quotas.length, 12);
  assert.equal(result.updatedWeeks.length, 5);
  assert.match(result.message, /^Ziehung 2026-11-27/);
});

test('Treffer und Gewinn: 3+1 = Klasse 9 = 20,00 €', () => {
  const tip = after.weeks.find((x) => x.date === '2026-11-27').tickets[0].tips[0];
  assert.deepEqual(tip.result, { main: [20, 23, 26], euro: [3], label: '3+1', class: 9, amount: 20 });
});

test('zukünftige Wochen bleiben offen', () => {
  assert.ok(after.weeks.filter((w) => w.date > '2026-11-28')
    .every((w) => w.draw === null && w.tickets.every((t) => t.tips.every((x) => x.result === null))));
});

test('zweiter Lauf ohne Änderung erzeugt keinen Commit', () => {
  assert.deepEqual(evaluateRun(after, responses), []);
});

const noData = { json: { objType: 'zahlenUndQuoten', error: 'keine Daten' } };

test('Freitagabend ohne Daten: still beenden', () => {
  const req = [{ json: { date: '2026-12-04', today: '2026-12-04' } }];
  assert.deepEqual(evaluateRun(after, [noData], req), []);
});

test('überfällige Ziehung lässt den Lauf sichtbar fehlschlagen', () => {
  const req = [{ json: { date: '2026-12-04', today: '2026-12-07' } }];
  assert.throws(() => evaluateRun(after, [noData], req), /Quelle prüfen/);
});

test('Zahlen ohne Quoten werden gespeichert, Quoten später ergänzt', () => {
  const partial = structuredClone(responses[4].json);
  delete partial.auswertung.quoten;
  const req = [requested[4]];
  const step1 = JSON.parse(evaluateRun(data, [{ json: partial }], req)[0].json.content);
  const week1 = step1.weeks.find((w) => w.date === '2026-11-27');
  assert.equal(week1.draw.quotas, null);
  assert.equal(week1.tickets[0].tips[0].result.amount, null);
  const step2 = JSON.parse(evaluateRun(step1, [responses[4]], req)[0].json.content);
  assert.equal(step2.weeks.find((w) => w.date === '2026-11-27').tickets[0].tips[0].result.amount, 20);
});

test('nachträglich erfasster Schein wird sofort ausgewertet', () => {
  const late = addTicket(after, { name: 'Nachzügler' }).data;
  const t = late.weeks.find((w) => w.date === '2026-11-27').tickets.at(-1);
  assert.equal(t.tips[0].result.label, '3+1');
});

// ---------- Schutz vor gegenseitigem Überschreiben ----------
const wfAHa = load('../n8n/workflow-a-homeassistant.json');

test('JSON lesen: dekodiert die GitHub-Antwort (UTF-8) und merkt sich den SHA', () => {
  const text = `${JSON.stringify({ ...empty, note: 'Müller €' })}\n`;
  const b64 = Buffer.from(text, 'utf8').toString('base64').replace(/(.{60})/g, '$1\n');
  for (const wf of [wfA, wfAHa, wfB]) {
    const out = run(wf, 'JSON lesen', [{ json: {
      sha: 'abc123', encoding: 'base64', content: b64,
      url: 'https://api.github.com/repos/x/eurojackpot-kiosk/contents/data.json?ref=main',
    } }])[0].json;
    assert.equal(out.sha, 'abc123');
    assert.equal(out.data.note, 'Müller €');
    assert.equal(out.apiUrl, 'https://api.github.com/repos/x/eurojackpot-kiosk/contents/data.json');
  }
});

test('JSON lesen: ohne SHA wird abgebrochen', () => {
  assert.throws(() => run(wfB, 'JSON lesen', [{ json: { encoding: 'base64', content: 'e30=' } }]), /SHA/);
});

test('Speichern schickt den geladenen SHA und Base64-Inhalt mit', () => {
  const a = addTicket(empty, { name: 'Jörg' });
  assert.equal(a.sha, 'sha-a');
  assert.equal(Buffer.from(a.contentBase64, 'base64').toString('utf8'), a.content);
  assert.equal(result.sha, 'sha-b');
  assert.equal(Buffer.from(result.contentBase64, 'base64').toString('utf8'), result.content);
  for (const wf of [wfA, wfAHa, wfB]) {
    const put = wf.nodes.find((n) => n.name === 'data.json speichern');
    assert.equal(put.type, 'n8n-nodes-base.httpRequest');
    assert.equal(put.parameters.method, 'PUT');
    assert.match(put.parameters.jsonBody, /sha: \$json\.sha/);
    assert.ok(!put.retryOnFail, 'Speichern darf nicht mit altem SHA wiederholen');
    assert.ok(!wf.nodes.some((n) => n.type === 'n8n-nodes-base.github'), 'kein GitHub-Node mehr (überschreibt ohne SHA)');
  }
});

test('Workflow A zeigt bei Konflikt eine Hinweisseite, Home-Assistant-Variante bricht ab', () => {
  const put = wfA.nodes.find((n) => n.name === 'data.json speichern');
  assert.equal(put.onError, 'continueErrorOutput');
  assert.equal(wfA.connections['data.json speichern'].main[1][0].node, 'Nicht gespeichert');
  assert.equal(wfAHa.nodes.find((n) => n.name === 'data.json speichern').onError, undefined);
  assert.equal(wfB.nodes.find((n) => n.name === 'data.json speichern').onError, undefined);
});

if (process.argv.includes('--write-example')) {
  writeFileSync(new URL('../data.example.json', import.meta.url), result.content);
  console.log('data.example.json geschrieben');
}
console.log(`\n${passed} Tests bestanden.`);

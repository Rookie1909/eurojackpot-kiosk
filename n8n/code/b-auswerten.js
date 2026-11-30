// Node "Auswerten": Antworten parsen, Ziehungen zuordnen, Treffer berechnen.
const data = $('JSON lesen').first().json.data;
const requested = $('Offene Freitage').all().map((i) => i.json);
const today = requested[0].today;

function parseDraw(j) {
  // Für noch nicht gezogene Tage liefert die Quelle HTTP 200 mit gefülltem "error".
  if (!j || j.error || !j.head) return null;

  const groups = j.zahlen?.hauptlotterie?.ziehungen ?? [];
  const pick = (title, count, max) => {
    const group = groups.find((g) => g.bezeichnung === title);
    const n = (group?.zahlenSortiert ?? []).map(Number).sort((a, b) => a - b);
    const valid = n.length === count && new Set(n).size === count
      && n.every((x) => Number.isInteger(x) && x >= 1 && x <= max);
    return valid ? n : null;
  };
  const main = pick('5 aus 50', 5, 50);
  const euro = pick('2 aus 12', 2, 12);
  if (!main || !euro) return null;

  const classes = j.auswertung?.quoten?.hauptlotterie?.ziehungen?.[0]?.gewinnklassen ?? [];
  const quotas = classes.map((k) => ({
    class: k.klasse,
    match: String(k.kurzbeschreibung).replace(/\s/g, ''),
    winners: k.anzahl,
    amount: k.quote,
  }));
  // Quoten nur übernehmen, wenn sie vollständig veröffentlicht sind.
  const complete = quotas.length === 12
    && quotas.every((q) => typeof q.winners === 'number' && typeof q.amount === 'number')
    && quotas.some((q) => q.winners > 0)
    && quotas.every((q) => q.winners === 0 || q.amount > 0);

  return { date: j.head.datum, main, euro, quotas: complete ? quotas : null };
}

const fingerprint = (d) => (d ? JSON.stringify([d.main, d.euro, d.quotas]) : '');
const changed = [];
const newDraws = []; // Wochen, die in diesem Lauf erstmals Zahlen bekommen (für die E-Mail)

for (const item of $input.all()) {
  const raw = typeof item.json.data === 'string' ? JSON.parse(item.json.data) : item.json;
  const result = parseDraw(raw);
  // Zuordnung über das Datum der Antwort, nie über die Reihenfolge.
  if (!result || !requested.some((r) => r.date === result.date)) continue;
  const week = data.weeks.find((w) => w.date === result.date);
  if (!week) continue;

  const draw = {
    main: result.main,
    euro: result.euro,
    source: 'eurojackpot.com (WestLotto)',
    fetchedAt: new Date().toISOString(),
    quotas: result.quotas ?? week.draw?.quotas ?? null,
  };
  if (fingerprint(draw) === fingerprint(week.draw)) continue;

  if (!week.draw) newDraws.push(week.date);
  week.draw = draw;
  for (const ticket of week.tickets) {
    for (const tip of ticket.tips) tip.result = evaluate(tip, draw);
  }
  changed.push(week);
}

if (!changed.length) {
  // Fehlen Zahlen auch nach mehr als einem Tag, soll der Lauf sichtbar fehlschlagen.
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const overdue = requested.filter((r) => r.date < yesterday
    && !data.weeks.find((w) => w.date === r.date)?.draw);
  if (overdue.length) {
    throw new Error(`Keine Ziehungsdaten für ${overdue.map((r) => r.date).join(', ')} – Quelle prüfen.`);
  }
  return [];
}

data.updatedAt = new Date().toISOString();
changed.sort((a, b) => a.date.localeCompare(b.date));
const latest = changed[changed.length - 1];

return [{
  json: {
    content: serialize(data),
    message: `Ziehung ${latest.date}: ${latest.draw.main.join('-')} + ${latest.draw.euro.join('-')}`
      + (latest.draw.quotas ? ' (mit Quoten)' : '')
      + (changed.length > 1 ? ` und ${changed.length - 1} weitere` : ''),
    updatedWeeks: changed.map((w) => w.date),
    newDraws: newDraws.sort(),
  },
}];

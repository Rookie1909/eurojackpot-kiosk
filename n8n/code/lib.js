// ---------- Gemeinsame Helfer (wird von build.mjs in die Code-Nodes eingefügt) ----------
const PRIZE_CLASSES = {
  '5+2': 1, '5+1': 2, '5+0': 3, '4+2': 4, '4+1': 5, '3+2': 6,
  '4+0': 7, '2+2': 8, '3+1': 9, '3+0': 10, '1+2': 11, '2+1': 12,
};

// Treffer eines Tipps gegen eine Ziehung berechnen.
// amount: 0 = kein Gewinn, null = Gewinn, aber Quote noch nicht veröffentlicht.
function evaluate(tip, draw) {
  const main = tip.main.filter((n) => draw.main.includes(n));
  const euro = tip.euro.filter((n) => draw.euro.includes(n));
  const label = `${main.length}+${euro.length}`;
  const cls = PRIZE_CLASSES[label] ?? null;
  const quota = cls && draw.quotas ? draw.quotas.find((q) => q.class === cls) : null;
  const amount = cls ? (quota && quota.amount > 0 ? quota.amount : null) : 0;
  return { main, euro, label, class: cls, amount };
}

// Gut lesbares JSON: Zahlen-Arrays bleiben in einer Zeile.
function serialize(data) {
  return JSON.stringify(data, null, 2)
    .replace(/\[[\d\s,]+\]/g, (m) => m.replace(/\s+/g, '').replace(/,/g, ', ')) + '\n';
}

function assertDataShape(data) {
  if (!data || data.schemaVersion !== 1 || !Array.isArray(data.weeks)) {
    throw new Error('data.json hat nicht das erwartete Format (schemaVersion 1 und Feld "weeks").');
  }
}

// Ergebnis für den Node "data.json speichern": Inhalt als Base64 plus der SHA, mit dem
// "data.json laden" die Datei gelesen hat. Hat sich data.json seitdem geändert (z. B. weil
// Workflow A und B gleichzeitig laufen), lehnt GitHub den Commit mit 409 ab, statt den
// anderen Stand zu überschreiben.
function commitItem(content, message, extra = {}) {
  const { sha } = $('JSON lesen').first().json;
  if (!sha) throw new Error('SHA von data.json fehlt – ohne ihn wird nicht gespeichert.');
  return { json: { content, contentBase64: Buffer.from(content, 'utf8').toString('base64'), sha, message, ...extra } };
}

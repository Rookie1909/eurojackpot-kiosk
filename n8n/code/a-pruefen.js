// Node "Tipps prüfen": Formulareingaben validieren und die Freitags-Termine ausrollen.
const MAX_TIPS = 6;
const input = $input.first().json;
const field = (name, label) => String(input[name] ?? input[label] ?? '').trim();
const errors = [];

// Name
const name = field('name', 'Spieler- / Schein-Name').replace(/[<>]/g, '').replace(/\s+/g, ' ').slice(0, 30);
if (!name) errors.push('Bitte einen Spieler- oder Schein-Namen angeben.');

// Startdatum (muss ein Freitag sein)
const start = field('startdatum', 'Startdatum (erster Freitag)').slice(0, 10);
const startDate = new Date(`${start}T00:00:00Z`);
const validDate = /^\d{4}-\d{2}-\d{2}$/.test(start)
  && !Number.isNaN(startDate.getTime())
  && startDate.toISOString().slice(0, 10) === start;
if (!validDate) errors.push('Das Startdatum ist ungültig.');
else if (startDate.getUTCDay() !== 5) errors.push(`Das Startdatum ${start} ist kein Freitag.`);

// Laufzeit
const weeksRaw = field('laufzeit', 'Laufzeit in Wochen') || '8';
const weeks = Number(weeksRaw);
if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) errors.push('Die Laufzeit muss zwischen 1 und 52 Wochen liegen.');

// Tippfelder
function parseNumbers(raw, count, max, title) {
  if (!/^[\d\s,;.+\-\/|]+$/.test(raw)) {
    errors.push(`${title}: nur Zahlen und Trennzeichen erlaubt.`);
    return null;
  }
  const nums = raw.split(/\D+/).filter(Boolean).map(Number);
  if (nums.length !== count) {
    errors.push(`${title}: genau ${count} Zahlen erforderlich (erkannt: ${nums.length}).`);
    return null;
  }
  const outside = nums.filter((n) => n < 1 || n > max);
  if (outside.length) {
    errors.push(`${title}: ${outside.join(', ')} liegt außerhalb von 1–${max}.`);
    return null;
  }
  if (new Set(nums).size !== nums.length) {
    errors.push(`${title}: doppelte Zahl.`);
    return null;
  }
  return nums.sort((a, b) => a - b);
}

const tips = [];
const seen = new Map();
let filledFields = 0;
for (let i = 1; i <= MAX_TIPS; i++) {
  const rawMain = field(`tipp${i}_haupt`, `Tipp ${i} – Hauptzahlen (5 aus 50)`);
  const rawEuro = field(`tipp${i}_euro`, `Tipp ${i} – Eurozahlen (2 aus 12)`);
  if (!rawMain && !rawEuro) continue;
  filledFields++;
  if (!rawMain || !rawEuro) {
    errors.push(`Tipp ${i}: Haupt- UND Eurozahlen ausfüllen.`);
    continue;
  }
  const main = parseNumbers(rawMain, 5, 50, `Tipp ${i} Hauptzahlen`);
  const euro = parseNumbers(rawEuro, 2, 12, `Tipp ${i} Eurozahlen`);
  if (!main || !euro) continue;
  const key = `${main.join('-')}+${euro.join('-')}`;
  if (seen.has(key)) {
    errors.push(`Tipp ${i} ist identisch mit Tipp ${seen.get(key)}.`);
    continue;
  }
  seen.set(key, i);
  tips.push({ nr: i, main, euro });
}
if (!filledFields) errors.push('Mindestens ein Tippfeld ausfüllen.');

if (errors.length) {
  return [{ json: { ok: false, errors, errorText: errors.join('\n') } }];
}

const slug = name.toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'schein';

const dates = Array.from({ length: weeks }, (_, i) =>
  new Date(startDate.getTime() + i * 7 * 86400000).toISOString().slice(0, 10));

return [{ json: { ok: true, errors: [], ticket: { ticketId: `${slug}-${start}`, name, dates, tips } } }];

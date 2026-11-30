// Node "E-Mail vorbereiten": nur wenn dieser Lauf neue Ziehungszahlen gespeichert hat.
// Reine Quoten-Nachträge (z. B. Samstag 09:00) schicken keine zweite Mail.
// SITE_URL setzt build.mjs davor; Empfänger und Absender stehen nur im Node "E-Mail senden".
const run = $('Auswerten').first().json;
const newDraws = run.newDraws ?? [];
if (!newDraws.length) return [];

const data = JSON.parse(run.content);
const weeks = newDraws.map((date) => data.weeks.find((w) => w.date === date)).filter(Boolean);
if (!weeks.length) return [];

const euro = (n) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: data.currency || 'EUR' }).format(n);
const day = (iso) => iso.split('-').reverse().join('.');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nums = (d) => `${d.main.join(' - ')}  |  ${d.euro.join(' - ')}`;

function verdict(r) {
  if (!r) return 'noch nicht ausgewertet';
  const hits = `${r.main.length} Richtige + ${r.euro.length} Eurozahl${r.euro.length === 1 ? '' : 'en'}`;
  if (!r.class) return `${hits}, leider kein Gewinn`;
  if (r.amount === null) return `${hits}: Gewinnklasse ${r.class}, Quote folgt`;
  return `${hits}: Gewinnklasse ${r.class}, ${euro(r.amount)}`;
}

// Eine Zeile je Tipp, mit Name des Scheins.
const lines = (w) => w.tickets.flatMap((t) => t.tips.map((tip) => ({
  name: t.tips.length > 1 ? `${t.name} (Tipp ${tip.nr})` : t.name,
  text: verdict(tip.result),
  win: Boolean(tip.result?.class),
})));

const latest = weeks[weeks.length - 1];
const subject = `Eurojackpot ${day(latest.date)}: ${latest.draw.main.join('-')} + ${latest.draw.euro.join('-')}`
  + (weeks.length > 1 ? ` (und ${weeks.length - 1} weitere Ziehung${weeks.length > 2 ? 'en' : ''})` : '');

const textParts = [];
const htmlParts = [];
for (const w of [...weeks].reverse()) {
  const t = w.tickets[0];
  const round = t ? ` (Woche ${t.week} von ${t.weeks})` : '';
  const rows = lines(w);
  textParts.push(
    `Ziehung vom ${day(w.date)}${round}`,
    `Zahlen: ${nums(w.draw)}`,
    '',
    ...rows.map((r) => `${r.win ? '★' : '-'} ${r.name}: ${r.text}`),
    '',
  );
  htmlParts.push(
    `<h2 style="margin:24px 0 4px;font-size:18px">Ziehung vom ${day(w.date)}${esc(round)}</h2>`,
    `<p style="margin:0 0 12px;font-size:22px;font-weight:bold;letter-spacing:1px">${w.draw.main.join(' &middot; ')}`
      + ` <span style="color:#c9a227">&nbsp;|&nbsp; ${w.draw.euro.join(' &middot; ')}</span></p>`,
    '<ul style="padding-left:20px;margin:0">',
    ...rows.map((r) => `<li style="margin:4px 0${r.win ? ';font-weight:bold' : ''}">${esc(r.name)}: ${esc(r.text)}</li>`),
    '</ul>',
  );
}

const text = [
  'Hallo zusammen,',
  '',
  'die Eurojackpot-Zahlen sind da.',
  '',
  ...textParts,
  `Alle Details und Wochen auf der Kiosk-Seite: ${SITE_URL}`,
  '',
  'Angaben ohne Gewähr, verbindlich sind die amtlichen Zahlen und die Spielquittung.',
].join('\n');

const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#222;max-width:560px">
<p>Hallo zusammen,</p>
<p>die Eurojackpot-Zahlen sind da.</p>
${htmlParts.join('\n')}
<p style="margin:28px 0"><a href="${esc(SITE_URL)}" style="background:#c9a227;color:#000;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:bold">Zur Kiosk-Seite</a></p>
<p style="font-size:12px;color:#777">Angaben ohne Gewähr, verbindlich sind die amtlichen Zahlen und die Spielquittung.</p>
</body></html>`;

return [{ json: { subject, text, html, dates: weeks.map((w) => w.date) } }];

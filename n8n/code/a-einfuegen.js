// Node "Tipps einfügen": neuen Schein in data.json einsortieren.
// Gleicher Name + gleiches Startdatum ersetzt den vorhandenen Schein (Korrektur möglich).
const data = $('JSON lesen').first().json.data;
const { ticket } = $('Tipps prüfen').first().json;
assertDataShape(data);

let replaced = false;
for (const week of data.weeks) {
  const before = week.tickets.length;
  week.tickets = week.tickets.filter((t) => t.ticketId !== ticket.ticketId);
  if (week.tickets.length !== before) replaced = true;
}

ticket.dates.forEach((date, i) => {
  let week = data.weeks.find((w) => w.date === date);
  if (!week) {
    week = { date, draw: null, tickets: [] };
    data.weeks.push(week);
  }
  week.tickets.push({
    ticketId: ticket.ticketId,
    name: ticket.name,
    week: i + 1,
    weeks: ticket.dates.length,
    tips: ticket.tips.map((t) => ({
      nr: t.nr,
      main: t.main,
      euro: t.euro,
      result: week.draw ? evaluate(t, week.draw) : null,
    })),
  });
});

data.weeks = data.weeks
  .filter((w) => w.tickets.length > 0)
  .sort((a, b) => a.date.localeCompare(b.date));
data.updatedAt = new Date().toISOString();

const de = (iso) => iso.split('-').reverse().join('.');
const summary = `${replaced ? 'Schein aktualisiert' : 'Schein gespeichert'}: ${ticket.name}\n`
  + `${ticket.tips.length} Tipp(s), ${ticket.dates.length} Ziehung(en) `
  + `von ${de(ticket.dates[0])} bis ${de(ticket.dates[ticket.dates.length - 1])}.\n`
  + 'Die Webseite zeigt die Änderung in etwa 1–2 Minuten.';

return [{
  json: {
    content: serialize(data),
    message: `Tipps ${replaced ? 'aktualisiert' : 'erfasst'}: ${ticket.name} ab ${ticket.dates[0]}`,
    summary,
  },
}];

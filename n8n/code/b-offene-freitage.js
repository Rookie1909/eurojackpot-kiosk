// Node "Offene Freitage": alle fälligen Wochen ohne Zahlen oder ohne Quoten.
// So werden auch verpasste Läufe und nachträglich erfasste Scheine nachgeholt.
const data = $input.first().json.data;
assertDataShape(data);

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

const open = data.weeks
  .filter((w) => w.date <= today && (!w.draw || !w.draw.quotas))
  .map((w) => w.date)
  .sort()
  .slice(-20);

// Keine offenen Wochen -> keine Items -> der Workflow endet hier ohne Commit.
return open.map((date) => ({ json: { date, today } }));

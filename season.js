// Weihnachtszeit: Deko (Baum, Flugzeug, Schnee, Lichterkette, rot-grüne Namen) nur in diesem Zeitraum.
// Grenzen als Monat-Tag, beide einschließlich, Datum in Europe/Berlin.
export const FESTIVE_FROM = '11-20';
export const FESTIVE_UNTIL = '01-06'; // Heilige Drei Könige

// iso = 'YYYY-MM-DD'. Der Zeitraum geht über den Jahreswechsel.
export function isFestiveSeason(iso, from = FESTIVE_FROM, until = FESTIVE_UNTIL) {
  const md = iso.slice(5);
  return from <= until ? md >= from && md <= until : md >= from || md <= until;
}

// ?xmas erzwingt die Deko, ?xmas=0 schaltet sie ab (zum Testen), sonst entscheidet das Datum.
export function festiveOverride(search) {
  const params = new URLSearchParams(search);
  if (!params.has('xmas')) return null;
  return !['0', 'false', 'nein', 'aus'].includes(params.get('xmas').toLowerCase());
}

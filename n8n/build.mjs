// Erzeugt die importierbaren Workflow-JSONs aus den Code-Dateien in ./code
// Aufruf:  node n8n/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`./code/${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const lib = read('lib.js');
const withLib = (f) => `${lib}\n${read(f)}`;

const OWNER = 'DEIN-GITHUB-NAME';
const REPO = 'eurojackpot-kiosk';
const BRANCH = 'main';

const node = (id, name, type, typeVersion, position, parameters, extra = {}) =>
  ({ id, name, type: `n8n-nodes-base.${type}`, typeVersion, position, parameters, ...extra });

// GitHub-Zugriff über den HTTP-Request-Node mit der vorhandenen GitHub-Credential.
// Der GitHub-Node von n8n holt sich beim Speichern selbst den aktuellsten SHA und würde
// so einen parallelen Commit stillschweigend überschreiben. Hier wird stattdessen der SHA
// mitgeschickt, mit dem die Datei geladen wurde (optimistisches Sperren): Hat sich data.json
// zwischendurch geändert, antwortet GitHub mit 409 und nichts wird überschrieben.
const API_FILE = `https://api.github.com/repos/${OWNER}/${REPO}/contents/data.json`;
const retry = { retryOnFail: true, maxTries: 3, waitBetweenTries: 5000 };
const github = {
  authentication: 'predefinedCredentialType',
  nodeCredentialType: 'githubApi',
  sendHeaders: true,
  headerParameters: { parameters: [
    { name: 'Accept', value: 'application/vnd.github+json' },
    { name: 'X-GitHub-Api-Version', value: '2022-11-28' },
  ] },
};

const ghGet = (id, position) => node(id, 'data.json laden', 'httpRequest', 4.2, position, {
  method: 'GET',
  url: `${API_FILE}?ref=${BRANCH}`,
  ...github,
  options: { response: { response: { responseFormat: 'json' } }, timeout: 20000 },
}, retry);

const readJson = (id, position) =>
  node(id, 'JSON lesen', 'code', 2, position, { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: read('json-lesen.js') });

// Bewusst ohne Wiederholung: Bei 409 würde ein erneuter Versuch mit demselben SHA ohnehin scheitern.
const ghEdit = (id, position, extra = {}) => node(id, 'data.json speichern', 'httpRequest', 4.2, position, {
  method: 'PUT',
  url: "={{ $('JSON lesen').first().json.apiUrl }}",
  ...github,
  sendBody: true,
  specifyBody: 'json',
  jsonBody: `={{ JSON.stringify({ message: $json.message, content: $json.contentBase64, sha: $json.sha, branch: '${BRANCH}' }) }}`,
  options: { timeout: 20000 },
}, extra);

const code = (id, name, file, position) =>
  node(id, name, 'code', 2, position, { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: withLib(file) });

// Verbindungen: [von, nach, Ausgang]
const connect = (links) => links.reduce((acc, [from, to, out = 0]) => {
  acc[from] ??= { main: [] };
  while (acc[from].main.length <= out) acc[from].main.push([]);
  acc[from].main[out].push({ node: to, type: 'main', index: 0 });
  return acc;
}, {});

const workflow = (name, nodes, links) => ({
  name, nodes, connections: connect(links), pinData: {},
  settings: { executionOrder: 'v1', timezone: 'Europe/Berlin' },
});

// ---------- Workflow A ----------
const text = (fieldName, fieldLabel, placeholder, requiredField) =>
  ({ fieldName, fieldLabel, fieldType: 'text', placeholder, requiredField });

const formFields = [
  { fieldName: 'name', fieldLabel: 'Spieler- / Schein-Name', fieldType: 'text', placeholder: 'z. B. Tipprunde', requiredField: true },
  { fieldName: 'startdatum', fieldLabel: 'Startdatum (erster Freitag)', fieldType: 'date', requiredField: true },
  { fieldName: 'laufzeit', fieldLabel: 'Laufzeit in Wochen', fieldType: 'number', defaultValue: '8', requiredField: true },
];
for (let i = 1; i <= 6; i++) {
  formFields.push(
    text(`tipp${i}_haupt`, `Tipp ${i} – Hauptzahlen (5 aus 50)`, 'z. B. 3 11 24 37 49', i === 1),
    text(`tipp${i}_euro`, `Tipp ${i} – Eurozahlen (2 aus 12)`, 'z. B. 4 9', i === 1),
  );
}

const a = workflow('Eurojackpot A – Tipps erfassen', [
  node('a1', 'Formular', 'formTrigger', 2.6, [0, 0], {
    authentication: 'basicAuth',
    formTitle: 'Eurojackpot – Schein erfassen',
    formDescription: 'Zahlen mit Leerzeichen oder Komma trennen. Gleicher Name + gleiches Startdatum überschreibt den Schein.',
    formFields: { values: formFields },
    responseMode: 'lastNode',
    options: { path: 'eurojackpot-tipps', buttonLabel: 'Tipps speichern', appendAttribution: false },
  }, { webhookId: '7d0b6f0e-3a55-4f4b-9b0e-5a1e2c7e9a01' }),
  code('a2', 'Tipps prüfen', 'a-pruefen.js', [220, 0]),
  node('a3', 'Eingaben ok?', 'if', 2.3, [440, 0], {
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
      combinator: 'and',
      conditions: [{ id: 'ok', leftValue: '={{ $json.ok }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    },
    options: {},
  }),
  ghGet('a4', [660, -100]),
  readJson('a5', [880, -100]),
  code('a6', 'Tipps einfügen', 'a-einfuegen.js', [1100, -100]),
  ghEdit('a7', [1320, -100], { onError: 'continueErrorOutput' }),
  node('a8', 'Erfolgsseite', 'form', 2.5, [1540, -100], {
    operation: 'completion', respondWith: 'text',
    completionTitle: 'Gespeichert ✔',
    completionMessage: "={{ $('Tipps einfügen').first().json.summary }}",
  }, { webhookId: '7d0b6f0e-3a55-4f4b-9b0e-5a1e2c7e9a02' }),
  node('a9', 'Fehlerseite', 'form', 2.5, [660, 140], {
    operation: 'completion', respondWith: 'text',
    completionTitle: 'Bitte prüfen – nichts gespeichert',
    completionMessage: '={{ $json.errorText }}',
  }, { webhookId: '7d0b6f0e-3a55-4f4b-9b0e-5a1e2c7e9a03' }),
  node('a11', 'Nicht gespeichert', 'form', 2.5, [1540, 100], {
    operation: 'completion', respondWith: 'text',
    completionTitle: 'Nicht gespeichert – bitte erneut absenden',
    completionMessage: 'data.json wurde gerade gleichzeitig geändert (z. B. durch die Freitagsziehung) '
      + 'oder GitHub war nicht erreichbar. Damit nichts überschrieben wird, wurde dein Schein nicht gespeichert. '
      + 'Bitte in einer Minute einfach noch einmal absenden.',
  }, { webhookId: '7d0b6f0e-3a55-4f4b-9b0e-5a1e2c7e9a04' }),
], [
  ['Formular', 'Tipps prüfen'],
  ['Tipps prüfen', 'Eingaben ok?'],
  ['Eingaben ok?', 'data.json laden', 0],
  ['Eingaben ok?', 'Fehlerseite', 1],
  ['data.json laden', 'JSON lesen'],
  ['JSON lesen', 'Tipps einfügen'],
  ['Tipps einfügen', 'data.json speichern'],
  ['data.json speichern', 'Erfolgsseite', 0],
  ['data.json speichern', 'Nicht gespeichert', 1],
]);

// ---------- Workflow B ----------
const b = workflow('Eurojackpot B – Freitagsziehung', [
  node('b1', 'Zeitplan Fr + Sa', 'scheduleTrigger', 1.4, [0, -80], {
    rule: { interval: [
      { field: 'cronExpression', expression: '30 21 * * 5' },
      { field: 'cronExpression', expression: '30 22 * * 5' },
      { field: 'cronExpression', expression: '0 9 * * 6' },
    ] },
  }),
  node('b2', 'Manuell testen', 'manualTrigger', 1, [0, 120], {}),
  ghGet('b3', [240, 0]),
  readJson('b4', [460, 0]),
  code('b5', 'Offene Freitage', 'b-offene-freitage.js', [680, 0]),
  node('b6', 'Ziehung abrufen', 'httpRequest', 4.5, [900, 0], {
    method: 'GET',
    url: 'https://www.eurojackpot.com/wlinfo/WL_InfoService',
    sendQuery: true,
    queryParameters: { parameters: [
      { name: 'client', value: 'jsn' },
      { name: 'gruppe', value: 'ZahlenUndQuoten' },
      { name: 'spielart', value: 'EJ' },
      { name: 'adg', value: 'ja' },
      { name: 'lang', value: 'de' },
      { name: 'datum', value: '={{ $json.date }}' },
    ] },
    options: {
      batching: { batch: { batchSize: 1, batchInterval: 1000 } },
      response: { response: { responseFormat: 'json' } },
      timeout: 20000,
    },
  }, retry),
  code('b7', 'Auswerten', 'b-auswerten.js', [1120, 0]),
  ghEdit('b8', [1340, 0]),
], [
  ['Zeitplan Fr + Sa', 'data.json laden'],
  ['Manuell testen', 'data.json laden'],
  ['data.json laden', 'JSON lesen'],
  ['JSON lesen', 'Offene Freitage'],
  ['Offene Freitage', 'Ziehung abrufen'],
  ['Ziehung abrufen', 'Auswerten'],
  ['Auswerten', 'data.json speichern'],
]);

// ---------- Workflow A für die Home-Assistant-App "n8n" ----------
// Deren Port 8081 leitet /form weiter, aber nicht /form-waiting. Form-Folgeseiten laden dort
// nicht, deshalb: fester Erfolgstext am Trigger, bei Fehlern bricht der Lauf ab.
const aHa = structuredClone(a);
aHa.name = 'Eurojackpot A – Tipps erfassen (Home Assistant)';
aHa.nodes = aHa.nodes.filter((n) => n.type !== 'n8n-nodes-base.form');
const trigger = aHa.nodes.find((n) => n.name === 'Formular');
trigger.parameters.formDescription += ' Erscheint nach dem Absenden eine Fehlermeldung, wurde nichts gespeichert.';
trigger.parameters.options.respondWithOptions = { values: {
  respondWith: 'text',
  formSubmittedText: 'Gespeichert. Die Webseite zeigt die Zahlen in etwa 1–2 Minuten.',
} };
aHa.nodes.push(node('a10', 'Eingabefehler', 'stopAndError', 1, [660, 140], {
  errorType: 'errorMessage', errorMessage: '={{ $json.errorText }}',
}));
delete aHa.connections['data.json speichern'];
// Ohne Folgeseiten: Konflikt beim Speichern soll den Lauf abbrechen, damit das Formular einen Fehler zeigt.
delete aHa.nodes.find((n) => n.name === 'data.json speichern').onError;
aHa.connections['Eingaben ok?'].main[1] = [{ node: 'Eingabefehler', type: 'main', index: 0 }];

for (const [file, wf] of [
  ['workflow-a-tipps-erfassen.json', a],
  ['workflow-a-homeassistant.json', aHa],
  ['workflow-b-freitagsziehung.json', b],
]) {
  writeFileSync(new URL(`./${file}`, import.meta.url), `${JSON.stringify(wf, null, 2)}\n`);
  console.log(`geschrieben: n8n/${file}`);
}

// Node "JSON lesen": Antwort der GitHub-Contents-API dekodieren und den SHA merken.
// Der SHA ist der Stand, auf dem die Änderung aufbaut; "data.json speichern" schickt ihn mit.
const file = $input.first().json;
if (file.encoding !== 'base64' || typeof file.content !== 'string' || !file.sha) {
  throw new Error('data.json konnte nicht von GitHub gelesen werden (Inhalt oder SHA fehlt).');
}
const data = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8').replace(/^﻿/, ''));
return [{ json: { data, sha: file.sha, apiUrl: String(file.url).split('?')[0] } }];

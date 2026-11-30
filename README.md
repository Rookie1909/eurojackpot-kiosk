# Eurojackpot-Kiosk (GitHub Pages + n8n)

Mobile 3D-Webseite mit euren Freitags-Tipps, automatisch abgeglichen mit den Ziehungszahlen.

```
n8n-Formular ──► Workflow A ──┐
                              ├──► data.json (GitHub-Repo) ──► GitHub Pages (Three.js)
eurojackpot.com ► Workflow B ─┘
```

## Inhalt

| Datei | Zweck |
|---|---|
| `index.html`, `style.css`, `app.js`, `.nojekyll` | Webseite (kein Build nötig, Three.js 0.170.0 via CDN) |
| `festive.js` | Weihnachtsdeko in 3D: Tannenbaum, A320, Schnee (Namen: `index.html`, Lichterkette: `style.css`) |
| `data.json` | „Datenbank“, startet leer, wird nur von n8n beschrieben |
| `data.example.json` | Demo mit echten Ziehungen und erfundenen Tipps (`?demo` an die URL hängen) |
| `data.schema.json` | JSON-Schema (Draft 2020-12) |
| `n8n/workflow-a-tipps-erfassen.json` | Import: Formular → Validierung → Commit |
| `n8n/workflow-b-freitagsziehung.json` | Import: Zeitplan → Zahlen und Quoten → Treffer → Commit |
| `n8n/code/`, `n8n/build.mjs` | Quelltext der Code-Nodes; `node n8n/build.mjs` erzeugt die Workflows neu |
| `test/` | `node test/test.mjs` prüft die Workflow-Logik offline |

## Datenmodell

```jsonc
{
  "schemaVersion": 1,
  "updatedAt": "2026-11-28T18:00:00.000Z",   // Webseite lädt neu, wenn sich das ändert
  "currency": "EUR",
  "weeks": [                                  // ein Eintrag je Freitag
    {
      "date": "2026-11-27",
      "draw": {                               // null, solange nicht gezogen
        "main": [20, 21, 23, 25, 26],
        "euro": [3, 9],
        "source": "eurojackpot.com (WestLotto)",
        "fetchedAt": "2026-11-27T20:30:00.000Z",
        "quotas": [ { "class": 9, "match": "3+1", "winners": 27763, "amount": 20 } /* 12 Klassen, sonst null */ ]
      },
      "tickets": [
        {
          "ticketId": "tipprunde-2026-10-30",
          "name": "Tipprunde",
          "week": 5, "weeks": 8,
          "tips": [
            {
              "nr": 1,
              "main": [5, 20, 23, 26, 41],
              "euro": [3, 11],
              "result": { "main": [20, 23, 26], "euro": [3], "label": "3+1", "class": 9, "amount": 20 }
            }
          ]
        }
      ]
    }
  ]
}
```

`result.amount`: `0` = kein Gewinn, `null` = Gewinn, Quote noch nicht veröffentlicht.
Vollständiger Beispieldatensatz über 8 Wochen: `data.example.json`.

## Schritt 1: GitHub-Repository und Pages

1. Auf github.com ein neues Repository `eurojackpot-kiosk` anlegen (**Public**; Pages für private Repos braucht einen bezahlten Plan).
2. **Add file → Upload files**: den Inhalt dieses Ordners hineinziehen und committen (Branch `main`).
3. **Settings → Pages → Build and deployment**: Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)`, **Save**.
4. Nach 1–2 Minuten: `https://<name>.github.io/eurojackpot-kiosk/?demo` zeigt die Demo, ohne `?demo` die echten Daten.
5. Am Handy: „Zum Home-Bildschirm hinzufügen“ für Vollbild.

> **Öffentlich heißt öffentlich:** `data.json` mit Namen und Zahlen ist für jeden lesbar (auch über die Commit-Historie). Nur Spitznamen verwenden. `noindex` hält die Seite lediglich aus Suchmaschinen heraus.

## Schritt 2: GitHub-Zugang für n8n

1. GitHub → Settings → Developer settings → **Fine-grained personal access tokens** → Generate.
2. Repository access: **nur** `eurojackpot-kiosk`. Permissions: **Contents → Read and write**.
3. Ablaufdatum notieren (danach schlagen beide Workflows fehl).
4. In n8n: **Credentials → New → GitHub API**: Server `https://api.github.com`, User = GitHub-Name, Token einfügen.

Das Token gehört ausschließlich in die n8n-Credential, nie ins Repository.

## Schritt 3: Workflow A (Tipps erfassen)

1. Neuer Workflow → Menü **⋯ → Import from File** → `n8n/workflow-a-tipps-erfassen.json`.
2. In **data.json laden**: in der URL `DEIN-GITHUB-NAME` ersetzen und unter *Credential for GitHub API* die GitHub-Credential wählen. In **data.json speichern** nur die Credential wählen (die Adresse übernimmt der Node aus dem Laden).
3. In **Formular**: Authentication steht auf *Basic Auth*. Neue Credential anlegen (Benutzername frei, Passwort = eure PIN; lieber lang als vierstellig).
4. Workflow aktivieren bzw. veröffentlichen.
5. Formular: `https://<eure-n8n-adresse>/form/eurojackpot-tipps`

| Node | Aufgabe |
|---|---|
| Formular | Name, Startfreitag, Laufzeit (Standard 8), bis zu 6 Tippfelder |
| Tipps prüfen | Freitag, Zahlenbereich, Anzahl, doppelte Zahlen und Tipps; rollt die Termine aus |
| Eingaben ok? | Bei Fehlern: Fehlerseite, nichts wird gespeichert |
| data.json laden → JSON lesen → Tipps einfügen → data.json speichern | Zusammenführen und Commit; bereits gezogene Wochen werden sofort ausgewertet |
| Nicht gespeichert | Hat sich data.json zwischen Laden und Speichern geändert, wird nichts überschrieben; die Seite bittet um erneutes Absenden |

Zahlen beliebig trennen: `3 11 24 37 49` oder `3,11,24,37,49`.
Korrigieren: mit gleichem Namen und Startdatum erneut absenden, das überschreibt den Schein.

**Erreichbarkeit:** Das Handy muss n8n erreichen (gleiches WLAN, Tailscale oder öffentliche HTTPS-Adresse). Basic Auth über unverschlüsseltes HTTP nur in einem vertrauenswürdigen Netz oder VPN verwenden.

### Variante: n8n als Home-Assistant-App

- **`n8n/workflow-a-homeassistant.json` importieren** statt der Standard-Datei. Port 8081 der App leitet `/form-waiting` nicht weiter, daher gibt es keine eigenen Ergebnisseiten.
- Erfolg: fester Text „Gespeichert“. Fehler: allgemeine n8n-Meldung „Problem submitting response“; den Grund zeigt n8n unter *Executions* (Node **Eingabefehler**).
- Formular: `http://<home-assistant-adresse>:8081/form/eurojackpot-tipps`
- Import: n8n über die Home-Assistant-Seitenleiste öffnen, neuer Workflow, **⋯ → Import from File**.

## Schritt 4: Workflow B (Freitagsziehung)

1. Import von `n8n/workflow-b-freitagsziehung.json`.
2. Wie bei Workflow A: in **data.json laden** `DEIN-GITHUB-NAME` in der URL ersetzen, in **data.json laden** und **data.json speichern** die GitHub-Credential wählen.
3. **Manuell testen** ausführen (nachdem mindestens ein Schein mit vergangenem Freitag erfasst ist).
4. Aktivieren bzw. veröffentlichen. Die Zeitzone `Europe/Berlin` ist im Workflow hinterlegt.

| Zeitplan | Zweck |
|---|---|
| Fr 21:30 | Zahlen holen |
| Fr 22:30 | Sicherheits-Check |
| Sa 09:00 | Nachzügler, vor allem spät veröffentlichte Quoten |

- Jeder Lauf holt **alle** fälligen Wochen ohne Zahlen oder Quoten (max. 20 neueste). Verpasste Läufe werden so nachgeholt.
- Ohne Änderung entsteht kein Commit.
- Ändert Workflow A data.json genau während eines Laufs, schlägt das Speichern fehl (sichtbar in *Executions*), statt die neuen Tipps zu überschreiben. Der nächste geplante Lauf holt die Zahlen nach; wer nicht warten will, startet **Manuell testen**.
- Fehlen Zahlen länger als einen Tag, schlägt der Lauf absichtlich fehl und ist in *Executions* sichtbar (optional Error-Workflow für eine Benachrichtigung).
- n8n muss zu den Zeiten laufen; läuft es auf einem PC, der abends aus ist, kommen die Zahlen erst beim nächsten geplanten oder manuellen Lauf.

### Datenquelle

`https://www.eurojackpot.com/wlinfo/WL_InfoService?client=jsn&gruppe=ZahlenUndQuoten&spielart=EJ&adg=ja&lang=de&datum=YYYY-MM-DD`

JSON-Schnittstelle der WestLotto-Seite, statt HTML-Scraping. Sie ist **nicht öffentlich dokumentiert** und kann sich ohne Ankündigung ändern. Der Parser prüft Datum, Anzahl und Zahlenbereich und speichert Quoten nur vollständig.

## Bedienung der Webseite

- Horizontal wischen (oder Pfeile, Punkte, Pfeiltasten, Maus ziehen): Woche wechseln.
- Vertikal wischen: durch viele Tipps scrollen.
- Gold ausgefüllter Punkt = Woche mit Gewinn, Ring = noch nicht gezogen.
- Daten werden mit `?t=<Zeitstempel>` geladen, beim Zurückkehren zur App und alle 5 Minuten.
- Nach einem Commit braucht GitHub Pages etwa 1–2 Minuten.

Lokal testen: `file://` funktioniert nicht, es braucht einen kleinen Webserver, z. B. `npx http-server -p 8080` und dann `http://localhost:8080/?demo`.

## Grenzen

- Angaben ohne Gewähr; verbindlich sind die amtlichen Zahlen und eure Spielquittung.
- Der Gewinnbetrag ist die Quote je normalem Tippfeld (keine Systemscheine, keine Zusatzlotterien).
### Gleichzeitige Änderungen

Beide Workflows merken sich beim Laden den Stand (SHA) von `data.json` und schicken ihn beim Speichern mit. Hat sich die Datei dazwischen geändert, lehnt GitHub den Commit ab (HTTP 409) und es wird nichts überschrieben:

- Workflow A zeigt „Nicht gespeichert – bitte erneut absenden“ (Home-Assistant-Variante: „Problem submitting response“). Einfach nochmal absenden.
- Workflow B schlägt in *Executions* fehl; der nächste geplante Lauf (oder **Manuell testen**) trägt die Zahlen nach.

Deshalb verwenden beide Workflows für GitHub den **HTTP-Request-Node** statt des GitHub-Nodes: Der GitHub-Node holt sich beim Speichern selbst den neuesten SHA und würde einen parallelen Commit stillschweigend überschreiben.

Von Hand in `data.json` editieren ist ebenfalls sicher: Ein Workflow, der gerade läuft, scheitert dann und überschreibt die Handänderung nicht.

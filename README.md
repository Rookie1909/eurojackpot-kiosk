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
| `n8n/workflow-b-freitagsziehung.json` | Import: Zeitplan → Zahlen und Quoten → Treffer → Commit → E-Mail |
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
2. In **data.json laden** und **data.json speichern**: Credential wählen, `DEIN-GITHUB-NAME` ersetzen.
3. In **Formular**: Authentication steht auf *Basic Auth*. Neue Credential anlegen (Benutzername frei, Passwort = eure PIN; lieber lang als vierstellig).
4. Workflow aktivieren bzw. veröffentlichen.
5. Formular: `https://<eure-n8n-adresse>/form/eurojackpot-tipps`

| Node | Aufgabe |
|---|---|
| Formular | Name, Startfreitag, Laufzeit (Standard 8), bis zu 6 Tippfelder |
| Tipps prüfen | Freitag, Zahlenbereich, Anzahl, doppelte Zahlen und Tipps; rollt die Termine aus |
| Eingaben ok? | Bei Fehlern: Fehlerseite, nichts wird gespeichert |
| data.json laden → JSON lesen → Tipps einfügen → data.json speichern | Zusammenführen und Commit; bereits gezogene Wochen werden sofort ausgewertet |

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
2. In beiden GitHub-Nodes Credential und Owner setzen.
3. **Manuell testen** ausführen (nachdem mindestens ein Schein mit vergangenem Freitag erfasst ist).
4. Aktivieren bzw. veröffentlichen. Die Zeitzone `Europe/Berlin` ist im Workflow hinterlegt.

| Zeitplan | Zweck |
|---|---|
| Fr 21:30 | Zahlen holen |
| Fr 22:30 | Sicherheits-Check |
| Sa 09:00 | Nachzügler, vor allem spät veröffentlichte Quoten |

- Jeder Lauf holt **alle** fälligen Wochen ohne Zahlen oder Quoten (max. 20 neueste). Verpasste Läufe werden so nachgeholt.
- Ohne Änderung entsteht kein Commit.
- Fehlen Zahlen länger als einen Tag, schlägt der Lauf absichtlich fehl und ist in *Executions* sichtbar (optional Error-Workflow für eine Benachrichtigung).
- n8n muss zu den Zeiten laufen; läuft es auf einem PC, der abends aus ist, kommen die Zahlen erst beim nächsten geplanten oder manuellen Lauf.

### Datenquelle

`https://www.eurojackpot.com/wlinfo/WL_InfoService?client=jsn&gruppe=ZahlenUndQuoten&spielart=EJ&adg=ja&lang=de&datum=YYYY-MM-DD`

JSON-Schnittstelle der WestLotto-Seite, statt HTML-Scraping. Sie ist **nicht öffentlich dokumentiert** und kann sich ohne Ankündigung ändern. Der Parser prüft Datum, Anzahl und Zahlenbereich und speichert Quoten nur vollständig.

## Schritt 5: E-Mail nach jeder Ziehung

Workflow B schickt nach dem Commit neuer Zahlen eine Mail mit den Zahlen, den Treffern je Spieler und einem Button zur Kiosk-Seite.

1. In n8n: **Credentials → New → SMTP**. Beispiele:
   - Gmail: Host `smtp.gmail.com`, Port `465`, SSL/TLS an, User = Gmail-Adresse, Passwort = [App-Passwort](https://myaccount.google.com/apppasswords) (braucht 2-Faktor-Anmeldung).
   - GMX: `mail.gmx.net`, Port `465`, SSL/TLS an. Web.de: `smtp.web.de`, Port `587`, SSL/TLS aus (STARTTLS). Bei beiden vorher in den Postfach-Einstellungen „POP3/IMAP/SMTP“ erlauben.
2. Node **E-Mail senden**: Credential wählen, bei *From Email* die eigene Adresse, bei *To Email* die Empfänger (mit Komma getrennt) eintragen. Sollen sich die Empfänger nicht gegenseitig sehen: *To* = eigene Adresse, Empfänger unter *Add Option → BCC*.
3. Workflow speichern bzw. veröffentlichen. Testen: **Manuell testen** nach einer Ziehung, deren Woche in `data.json` noch `"draw": null` hat.

| Node | Aufgabe |
|---|---|
| E-Mail vorbereiten | Nur wenn der Lauf eine Woche **erstmals** mit Zahlen gefüllt hat. Quoten-Nachträge (Sa 09:00) schicken keine zweite Mail. Mehrere nachgeholte Ziehungen landen in einer Mail. |
| Pages abwarten | 2 Minuten, damit GitHub Pages die neuen Zahlen schon zeigt, wenn die Mail ankommt |
| E-Mail senden | SMTP, Text- und HTML-Fassung |

- Den Link ändert `SITE_URL` oben in `n8n/build.mjs`, danach `node n8n/build.mjs` und den Workflow neu importieren (Credentials und Empfänger danach erneut eintragen).
- Mailadressen und Zugangsdaten gehören nur in n8n, nie ins Repository: es ist öffentlich.
- Wer den Workflow schon importiert hat, kann statt Neuimport auch nur die drei neuen Nodes aus der JSON-Datei kopieren; dann aber auch **Auswerten** ersetzen, das liefert jetzt `newDraws` mit.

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
- Sendet jemand das Formular exakt während eines laufenden Ziehungs-Updates ab, kann einer der beiden Commits den anderen überschreiben. Freitagabend das Formular daher besser nicht benutzen, sonst erneut absenden bzw. Workflow B manuell starten.

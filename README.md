# Larva Vibe

> **Vibe-coded proof of concept.** Niet officieel, niet voor productie. Larva Vibe verkent hoe een echte
> **REST-API voor Larva** en een **nieuwe, gebruiksvriendelijke UI** eruit kunnen zien. Gebouwd met
> AI-agents (Claude Code) op Frank!Framework 10.3.0 en de WeAreFrank UI-library.

![Resultaat van een run: één gefaald scenario met verwacht en werkelijk naast elkaar](docs/screenshot-results.png)

## Wat is Larva?

Larva is de scenariotesttool van het Frank!Framework. Een scenario (`.properties`-bestand) stuurt een
bericht naar een adapter en vergelijkt het antwoord met een verwacht bestand; met *ignores* sla je
wisselende delen zoals tijdstempels over. Zie [docs/wat-is-larva.md](docs/wat-is-larva.md) voor een
samenvatting van de Frank!Manual met links.

In 10.3.0 is Larva alleen bereikbaar via de `LarvaServlet` (`/iaf/larva/`), die server-side HTML rendert
terwijl de tests draaien. Er is **geen REST-API**: de console-API (`/iaf/api`) heeft geen Larva-endpoints,
en `LarvaTool` heeft alleen een HTML- en een platte-tekstuitvoer.

## Architectuur

```
Browser ──► Angular-app larva-ui (WeAreFrank UI-library)
              │  dev: ng serve :4320, proxy /iaf/larva-api → :18086 (+ Basic-auth)
              │  of:  meegebakken in de jar, geserveerd op /iaf/larva-vibe/
              ▼
Frank!Framework 10.3.0 (Docker, :18086)
  WEB-INF/lib/larva-api.jar   ← deze repo, module larva-api
    LarvaApiServlet   /iaf/larva-api/*   JSON-API      (@IbisInitializer, rol IbisTester)
    LarvaVibeUiServlet /iaf/larva-vibe/* gebouwde UI   (@IbisInitializer, rol IbisTester)
    RunManager        één achtergrondthread, laatste 25 runs in het geheugen
    LarvaRun          implementeert Larva's TestExecutionObserver
  frankframework-larva-10.3.0.jar  (ongewijzigd)
    LarvaTool, LarvaConfig, TestRunStatus, ScenarioLoader, ScenarioRunner, Scenario, Step …
```

**Hoe de API inhaakt.** De `LarvaServlet` wordt niet in `web.xml` geregistreerd maar als
`@IbisInitializer`: de Spring-context van het framework scant `org.frankframework` op die annotatie, en de
`ServletManager` registreert elke `AbstractHttpServlet` dynamisch, met de rollen uit
`getAccessGrantingRoles()` en de authenticator uit `servlet.<Naam>.authenticator`. Larva Vibe doet precies
hetzelfde vanuit een eigen jar (package `org.frankframework.larva.api`). Er is niets geforkt of gepatcht;
de API gebruikt alleen publieke Larva-klassen:

- **Scenario's lezen**: `TestRunStatus.initScenarioDirectories()` + `readScenarioFiles(ScenarioLoader)`,
  daarna `Scenario.getSteps()`, `getScenarioActionNames()` en `LarvaTool.findAttributesForIgnore()`.
- **Draaien**: een eigen `LarvaConfig` (logniveau, timeout, parallel), `LarvaTool.createScenarioRunner()`
  en `ScenarioRunner.runScenarios(selectie, root)`. `LarvaRun` is de `TestExecutionObserver`: die krijgt
  start/einde van scenario's en stappen en `stepMessageFailed(verwacht, werkelijk, beide ook "prepared for
  diff")`, en stuurt alles door naar Larva's eigen `PlainTextScenarioOutputRenderer` voor de ruwe uitvoer.
- Autosave staat altijd uit: de API wijzigt nooit scenariobestanden.

Alternatief overwogen: de console-API (management bus + JAX-RS in de console-backend). Dat vraagt een
`@BusAware`-handler in de framework-context én een endpoint in de console-webapp, en een run moet dan
asynchroon over de bus. Voor een PoC is het servletpatroon van `LarvaServlet` zelf eenvoudiger en
gegarandeerd gelijk qua beveiliging.

## Starten

Vereist: Docker, Node 24 (bv. via `npx -y -p node@24.21.0 --`). Maven is niet nodig: dat draait in Docker.

```bash
# 1. UI bouwen (komt mee in de jar)
cd larva-ui && npm install && npm run build && cd ..

# 2. Extensie-jar bouwen
docker run --rm -v "$PWD":/w -v ~/.m2:/root/.m2 -w /w/larva-api maven:3-eclipse-temurin-21 mvn -q package

# 3. Frank!Framework 10.3.0 + jar + voorbeeldscenario's starten
docker compose up -d --build

# 4. (optioneel) UI in ontwikkelmodus, met live reload
cd larva-ui && npm start
```

| Wat                         | URL                                         | Login                         |
| --------------------------- | ------------------------------------------- | ----------------------------- |
| Larva Vibe (dev-server)     | http://127.0.0.1:4320/iaf/larva-vibe/       | geen (proxy logt in als admin) |
| Larva Vibe (in de container) | http://127.0.0.1:18086/iaf/larva-vibe/      | `admin`/`admin` of `tester`/`tester` |
| REST-API                    | http://127.0.0.1:18086/iaf/larva-api/info   | idem                          |
| Klassieke Larva             | http://127.0.0.1:18086/iaf/larva/           | idem                          |
| Frank!Console               | http://127.0.0.1:18086/                     | `admin`/`admin`               |

`observer`/`observer` heeft alleen IbisObserver en krijgt van de API een 403. Gebruikers staan in
[`frank/resources/larva-vibe-users.yml`](frank/resources/larva-vibe-users.yml) (synthetisch, alleen lokaal).
De poort is aan te passen met `LARVA_VIBE_PORT`; de dev-server-proxy leest `LARVA_VIBE_BACKEND`,
`LARVA_VIBE_USER` en `LARVA_VIBE_PASSWORD`.

Screenshots maken (een rondgang langs alle schermen, licht en donker): `cd larva-ui && npm run screenshots`.

### Voorbeeldscenario's

In [`frank/larva`](frank/larva), met adapters in [`frank/configurations`](frank/configurations):

| Scenario | Wat het laat zien |
| --- | --- |
| `TestingDemo/scenario01` | begroeting via een JavaListener (uit Frank!Console Vibe) |
| `TestingDemo/scenario02` | inline invoer en verwachting (`writeline`/`readline`) |
| `Orders/scenario01`, `02` | XSLT-berekening; verwerkingstijdstip genegeerd met `ignoreContentBetweenKeys` |
| `Orders/scenario03` | **faalt bewust**: verouderd verwacht totaal, voor de diff en *Rerun failed* |
| `Json/scenario01` | JSON-vergelijking, opmaak maakt niet uit |

## De UI

- **Eén scherm, één grote knop.** Links de scenarioboom (zoeken met `/`, vinkjes per map of scenario,
  beschrijving onder elke naam, stip met de laatste uitslag); onderaan *Run all 6 scenarios*.
- **Live voortgang**: gekleurde voortgangsbalk, "Running 3 of 6…", huidig scenario.
- **Uitslag in één oogopslag**: "1 of 6 scenarios failed", gefaalde scenario's bovenaan en open, geslaagde
  ingeklapt. Per scenario een **stappentijdlijn** (zoals de flow-weergave van Ladybug Vibe): *Send to* /
  *Expect from*, met per stap de status en duur; stappen na een fout staan als "not run".
- **Rustige diff**: verwacht en werkelijk naast elkaar, alleen het verschil binnen een regel gemarkeerd,
  witruimte standaard genegeerd, ongewijzigde stukken ingeklapt. Wissel tussen *As compared (ignores
  applied)* en *Original*.
- **Rerun failed** (`F`), **Run only this**, **Run again**, **History** (`H`) van de laatste runs.
- **Scenario-uitleg** in gewone woorden: wat elke stap stuurt of verwacht (met de bestandsinhoud), welke
  ignores gelden en waar de stappen heen gaan.
- **Advanced** (`A`): logniveau, wachttijd, parallel draaien, Larva's eigen meldingen, ruwe uitvoer,
  stapberichten en alle properties (geheimen gemaskeerd).
- Donker/licht (`T`), sneltoetsen (`?`), lege toestand die uitlegt wat Larva is.
- Gebouwd op de WeAreFrank UI-library met dezelfde aanpak als Frank!Console Vibe: precompiled `ui.css` in
  CSS-lagen, gevendorde tarballs, `data-theme`/`data-density` op `<html>`.

## API in het kort

Volledige beschrijving: [docs/openapi.yaml](docs/openapi.yaml).

| Methode | Pad | Wat |
| --- | --- | --- |
| GET | `/iaf/larva-api/info` | versies, standaard timeout en logniveau, alle logniveaus |
| GET | `/iaf/larva-api/roots` | scenario roots |
| GET | `/iaf/larva-api/scenarios?root=` | boom met mappen en scenario's (+ beschrijving) |
| GET | `/iaf/larva-api/scenario?root=&id=` | stappen, bestandsinhoud, acties, ignores (alleen lezen, geheimen gemaskeerd) |
| POST | `/iaf/larva-api/runs` | `{root, scenarios[], logLevel, timeoutMs, multiThreaded, label}` → 202 + run |
| GET | `/iaf/larva-api/runs` | laatste 25 runs |
| GET | `/iaf/larva-api/runs/{id}` | voortgang + resultaat per scenario en stap, verwacht vs. werkelijk |
| GET | `/iaf/larva-api/runs/{id}/output` | ruwe Larva-tekstuitvoer |
| GET | `/iaf/larva-api/runs/{id}/events` | Server-Sent Events (`progress`, `done`) |

```bash
curl -u admin:admin -X POST -H 'Content-Type: application/json' \
  -d '{"scenarios":["Orders"]}' http://127.0.0.1:18086/iaf/larva-api/runs
```

## Voorstel: de API upstream in het Frank!Framework

Wat er nodig is om dit een echte framework-feature te maken:

1. **Plek**: in de module `larva` zelf, naast `LarvaServlet`, of als endpoints in de console-API
   (`/iaf/api/larva/...`) via een `@BusAware("frank-management-bus")`-handler, zodat de nieuwe Frank!Console
   en clusters (meerdere instanties) er ook bij kunnen. Een eigen run-id en asynchroon draaien passen goed bij
   de bestaande `BusTopic`-aanpak.
2. **Kleine aanpassingen in Larva** die de API nu omzeilt:
   - `TestRunStatus.getScenariosToRun(String)` accepteert één pad; een variant met een lijst id's/mappen
     maakt de selectie (en "rerun failed") netjes; nu roept de API `ScenarioRunner` zelf aan.
   - `TestExecutionObserver.finishStep` krijgt bij de controle na afloop `step == null`; een expliciet
     "cleanup"-event is duidelijker.
   - Scenario-id's zijn nu absolute paden met streepjes (`Scenario.ID`); een id relatief aan de root is
     stabieler voor een API.
   - Een stopknop: `ScenarioRunner` heeft geen annuleermogelijkheid.
   - De buffering in `LarvaWriter` is volgens de code zelf niet thread-safe.
3. **Beveiliging**: rol `IbisTester` op alle endpoints (en het gedrag rond de YML-authenticator uitzoeken,
   zie beperkingen), CSRF voor de POST als de console-sessie wordt gebruikt, en een expliciete keuze welke
   properties gemaskeerd worden (nu een eenvoudige naamheuristiek).
4. **Persistentie**: runs nu alleen in het geheugen; upstream liever koppelen aan Ladybug (rapport per
   scenario) of een eenvoudige opslag, zodat de geschiedenis een herstart overleeft.
5. **OpenAPI** meegenereren met de bestaande console-API-documentatie en tests (JUnit op `LarvaRun` als
   observer, en een integratietest met de voorbeeldscenario's).
6. **UI**: de Larva-pagina van de nieuwe console (Angular, zelfde UI-library) kan deze schermen direct
   overnemen.

## Bekende beperkingen

- Proof of concept: geen tests, geen stopknop, runs alleen in het geheugen (laatste 25, weg na herstart).
- Runs lopen na elkaar op één thread; een run die op een timeout wacht houdt de volgende op.
- In 10.3.0 laat de YML-authenticator op `/iaf/larva/` (en dus ook op onze servlets) een gebruiker met
  alleen **IbisObserver** door. De API controleert `IbisTester` daarom zelf nog
  (`larva.api.enforceTesterRole=true`); de UI-servlet niet (die serveert alleen statische bestanden).
- Het maskeren van geheimen is een heuristiek op sleutelnamen (password, secret, token, …), geen garantie.
  Waarden in bestandsinhoud (`${...}` wordt niet opgelost in de API) worden niet gemaskeerd.
- Bestanden worden alleen gelezen als ze binnen de scenario root liggen; scenario's die naar bestanden
  daarbuiten verwijzen tonen geen inhoud.
- De diff is een regel-diff (LCS) op tekst; voor XML vergelijkt Larva zelf structureel (XMLUnit). Daarom
  toont de UI ook Larva's eigen melding (Advanced).
- De ruwe uitvoer is begrensd op 2 miljoen tekens, bestandsinhoud en berichten op 200.000 tekens.
- Het `external testtool directory` uit de basisimage verschijnt als tweede scenario root.

## Licentie

Apache-2.0, zie [LICENSE](LICENSE) en [NOTICE](NOTICE) (bouwt op het Frank!Framework, Apache-2.0).

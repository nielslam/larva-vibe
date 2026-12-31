# Wat is Larva?

Samenvatting van de Larva-pagina's in de Frank!Manual, als achtergrond voor Larva Vibe. Let op: de
Frank!Manual meldt zelf dat hij verouderd is en niet meer onderhouden wordt; actuele documentatie staat op
<https://docs.frankframework.org/>.

## In het kort

Larva is na Ladybug de tweede testtool van het Frank!Framework. Waar je met Ladybug opgenomen berichten
terugspeelt, test je met Larva **één adapter los**: je stuurt een bericht naar de adapter en controleert of
het antwoord overeenkomt met een **verwacht bestand**. De manual noemt Larva daarom een tool voor
unittests van adapters. ([Larva](https://frank-manual.readthedocs.io/en/latest/testing/larva/larva.html))

## Scenario's

Een scenario is een `.properties`-bestand onder een *scenario root*:

```properties
scenario.description = Hermes requests address from Conscience
include = common.properties
step1.adapter.toConscience.write = scenario01/hermesAddressRequest.xml
step2.stub.conscience.read = scenario01/conscienceAddressRequest.xml
step3.stub.conscience.write = scenario01/conscienceAddressResponse.xml
step4.adapter.toConscience.read = scenario01/hermesAddressResponse.xml
```

- `scenario.description` is verplicht (zonder beschrijving laat Larva het bestand links liggen).
- `include = <bestand>` haalt gedeelde instellingen binnen, meestal `common.properties`; het pad is
  relatief aan het scenario en er mogen meerdere `include`-regels zijn.
- Een stap is `step<n>.<service>.<read|write> = <bestand>`. Bij `write` stuurt Larva het bestand; bij
  `read` wacht Larva op een bericht en vergelijkt dat met het bestand. Met `writeline`/`readline` staat de
  waarde inline; `stepN.<service>.read = ignore` slaat de vergelijking over.
- Een *service* heeft een naam van twee woorden (aanbevolen: beginnend met `adapter` of `stub`) en een
  `className`, bijvoorbeeld:

```properties
adapter.toConscience.className = org.frankframework.senders.IbisJavaSender
adapter.toConscience.serviceName = testtool-adapterToConscience
stub.conscience.className = org.frankframework.receivers.JavaListener
stub.conscience.serviceName = testtool-pipeCallConscience
```

([Services](https://frank-manual.readthedocs.io/en/latest/testing/larva/services.html))

## Stubben

Met `stub4testtool.configuration=true` (typisch alleen in stage LOC) herschrijft het framework adapters
voor tests: de receiver krijgt een extra JavaListener (`testtool-<adapter>`) en een HttpSender wordt een
IbisJavaSender (`testtool-<pipe>`). Zo kan een Larva-scenario zowel de adapter aanroepen als de externe
systemen nadoen. ([Stubbing](https://frank-manual.readthedocs.io/en/latest/testing/larva/stubbing.html))

## Ignores

Ignores passen verwacht én werkelijk bericht aan vóór de vergelijking, bijvoorbeeld voor tijdstempels of
id's. Vorm: `<optie><nummer of naam>.key=…`, met `.key1`/`.key2` bij opties met twee sleutels:

```properties
ignoreContentBetweenKeys1.key1=<RecordID>
ignoreContentBetweenKeys1.key2=</RecordID>
```

Beschikbaar zijn onder meer `ignoreContentBetweenKeys`, `ignoreKeysAndContentBetweenKeys`, `ignoreKey`,
`ignoreRegularExpressionKey`, `ignoreContentBeforeKey`, `ignoreContentAfterKey`,
`ignoreCurrentTimeBetweenKeys` (met `.pattern`, `.margin`), `replaceKey`, `replaceEverywhereKey`,
`replaceRegularExpressionKeys`, `removeKey`, `removeKeysAndContentBetweenKeys`,
`removeRegularExpressionKey`, `decodeUnzipContentBetweenKeys`, `canonicaliseFilePathContentBetweenKeys` en
`formatDecimalContentBetweenKeys`. ([Ignores](https://frank-manual.readthedocs.io/en/latest/testing/larva/ignores.html))

In Larva Vibe zie je bij een gefaalde stap standaard de vergelijking ná de ignores ("As compared"); de
genegeerde delen staan er als `IGNORE`.

## Het Larva-scherm en instellingen

Het klassieke Larva-scherm (Testing → Larva in de console, of `/iaf/larva/`) heeft een startknop, een keuze
voor de scenario root (`scenariosroot1.directory` + `scenariosroot1.description`, meer roots met
`scenariosroot<n>.*`), een keuze welke scenario's, een timeout (standaard `larva.timeout`), de wachttijd voor
asynchrone antwoorden en hoeveel uitvoer je wilt zien (logniveau). Gefaalde stappen worden rood.
([Larva console](https://frank-manual.readthedocs.io/en/latest/testing/larva/larvaConsole.html))

## Properties in scenario's

Scenario's mogen `${...}` gebruiken, bijvoorbeeld
`step1.adapter.toConscience.write = scenario01/${hermesAddress}`. Larva ziet alleen omgevings- en
framework/classes-properties, niet die uit de configuratielaag.
([Properties](https://frank-manual.readthedocs.io/en/latest/testing/larva/properties.html))

## Meer

- Larva in de Q&A van de manual: [XSLT testen met Larva](https://frank-manual.readthedocs.io/en/latest/troubleshooting/troubleshooting.html#xslt-testing-with-larva),
  [geen herstart nodig na wijzigen van tests](https://frank-manual.readthedocs.io/en/latest/troubleshooting/troubleshooting.html#no-adapter-restart-needed-after-editing-larva-tests),
  [parameters in Larva-tests](https://frank-manual.readthedocs.io/en/latest/troubleshooting/troubleshooting.html#parameters-in-larva-tests).
- Broncode: module [`larva`](https://github.com/frankframework/frankframework/tree/v10.3.0/larva) van het Frank!Framework.

# Plan: Nyt UI for House

**Light/dark mode, bedre overblik og piehartet i centrum**

Godkendt af dig 15. december 2026 med syv beslutninger (afsnit 11). Skrevet med design-databasen fra skill'en `ui-ux-pro-max` (se appendiks A).

---

## 1. Mål og rammer

**Målet er fire ting, som du har bedt om:**

1. **Light/dark mode.** En kontakt, der husker valget, og som følger computerens indstilling, hvis man ikke vælger noget selv.
2. **Mere brugervenligt og nemt at overskue.** Man skal hurtigt kunne se, hvad trusten ejer, hvad det er værd, og hvad der kræver opmærksomhed.
3. **Piehartet som det vigtigste grafiske værktøj, så centralt som muligt.** Det er det første, man ser, og det er der, man navigerer ud fra.
4. **Dansk som standardsprog med skift til engelsk.** Alle tekster findes på begge sprog, og tal og datoer følger det valgte sprog.

**Det ændrer sig ikke: hvad appen kan.** Ingen nye funktioner og ingen ændringer i API'er eller database. Intet kommer til at signere eller sende. Arbejdet er udseende, struktur og tekst.

**Arbejdsformen er den samme som ved Flare MCP.** Jeg bygger én fase ad gangen. Efter hver fase får du en status på dansk og venter på dit "fortsæt". Hver fase er tjekket (typecheck, lint, tests, build og skærmbilleder i begge temaer), lagt på GitHub og kørt ind i House Local, før jeg stopper.

**Krav fra dig tidligere, som planen holder fast i** (de står som kommentarer i koden):

- Piehartet skal stå alene og være stort.
- Info-kortene skal altid være synlige med tynde streglinjer ind til piehartet, som små kort, der vokser ved hover.
- Hvert aktiv har sin egen farve, så piehartet giver overblik.
- Piehartet skal stå midt på skærmen, når man lander på siden, "for det viser alle trustens aktiver".
- Guld er værdi (NAV), smaragd er handling, og der er ikke indigo eller blå i House' egne farver.
- Alt, der hører sammen, står i linje. Knapper, tekstbokse og tekst i samme række eller kolonne flugter, og intet falder uden for sin plads (dit krav 16. december 2026, se afsnit 8).

---

## 2. Hvor vi er i dag

Jeg har set appen (skærmbilleder ved 1440×900 og 390×844) og læst koden sammen med en hjælper. Det vigtigste:

| Skærm | Hvad den er i dag | Hovedproblem |
|---|---|---|
| Portfolio | Piehart i et kort, 4 nøgletal, derefter 8 store positionskort | Siden er **5.600 px høj**. Hvert positionskort fylder næsten en halv skærm for få tal. |
| Advisory | Markedsregime, nøgletal, "tør krudt", fire ærmer, et langt råd pr. aktiv | Siden er **7.600 px høj**. Rådblokken alene er 5.000 px. |
| History | NAV-kurve og beslutningslog | Kurven ser flad ud, fordi aksen starter ved 0. Loggen har 9–10 px tekst. |
| Indstillinger (dialog) | Trustee, Mandate, Wallets | Dialogen er kun 512 px bred. På Mandate er knapperne "Reload" og "Save" klippet af. |
| Onboarding | Guide på 6 sider og login | Logikken er i orden. Udseendet er kun set i koden, ikke på billede, i denne runde. |

**Piehartet i dag**

- Tre ringe: inderst fire ærmer (Stable til Aggressive), midterst hvert aktiv, yderst hvor det opbevares.
- Hvert aktiv har sin egen mærkefarve (22 aktiver).
- Info-kort med streglinjer omkring. Hover udvider en skive, og klik fastlåser den.

**Piehartets problemer i dag**

1. Det står ikke midt på skærmen. Overskrift, undertekst, knapper, korttitel og en lang forklaring skubber det ned, så kun den øverste halvdel er synlig ved landing. På mobil fylder teksten det meste af den første skærm.
2. Midten bruges på et logo ("HOUSE BANKROLL"). Formuen står i et hjørne i lille tekst.
3. Info-kortene overlapper hinanden for små skiver (XLM, SOL og FLR i toppen), så procenten skjules.
4. Tekst i skiverne står på hovedet eller roteret ("Stable", "USDT"), og små skiver har ingen tekst.
5. Man kan ikke se på farven, hvilket ærme et aktiv hører til. Aktivfarverne er mærkefarver, og ærmefarverne er noget andet.
6. Skiverne kan ikke nås med tastaturet. Kun info-kortene kan.

**Problemer på tværs af skærmene**

- **Samme tal vises forskelligt.** Formuen står som `$197 994`, `198016.88` og `$251 500.00` på de tre faner. Det ene er det sidste gemte snapshot. De to andre er levende beregnet og burde være ens. Jeg har ikke fundet årsagen til, at de ikke er. Det er ikke UI, så jeg retter det ikke uden at spørge. "Dry powder" står som `63.11%` et sted og `63.10%` et andet.
- **Sproget er blandet.** Engelsk med dansk-norske ord: "Tør krudt", "fond", "rådgivning".
- **Fejlbeskeder er til udviklere.** "The BFF route /api/portfolio returned an error."
- **Teksten er for lille.** Omkring 270 steder er teksten under 12 px, helt ned til 8 px.
- **Farve uden betydning.** Glas, glow og gradienter overalt gør det svært at se, hvad der er vigtigt.
- **"Reset trust" står ved siden af "Add funds".** En farlig handling ved siden af en hverdagshåndling.
- **Død kode.** Fire komponenter på næsten 1.900 linjer vises aldrig: PositionsTable, PortfolioLegend, AllocationAdviceTable og ArchitectureOverview. (PortfolioLegend er slettet under fase 0b.)

---

## 3. Designretning: "Roligt overblik"

**Idéen er en moderne privatbank:** rolig, præcis og ægte. Én ting pr. skærm. Farve kun der, hvor den betyder noget. Piehartet er rummets midte, og alt andet står i tjeneste for det.

House beholder sin identitet: champagneguld og smaragd, "House"-ordmærket og serif-titler. Det, der går væk, er støjen: glow, pulserende ringe, metallisk tekstskygge og glas på alt.

**Skill'ens anbefaling** var stilen "Minimalism & Swiss" (bedst til dashboards, virker i light og dark) og et varmt neutralt palette med guld som accent i light mode. Det passer til idéen og bruges som udgangspunkt. Skill'ens forslag til sidestruktur handlede om salgssider og er ikke brugt.

### De designmæssige overvejelser

| # | Princip | Hvad det betyder i House |
|---|---|---|
| 1 | **Én hovedting pr. skærm** | På Overblik er det piehartet. På Portefølje er det positionstabellen. Resten er støtte. |
| 2 | **Først det store, så det små** | Oversigt først. Detaljer åbnes på klik: rækker, et sidepanel og sammenklappelige afsnit. Ingen sider på tusindvis af pixels. |
| 3 | **Ét tal, ét format** | Én fælles funktion til penge, procent og datoer. Hvor kilderne er forskellige (levende eller sidste snapshot), står det ved tallet. |
| 4 | **Fast typeskala** | Syv størrelser, og ingenting under 12 px. Serif kun til sidetitler og ordmærket. Tal har altid samme bredde, så de står opstillet. |
| 5 | **Farve har betydning** | Guld er værdi. Smaragd er handling og positiv. Amber er obs. Rose er risiko. Neutralt grå er struktur. Mærkefarver kun i piehartet. |
| 6 | **Light og dark er lige værdige** | Alle farver går igennem navngivne tokens. Begge temaer målt for kontrast. Diagrammer får farver pr. tema. |
| 7 | **Kan bruges uden mus** | Alt kan nås med tastaturet, også skiverne. Tydelig fokusring. Status vises med tekst eller ikon, ikke kun med farve. |
| 8 | **Virker på alle skærme** | Tre størrelser: mobil, tablet og desktop. Piehartet fylder skærmen og skalerer med. |
| 9 | **Ro i bevægelse** | 150–250 ms overgange. Ingen uendelige pulser undtagen en lille "Live"-prik. Respekterer systemets "reducér bevægelse". |
| 10 | **Ærlig tekst** | Kun det, koden kan. Ingen udviklerbeskeder. |
| 11 | **To sprog, ét indhold** | Dansk som standard og engelsk som valg. Samme betydning på begge, bare oversat. Layoutet er tjekket på dansk, fordi danske ord er længere. |
| 12 | **Alt i linje** | Knapper, felter, etiketter og tal, der hører til samme række eller kolonne, flugter. Det tjekkes ved at måle kanterne, ikke med øjet. Intet klippes og intet hænger uden for sit kort. |

**Aftale om teksten om AI, kill switch og policy engine (din beslutning 5):** Det nye UI viser kun det, koden kan i dag. Funktioner, der ikke er bygget, får teksten "Ikke bygget endnu" (på engelsk "Not built yet") i stedet for at ligne noget, der virker. Det gælder "AI-operatør"-panelet, "Safety protocol"-kortet med de otte kontroller, rådenes påstand om at "policy engine har verificeret handleren" og tilsvarende.

---

## 4. Light/dark mode

### Sådan bygges det

- **Alle farver bliver tokens i tre lag** (efter skill'ens `design-system`): rå værdier, så navngivne roller (`--background`, `--foreground`, `--gold` og så videre), så komponenter. I dag findes der kun ét sæt værdier, og det er lavet til mørk (fx kort = "2,5 % hvid").
- **To temaer med samme navne.** `:root` får de lyse værdier og `.dark` de mørke. Skifter man `.dark` på `<html>`, skifter hele appen. I dag står `class="dark"` hårdkodet på siden.
- **Skiftet styres af `next-themes`**, som allerede er i projektet (notifikationerne bruger det). Det giver Light, Dark og System, gemt i browseren, og et lille script, så siden ikke blinker i forkert tema ved indlæsning.
- **Diagrammer har en farvetabel pr. tema.** Piehartet og NAV-kurven bruger de samme farvenuancer, bare mørkere i lys tilstand (de originale mærkefarver er lavet til mørk og forsvinder næsten på hvid). Teksten i skiverne skifter mellem mørk og hvid efter skivens faktiske farve, så den altid kan læses.
- **Glas-effekten** bruges kun i mørk tilstand og kun på header og dialoger. I lys tilstand adskilles fladerne med en blød skygge og en tynd kant.

### Farver (målt)

Kontrasten er målt efter WCAG. Tekst skal være mindst 4,5:1.

| Rolle | Light | Dark (uændret) | Målt light / dark |
|---|---|---|---|
| Side-baggrund | `#FAFAF9` (varm off-white) | `#060708` | – |
| Kort | `#FFFFFF` | 2,5 % hvid | – |
| Tekst | `#1C1917` | `#FAFAFA` | 16,7 : 1 / 19,3 : 1 |
| Sekundær tekst | `#57534E` | `#A1A1AA` | 7,3 : 1 / 7,9 : 1 |
| Guld som **tekst** | `#8A6D1A` (samme nuance som husguldet) | `#C9A227` | 4,7 : 1 / 8,3 : 1 |
| Smaragd som **tekst** | `#047857` | `#10B981` | 5,3 : 1 / 8,0 : 1 |
| Amber (obs) tekst | `#92400E` | `#F59E0B` | 6,8 : 1 / 9,4 : 1 |
| Rose (risiko) tekst | `#BE123C` | `#F43F5E` | 6,0 : 1 / 5,5 : 1 |
| Primær knap | `#8A6D1A` med hvid tekst | `#C9A227` med mørk tekst | 4,9 : 1 / 7,8 : 1 |

**Hvorfor der skal to guld- og to smaragdfarver til:** Dagens guld (`#C9A227`) giver 2,4 : 1 på hvid, og dagens smaragd (`#10B981`) giver 2,5 : 1. De dur til at fylde med, men ikke til tekst i lys tilstand. Tallene er målt af den automatiske test (`tests/theme-contrast.test.ts`), som kører med alle andre test.

**Kanten på inputfelter:** I lys tilstand er den `#8F8984`, som giver 3,3–3,5 : 1. I mørk tilstand var den 12 % hvid, hvilket kun er 1,4 : 1 — feltet havde ingen kant, man kunne se. Siden 15. december 2026 er den 36 % hvid (3,2–3,3 : 1), det mindste, der holder mål både mod siden og mod et kort. Det samme gælder afkrydsningsfelter, kontakter, knapper med kant og den valgte fane.

### Hvad der skal bygges om

Langt de fleste skærme bruger allerede de fælles farvenavne. Det, der er hårdkodet, er samlet i få filer:

- `globals.css`: alle tokens og alle `.house-*`-hjælpere (glas, glow, hairline, shimmer, baggrundsglow).
- Piehartet: `portfolio/types.ts` (41 farver) og `portfolio-pie-chart.tsx` (19).
- NAV-kurven (`nav-history-chart.tsx`, 13) og succes-skærmen (`success-overlay.tsx`, 8).
- En håndfuld enkelte: `text-white`, `bg-white`, `shadow-black/50`.

---

## 5. Piehartet i centrum

### Det bliver ved med at være som i dag

- Tre ringe og ét aktiv – én farve.
- Udtoningen fra midten: 100 / 75 / 50 % i dark, som du har bedt om. Den bliver bevaret, selv om den yderste ring derved kun er 1,9–3,3 : 1 mod baggrunden: skiverne har en klar guldkant, deres navne er læsbare, og oplysningen står også på info-kortene. I light toner ringene mindre (100 / 90 / 80 %), fordi en gennemskinnelig farve mister kontrast på hvid.
- Info-kortene er altid synlige med tynde streglinjer. De er små og vokser ved hover.
- Hover udvider en skive og dæmper de andre. Klik fastlåser.
- Det bygges videre på det nuværende diagram-bibliotek (recharts), så logikken ikke skal skrives om.

### Det der ændres

1. **Piehartet står midt i den første skærm.** Overskriften og den lange forklaring fjernes fra ovenfor. Forklaringen flytter til et "?"-værktøjstip, og headeren bliver lavere.
2. **Formuen kommer i midten.** NAV i stort med "NAV" og valutaen under. Pladsen måles, så tallet aldrig klippes. Det var problemet sidste gang, midten blev brugt.
3. **Info-kort uden overlap.** Kortene placeres efter en fast regel: i rækkefølge rundt om piehartet, stablet langs venstre og højre side, og streglinjerne krydser ikke hinanden.
4. **Læsbar tekst i skiverne.** Teksten står langs skivens retning (radialt, som i dag, efter din tidligere rettelse) og vendes, så den aldrig står på hovedet. I dag står den på hovedet i venstre halvdel. Teksten er mørk eller hvid efter skivens farve (bygget i fase 0a), så den altid kan læses. Der er kun tekst på skiver, der er store nok. Små skiver har ingen tekst. Deres info-kort viser navnet.
5. **Ærmet ses tydeligt.** Der kommer en tydelig adskillelse mellem ærmerne i alle tre ringe, og hvert info-kort får en lille farvet prik og navnet på sit ærme.
6. **Klik på en skive åbner et detaljepanel** ved siden af piehartet: værdi, vægt, kostpris, gevinst eller tab, og opbevaringssted. Piehartet bliver navigationen, så man klikker sig til detaljerne uden at forlade overblikket.
7. **Tastatur.** Skiverne kan tabbes frem til og vælges med Enter. Der er også en liste-version af piehartet (ærme, aktiv, opbevaring) som alternativ for alle, der ikke kan læse diagrammet.
8. **Mobil.** Piehartet fylder bredden. Info-kortene bliver en liste under det, og man trykker for at fastlåse.

### Skitse: Overblik på desktop

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ House  Smith Family Reserve            ● Live   ☀︎/☾   Trustee   Sign out    │
│ Overblik · Portefølje · Råd · Historik · Trust                                │
├──────────────────────────────────────────────────────────────────────────────┤
│      BTC  27.3%   ╭─────────────────╮   USDC  37.9%                          │
│      XRP   3.8%   │                 │   RLUSD 12.6%                          │
│      XLM   3.0%   │    $197,994     │   USDT  12.6%                          │
│      SOL   2.8%   │    NAV · USDC   │                                        │
│      FLR   0.1%   │                 │   [detaljepanel ved klik]              │
│                   ╰─────────────────╯                                        │
│   Stable 63.1%  ·  Conservative 27.3%  ·  Balanced 9.6%  ·  Aggressive 0.0% │
│                                                                              │
│   NAV $197,994   Dry powder 63.1%   8 positioner   Regime: Bear (80%)        │
└──────────────────────────────────────────────────────────────────────────────┘
```

På mobil er rækkefølgen den samme lodret: piehart først, og navigationen er en bjælke i bunden.

---

## 6. Ny struktur og navigation

I dag er der tre faner, og opsætningen er gemt i en smal dialog bag et tandhjul.

| Ny visning | Indhold | I dag |
|---|---|---|
| **Overblik** (forsiden) | Piehartet i midten, ærmer, fire nøgletal, prisstatus og regime | En del af Portfolio |
| **Portefølje** | Positioner i en kompakt tabel. Tilføj og fjern | Nederst på Portfolio |
| **Råd** | Regime, ærmer, råd pr. aktiv, muligheder og advarsler | Advisory |
| **Historik** | NAV-kurve og beslutningslog | History |
| **Trust** | Trustee, mandat og wallets | Indstillings-dialogen |

**Navigationen** bliver en tydelig række øverst på desktop og en bjælke i bunden på mobil. Fem punkter med store trykflader. Tandhjulet forsvinder, og Trust får fuld bredde, så mandat- og walletsiderne ikke længere klippes.

**Farlige handlinger flyttes.** "Reset trust" flyttes til bunden af Trust-visningen i et tydeligt adskilt "Danger zone" med bekræftelse.

**Ikke med i planen: egne URL-adresser pr. visning** (så man kan bogmærke en visning og bruge tilbage-knappen). Det kræver, at hele appens ydre skal bygges om, og kan komme senere.

---

## 7. De enkelte skærme

**Portefølje.** En tabel med én linje pr. position: aktiv, mængde, pris, værdi, vægt, gevinst eller tab, opbevaring. Den kan sorteres og søges, og den er grupperet efter ærme. Klik på en række viser det, der i dag fylder et helt kort. Det erstatter 8 kort á 475 px. Den ubrugte `PositionsTable` genbruges som udgangspunkt.

**Råd.** Rækkefølgen bliver: regime med én sætning, fire ærmekort med nu og mål, råd som én linje pr. aktiv (øg, mindsk eller hold), som kan foldes ud, muligheder og advarsler, og til sidst konklusionen. De tre nøgletal, der gentages fra Overblik, fjernes her.

**Historik.** NAV-kurven får en akse, der følger data, og valg af periode (1M, 3M, 1Å, Alt). Beslutningsloggen får læsbar tekst, faste kolonnebredder og filter.

**Onboarding og login.** Samme logik og samme seks sider. Nyt udseende med de nye tokens, en tydeligere fremdrift og ensartede knapper. Hver side har én tydelig hovedhandling.

**Tekst.** Alle tekster findes på dansk og engelsk i to tekstfiler, og intet står hårdkodet i skærmene. Sproget skiftes med en kontakt ved temakontakten, og valget huskes i browseren. Dansk-norske ord og stavefejl forsvinder, fordi teksterne skrives om på begge sprog. Fejlbeskeder bliver til noget, man kan forstå ("Kunne ikke hente porteføljen. Prøv igen."), og de tekniske detaljer gemmes bag "Vis detaljer".

**Sådan bliver to sprog bygget:** Biblioteket `next-intl` ligger allerede i projektet. Det holder teksterne i to filer (`da.json` og `en.json`), og hver skærm henter sin tekst der. Adressen i browseren ændrer sig ikke.

**Danske ord for fagbegreberne (besluttet 15. december 2026 — sig til, hvis et ord føles forkert):**

| Engelsk i dag | Dansk | Engelsk fremover |
|---|---|---|
| Trust | Trust | Trust |
| Trustee | Bestyrer | Trustee |
| Beneficiary | Begunstiget | Beneficiary |
| Net asset value (NAV) | Porteføljeværdi (kort: Værdi) | Net asset value (NAV) |
| Dry powder | Tør krudt | Dry powder |
| Sleeve (Stable, Conservative…) | Kategori (Stabil, Konservativ, Balanceret, Aggressiv) | Sleeve |
| Venue | Opbevaringssted | Venue |
| Regime | Markedstilstand | Regime |
| Mandate | Mandat | Mandate |
| Wallet | Wallet | Wallet |
| Advisor / Operator | Rådgiver / Operatør | Advisor / Operator |
| Snapshot | Øjebliksbillede | Snapshot |
| Decision log | Beslutningslog | Decision log |
| Cost basis | Kostpris | Cost basis |
| Book currency | Regnskabsvaluta | Book currency |

**Reglerne bag ordene:**

- Almindeligt dansk, som man siger det højt.
- Dine egne ord bevares. "Tør krudt" står der, fordi du har skrevet det selv.
- Engelsk beholdes kun, hvor der ikke findes et dansk ord, som alle bruger (trust, wallet).
- "Formue" ville love hele trustens værdi. Tallet er kun de positioner, der har en pris, derfor "Porteføljeværdi".
- Et begreb har ét ord overalt i appen.
- De øvrige ord (f.eks. typer af opbevaringssted) afgøres, når teksterne skrives, efter de samme regler.

---

## 8. Typografi, tal, datoer og afstande

| Rolle | Størrelse | Skrifttype |
|---|---|---|
| Hovedtal (NAV i piehartet) | 48 px, semibold | Geist Sans, tal med samme bredde |
| Sidetitel | 32 px, semibold | Cormorant Garamond (serif). Kun her og i ordmærket |
| Nøgletal | 24 px, semibold | Geist Sans |
| Afsnitstitel | 20 px, medium | Geist Sans |
| Brødtekst | 16 px | Geist Sans |
| Tabeller og småtekst | 14 px | Geist Sans |
| Etiketter (det mindste) | 12 px, versaler med bogstavafstand | Geist Sans |
| Adresser og id'er | 14 px | Geist Mono |

**Tal og datoer følger sproget.** På dansk: `$197.994`, `63,1 %` og `15. dec. 2026`. På engelsk: `$197,994`, `63.1%` og `15 Dec 2026`. Alt går igennem én fælles funktion, så samme tal aldrig står på to måder.

**Afstande:** 4, 8, 12, 16, 24, 32, 48 og 64 px. **Hjørner:** 12 px på kort, 8 px på knapper og felter, og runde chips.

### Alt i linje (dit krav 16. december 2026)

Elementer, der hører til samme række eller kolonne, skal stå perfekt i linje. Der må ikke være forskudte knapper og tekstbokser, og intet må falde mærkeligt uden for sin plads. Reglen gælder i alle faser.

**Sådan tjekkes det:** I browseren måles kanten (overkant, underkant, venstre og højre) på elementer, der hører sammen, ved 390, 768 og 1440 px i begge temaer og begge sprog. Øjemål er ikke nok. En række felter af forskellig højde deler én underkant, og en hjælpelinje under ét felt må ikke skubbe det felt ud af linjen.

**Hvad der gøres, når noget ikke står i linje:** En lille, lokal ting rettes i den fase, hvor den mødes. Noget, der hører til en skærm, som alligevel bygges om, kommer på listen her og rettes i den fase.

**Listen (16. december 2026).** Alle skærme gennemgås for linje i fase 0c; der kommer mere på listen, når de måles.

- Guidens aktivrækker: feltet for indgangsprisen står over de andre felter, fordi dens omkostningstip hænger under den. Rettes i fase 5, hvor guiden bygges om.
- Nøgletallet "Tør krudt" på mobil: statuschip og bps-tal flugter ikke lodret. Rettes i fase 1, hvor nøgletallene bygges om.
- Piehartets info-kort overlapper hinanden i toppen (XLM, SOL og FLR). Rettes i fase 1.

---

## 9. Faser

Jeg stopper efter hver fase og venter på "fortsæt".

| Fase | Hvad | Resultat |
|---|---|---|
| **0a. Fundament og tema** — *bygget 15. december 2026* | Tokens i tre lag med lys og mørk værdi til alle. Temaskift (Light, Dark, System) i headeren, i guiden og på login. Diagramfarver til begge temaer. `.house-*`-hjælperne til begge temaer. Kontrast-tjek som automatisk test | Hele appen virker i light og dark. Samme layout som i dag. Mørk tilstand ser ud som før, bortset fra at teksten i piehartets skiver nu er læsbar. |
| **0b. Læsbarhed og sprog-grundlag** — *bygget 15.–16. december 2026* | Typeskalaen. Al tekst under 12 px erstattes. Fælles format for tal og datoer pr. sprog. Sprogskift med dansk som standard, og appens skal (navigation, header, footer, login) på begge sprog. Tilføjet undervejs: sprogkontakten i headeren, i guiden og på login, og en automatisk test, der tjekker teksterne | Tekst og tal er læsbare og ens overalt. Sproget kan skiftes, og valget huskes i browseren. |
| **0c. Hele appen på dansk** — *tilføjet 15. december 2026* | Alle resterende tekster på dansk og engelsk i to tekstfiler. En automatisk test, at ingen tekst står hårdkodet i en skærm | Skiftet mellem dansk og engelsk virker overalt. |
| **1. Overblik med piehartet** | Ny forside: piehartet centreret, NAV i midten, info-kort uden overlap, detaljepanel, tastatur, liste-version og mobil. Teksterne omskrives på begge sprog | Piehartet er appens centrum. |
| **2. Navigation og Trust** | Ny navigation og skal. Indstillings-dialogen bliver til Trust-visningen i fuld bredde. "Reset trust" flyttes. Tekst om AI og policy engine bliver sand, på begge sprog | Alle fem visninger er lette at komme til. |
| **3. Portefølje** | Tabel med sortering, søgning, grupper pr. kategori og foldbare rækker. Til- og fjern-flow. Teksterne omskrives på begge sprog | Positionerne kan overskues på én skærm. |
| **4. Råd og Historik** | Nyt hierarki på Råd. NAV-kurve med rigtig akse og periodevalg. Læsbar beslutningslog. Teksterne omskrives på begge sprog | De to faner er korte og tydelige. |
| **5. Onboarding og login** | Nyt udseende på guide og login. Tydelig fremdrift. Teksterne omskrives på begge sprog | Indgangen matcher resten. |
| **6. Polering** | Bevægelse og "reducér bevægelse". Fokusringe. Tastatur-gennemgang. Død kode fjernet. Dokumentation med skærmbilleder | Færdigt og vedligeholdbart. |

**Rækkefølgen er valgt, så du tidligt ser det vigtigste.** Fase 0 gør light mode mulig overalt og giver et sprog. Fase 1 giver piehartet den centrale plads. Faserne derefter rydder op i resten.

**Om sproget undervejs (besluttet 15. december 2026):** Alle tekster oversættes først, i fase 0c. Planen sagde først skærm for skærm. Det ville lade appen blandet dansk og engelsk i fem faser, hver gang du tester den. Oversættes alt først, er appen dansk efter fase 0c, og hver senere fase bare holder begge sprog ajour, når den omskriver en tekst. Prisen er, at nogle tekster skrives to gange: de, som fase 1–5 alligevel kortner ned.

---

## 10. Verifikation og risici

**Tjek ved hver fase**

- `bun run typecheck`, `bun run lint`, `bun test` og `bun run build`, som ved MCP-arbejdet.
- Skærmbilleder af alle ændrede skærme i **både** light og dark ved **390, 768 og 1440 px**.
- Måling af, at elementer i samme række og kolonne står i linje (afsnit 8).
- Kontrastmåling af tokens i begge temaer (automatisk test fra fase 0a).
- Gennemgang med kun tastaturet og med "reducér bevægelse" slået til.
- Commit pr. logisk ændring, scanning for hemmeligheder, push og derefter House Local.

**Risici og hvordan de håndteres**

| Risiko | Håndtering |
|---|---|
| Adfærden ændres ved et uheld | API'er og serverkode røres ikke. Alle test skal bestå (302 efter fase 0b). Hver fase ses igennem i appen med demokontoen. |
| Dansk tekst er længere end engelsk | Hver skærm ses på dansk ved 390, 768 og 1440 px, før den lægges ud. Etiketter må bryde linjen i stedet for at blive klippet. |
| Død kode slettes | Sker først i fase 6. Det kan altid hentes tilbage fra Gits historik. |
| Browserpakken vokser | Trin 2b tilføjede 63 kB til den pakke, browseren henter. Størrelsen måles før og efter hver fase. |
| Din egen server på port 3000 | Jeg bruger altid port 3100 (repoet) og rører aldrig din. |

---

## 11. Dine beslutninger (15. december 2026)

| # | Spørgsmål | Din beslutning | Følge |
|---|---|---|---|
| 1 | Standardtema | **System** | Appen følger computeren, indtil man vælger Light eller Dark. |
| 2 | Identitet | **Behold guld, smaragd og serif** | Retningen "Roligt overblik" som beskrevet. |
| 3 | Navigation | **Fem visninger med piehartet som forside** | Overblik, Portefølje, Råd, Historik og Trust. |
| 4 | Positioner | **Kompakt tabel med foldbare rækker** | Fase 3. |
| 5 | Tekst om AI, kill switch og policy engine | **Som anbefalet: teksten bliver sand** | Se princippet i afsnit 3. |
| 6 | Dine realtidspris-filer | **På GitHub som deres eget commit først** | Sket: commit `5cdc190`, uændret. Fase 3 kan nu bygge videre på dem. |
| 7 | Sprog | **Dansk med skift til engelsk** | Nyt i planen: afsnit 7 og 8. Fase 0b er læsbarhed og sprog-grundlag, og fase 0c sætter hele appen på dansk. |

**De to spørgsmål ovenfor og tre mere lod du mig træffe den 15. december 2026 ("efter dine design skills"):**

| Spørgsmål | Beslutning | Begrundelse |
|---|---|---|
| Danske ord for fagbegreberne | Tabellen i afsnit 7 | Almindeligt dansk. Dine egne ord bevares. Et begreb, ét ord. |
| Rækkefølgen for oversættelsen | Alle tekster først, i fase 0c | Appen må ikke stå blandet dansk og engelsk i fem faser. |
| Kant på felter i dark | Tydelig: 3,2–3,3 : 1 (bygget) | Kanten er sådan, man finder feltet. |
| Den yderste rings udtoning i dark | Bevares: 100 / 75 / 50 % | Trinene giver ro og hierarki. Skiverne har en guldkant og læsbare navne. Tonede de mindre, ville de tre ringer stå lige stærkt. |
| Tekstfarve i skiverne i dark | Mørk eller hvid efter skivens farve | Samme regel i begge temaer, og teksten holder altid 4,5 : 1. Altid hvid var nede på 2,1 : 1. |
| Tekstens retning i skiverne | Langs skiven (radialt), aldrig på hovedet | Sådan har du bedt om det. Fase 1 vender teksten i venstre halvdel. |
| Info-kort, der overlapper, og piehartet på mobil | Fase 1, som beskrevet i afsnit 5 | Fast placeringsregel og kortene som en liste på mobil. |

**Det har jeg selv valgt, indtil du siger andet:** Engelsk bruger `$197,994.00` med komma som tusindeseparator og punktum som decimaltal, og datoer står som `15 Dec 2026` på begge sprog.

---

## 12. Flare MCP – sat på pause

Arbejdet står klar til at blive taget op igen:

- **På GitHub og i House Local:** trin 1 (Flare som datakilde), 2a (wallet-strukturer) og 2b (wallets i appen). Nyeste commit er `9e6314c`.
- **Næste skridt, når du siger til:** trin 2c, læsning fra Flare pr. adresse. Intet af det er påbegyndt.
- **Trin 3–6** er ikke påbegyndt og ikke godkendt.

---

## Appendiks A: Hvad der kom fra skill'en

**Installeret:** `ui-ux-pro-max` v2.15.0 og seks del-skills (bl.a. `design-system` og `ui-styling`) i `~/.zcode/skills/`. Installerens egen vej er at hente og køre et npm-program. Jeg læste i stedet installeren og scripts igennem og kopierede de samme filer i hånden fra den gennemlæste udgave.

| Slået op | Resultat | Brugt? |
|---|---|---|
| Design system til "family office wealth management dashboard" | Stil: Minimalism & Swiss (light og dark). Cormorant som titelskrift. | Ja, som udgangspunkt. Cormorant bruger House allerede. |
| Farver: "luxury gold premium" | Premium sort + guld som accent. Guld **justeret til `#A16207`** for kontrastens skyld. | Ja, til light mode. |
| Farver: "fintech wealth management" | Mørk skifersten med guld | Ja, som reference til dark mode. |
| Diagramtype: pie, donut og sunburst | "Brug direkte labels og mønstre, samt et alternativ uden pie. Stol ikke kun på farve." | Ja: liste-version, info-kort og ærmemærke. |
| UX-regler | "Color Only", "Loading Indicators", "Content Jumping", "Reduced Motion", "Preserve Input After Failed Submit" (alle High) og "Number Formatting" | Ja, i principperne. |
| Stak: shadcn | "Definér komplet `:root` og `.dark`. Brug CSS-variabler. Ingen hex i komponenter." | Ja. |
| Sidestruktur | "Feature-Rich Showcase" (en salgsside) | Nej. |
| Ikoner, temakontakt og Next.js | Ingen match efter to forsøg | Nej. House bruger lucide. |

---

## Appendiks B: Filer pr. fase (omtrentligt)

| Fase | Filer |
|---|---|
| 0a | `globals.css`, `layout.tsx`, `providers.tsx`, ny `theme-toggle.tsx`, `page.tsx` (header), `portfolio/types.ts`, `portfolio-pie-chart.tsx`, `nav-history-chart.tsx`, `success-overlay.tsx`, ny kontrast-test |
| 0b | Tekstfiler (`da.json`, `en.json`), ny sprogudbyder og `lib/format.ts`, sprog- og temakontakt, `page.tsx`, `auth-modal.tsx` (skallen), ca. 30 filer med tekst under 12 px |
| 0c | Tekstfilerne (`da.json`, `en.json`) og alle skærme, der har tekst: `house/*`, `advisory/*`, `onboarding/*`, `wallets/*`, `auth/*`; ny test for hårdkodet tekst |
| 1 | `portfolio-pie-chart.tsx`, `info-card.tsx`, `portfolio-summary-strip.tsx`, `house-overview.tsx`, `portfolio-view.tsx` |
| 2 | `page.tsx`, ny skal og navigation, ny Trust-visning, `trustee-view.tsx`, `mandate-editor.tsx`, `wallets-panel.tsx` |
| 3 | `positions-table.tsx` (vækkes til live), `manage-positions-panel.tsx`, `positions-card-view.tsx` (dine ændringer), `position-card.tsx`, `live-price-badge.tsx` |
| 4 | `advisory/*`, `history-view.tsx`, `nav-history-chart.tsx`, `decision-log.tsx` |
| 5 | `auth-modal.tsx`, `onboarding/*` |
| 6 | Bevægelse, fokus, død kode, README med skærmbilleder |

Død kode, der kan fjernes i fase 6: `allocation-advice-table.tsx`, `architecture-overview.tsx` og `positions-table.tsx`, hvis den ikke genbruges. (`portfolio-legend.tsx` blev slettet i fase 0b, fordi den aldrig blev vist.)

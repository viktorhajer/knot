import { Injectable, OnDestroy, signal } from '@angular/core';

type AdviceKind = 'tip' | 'motivation';

interface AdviceEntry {
  kind: AdviceKind;
  text: string;
}

interface AdviceMessage {
  label: string;
  text: string;
}

@Injectable({ providedIn: 'root' })
export class AdviceTipsService implements OnDestroy {
  private static readonly ROTATION_INTERVAL_MS = 10_000;
  private static readonly HIDE_DURATION_MS = 300;

  private readonly tips = [
    'Mindig tartson magánál gyorsan felszívódó szénhidrátot (pl. szőlőcukrot) a váratlan alacsony vércukorszint kezelésére.',
    'Építsen be a mindennapjaiba rendszeres, mérsékelt intenzitású mozgást, mint a napi 30 perces séta.',
    'Rendszeresen, naponta többször ellenőrizze a vércukorszintjét, különösen új ételek vagy testmozgás előtt.',
    'Részesítse előnyben a magas rosttartalmú teljes kiőrlésű gabonákat és zöldségeket a finomított szénhidrátok helyett.',
    'Fogyasszon bőségesen vizet a nap folyamán, és kerülje a cukros üdítőket, gyümölcsleveket.',
    'Tervezze meg előre a főétkezéseit, hogy elkerülje a hirtelen vércukorszint-ingadozást okozó falásrohamokat.',
    'A tányérja felét mindig friss vagy párolt zöldséggel tiszta rostforrásként töltse meg.',
    'Kerülje a rejtett cukrokat tartalmazó készételeket, és figyelmesen olvassa el az élelmiszerek címkéjét.',
    'Ha alkoholt fogyaszt, azt mindig étkezés kíséretében tegye, és számoljon a késői vércukorteszt-esés kockázatával.',
    'Gondoskodjon a napi 7-8 óra pihentető alvásról, mivel a kialvatlanság rontja az inzulinrezisztenciát.',
    'Étkezéskor a fehérjéket és zöldségeket fogyasztva először, a szénhidrátokat pedig utoljára, ezzel lassítva a cukor felszívódását.',
    'Évente legalább egyszer végeztessen alapos szemfenéki és lábgyógyászati szűrővizsgálatot.',
    'Stresszes helyzetekben alkalmazzon mélylégzést vagy relaxációt, mert a stresszhormonok is megemelik a vércukrot.',
    'Ragaszkodjon a gyógyszerei vagy az inzulin pontos beadási idejéhez az orvosi előírások szerint.',
    'Vezessen vércukor- és étkezési naplót, hogy könnyebben felismerje az összefüggéseket a mindennapi szokásai és értékei között.',
    'Mindig legyen önnél egy kártya vagy jelölés arról, hogy cukorbeteg, ha esetleg sürgős segítségre lenne szüksége.',
    'Ügyeljen a lábfeje mindennapi ápolására és alapos vizsgálatára, hogy észrevegye a legkisebb sebet vagy elváltozást is.',
    'Ne hagyjon ki étkezést, még akkor sem, ha épp elfoglalt vagy nincs étvágya, a kihagyott falatok ugyanis hipoglikémiához vezethetnek.',
    'Ha új sportba vagy intenzív edzésbe kezd, konzultáljon kezelőorvosával az adagok vagy a gyógyszerelés módosításáról.',
    'Főzés során a sütést és zsiradékban pirítást váltsa fel gyakrabban párolással, grillezéssel vagy sütőzacskós sütéssel.',
    'Részesítse előnyben az alacsony zsírtartalmú tejtermékeket, és figyelje azok természetes tejcukor-tartalmát is.',
    'Amikor új élelmiszert próbál ki, mérje meg a vércukrát étkezés előtt és két órával utána is, hogy lássa a hatását.',
    'Kerülje a dohányzást, mivel az jelentősen növeli a cukorbetegséggel járó érrendszeri szövődmények kockázatát.',
    'Gondoskodjon a gyógyszerei és az inzulintartályok megfelelő, gyártó által előírt hőmérsékletű tárolásáról.',
    'Rendszeresen látogassa meg a diabetológiai gondozást, és ne féljen megosztani a kezelőorvosával a felmerülő kérdéseit.',
  ];
  private readonly motivations = [
    'Halle Berry – Az Oscar-díjas amerikai színésznőnél 22 éves korában didagnosztizáltak 1-es típusú cukorbetegséget, de sikeres és aktív karriert futott be Hollywoodban.',
    'Nick Jonas – A népszerű énekes és dalszerző 13 évesen szembesült az 1-es típusú cukorbetegséggel, és azóta aktívan támogatja a betegséggel élő fiatalokat, miközben világkörüli turnékat ad.',
    'Tom Hanks – A kétszeres Oscar-díjas színésznél 2-es típusú cukorbetegséget diagnosztizáltak (amit részben a filmjeihez szükséges drasztikus súlyváltoztatások is befolyásolhattak), de ez nem törte ketté a sikeres színészi pályáját.',
    'Theresa May – Az Egyesült Királyság volt miniszterelnöke 1-es típusú cukorbetegséggel éli mindennapjait, és aktív politikusként is sikeresen birkózott meg az ország vezetői feladataival.',
    'Billie Jean King – A teniszezés legendája, aki 12 Grand Slam-tornát nyert, 1-es típusú cukorbetegséggel a háta mögött vált a sportág egyik legnagyobb alakjává és a nők egyenjogúságának szószólójává.',
    'Sir Steve Redgrave – Ötszörös olimpiai bajnok brit evezős, akinél 1997-ben diagnosztizáltak 2-es típusú cukorbetegséget, ennek ellenére megnyerte ötödik olimpiai aranyérmét a 2000-es sydney-i olimpián.',
    'Arthur Ashe – Wimbledon- és US Open-győztes amerikai teniszező, aki 2-es típusú cukorbetegséggel küzdött, és az első fekete férfi volt, aki megnyerte a wimbledoni egyéni bajnokságot.',
    'Mary Tyler Moore – Emmy-díjas amerikai színésznő és televíziós ikon, akinél fiatalon diagnosztizáltak 1-es típusú cukorbetegséget, és évtizedeken át volt a cukorbetegek jogaiért küzdő alapítvány (JDRF) elnöke.',
    'A cukorbetegség nem a korlátokról szól, hanem arról, hogy megtanuld jobban figyelni a saját tested jelzéseire.',
    'Minden egyes egészséges döntés, amit ma meghozol, egy befektetés a holnapi szabadabb és energikusabb életedbe.',
    'Nem az számít, hogy mit vesz el tőled a sors, hanem az, hogy hogyan hozod ki a legjobbat abból, amid van.',
    'Az önfegyelem nem lemondás, hanem a saját jóléted és jövőd szeretetteljes irányítása.',
    'A gyógyulás vagy a stabil egyensúly nem egy pillanat alatt történik, hanem a mindennapi kis, következetes lépések összessége.',
    'Légy büszke minden olyan napra, amikor megküzdöttél a nehézségekkel, és nem adtad fel az irányítást.',
    'A kihívások nem azért vannak, hogy megállítsanak, hanem hogy erősebbé és tudatosabbá tegyenek.',
    'A tested hihetetlenre képes, ha megadod neki a megfelelő üzemanyagot és a törődést.',
    'Nem vagy alone ebben a harcban; minden egyes nap milliók bizonyítják be, hogy teljes és sikeres életet lehet élni ezzel az állapottal is.',
    'A holnapi sikered alapjait a ma elhatározásai fektetik le – bízz magadban és a képességeidben!',
  ];
  private readonly entries: AdviceEntry[] = [
    ...this.tips.map((text) => ({ kind: 'tip' as const, text })),
    ...this.motivations.map((text) => ({ kind: 'motivation' as const, text })),
  ];

  private rotationTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private revealTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private previousEntryIndex = -1;

  readonly currentAdvice = signal<AdviceMessage | null>(null);
  readonly visible = signal(false);

  start(): void {
    if (this.rotationTimeoutId !== null || this.revealTimeoutId !== null) {
      return;
    }

    this.showRandomTip();
    this.visible.set(true);
    this.scheduleRotation();
  }

  showNextAdvice(): void {
    if (!this.entries.length) {
      this.currentAdvice.set(null);
      return;
    }

    if (this.rotationTimeoutId !== null) {
      clearTimeout(this.rotationTimeoutId);
      this.rotationTimeoutId = null;
    }
    if (this.revealTimeoutId !== null) {
      clearTimeout(this.revealTimeoutId);
      this.revealTimeoutId = null;
    }

    this.visible.set(false);
    this.revealTimeoutId = setTimeout(() => {
      this.revealTimeoutId = null;
      this.showRandomTip();
      this.visible.set(true);
      this.scheduleRotation();
    }, AdviceTipsService.HIDE_DURATION_MS);
  }

  stop(): void {
    if (this.rotationTimeoutId !== null) {
      clearTimeout(this.rotationTimeoutId);
      this.rotationTimeoutId = null;
    }
    if (this.revealTimeoutId !== null) {
      clearTimeout(this.revealTimeoutId);
      this.revealTimeoutId = null;
    }
    this.visible.set(false);
  }

  ngOnDestroy(): void {
    this.stop();
  }

  private showRandomTip(): void {
    if (!this.entries.length) {
      this.currentAdvice.set(null);
      return;
    }

    const index = this.randomEntryIndex();
    const entry = this.entries[index];
    this.previousEntryIndex = index;
    this.currentAdvice.set({
      label: this.labelFor(entry.kind),
      text: entry.text,
    });
  }

  private scheduleRotation(): void {
    this.rotationTimeoutId = setTimeout(() => {
      this.rotationTimeoutId = null;
      this.visible.set(false);
      this.revealTimeoutId = setTimeout(() => {
        this.revealTimeoutId = null;
        this.showRandomTip();
        this.visible.set(true);
        this.scheduleRotation();
      }, AdviceTipsService.HIDE_DURATION_MS);
    }, AdviceTipsService.ROTATION_INTERVAL_MS);
  }

  private randomEntryIndex(): number {
    if (this.entries.length === 1) {
      return 0;
    }

    let next = this.previousEntryIndex;
    while (next === this.previousEntryIndex) {
      next = Math.floor(Math.random() * this.entries.length);
    }
    return next;
  }

  private labelFor(kind: AdviceKind): string {
    return kind === 'tip' ? 'Tipp:' : 'Motiváció:';
  }
}

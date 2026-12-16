# Knot

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.0.5.

## Importing daily records

Inject `DailyRecordCsvService` and call `await service.parseFile(file)` with a
UTF-8 CSV or text `File`, or call `service.parseText(text)` for an already-read
string. Both return daily records in file order; `parseFile` returns a promise.
The file has no header and each row contains six semicolon-separated fields:
date (`YYYY-MM-DD`), blood glucose entries (`H:mm-meal-mealRelation-value`), insulin times
(`H:mm`), diary entries (`H:mm description`, or `H:mm-type description` where
`type` is `1` for meal and `2` for activity), medicines (`H:mm description`),
and alvás (`ébredés-lefekvés-minőség`, például `5:00-19:10-1`).
The date field may end with a replacement marker: `x` means **tűcsere történt**,
`y` means **inzulinpatron csere történt** (and therefore tűcsere too).
If the diary entry type is omitted, it defaults to meal (`1`).
A minőség mező opcionális (`0` = Alacsony, `1` = Közepes, `2` = Magas); hiányában Közepes az alapérték.
The medicines and alvás fields may be empty; older four-field and five-field rows are also supported. Multiple entries in a
field are separated by `|`; an empty field represents an empty list. Standard
CSV quoting can be used when a field contains a semicolon. Decimal values may
use a period or comma. An exported diary or medicine entry beginning with `!`
uses `\|` for a literal `|` and `\\` for a literal backslash in its description;
unmarked entries retain their original backslashes. The measurement's meal and meal relation may be empty
(for example, `09:00---7.2`). Invalid CSV or records throw an error; file read errors
are propagated to the caller.

The table classifies measurements by meal (`r`, `e`, `v`, `l`) and relation
(`AC`, `PC`, or empty). For `r`, `e`, and `v`, `AC` or `PC` is required;
`l` uses the bedtime column regardless of relation.
Measurements with unrecognized codes or no matching column are omitted and
reported on the page. Displayed measurements are compared in time order within
each record; omitted measurements do not affect the arrows.
The bottom **Átlag** row shows the arithmetic mean for each measurement column
over the filtered records, counting every classified measurement and rounding
to at most two decimal places. Columns without measurements display a dash.
Glucose values below 3.9 or above 13.9 mmol/L are shown in red; values above
10 and up to 13.9 mmol/L are orange, and values from 5 to 6.9 mmol/L are green
(both endpoints included). A cell containing any value above
13.9 mmol/L also has a red background. These thresholds are
shared with the chart risk zones via `src/app/constant.ts`.
Click a date to see a chart of all glucose measurements for that date,
including measurements that cannot be classified into a table column.
The chart also marks insulin administrations, medicines and meals independently of
the glucose scale; the legend identifies each series. The time axis starts two
hours before the first measurement and ends two hours after the last, expanding
when necessary to include events, even outside the selected day. If there are
no measurements, the axis extends two hours beyond the first and last event.
The chart displays the daily minimum, maximum, average and measurement count; multiple records
for the same date are included.
The paper icon in the daily chart downloads a PDF containing the chart,
all glucose measurements and the full chronological history (including
insulin, meals and medicines) for that date. Multiple records for the date
are included, even when the history is collapsed in the table.
Click a glucose column heading to see that column's measurements over the
displayed dates. The chart uses the first and last displayed record dates,
including days with no matching measurement; multiple measurements on a date
are shown in time order. Both chart backgrounds highlight glucose below 3.9 mmol/L
in yellow, 10–13.9 mmol/L in orange, and above 13.9 mmol/L in red, within
the visible vertical range. The column trend chart's glucose axis starts at
3 mmol/L and ends 2 mmol/L above its highest measurement; measurements below
3 are outside the chart and trigger a notice. If the highest measurement is at
most 1 mmol/L, the upper bound is 3.1 to keep the axis valid.

Use the comparison chart button beside the date filters to overlay all glucose measurements
in the filtered records on a 0–24 hour axis, with a separate colored line and
legend entry for each date. Records for the same date are combined, including
measurements that cannot be classified into a table column. The title uses the
selected filter bounds, or the first and last displayed record dates when a
bound is unset. Dates without glucose measurements have no line; an empty
measurement range is reported in the dialog. The chart uses the same risk zones.
Its glucose axis starts at 3 mmol/L and ends 2 mmol/L above the highest
measurement; measurements below 3 are outside the chart and trigger a notice.
If the highest measurement is at most 1 mmol/L, the upper bound is 3.1 to keep
the axis valid.

The report button (paper icon) opens **Report készítése** for the selected date
range. The generated PDF always includes the simplified table view; the
**Átlagok** checkbox (enabled by default) controls whether the average row is
included. Optional sections are included in this order: comparison chart,
table, TIR chart, then day-by-day **Napló**. The **Részletes napló** section
contains glucose measurements too, colored consistently with the existing daily
PDF output. Az aktivitás típusú naplóbejegyzések itt is `#5b2bb5` színnel
jelennek meg, és a napló sorok a bejegyzés szövegét mutatják `Naplóbejegyzés:`
előtag nélkül.

The pie chart button opens **Cél tartományban eltöltött idő (Time in Range - TIR)**.
It reports the percentage of glucose measurements in the filtered records
within editable inclusive bounds, including
measurements not classified into a table column. This measurement-based
percentage is not an estimate of actual time spent in range. The default
range is 3.9–7.8 mmol/L, can be changed in **Beállítások**, and is persisted
in browser local storage.
Az Overview felületen a TIR kártya alatt külön kombinált diagram mutatja
napokra bontva a mai éhgyomri vércukrot és az előző éjszaka alvásidejét
(kettős tengelyű: vonal + oszlop), saját jelmagyarázattal. Az oszlopok
színe az alvásminőséget jelzi (Alacsony/Közepes/Magas, egyre erősebb kék).

When there are no records, use the centered **Import** and **Add data** buttons
to get started. Date filters and the full toolbar appear when records exist.
The default filter range is the last 5 days and can be changed in
**Beállítások**; the selected value is persisted in browser local storage.
Az **Ébredés** és **Lefekvés** alapértelmezett időpontjai is beállíthatók itt;
ezekkel indul a **Nap rögzítése** ablak két alvás mezője, és a **Rögzítés**
ablakban az alvás eseménytípus választásakor az időpont.
Ugyanitt a **Modul beállítások** részen az Áttekintő widgetjei külön ki- és
bekapcsolhatók; a választás szintén local storage-ba mentődik.
Itt kapcsolható a **Top 5 étkezési megdobás** kártya is, amely a legnagyobb
étkezés utáni emelkedéseket dátummal, időponttal, rögzített étellel és
értékkel mutatja; ez a kártya nem kerül be a report PDF-be.
Use **Add data** to add a glucose measurement, insulin administration, or
meal or medicine manually. New entries are added to an existing record for the selected
date, or create a new record. Manual meals do not specify carbohydrates. The
dialog uses local date and time and can be closed without saving. A külön
**Alvás dokumentálása** opcióval ugyanitt rögzíthető egy `Ébredés` vagy
`Lefekvés` időpont is. `Ébredés` esetén az alvásminőség is rögzíthető
(Alacsony/Közepes/Magas, alapértelmezés: Közepes).
`Naplóbejegyzés rögzítése` esetén a naplótípus külön választható:
`Étkezés` vagy `Aktivitás`.
Selecting bedtime sets the meal relation to "Kihagy" and disables it. For
other meals, the relation can be "Előtte" or "Utána"; changing from bedtime
to another meal selects "Előtte". Meals, medicines and insulin
administrations are displayed together in chronological order in the
"Napló" column; medicine descriptions are prefixed with "Gyógyszer: ".
Az alvás mező két külön naplóbejegyzésként jelenik meg: `xx:xx Ébredés` és
`xx:xx Lefekvés`; az Ébredés bejegyzésnél zárójelben látszik az alvásminőség.
In **Nap rögzítése**, each diary row has a **Típus** selector with
**Étkezés / Aktivitás / Gyógyszer**. Choosing **Gyógyszer** can auto-fill the
description from **Beállítások** when it is still empty. The default medicine
text is empty and is persisted in browser local storage.
The history column is 450 pixels wide. When a row has more than two history
entries, it initially shows the first two; use **Továbbiak megjelenítése**
and **Összecsukás** to expand or collapse that row.
The eye button beside the comparison button toggles a compact table view: it hides the
history column, glucose trend arrows and AC/PC badges, reduces the glucose
font size, and shows the measurement time in parentheses beside the value.
Click it again to restore the full view.
Click a glucose measurement in the table to edit its level and time, delete
it, or close the dialog without changing it.
Click an insulin administration to open a confirmation dialog and delete it,
or close the dialog without deleting it.
Click a meal to edit its time, description and diary type (`Étkezés` vagy
`Aktivitás`), delete it, or close the dialog without changing it.
`Aktivitás` típus esetén a Napló oszlopban a bejegyzés `#5b2bb5` színnel
jelenik meg.
Medicines can likewise be edited or deleted by clicking them in the table.
Az alvás (`Ébredés`/`Lefekvés`) bejegyzések is szerkeszthetők kattintással:
időpont módosítható, az eseménytípus váltható, törölhetők, és Ébredésnél az
alvásminőség is állítható.
Deleting the last item in a daily record removes its row.
**Clear table** requires confirmation and clears all records, including records
outside the active date filter.
**Export** downloads all current records as a re-importable UTF-8 CSV file,
including records outside the active date filter. It is unavailable while an
import is in progress or the table is empty.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.

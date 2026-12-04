# Knot

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.0.5.

## Importing daily records

Inject `DailyRecordCsvService` and call `await service.parseFile(file)` with a
UTF-8 CSV or text `File`, or call `service.parseText(text)` for an already-read
string. Both return daily records in file order; `parseFile` returns a promise.
The file has no header and each row contains five semicolon-separated fields:
date (`YYYY-MM-DD`), blood glucose entries (`H:mm-meal-mealRelation-value`), insulin times
(`H:mm`), meals (`H:mm-carbohydrates description`, or `H:mm--description`
when carbohydrates are unspecified), and medicines (`H:mm description`).
The medicines field may be empty; older four-field rows are also supported. Multiple entries in a
field are separated by `|`; an empty field represents an empty list. Standard
CSV quoting can be used when a field contains a semicolon. Decimal values may
use a period or comma. An exported meal or medicine entry beginning with `!`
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
Click a glucose column heading to see that column's measurements over the
displayed dates. The chart uses the first and last displayed record dates,
including days with no matching measurement; multiple measurements on a date
are shown in time order. Both chart backgrounds highlight glucose below 3.9 mmol/L
in yellow, 10–13.9 mmol/L in orange, and above 13.9 mmol/L in red, within
the visible vertical range.

When there are no records, use the centered **Import** and **Add data** buttons
to get started. Date filters and the full toolbar appear when records exist.
Use **Add data** to add a glucose measurement, insulin administration, or
meal or medicine manually. New entries are added to an existing record for the selected
date, or create a new record. Manual meals do not specify carbohydrates. The
dialog uses local date and time and can be closed without saving.
Selecting bedtime sets the meal relation to "Kihagy" and disables it. For
other meals, the relation can be "Előtte" or "Utána"; changing from bedtime
to another meal selects "Előtte". Meals, medicines and insulin
administrations are displayed together in chronological order in the
"Történet" column; medicine descriptions are prefixed with "Gyógyszer: ".
Click a glucose measurement in the table to edit its level and time, delete
it, or close the dialog without changing it.
Click an insulin administration to open a confirmation dialog and delete it,
or close the dialog without deleting it.
Click a meal to edit its time and description, delete it, or close the dialog
without changing it. Editing a meal preserves its recorded carbohydrates.
Medicines can likewise be edited or deleted by clicking them in the table.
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

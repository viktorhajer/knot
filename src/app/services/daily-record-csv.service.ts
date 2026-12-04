import { Injectable } from '@angular/core';
import { parse, unparse } from 'papaparse';
import {
  BloodGlucoseMeasurement,
  DailyRecord,
  InsulinAdministration,
  Meal,
  Medicine,
} from '../models/daily-record.model';

@Injectable({ providedIn: 'root' })
export class DailyRecordCsvService {
  async parseFile(file: File): Promise<DailyRecord[]> {
    return this.parseText(await file.text());
  }

  serialize(records: DailyRecord[]): string {
    const escape = (value: string) => value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
    const prefix = (description: string) => /[\\|]/.test(description) ? '!' : '';
    return unparse(records.map((record) => [
      record.date,
      record.bloodGlucoseMeasurements.map((measurement) =>
        `${measurement.time}-${measurement.meal}-${measurement.mealRelation}-${measurement.glucoseLevel}`,
      ).join('|'),
      record.insulinAdministrations.map((administration) => administration.time).join('|'),
      record.meals.map((meal) => meal.carbohydrates === undefined
        ? `${prefix(meal.description)}${meal.time}--${escape(meal.description)}`
        : `${prefix(meal.description)}${meal.time}-${meal.carbohydrates} ${escape(meal.description)}`).join('|'),
      record.medicines.map((medicine) =>
        `${prefix(medicine.description)}${medicine.time} ${escape(medicine.description)}`).join('|'),
    ]), { delimiter: ';', newline: '\r\n' });
  }

  parseText(text: string): DailyRecord[] {
    const result = parse<string[]>(text, {
      delimiter: ';',
      skipEmptyLines: 'greedy',
    });

    if (result.errors.length > 0) {
      const error = result.errors[0];
      throw new Error(`CSV parsing error: ${error.message}`);
    }

    return result.data.map((row, index) => {
      const rowNumber = index + 1;
      if (row.length !== 4 && row.length !== 5) {
        throw new Error(`Row ${rowNumber}: expected 4 fields or 5 fields, got ${row.length}`);
      }

      const date = row[0].trim();
      this.validateDate(date, rowNumber);

      return {
        date,
        bloodGlucoseMeasurements: this.parseEntries(row[1], rowNumber, 'blood glucose', (entry) =>
          this.parseBloodGlucose(entry, rowNumber),
        ),
        insulinAdministrations: this.parseEntries(row[2], rowNumber, 'insulin', (entry) => ({
          time: this.parseTime(entry, rowNumber),
        } satisfies InsulinAdministration)),
        meals: this.parseEntries(row[3], rowNumber, 'meal', (entry) =>
          this.parseMeal(entry, rowNumber),
        ),
        medicines: this.parseEntries(row[4] ?? '', rowNumber, 'medicine', (entry) =>
          this.parseMedicine(entry, rowNumber),
        ),
      };
    });
  }

  private parseEntries<T>(
    field: string,
    row: number,
    label: string,
    parseEntry: (entry: string) => T,
  ): T[] {
    if (!field.trim()) {
      return [];
    }

    const values: string[] = [];
    let value = '';
    let escaped = false;
    for (let i = 0; i < field.length; i++) {
      const character = field[i];
      if ((label === 'meal' || label === 'medicine') && character === '!' && !value.trim()) {
        escaped = true;
      } else if (escaped && character === '\\' &&
          (field[i + 1] === '\\' || field[i + 1] === '|')) {
        value += field[++i];
      } else if (character === '|') {
        values.push(value);
        value = '';
        escaped = false;
      } else {
        value += character;
      }
    }
    values.push(value);
    return values.map((value) => {
      const entry = value.trim();
      if (!entry) {
        throw new Error(`Row ${row}: empty ${label} entry`);
      }
      return parseEntry(entry);
    });
  }

  private parseBloodGlucose(entry: string, row: number): BloodGlucoseMeasurement {
    const match = /^(\d{1,2}:\d{2})\s*-\s*([^-]*)\s*-\s*([^-]*)\s*-\s*(\d+(?:[.,]\d+)?(?:e[+-]?\d+)?)$/i.exec(entry);
    if (!match) {
      throw new Error(`Row ${row}: invalid blood glucose entry "${entry}"`);
    }

    return {
      time: this.parseTime(match[1], row),
      meal: match[2].trim(),
      mealRelation: match[3].trim(),
      glucoseLevel: this.parseNumber(match[4], row),
    };
  }

  private parseMeal(entry: string, row: number): Meal {
    const withoutCarbohydrates = /^(\d{1,2}:\d{2})\s*--([\s\S]+)$/.exec(entry);
    if (withoutCarbohydrates && withoutCarbohydrates[2].trim()) {
      return { time: this.parseTime(withoutCarbohydrates[1], row), description: withoutCarbohydrates[2].trim() };
    }
    const match = /^(\d{1,2}:\d{2})\s*-\s*(\d+(?:[.,]\d+)?(?:e[+-]?\d+)?)\s+([\s\S]+)$/i.exec(entry);
    if (!match || !match[3].trim()) {
      throw new Error(`Row ${row}: invalid meal entry "${entry}"`);
    }

    return {
      time: this.parseTime(match[1], row),
      carbohydrates: this.parseNumber(match[2], row),
      description: match[3].trim(),
    };
  }

  private parseMedicine(entry: string, row: number): Medicine {
    const match = /^(\d{1,2}:\d{2})\s+([\s\S]+)$/.exec(entry);
    if (!match || !match[2].trim()) {
      throw new Error(`Row ${row}: invalid medicine entry "${entry}"`);
    }
    return { time: this.parseTime(match[1], row), description: match[2].trim() };
  }

  private parseTime(value: string, row: number): string {
    const time = value.trim();
    const match = /^(\d{1,2}):(\d{2})$/.exec(time);
    if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
      throw new Error(`Row ${row}: invalid time "${time}"`);
    }
    return time;
  }

  private parseNumber(value: string, row: number): number {
    const number = Number(value.replace(',', '.'));
    if (!Number.isFinite(number)) {
      throw new Error(`Row ${row}: invalid number "${value}"`);
    }
    return number;
  }

  private validateDate(date: string, row: number): void {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const parsed = new Date(0);
      parsed.setUTCFullYear(year, month - 1, day);
      if (
        parsed.getUTCFullYear() === year &&
        parsed.getUTCMonth() === month - 1 &&
        parsed.getUTCDate() === day
      ) {
        return;
      }
    }
    throw new Error(`Row ${row}: invalid date "${date}"`);
  }
}

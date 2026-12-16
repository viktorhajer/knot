import { Injectable } from '@angular/core';
import { parse, unparse } from 'papaparse';
import {
  ACTIVITY_DIARY_ENTRY_TYPE,
  BloodGlucoseMeasurement,
  DEFAULT_DIARY_ENTRY_TYPE,
  DiaryEntry,
  DiaryEntryType,
  DailyRecord,
  InsulinAdministration,
  Medicine,
  SleepPeriod,
} from '../models/daily-record.model';
import {
  DEFAULT_SLEEP_QUALITY,
  normalizeSleepQuality,
  sleepQualityCode,
  sleepQualityFromToken,
} from '../models/sleep-quality';

@Injectable({ providedIn: 'root' })
export class DailyRecordCsvService {
  async parseFile(file: File): Promise<DailyRecord[]> {
    return this.parseText(await file.text());
  }

  serialize(records: DailyRecord[]): string {
    const escape = (value: string) => value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
    const prefix = (description: string) => /[\\|]/.test(description) ? '!' : '';
    return unparse(records.map((record) => [
      `${record.date}${record.insulinReplaced ? 'y' : record.needleReplaced ? 'x' : ''}`,
      record.bloodGlucoseMeasurements.map((measurement) =>
        `${measurement.time}-${measurement.meal}-${measurement.mealRelation}-${measurement.glucoseLevel}`,
      ).join('|'),
      record.insulinAdministrations.map((administration) => administration.time).join('|'),
      record.diaryEntries.map((entry) =>
        `${prefix(entry.description)}${entry.time}${this.serializeDiaryEntryType(entry.type)} ${escape(entry.description)}`).join('|'),
      record.medicines.map((medicine) =>
        `${prefix(medicine.description)}${medicine.time} ${escape(medicine.description)}`).join('|'),
      this.serializeSleepPeriod(record.sleep),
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
      if (row.length !== 4 && row.length !== 5 && row.length !== 6) {
        throw new Error(`Row ${rowNumber}: expected 4 fields, 5 fields or 6 fields, got ${row.length}`);
      }

      const rawDate = row[0].trim();
      const insulinReplaced = rawDate.endsWith('y');
      const needleReplaced = insulinReplaced || rawDate.endsWith('x');
      const date = needleReplaced ? rawDate.slice(0, -1).trimEnd() : rawDate;
      this.validateDate(date, rowNumber);

      return {
        date,
        needleReplaced,
        insulinReplaced,
        bloodGlucoseMeasurements: this.parseEntries(row[1], rowNumber, 'blood glucose', (entry) =>
          this.parseBloodGlucose(entry, rowNumber),
        ),
        insulinAdministrations: this.parseEntries(row[2], rowNumber, 'insulin', (entry) => ({
          time: this.parseTime(entry, rowNumber),
        } satisfies InsulinAdministration)),
        diaryEntries: this.parseEntries(row[3], rowNumber, 'diary entry', (entry) =>
          this.parseDiaryEntry(entry, rowNumber),
        ),
        medicines: this.parseEntries(row[4] ?? '', rowNumber, 'medicine', (entry) =>
          this.parseMedicine(entry, rowNumber),
        ),
        sleep: this.parseSleepPeriod(row[5] ?? '', rowNumber),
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
      if ((label === 'diary entry' || label === 'medicine') && character === '!' && !value.trim()) {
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

  private parseDiaryEntry(entry: string, row: number): DiaryEntry {
    const match = /^(\d{1,2}:\d{2})(?:\s*-\s*(\d+))?\s+([\s\S]+)$/.exec(entry);
    if (!match || !match[3].trim()) {
      throw new Error(`Row ${row}: invalid diary entry "${entry}"`);
    }

    return {
      time: this.parseTime(match[1], row),
      description: match[3].trim(),
      type: match[2] ? this.parseDiaryEntryType(match[2], row, entry) : DEFAULT_DIARY_ENTRY_TYPE,
    };
  }

  private parseMedicine(entry: string, row: number): Medicine {
    const match = /^(\d{1,2}:\d{2})\s+([\s\S]+)$/.exec(entry);
    if (!match || !match[2].trim()) {
      throw new Error(`Row ${row}: invalid medicine entry "${entry}"`);
    }
    return { time: this.parseTime(match[1], row), description: match[2].trim() };
  }

  private parseSleepPeriod(field: string, row: number): SleepPeriod | null {
    const value = field.trim();
    if (!value) {
      return null;
    }
    const match = /^(\d{1,2}:\d{2})?\s*-\s*(\d{1,2}:\d{2})?(?:\s*-\s*([^\s-]+))?$/.exec(value);
    if (!match) {
      throw new Error(`Row ${row}: invalid sleep period "${field}"`);
    }
    const wakeUpTime = match[1] ? this.parseTime(match[1], row) : null;
    const bedTime = match[2] ? this.parseTime(match[2], row) : null;
    if (!wakeUpTime && !bedTime) {
      return null;
    }
    const rawQuality = match[3]?.trim() ?? '';
    const quality = !rawQuality
      ? DEFAULT_SLEEP_QUALITY
      : sleepQualityFromToken(rawQuality);
    if (!quality) {
      throw new Error(`Row ${row}: invalid sleep quality "${rawQuality}"`);
    }
    return {
      wakeUpTime,
      bedTime,
      quality,
    };
  }

  private serializeSleepPeriod(sleep: SleepPeriod | null | undefined): string {
    const wakeUpTime = sleep?.wakeUpTime?.trim() ?? '';
    const bedTime = sleep?.bedTime?.trim() ?? '';
    if (!wakeUpTime && !bedTime) {
      return '';
    }
    return `${wakeUpTime}-${bedTime}-${sleepQualityCode(normalizeSleepQuality(sleep?.quality))}`;
  }

  private parseDiaryEntryType(type: string, row: number, entry: string): DiaryEntryType {
    const parsedType = Number(type);
    if (parsedType !== DEFAULT_DIARY_ENTRY_TYPE && parsedType !== ACTIVITY_DIARY_ENTRY_TYPE) {
      throw new Error(`Row ${row}: invalid diary entry type "${type}" in "${entry}"`);
    }
    return parsedType;
  }

  private serializeDiaryEntryType(type: DiaryEntry['type']): string {
    return type === ACTIVITY_DIARY_ENTRY_TYPE ? `-${ACTIVITY_DIARY_ENTRY_TYPE}` : '';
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

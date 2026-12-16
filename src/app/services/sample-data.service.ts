import { Injectable } from '@angular/core';
import { DEFAULT_DIARY_ENTRY_TYPE, DailyRecord } from '../models/daily-record.model';
import { DEFAULT_SLEEP_QUALITY, SLEEP_QUALITY_OPTIONS } from '../models/sleep-quality';

@Injectable({ providedIn: 'root' })
export class SampleDataService {
  createSampleDays(dayCount: number, startDate: Date = new Date()): DailyRecord[] {
    const records: DailyRecord[] = [];
    for (let dayOffset = 0; dayOffset < dayCount; dayOffset++) {
      const date = new Date(startDate);
      date.setDate(startDate.getDate() - dayOffset);
      records.push(this.createSampleRecord(this.dateString(date)));
    }
    return records;
  }

  private createSampleRecord(date: string): DailyRecord {
    const mealTimes = {
      breakfast: '07:30',
      snackMorning: '10:00',
      lunch: '12:30',
      snackAfternoon: '16:00',
      dinner: '19:00',
    } as const;
    const wakeUpTime = this.shiftTime('06:30', this.randomSleepShiftMinutes());
    const bedTime = this.shiftTime('22:30', this.randomSleepShiftMinutes());
    return {
      date,
      needleReplaced: false,
      insulinReplaced: false,
      bloodGlucoseMeasurements: [
        { time: this.shiftTime(mealTimes.breakfast, -10), meal: 'r', mealRelation: 'AC', glucoseLevel: this.randomGlucose(4.5, 8.5) },
        { time: this.shiftTime(mealTimes.breakfast, 75), meal: 'r', mealRelation: 'PC', glucoseLevel: this.randomGlucose(5.5, 10.5) },
        { time: this.shiftTime(mealTimes.lunch, -10), meal: 'e', mealRelation: 'AC', glucoseLevel: this.randomGlucose(4.7, 8.8) },
        { time: this.shiftTime(mealTimes.lunch, 70), meal: 'e', mealRelation: 'PC', glucoseLevel: this.randomGlucose(5.8, 10.8) },
        { time: this.shiftTime(mealTimes.dinner, -10), meal: 'v', mealRelation: 'AC', glucoseLevel: this.randomGlucose(4.8, 9.0) },
        { time: this.shiftTime(mealTimes.dinner, 70), meal: 'v', mealRelation: 'PC', glucoseLevel: this.randomGlucose(5.8, 11.0) },
        { time: '22:30', meal: 'l', mealRelation: '', glucoseLevel: this.randomGlucose(5.2, 9.5) },
      ],
      insulinAdministrations: [
        { time: this.shiftTime(mealTimes.breakfast, -5) },
        { time: this.shiftTime(mealTimes.lunch, -5) },
        { time: this.shiftTime(mealTimes.dinner, -5) },
      ],
      diaryEntries: [
        { time: mealTimes.breakfast, description: 'Reggeli', type: DEFAULT_DIARY_ENTRY_TYPE },
        { time: mealTimes.snackMorning, description: 'Tízórai', type: DEFAULT_DIARY_ENTRY_TYPE },
        { time: mealTimes.lunch, description: 'Ebéd', type: DEFAULT_DIARY_ENTRY_TYPE },
        { time: mealTimes.snackAfternoon, description: 'Uzsonna', type: DEFAULT_DIARY_ENTRY_TYPE },
        { time: mealTimes.dinner, description: 'Vacsora', type: DEFAULT_DIARY_ENTRY_TYPE },
      ],
      medicines: [
        { time: '07:00', description: 'Gyógyszer' },
        { time: '19:30', description: 'Gyógyszer' },
      ],
      sleep: {
        wakeUpTime,
        bedTime,
        quality: this.randomSleepQuality(),
      },
    };
  }

  private shiftTime(time: string, minutesDelta: number): string {
    const [hour, minute] = time.split(':').map(Number);
    const total = hour * 60 + minute + minutesDelta;
    const wrapped = ((total % 1440) + 1440) % 1440;
    const nextHour = Math.floor(wrapped / 60);
    const nextMinute = wrapped % 60;
    return `${String(nextHour).padStart(2, '0')}:${String(nextMinute).padStart(2, '0')}`;
  }

  private randomGlucose(min: number, max: number): number {
    const value = min + Math.random() * (max - min);
    return Math.round(value * 10) / 10;
  }

  private randomSleepShiftMinutes(): number {
    const magnitude = Math.random() < 0.5 ? 60 : 120;
    const sign = Math.random() < 0.5 ? -1 : 1;
    return sign * magnitude;
  }

  private randomSleepQuality() {
    const pick = SLEEP_QUALITY_OPTIONS[Math.floor(Math.random() * SLEEP_QUALITY_OPTIONS.length)];
    return pick?.value ?? DEFAULT_SLEEP_QUALITY;
  }

  private dateString(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}

import {
  colorGrade,
  effectivePfund,
  gradeFromPfund,
  gradeLabel,
  gradeRangeLabel,
} from '@/features/monitoring/domain/honeyColor';
import { parseReading } from '@/features/monitoring/data/readingParser';
import { evaluateReading, interpretation, parameterOf } from '@/features/monitoring/domain/qualityEvaluation';

describe('Pfund chart', () => {
  test.each([
    [0, 'Water White'],
    [8, 'Water White'],
    [8.01, 'Extra White'],
    [12, 'Extra White'],
    [17, 'Extra White'],
    [17.01, 'White'],
    [34, 'White'],
    [34.01, 'Extra Light Amber'],
    [50, 'Extra Light Amber'],
    [50.01, 'Light Amber'],
    [85, 'Light Amber'],
    [85.01, 'Amber'],
    [114, 'Amber'],
    [114.01, 'Dark Amber'],
    [200, 'Dark Amber'],
  ])('%s mm is %s', (pfund, label) => {
    expect(gradeLabel(gradeFromPfund(pfund))).toBe(label);
  });

  test('chart labels make the shared cutoffs and open-ended last band explicit', () => {
    expect(gradeRangeLabel('waterWhite')).toBe('0–8 mm');
    expect(gradeRangeLabel('extraWhite')).toBe('>8–17 mm');
    expect(gradeRangeLabel('darkAmber')).toBe('Above 114 mm');
  });
});

describe('colour reading precedence', () => {
  test('measured Pfund overrides a conflicting device label', () => {
    const color = { pfund: 12, label: 'Amber', red: 40, green: 30, blue: 20 };
    expect(effectivePfund(color)).toBe(12);
    expect(colorGrade(color)).toBe('extraWhite');
  });

  test('keeps label-only firmware support ahead of provisional RGB estimates', () => {
    expect(colorGrade({ label: 'extra_white', red: 40, green: 30, blue: 20 })).toBe('extraWhite');
    expect(colorGrade({ label: 'Extra White' })).toBe('extraWhite');
    expect(colorGrade({ red: 255, green: 255, blue: 255 })).toBe('waterWhite');
    expect(colorGrade({})).toBeNull();
  });

  test.each([
    { color: 12 },
    { colour: { mm: 17 } },
    { color_pfund: 12 },
    { color: { pfund: 12, classification: 'Amber' } },
  ])('interprets the received Pfund reading as Extra White: %j', (packet) => {
    const reading = parseReading(JSON.stringify(packet))!;
    const result = parameterOf(evaluateReading(reading), 'color')!;
    expect(interpretation(result)).toBe('Classified as Extra White.');
  });
});

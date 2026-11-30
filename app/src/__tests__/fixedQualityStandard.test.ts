import { readActiveStandard } from '@/features/settings/application/standardStore';
import { decodeResults, encodeResults, resultFromEvaluation } from '@/features/monitoring/domain/batch';
import { evaluateReading, parameterOf } from '@/features/monitoring/domain/qualityEvaluation';
import { copySpec, specOf, withSpec } from '@/features/monitoring/domain/qualitySpec';
import { makeReading } from '@/features/monitoring/domain/sensorReading';

test('accepted ranges and grading cannot be mutated for any live parameter', () => {
  const standard = readActiveStandard();

  for (const spec of standard.specs) {
    const original = { ...spec };
    expect(Reflect.set(spec, 'min', -100)).toBe(false);
    expect(Reflect.set(spec, 'max', 1000)).toBe(false);
    expect(Reflect.set(spec, 'warnMin', -200)).toBe(false);
    expect(Reflect.set(spec, 'warnMax', 2000)).toBe(false);
    expect(Reflect.set(spec, 'rated', !spec.rated)).toBe(false);
    expect(spec).toEqual(original);
  }

  expect(Reflect.set(standard, 'specs', [])).toBe(false);
  expect(Reflect.set(standard.specs, 'length', 0)).toBe(false);
});

test('a historical edited range stays on its record without changing new assessments', () => {
  const standard = readActiveStandard();
  const historical = withSpec(standard, copySpec(specOf(standard, 'ph'), {
    min: 4.5, max: 5, clearWarnMin: true, clearWarnMax: true, source: 'operatorEdited',
  }));
  const reading = makeReading({ recordedAt: new Date('2026-11-29T04:00:00Z'), ph: 3.85 });
  const oldResult = parameterOf(evaluateReading(reading, historical), 'ph')!;
  const archived = decodeResults(encodeResults([resultFromEvaluation(oldResult)]));

  expect(archived[0]).toMatchObject({ min: 4.5, max: 5, status: 'outOfRange' });
  expect(parameterOf(evaluateReading(reading, readActiveStandard()), 'ph')!.status).toBe('acceptable');
  expect(specOf(readActiveStandard(), 'ph')).toMatchObject({ min: 3.7, max: 4, rated: true });
});

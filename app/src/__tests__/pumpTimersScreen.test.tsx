import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { usePumpTimerStore } from '@/features/settings/application/pumpTimerStore';
import { PumpTimersScreen } from '@/features/settings/presentation/PumpTimersScreen';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn() }) }));
jest.mock('@/core/components/Icon', () => ({ Icon: () => null }));
jest.mock('@/features/monitoring/application/monitoringStore', () => ({
  useMonitoringStore: (select: (state: { cycle: { phase: string } }) => unknown) =>
    select({ cycle: { phase: 'idle' } }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  usePumpTimerStore.setState({ timers: [60, 60, 60, 60], loaded: true });
});

async function openEditor() {
  await render(<PumpTimersScreen />);
  await fireEvent.press(screen.getByText('Pump 1'));
}

async function enterCustom(minutes: string, seconds: string) {
  await fireEvent.press(screen.getByRole('button', { name: 'Custom' }));
  await fireEvent.changeText(screen.getByLabelText('Custom minutes'), minutes);
  await fireEvent.changeText(screen.getByLabelText('Custom seconds'), seconds);
}

test('the 30-minute preset saves exactly 1800 seconds for the selected pump', async () => {
  await openEditor();
  await fireEvent.press(screen.getByRole('button', { name: '30 min' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(usePumpTimerStore.getState().timers).toEqual([1800, 60, 60, 60]);
  await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalledWith(
    'qualihive.settings.pump_timers', '[1800,60,60,60]',
  ));
});

test('custom minutes and seconds are saved and restored when the editor reopens', async () => {
  await openEditor();
  await enterCustom('7', '25');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(usePumpTimerStore.getState().timers).toEqual([445, 60, 60, 60]);
  await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalledWith(
    'qualihive.settings.pump_timers', '[445,60,60,60]',
  ));
  await fireEvent.press(screen.getByText('Pump 1'));
  expect(screen.getByLabelText('Custom minutes')).toHaveDisplayValue('7');
  expect(screen.getByLabelText('Custom seconds')).toHaveDisplayValue('25');
});

test.each([
  ['0', '0'], ['0', '4'], ['120', '1'], ['121', '0'],
  ['1', '60'], ['-1', '30'], ['1.5', '0'], ['abc', '0'],
])('invalid custom time %s minutes %s seconds cannot be saved', async (minutes, seconds) => {
  await openEditor();
  await enterCustom(minutes, seconds);
  const save = screen.getByRole('button', { name: 'Save' });
  expect(save).toBeDisabled();
  await fireEvent.press(save);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  expect(usePumpTimerStore.getState().timers).toEqual([60, 60, 60, 60]);
});

test.each([['0', '5', 5], ['120', '0', 7200]])(
  'custom time accepts the boundary of %s minutes %s seconds', async (minutes, seconds, expected) => {
    await openEditor();
    await enterCustom(minutes, seconds);
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(usePumpTimerStore.getState().timers[0]).toBe(expected);
  },
);

test('a preset can replace an invalid custom entry', async () => {
  await openEditor();
  await enterCustom('0', '0');
  await fireEvent.press(screen.getByRole('button', { name: '30 min' }));
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(usePumpTimerStore.getState().timers[0]).toBe(1800);
});

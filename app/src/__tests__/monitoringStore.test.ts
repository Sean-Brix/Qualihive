import { useMonitoringStore } from '@/features/monitoring/application/monitoringStore';
import { batchSession } from '@/features/monitoring/application/services';
import { BleSensorTransport } from '@/features/monitoring/data/transport/bleSensorTransport';
import { DISCONNECTED, type SensorTransport } from '@/features/monitoring/data/transport/sensorTransport';
import { makeReading } from '@/features/monitoring/domain/sensorReading';
import { evaluateReading } from '@/features/monitoring/domain/qualityEvaluation';
import { DEFAULT_STANDARD } from '@/features/monitoring/domain/qualitySpec';

jest.mock('@/features/monitoring/data/transport/bleSensorTransport', () => ({
  BleSensorTransport: jest.fn(),
}));
jest.mock('@/features/settings/application/pumpTimerStore', () => ({ readPumpTimers: jest.fn() }));
jest.mock('@/features/monitoring/application/services', () => ({
  batchSession: { restore: jest.fn().mockResolvedValue(undefined), handle: jest.fn().mockResolvedValue(undefined) },
  alertRepository: {}, batchRepository: {}, readingRepository: {},
}));

let ble: SensorTransport;

beforeEach(() => {
  jest.clearAllMocks();
  ble = {
    status: DISCONNECTED, discovered: [],
    onStatus: jest.fn(() => jest.fn()),
    onReading: jest.fn(() => jest.fn()),
    onDiscovered: jest.fn(() => jest.fn()),
    startScan: jest.fn().mockResolvedValue(undefined),
    stopScan: jest.fn().mockResolvedValue(undefined),
    connect: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn().mockResolvedValue(undefined),
    send: jest.fn(), dispose: jest.fn().mockResolvedValue(undefined),
  };
  jest.mocked(BleSensorTransport).mockImplementation(() => ble as BleSensorTransport);
  useMonitoringStore.setState({
    transport: null, status: DISCONNECTED, discovered: [], liveReading: null, busy: false, error: null,
  });
});

test('every screen reuses the same Bluetooth manager and subscriptions', () => {
  const first = useMonitoringStore.getState().ensureTransport();
  const second = useMonitoringStore.getState().ensureTransport();

  expect(first).toBe(ble);
  expect(second).toBe(first);
  expect(BleSensorTransport).toHaveBeenCalledTimes(1);
  expect(ble.onStatus).toHaveBeenCalledTimes(1);
  expect(ble.onReading).toHaveBeenCalledTimes(1);
  expect(ble.onDiscovered).toHaveBeenCalledTimes(1);
});

test('scanning discovers Bluetooth devices and connects through the same transport', async () => {
  await useMonitoringStore.getState().scan();
  const device = { id: 'esp32', name: 'Qualihive machine', rssi: -45 };
  const discovered = jest.mocked(ble.onDiscovered).mock.calls[0][0];
  discovered([device]);
  expect(useMonitoringStore.getState().discovered).toEqual([device]);

  await useMonitoringStore.getState().connect(device);
  expect(ble.startScan).toHaveBeenCalledTimes(1);
  expect(ble.connect).toHaveBeenCalledWith(device);
  expect(BleSensorTransport).toHaveBeenCalledTimes(1);
  expect(useMonitoringStore.getState()).toMatchObject({ busy: false, error: null });
});

test('a failed scan reports its error and a retry can succeed', async () => {
  jest.mocked(ble.startScan).mockRejectedValueOnce(new Error('Turn on Bluetooth.'));

  await useMonitoringStore.getState().scan();
  expect(useMonitoringStore.getState()).toMatchObject({ busy: false, error: 'Turn on Bluetooth.' });

  await useMonitoringStore.getState().scan();
  expect(ble.startScan).toHaveBeenCalledTimes(2);
  expect(useMonitoringStore.getState()).toMatchObject({ busy: false, error: null });
});

test('the first reading appears immediately even while SQLite is still writing', async () => {
  let finish!: () => void;
  const reading = makeReading({ recordedAt: new Date(), ph: 3.82 });
  jest.mocked(batchSession.handle).mockReturnValueOnce(new Promise((resolve) => {
    finish = () => resolve(evaluateReading(reading, DEFAULT_STANDARD));
  }));
  useMonitoringStore.getState().ensureTransport();
  const receive = jest.mocked(ble.onReading).mock.calls[0][0];
  receive(reading);
  expect(useMonitoringStore.getState().liveReading).toEqual(reading);
  // Let the queued persistence work start, then release it for later tests.
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(batchSession.handle).toHaveBeenCalledWith(reading, { openOnActivity: true });
  finish();
});

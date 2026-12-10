import { BleManager, State, type Device, type Subscription } from 'react-native-ble-plx';

import { bytesToBase64 } from '@/core/utils/base64';
import { ensureBlePermissions } from '@/features/monitoring/data/transport/blePermissions';
import {
  BleSensorTransport,
  NORDIC_UART_SERVICE,
  NORDIC_UART_TX_CHARACTERISTIC,
} from '@/features/monitoring/data/transport/bleSensorTransport';

jest.mock('react-native-ble-plx', () => ({
  BleManager: jest.fn(),
  State: {
    Unknown: 'Unknown', Resetting: 'Resetting', Unsupported: 'Unsupported',
    Unauthorized: 'Unauthorized', PoweredOff: 'PoweredOff', PoweredOn: 'PoweredOn',
  },
}));
jest.mock('@/features/monitoring/data/transport/blePermissions', () => ({
  ensureBlePermissions: jest.fn(),
}));

const descriptor = { id: 'test-machine', name: 'Qualihive', rssi: -50 };
const permissions = jest.mocked(ensureBlePermissions);

function setup(initialState = State.PoweredOn) {
  let state = initialState;
  const listeners = new Set<(state: State) => void>();
  const characteristic = {
    uuid: NORDIC_UART_TX_CHARACTERISTIC, serviceUUID: NORDIC_UART_SERVICE,
    isNotifiable: true, isIndicatable: false,
    isWritableWithResponse: false, isWritableWithoutResponse: false,
  };
  const device = {
    id: descriptor.id, mtu: 23,
    discoverAllServicesAndCharacteristics: jest.fn().mockResolvedValue(undefined),
    services: jest.fn().mockResolvedValue([{
      uuid: NORDIC_UART_SERVICE,
      characteristics: jest.fn().mockResolvedValue([characteristic]),
    }]),
  };
  const manager = {
    state: jest.fn(async () => state),
    onStateChange: jest.fn((listener: (state: State) => void, emitCurrent: boolean): Subscription => {
      listeners.add(listener);
      if (emitCurrent) listener(state);
      return { remove: () => { listeners.delete(listener); } };
    }),
    startDeviceScan: jest.fn().mockResolvedValue(undefined),
    stopDeviceScan: jest.fn().mockResolvedValue(undefined),
    connectToDevice: jest.fn().mockResolvedValue(device),
    cancelDeviceConnection: jest.fn().mockResolvedValue(undefined),
    onDeviceDisconnected: jest.fn().mockReturnValue({ remove: jest.fn() }),
    monitorCharacteristicForDevice: jest.fn().mockReturnValue({ remove: jest.fn() }),
    destroy: jest.fn().mockResolvedValue(undefined),
  };
  const transport = new BleSensorTransport({ manager: manager as unknown as BleManager });
  return {
    transport, manager, device, characteristic,
    changeState(next: State) {
      state = next;
      for (const listener of [...listeners]) listener(next);
    },
  };
}

beforeEach(() => {
  jest.useFakeTimers();
  permissions.mockReset().mockResolvedValue(true);
});
afterEach(() => { jest.useRealTimers(); });

test('checks the adapter after permission is granted, so a first scan starts immediately', async () => {
  const { transport, manager, changeState } = setup(State.Unauthorized);
  permissions.mockImplementationOnce(async () => { changeState(State.PoweredOn); return true; });
  const scan = transport.startScan();
  await jest.advanceTimersByTimeAsync(0);
  expect(manager.startDeviceScan).toHaveBeenCalledTimes(1);
  expect(transport.status.state).toBe('scanning');
  await transport.stopScan();
  await scan;
  await transport.dispose();
});

test('waits for the adapter to finish initializing', async () => {
  const { transport, manager, changeState } = setup(State.Unknown);
  const scan = transport.startScan();
  await jest.advanceTimersByTimeAsync(0);
  expect(manager.startDeviceScan).not.toHaveBeenCalled();
  changeState(State.PoweredOn);
  await jest.advanceTimersByTimeAsync(0);
  expect(manager.startDeviceScan).toHaveBeenCalledTimes(1);
  await transport.stopScan();
  await scan;
  await transport.dispose();
});

test('an adapter that never initializes reports a bounded failure', async () => {
  const { transport, manager } = setup(State.Unknown);
  const scan = transport.startScan();
  await jest.advanceTimersByTimeAsync(5_000);
  await scan;
  expect(manager.startDeviceScan).not.toHaveBeenCalled();
  expect(transport.status.message).toContain('still starting');
  await transport.dispose();
});

test('a denied permission never starts the native scan', async () => {
  const { transport, manager } = setup();
  permissions.mockResolvedValueOnce(false);
  await transport.startScan();
  expect(manager.startDeviceScan).not.toHaveBeenCalled();
  expect(transport.status.message).toContain('permission denied');
  await transport.dispose();
});

test('a rejected scan startup reports the error and releases the scan', async () => {
  const { transport, manager } = setup();
  manager.startDeviceScan.mockRejectedValueOnce(new Error('Location services disabled'));
  await transport.startScan();
  expect(transport.status).toMatchObject({ state: 'error', message: 'Location services disabled' });
  expect(manager.stopDeviceScan).toHaveBeenCalledTimes(1);
  await transport.dispose();
});

test('devices are discovered and selecting one stops scanning before connecting', async () => {
  const { transport, manager } = setup();
  const scan = transport.startScan();
  await jest.advanceTimersByTimeAsync(0);
  const callback = manager.startDeviceScan.mock.calls[0][2];
  callback(null, { ...descriptor, localName: null });
  expect(transport.discovered).toEqual([descriptor]);
  await transport.connect(descriptor);
  await scan;
  expect(manager.stopDeviceScan.mock.invocationCallOrder[0]).toBeLessThan(
    manager.connectToDevice.mock.invocationCallOrder[0],
  );
  expect(transport.status.state).toBe('connected');
  await transport.dispose();
});

test('service discovery failure closes the partially established connection', async () => {
  const { transport, manager, device } = setup();
  device.discoverAllServicesAndCharacteristics.mockRejectedValueOnce(new Error('Discovery failed'));
  await transport.connect(descriptor);
  expect(manager.cancelDeviceConnection).toHaveBeenCalledWith(descriptor.id);
  expect(transport.status.state).toBe('error');
  expect(transport.status.message).toContain('Discovering the sensor service: Discovery failed');
  await transport.dispose();
});

test('a disconnect during discovery cannot later report a connected machine', async () => {
  const { transport, device } = setup();
  let finish!: () => void;
  device.discoverAllServicesAndCharacteristics.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
  const connecting = transport.connect(descriptor);
  await jest.advanceTimersByTimeAsync(0);
  await transport.disconnect();
  finish();
  await connecting;
  expect(transport.status.state).toBe('disconnected');
  await transport.dispose();
});

test('canceling while the radio connects closes the late connection', async () => {
  const { transport, manager, device } = setup();
  let finish!: (value: Device) => void;
  manager.connectToDevice.mockReturnValueOnce(new Promise<Device>((resolve) => { finish = resolve; }));
  const connecting = transport.connect(descriptor);
  await jest.advanceTimersByTimeAsync(0);
  await transport.disconnect();
  finish(device as unknown as Device);
  await connecting;
  expect(manager.cancelDeviceConnection).toHaveBeenCalledWith(descriptor.id);
  expect(transport.status.state).toBe('disconnected');
  await transport.dispose();
});

test('repeated connect taps share one native connection instead of canceling each other', async () => {
  const { transport, manager } = setup();
  const first = transport.connect(descriptor);
  const second = transport.connect(descriptor);
  expect(second).toBe(first);
  await Promise.all([first, second]);
  expect(manager.connectToDevice).toHaveBeenCalledTimes(1);
  expect(manager.connectToDevice).toHaveBeenCalledWith(descriptor.id, { timeout: 30_000 });
  expect(transport.status.state).toBe('connected');
  await transport.dispose();
});

test('connection errors retain the setup phase and native failure details', async () => {
  const { transport, manager } = setup();
  const error = Object.assign(new Error('Operation was cancelled'), {
    errorCode: 2, androidErrorCode: 133, reason: 'GATT setup failed',
  });
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  manager.connectToDevice.mockRejectedValueOnce(error);
  await transport.connect(descriptor);
  expect(transport.status.state).toBe('error');
  expect(transport.status.message).toContain('Connecting to the device: Operation was cancelled');
  expect(transport.status.message).toContain('BLE 2, Android 133');
  expect(transport.status.message).toContain('GATT setup failed');
  warning.mockRestore();
  await transport.dispose();
});

test('delivers the simulator packet split into default 20-byte BLE notifications', async () => {
  const { transport, manager } = setup();
  const receive = jest.fn();
  transport.onReading(receive);
  await transport.connect(descriptor);
  const notify = manager.monitorCharacteristicForDevice.mock.calls[0][3];
  const packet = JSON.stringify({
    type: 'sensor_update', ph: 3.82, moisture_percent: 23.4, temperature_c: 29.7,
    conductivity_ms_cm: 1.71, turbidity_ntu: 8, weight_kg: 1.83, flow_l_min: 0.8,
    color: { r: 215, g: 142, b: 56, classification: 'Amber' }, stage: 'IDLE', machine_status: 'READY',
  });
  const bytes = new TextEncoder().encode(packet + '\n');
  for (let start = 0; start < bytes.length; start += 20) {
    notify(null, { value: bytesToBase64(bytes.slice(start, start + 20)) });
  }
  expect(receive).toHaveBeenCalledTimes(1);
  expect(receive).toHaveBeenCalledWith(expect.objectContaining({
    ph: 3.82, temperatureC: 29.7, electricalConductivity: 1.71,
    weightKg: 1.83, deviceId: descriptor.id, deviceName: descriptor.name,
  }));
  await jest.advanceTimersByTimeAsync(10_000);
  expect(transport.status.message).toBeNull();
  await transport.dispose();
});

test('delivers complete firmware JSON without requiring a newline', async () => {
  const { transport, manager } = setup();
  const receive = jest.fn();
  transport.onReading(receive);
  await transport.connect(descriptor);
  const notify = manager.monitorCharacteristicForDevice.mock.calls[0][3];
  notify(null, { value: bytesToBase64(new TextEncoder().encode('{"ph":3.82}')) });
  expect(receive).toHaveBeenCalledWith(expect.objectContaining({ ph: 3.82 }));
  await transport.dispose();
});

test('a Windows system indication cannot masquerade as a sensor connection', async () => {
  const { transport, manager, device, characteristic } = setup();
  device.services.mockResolvedValueOnce([{
    uuid: '00001801-0000-1000-8000-00805f9b34fb',
    characteristics: jest.fn().mockResolvedValue([{
      ...characteristic, uuid: '00002a05-0000-1000-8000-00805f9b34fb', isIndicatable: true,
    }]),
  }]);
  await transport.connect(descriptor);
  expect(transport.status.state).toBe('error');
  expect(transport.status.message).toContain('no sensor notification service');
  expect(manager.monitorCharacteristicForDevice).not.toHaveBeenCalled();
  await transport.dispose();
});

test('custom UART services skip system indications and still receive readings', async () => {
  const { transport, manager, device, characteristic } = setup();
  const custom = { ...characteristic, uuid: '0000ffe1-0000-1000-8000-00805f9b34fb', serviceUUID: '0000ffe0-0000-1000-8000-00805f9b34fb' };
  device.services.mockResolvedValue([
    { uuid: '1801', characteristics: jest.fn().mockResolvedValue([{ ...characteristic, isIndicatable: true }]) },
    { uuid: custom.serviceUUID, characteristics: jest.fn().mockResolvedValue([custom]) },
  ]);
  await transport.connect(descriptor);
  expect(manager.monitorCharacteristicForDevice).toHaveBeenCalledWith(
    descriptor.id, custom.serviceUUID, custom.uuid, expect.any(Function),
  );
  expect(transport.status.state).toBe('connected');
  await transport.dispose();
});

test('a silent connection explains that no notifications have arrived', async () => {
  const { transport } = setup();
  await transport.connect(descriptor);
  await jest.advanceTimersByTimeAsync(10_000);
  expect(transport.status).toMatchObject({ state: 'connected', message: expect.stringContaining('no sensor data has arrived') });
  await transport.dispose();
});

test('partial notifications explain that the reading is incomplete', async () => {
  const { transport, manager } = setup();
  await transport.connect(descriptor);
  const notify = manager.monitorCharacteristicForDevice.mock.calls[0][3];
  notify(null, { value: bytesToBase64(new TextEncoder().encode('{"ph":3.')) });
  await jest.advanceTimersByTimeAsync(10_000);
  expect(transport.status.message).toContain('incomplete or truncated');
  await transport.dispose();
});

test('invalid packets are explained and a later valid packet clears the message', async () => {
  const { transport, manager } = setup();
  await transport.connect(descriptor);
  const notify = manager.monitorCharacteristicForDevice.mock.calls[0][3];
  notify(null, { value: bytesToBase64(new TextEncoder().encode('{"unrecognised":true}\n')) });
  expect(transport.status.message).toContain('no recognised sensor reading');
  notify(null, { value: bytesToBase64(new TextEncoder().encode('{"ph":3.82}\n')) });
  expect(transport.status.message).toBeNull();
  await transport.dispose();
});

test('acknowledgements sharing the sensor stream do not flag a working feed', async () => {
  const { transport, manager } = setup();
  await transport.connect(descriptor);
  const notify = manager.monitorCharacteristicForDevice.mock.calls[0][3];
  notify(null, { value: bytesToBase64(new TextEncoder().encode('{"ph":3.82}\n{"type":"ack"}\n')) });
  expect(transport.status.message).toBeNull();
  await transport.dispose();
});

test('a late callback from a disconnected device cannot supply the next reading', async () => {
  const { transport, manager } = setup();
  const receive = jest.fn();
  transport.onReading(receive);
  await transport.connect(descriptor);
  const notify = manager.monitorCharacteristicForDevice.mock.calls[0][3];
  await transport.disconnect();
  notify(null, { value: bytesToBase64(new TextEncoder().encode('{"ph":3.82}\n')) });
  await jest.advanceTimersByTimeAsync(10_000);
  expect(receive).not.toHaveBeenCalled();
  expect(transport.status.state).toBe('disconnected');
  await transport.dispose();
});

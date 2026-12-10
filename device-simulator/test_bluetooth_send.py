import asyncio
import queue
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from qualihive_device import BlePeripheral, GattCommunicationStatus


class BluetoothSendTests(unittest.IsolatedAsyncioTestCase):
    def peripheral(self, limits=(20,)):
        ble = BlePeripheral.__new__(BlePeripheral)
        ble.events = queue.Queue()
        ble.send_lock = asyncio.Lock()
        ble.tx = Mock()
        ble.tx.subscribed_clients = [
            SimpleNamespace(max_notification_size=limit, session=SimpleNamespace(max_pdu_size=517))
            for limit in limits
        ]
        self.chunks = []

        async def notify(data):
            self.chunks.append(data)
            await asyncio.sleep(0)  # Let another Send once / auto-send run.
            return [SimpleNamespace(
                status=GattCommunicationStatus.SUCCESS, bytes_sent=len(data), protocol_error=None,
            ) for _ in limits]

        ble.tx.notify_value_async = AsyncMock(side_effect=notify)
        return ble

    def writer(self):
        writer = Mock()
        writer.write_bytes.side_effect = lambda data: setattr(writer, 'data', data)
        writer.detach_buffer.side_effect = lambda: writer.data
        return writer

    async def test_uses_actual_notification_limit_instead_of_session_pdu(self):
        ble = self.peripheral((20, 80))
        packet = '{"type":"sensor_update","ph":3.82,"temperature_c":29.7}'
        with patch('qualihive_device.DataWriter', side_effect=self.writer):
            self.assertEqual(await ble.send(packet), 2)
        self.assertTrue(all(len(chunk) <= 20 for chunk in self.chunks))
        self.assertEqual(b''.join(self.chunks), (packet + '\n').encode())

    async def test_overlapping_sends_never_interleave_json_fragments(self):
        ble = self.peripheral((5,))
        with patch('qualihive_device.DataWriter', side_effect=self.writer):
            await asyncio.gather(ble.send('{"ph":3.82}'), ble.send('{"ph":3.95}'))
        self.assertEqual(b''.join(self.chunks), b'{"ph":3.82}\n{"ph":3.95}\n')

    async def test_windows_delivery_failure_is_not_reported_as_sent(self):
        ble = self.peripheral()
        ble.tx.notify_value_async.side_effect = None
        ble.tx.notify_value_async.return_value = [SimpleNamespace(
            status=GattCommunicationStatus.UNREACHABLE, protocol_error=None,
        )]
        with patch('qualihive_device.DataWriter', side_effect=self.writer):
            with self.assertRaisesRegex(RuntimeError, 'UNREACHABLE'):
                await ble.send('{"ph":3.82}')

    async def test_truncated_notification_is_not_reported_as_sent(self):
        ble = self.peripheral()
        ble.tx.notify_value_async.side_effect = None
        ble.tx.notify_value_async.return_value = [SimpleNamespace(
            status=GattCommunicationStatus.SUCCESS, bytes_sent=4,
        )]
        with patch('qualihive_device.DataWriter', side_effect=self.writer):
            with self.assertRaisesRegex(RuntimeError, 'truncated: 4/12'):
                await ble.send('{"ph":3.82}')

    async def test_lost_subscription_mid_packet_is_not_reported_as_sent(self):
        ble = self.peripheral()
        ble.tx.notify_value_async = AsyncMock(return_value=[])
        with patch('qualihive_device.DataWriter', side_effect=self.writer):
            with self.assertRaisesRegex(RuntimeError, 'subscription changed'):
                await ble.send('{"ph":3.82}')

    async def test_no_subscriber_does_not_attempt_a_notification(self):
        ble = self.peripheral(())
        self.assertEqual(await ble.send('{"ph":3.82}'), 0)
        ble.tx.notify_value_async.assert_not_awaited()


if __name__ == '__main__':
    unittest.main()

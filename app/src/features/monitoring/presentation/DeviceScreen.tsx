import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/core/components/Button';
import { Icon } from '@/core/components/Icon';
import { ListTile } from '@/core/components/ListTile';
import { AppBar, Screen, useBottomPadding } from '@/core/components/Screen';
import { Text } from '@/core/components/Text';
import { showToast } from '@/core/components/Toast';
import { radii } from '@/core/theme/theme';
import { useTheme } from '@/core/theme/useTheme';

import { useMonitoringStore } from '../application/monitoringStore';
import {
  deviceDisplayName,
  isConnected,
  transportLabel,
  type TransportStatus,
} from '../data/transport/sensorTransport';
import { ConnectionPill } from './widgets/ConnectionPill';

/** Scan for a Bluetooth LE machine and connect. */
export function DeviceScreen() {
  const { scheme } = useTheme();
  const status = useMonitoringStore((s) => s.status);
  const devices = useMonitoringStore((s) => s.discovered);
  const error = useMonitoringStore((s) => s.error);
  const clearError = useMonitoringStore((s) => s.clearError);
  const scan = useMonitoringStore((s) => s.scan);
  const stopScan = useMonitoringStore((s) => s.stopScan);
  const connect = useMonitoringStore((s) => s.connect);
  const disconnect = useMonitoringStore((s) => s.disconnect);
  const bottom = useBottomPadding(32);

  useEffect(() => {
    if (error != null) {
      showToast(error);
      clearError();
    }
  }, [error, clearError]);

  const scanning = status.state === 'scanning';

  return (
    <Screen>
      <AppBar title="Machine connection" back actions={<ConnectionPill status={status} />} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom }]}>
        <Text variant="bodySmall" color={scheme.onSurfaceVariant}>
          Connect here to the machine’s Bluetooth LE device. On Android 11 and older, turn on
          Location as well as Bluetooth before scanning.
        </Text>
        <View style={{ height: 20 }} />

        {isConnected(status) ? (
          <ConnectedCard status={status} onDisconnect={() => void disconnect()} />
        ) : (
          <Button
            label={scanning ? 'Stop scanning' : 'Scan for devices'}
            icon={scanning ? 'stop' : 'bluetooth-searching'}
            disabled={status.state === 'connecting'}
            onPress={() => void (scanning ? stopScan() : scan())}
          />
        )}
        {(status.state === 'unavailable' || status.state === 'error') && (
          <Text variant="bodyMedium" color={scheme.error} style={{ marginTop: 12 }}>
            {status.message ?? transportLabel(status)}
          </Text>
        )}

        <View style={{ height: 24 }} />
        <Text variant="titleSmall" weight="600">
          Found
        </Text>
        <View style={{ height: 4 }} />
        {devices.length === 0 ? (
          <Text variant="bodyMedium" color={scheme.onSurfaceVariant} style={{ paddingVertical: 24 }}>
            {scanning ? 'Scanning…' : 'No devices yet. Run a scan.'}
          </Text>
        ) : (
          devices.map((device) => (
            <ListTile
              key={device.id}
              paddingHorizontal={0}
              leading={<Icon name="memory" size={24} color={scheme.onSurfaceVariant} />}
              title={deviceDisplayName(device)}
              subtitle={device.id}
              trailing={
                device.rssi === 0 ? undefined : (
                  <Text variant="bodySmall" color={scheme.onSurfaceVariant}>
                    {device.rssi} dBm
                  </Text>
                )
              }
              disabled={status.state === 'connecting' || isConnected(status)}
              onPress={() => void connect(device)}
            />
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

function ConnectedCard({ status, onDisconnect }: { status: TransportStatus; onDisconnect: () => void }) {
  const { scheme } = useTheme();
  return (
    <View style={[styles.connected, { backgroundColor: scheme.surfaceContainerHighest }]}>
      <View style={{ flex: 1 }}>
        <Text variant="titleMedium">
          {status.device ? deviceDisplayName(status.device) : 'Connected'}
        </Text>
        {status.device && (
          <Text variant="bodySmall" color={scheme.onSurfaceVariant}>
            {status.device.id}
          </Text>
        )}
        {status.message && (
          <Text variant="bodySmall" color={scheme.onSurfaceVariant} style={{ marginTop: 8 }}>
            {status.message}
          </Text>
        )}
      </View>
      <Button variant="outlined" compact label="Disconnect" onPress={onDisconnect} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 8 },
  connected: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: radii.md,
  },
});

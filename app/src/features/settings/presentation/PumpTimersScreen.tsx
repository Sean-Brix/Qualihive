import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { Button, IconButton } from '@/core/components/Button';
import { Card } from '@/core/components/Card';
import { FilterChip } from '@/core/components/Chips';
import { Icon } from '@/core/components/Icon';
import { InfoPanel } from '@/core/components/Misc';
import { AppBar, Screen, useBottomPadding } from '@/core/components/Screen';
import { Sheet } from '@/core/components/Sheet';
import { Text } from '@/core/components/Text';
import { TextField } from '@/core/components/TextField';
import { showToast } from '@/core/components/Toast';
import { alpha } from '@/core/theme/theme';
import { useTheme } from '@/core/theme/useTheme';
import { formatSpan } from '@/core/utils/dates';
import { useMonitoringStore } from '@/features/monitoring/application/monitoringStore';
import {
  DEFAULT_PUMP_SECONDS,
  MANUAL_PUMP_SECONDS,
  MAX_PUMP_SECONDS,
  MIN_PUMP_SECONDS,
  PUMPS,
  cycleSeconds,
  pumpLabel,
  pumpRoute,
  timerFor,
  type PumpNumber,
} from '@/features/monitoring/domain/pumpCycle';

import { usePumpTimerStore, usePumpTimers } from '../application/pumpTimerStore';

/** One-tap lengths for the editor, in seconds. */
const PRESETS: readonly number[] = [30, 60, 120, 300, 600, 900, 1200, 1500, 1800];

/**
 * How long each of the four pumps runs.
 *
 * When a cycle starts, pump 1 runs for its time, then pump 2, 3 and 4 in
 * turn. Skip on Home moves on early; nothing here can make a pump run longer
 * than its time.
 */
export function PumpTimersScreen() {
  const { scheme } = useTheme();
  const timers = usePumpTimers();
  const setTimer = usePumpTimerStore((s) => s.setTimer);
  const resetAll = usePumpTimerStore((s) => s.resetAll);
  const cycleRunning = useMonitoringStore((s) => s.cycle.phase === 'running');
  const bottom = useBottomPadding(32);
  const [editing, setEditing] = useState<PumpNumber | null>(null);

  const save = (pump: PumpNumber, seconds: number) => {
    setEditing(null);
    setTimer(pump, seconds).catch(() => showToast('Could not save the timer.'));
  };

  const confirmResetAll = () => {
    Alert.alert(
      'Restore default times?',
      `Every pump goes back to ${formatSpan(DEFAULT_PUMP_SECONDS)}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          onPress: () => void resetAll().catch(() => showToast('Could not reset the timers.')),
        },
      ],
    );
  };

  return (
    <Screen>
      <AppBar
        title="Pump timers"
        back
        actions={<IconButton icon="restart-alt" accessibilityLabel="Restore defaults" onPress={confirmResetAll} />}
      />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom }]}>
        <InfoPanel icon="timer">
          <Text variant="bodySmall" color={scheme.onSurfaceVariant}>
            When a cycle starts, pump 1 runs for its time, then pump 2, 3 and 4 in turn. Skip on Home
            ends the cycle&apos;s pump early and moves straight on to the next. These times are for the
            cycle: a pump switched on by hand on Home runs until you switch it off, for up to{' '}
            {formatSpan(MANUAL_PUMP_SECONDS)}.
          </Text>
        </InfoPanel>
        {cycleRunning && (
          <InfoPanel icon="info-outline" style={{ marginTop: 10 }}>
            A cycle is running. It keeps the times it started with; changes here apply from the next
            cycle.
          </InfoPanel>
        )}
        <View style={{ height: 18 }} />

        {PUMPS.map((pump) => (
          <View key={pump} style={{ marginBottom: 10 }}>
            <TimerTile pump={pump} seconds={timerFor(timers, pump)} onPress={() => setEditing(pump)} />
          </View>
        ))}

        <View style={[styles.total, { borderColor: scheme.outlineVariant }]}>
          <Text variant="bodyMedium" color={scheme.onSurfaceVariant} style={{ flex: 1 }}>
            Full cycle
          </Text>
          <Text variant="titleMedium" weight="700">
            {formatSpan(cycleSeconds(timers))}
          </Text>
        </View>
      </ScrollView>

      <Sheet visible={editing != null} onClose={() => setEditing(null)} scroll>
        {editing != null && (
          <TimerEditor
            key={editing}
            pump={editing}
            seconds={timerFor(timers, editing)}
            onSave={(seconds) => save(editing, seconds)}
          />
        )}
      </Sheet>
    </Screen>
  );
}

function TimerTile({ pump, seconds, onPress }: { pump: PumpNumber; seconds: number; onPress: () => void }) {
  const { scheme } = useTheme();
  return (
    <Card onPress={onPress}>
      <View style={styles.tile}>
        <View style={[styles.badge, { backgroundColor: alpha(scheme.primaryContainer, 0.85) }]}>
          <Text variant="labelLarge" weight="800" color={scheme.onPrimaryContainer}>
            {pump}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="titleSmall" weight="600">
            {pumpLabel(pump)}
          </Text>
          <Text variant="bodySmall" color={scheme.onSurfaceVariant}>
            {pumpRoute(pump)}
          </Text>
        </View>
        <Text variant="titleMedium" weight="700">
          {formatSpan(seconds)}
        </Text>
        <Icon name="chevron-right" size={24} color={scheme.outline} />
      </View>
    </Card>
  );
}

function TimerEditor({
  pump,
  seconds,
  onSave,
}: {
  pump: PumpNumber;
  seconds: number;
  onSave: (seconds: number) => void;
}) {
  const { scheme } = useTheme();
  const [preset, setPreset] = useState(seconds);
  const [custom, setCustom] = useState(!PRESETS.includes(seconds));
  const [minutes, setMinutes] = useState(String(Math.floor(seconds / 60)));
  const [remainder, setRemainder] = useState(String(seconds % 60));
  const wholeNumbers = /^\d*$/.test(minutes.trim()) && /^\d*$/.test(remainder.trim());
  const customSeconds = Number(minutes) * 60 + Number(remainder);
  const error = !wholeNumbers
    ? 'Use whole minutes and seconds.'
    : Number(remainder) > 59
      ? 'Seconds must be between 0 and 59.'
      : customSeconds < MIN_PUMP_SECONDS || customSeconds > MAX_PUMP_SECONDS
        ? `Choose a time from ${formatSpan(MIN_PUMP_SECONDS)} to ${formatSpan(MAX_PUMP_SECONDS)}.`
        : null;
  const total = custom ? customSeconds : preset;
  const valid = !custom || error == null;

  const selectPreset = (value: number) => {
    setPreset(value);
    setCustom(false);
    setMinutes(String(Math.floor(value / 60)));
    setRemainder(String(value % 60));
  };

  return (
    <View style={styles.editor}>
      <Text variant="titleLarge" weight="700">
        {pumpLabel(pump)}
      </Text>
      <Text variant="bodySmall" color={scheme.onSurfaceVariant} style={{ marginTop: 4 }}>
        {pumpRoute(pump)}. How long it runs before the cycle moves on to the next pump.
      </Text>

      <View style={styles.presets}>
        {PRESETS.map((value) => (
          <FilterChip key={value} label={formatSpan(value)} selected={!custom && preset === value} onPress={() => selectPreset(value)} />
        ))}
        <FilterChip label="Custom" selected={custom} onPress={() => setCustom(true)} />
      </View>

      {custom && (
        <View style={{ marginTop: 18 }}>
          <View style={styles.customFields}>
            <TextField
              label="Minutes"
              accessibilityLabel="Custom minutes"
              value={minutes}
              onChangeText={setMinutes}
              keyboardType="number-pad"
              selectTextOnFocus
              style={styles.timeField}
            />
            <TextField
              label="Seconds"
              accessibilityLabel="Custom seconds"
              value={remainder}
              onChangeText={setRemainder}
              keyboardType="number-pad"
              selectTextOnFocus
              style={styles.timeField}
            />
          </View>
          <Text variant="bodySmall" color={error ? scheme.error : scheme.onSurfaceVariant} style={{ marginTop: 8 }}>
            {error ?? `${formatSpan(MIN_PUMP_SECONDS)} to ${formatSpan(MAX_PUMP_SECONDS)} per pump.`}
          </Text>
        </View>
      )}
      {valid && (
        <Text variant="bodySmall" color={scheme.onSurfaceVariant} style={{ marginTop: 16 }}>
          Selected time: {formatSpan(total)}
        </Text>
      )}

      <View style={styles.actions}>
        <Button variant="text" label="Restore default" onPress={() => onSave(DEFAULT_PUMP_SECONDS)} />
        <View style={{ flex: 1 }} />
        <Button label="Save" disabled={!valid} onPress={() => { if (valid) onSave(total); }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 12 },
  tile: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  badge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  total: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  editor: { paddingHorizontal: 20, paddingBottom: 8 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 18 },
  customFields: { flexDirection: 'row', gap: 12 },
  timeField: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: 24 },
});

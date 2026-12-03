import { ScrollView, StyleSheet, View } from 'react-native';

import { Card } from '@/core/components/Card';
import { Icon } from '@/core/components/Icon';
import { InfoPanel } from '@/core/components/Misc';
import { AppBar, Screen, useBottomPadding } from '@/core/components/Screen';
import { Text } from '@/core/components/Text';
import { useTheme } from '@/core/theme/useTheme';
import {
  isProvisional,
  rangeLabel,
  thresholdSourceLabel,
  toleranceLabel,
  type ParameterSpec,
} from '@/features/monitoring/domain/qualitySpec';
import { parameterIcon } from '@/features/monitoring/presentation/widgets/qualityColors';

import { useActiveStandard } from '../application/standardStore';

/** The fixed reference values used for every new assessment. */
export function ThresholdsScreen() {
  const { scheme } = useTheme();
  const standard = useActiveStandard();
  const bottom = useBottomPadding(32);

  return (
    <Screen>
      <AppBar title="Reference values" back />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom }]}>
        <View style={styles.heading}>
          <Icon name="lock-outline" size={18} color={scheme.primary} />
          <Text variant="titleSmall" weight="700" color={scheme.primary}>
            Fixed standard ranges
          </Text>
        </View>
        <Text variant="bodySmall" color={scheme.onSurfaceVariant} style={{ marginBottom: 16 }}>
          These reference values are fixed and cannot be changed in the app.
        </Text>
        <InfoPanel>
          A reading inside the accepted range passes. Outside it but inside the tolerance band raises
          a warning; beyond the tolerance band the batch is reported as outside the selected quality
          parameters.
        </InfoPanel>
        <View style={{ height: 18 }} />
        {standard.specs.map((spec) => (
          <View key={spec.parameter} style={{ marginBottom: 10 }}>
            <ThresholdTile spec={spec} />
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

function ThresholdTile({ spec }: { spec: ParameterSpec }) {
  const { scheme } = useTheme();
  const tolerance = toleranceLabel(spec);
  const provisional = isProvisional(spec);

  return (
    <Card>
      <View style={styles.tile}>
        <Icon name={parameterIcon(spec.parameter)} size={20} color={scheme.onSurfaceVariant} />
        <View style={{ flex: 1 }}>
          <View style={styles.tileTitle}>
            <Text variant="titleSmall" weight="600" style={{ flex: 1 }}>
              {spec.label}
            </Text>
            {provisional && (
              <Icon name="help-outline" size={16} color={scheme.error} accessibilityLabel="Awaiting researcher approval" />
            )}
          </View>
          <Text variant="bodySmall" style={{ marginTop: 4 }}>
            {spec.rated ? `Accepted ${rangeLabel(spec)}` : 'Recorded but not graded'}
          </Text>
          {tolerance != null && (
            <Text variant="labelSmall" color={scheme.onSurfaceVariant}>
              Tolerance {tolerance}
            </Text>
          )}
          {!provisional && (
            <Text variant="labelSmall" color={scheme.onSurfaceVariant} style={{ marginTop: 2 }}>
              {thresholdSourceLabel(spec.source)}
            </Text>
          )}
        </View>
        <Icon name="lock-outline" size={18} color={scheme.outline} accessibilityLabel="Read-only" />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  tile: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  tileTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});

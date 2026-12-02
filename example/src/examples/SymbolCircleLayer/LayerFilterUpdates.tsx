import React from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';
import { CircleLayer, MapView, ShapeSource } from '@rnmapbox/maps';

import { type ExampleWithMetadata } from '../common/ExampleMetadata'; // exclude-from-example-doc

type Shape = React.ComponentProps<typeof ShapeSource>['shape'];

// 36 points per layer, 6 of each name A–F.
const NAMES = ['A', 'B', 'C', 'D', 'E', 'F'];
const points = (west: number): Shape => ({
  type: 'FeatureCollection',
  features: Array.from({ length: 36 }, (_, i) => ({
    type: 'Feature',
    properties: { name: NAMES[i % NAMES.length] },
    geometry: {
      type: 'Point',
      coordinates: [west + (i % 6) * 2, -5 + Math.floor(i / 6) * 2],
    },
  })),
});

const circleColor = [
  'match',
  ['get', 'name'],
  'A',
  '#e6194b',
  'B',
  '#f58231',
  'C',
  '#3cb44b',
  'D',
  '#4363d8',
  'E',
  '#911eb4',
  '#888888',
];

// The style defines `style-circles`: the layer is "existing" for rnmapbox.
const styleJSON = JSON.stringify({
  version: 8,
  center: [0, 0],
  zoom: 3,
  sources: { points: { type: 'geojson', data: points(-13) } },
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#f4f1ea' },
    },
    {
      id: 'style-circles',
      type: 'circle',
      source: 'points',
      paint: { 'circle-radius': 8, 'circle-color': circleColor },
    },
  ],
});

const rnPoints = points(3);

type FilterExpression = NonNullable<
  React.ComponentProps<typeof CircleLayer>['filter']
>;

type Scenario = {
  label: string;
  filter: FilterExpression | undefined;
  expected: number;
};

const SCENARIOS: Scenario[] = [
  {
    label: 'Filter: A only',
    filter: ['==', ['get', 'name'], 'A'],
    expected: 6,
  },
  { label: 'Filter: undefined', filter: undefined, expected: 36 },
  {
    label: 'Filter: constant true',
    filter: ['boolean', true] as unknown as FilterExpression,
    expected: 36,
  },
  {
    label: 'Filter: constant ==',
    filter: ['==', ['to-number', '1'], 1],
    expected: 36,
  },
  {
    label: 'Filter: in [A, B]',
    filter: ['in', ['get', 'name'], ['literal', ['A', 'B']]],
    expected: 12,
  },
];

const LAYERS = [
  { id: 'style-circles', label: 'style layer (existing)' },
  { id: 'rn-circles', label: 'React layer (ShapeSource)' },
];

const LayerFilterUpdates = () => {
  const map = React.useRef<MapView>(null);
  const [mapKey, setMapKey] = React.useState(0);
  const [scenario, setScenario] = React.useState<Scenario | undefined>();
  const [counts, setCounts] = React.useState<
    Record<string, number | undefined>
  >({});

  const filter = scenario?.filter;
  const expected = scenario?.expected ?? 36;

  const refreshCounts = React.useCallback(async () => {
    const next: Record<string, number> = {};
    for (const layer of LAYERS) {
      const result = await map.current?.queryRenderedFeaturesInRect(
        [],
        [],
        [layer.id],
      );
      next[layer.id] = result?.features.length ?? 0;
    }
    setCounts(next);
  }, []);

  // A filter change that fails natively doesn't re-render the map, so
  // onMapIdle alone isn't enough: re-query after every change.
  React.useEffect(() => {
    setCounts({});
    const timer = setTimeout(refreshCounts, 1500);
    return () => clearTimeout(timer);
  }, [scenario, mapKey, refreshCounts]);

  return (
    <View style={styles.container}>
      <MapView
        key={mapKey}
        ref={map}
        style={styles.map}
        styleJSON={styleJSON}
        scaleBarEnabled={false}
        onMapIdle={refreshCounts}
      >
        <CircleLayer id="style-circles" existing filter={filter} />
        <ShapeSource id="rn-points" shape={rnPoints}>
          <CircleLayer
            id="rn-circles"
            filter={filter}
            style={{
              circleRadius: 8,
              circleColor: circleColor as never,
              circleStrokeWidth: 2,
              circleStrokeColor: '#000000',
            }}
          />
        </ShapeSource>
      </MapView>

      <View style={styles.panel}>
        <Text style={styles.mono} testID="filter-prop">
          filter prop:{' '}
          {filter === undefined ? 'undefined' : JSON.stringify(filter)}
        </Text>
        {LAYERS.map((layer) => {
          const count = counts[layer.id];
          const ok = count === expected;
          return (
            <Text key={layer.id} style={styles.mono}>
              {count === undefined ? '… ' : ok ? 'OK ' : 'BUG'} {layer.label}:{' '}
              {count ?? '?'} drawn, expected {expected}
            </Text>
          );
        })}
        <View style={styles.buttons}>
          {SCENARIOS.map((s) => (
            <Button
              key={s.label}
              title={s.label}
              accessibilityLabel={s.label}
              onPress={() => setScenario(s)}
            />
          ))}
          <Button
            title="Reset map"
            accessibilityLabel="Reset map"
            onPress={() => {
              setScenario(undefined);
              setMapKey((k) => k + 1);
            }}
          />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  panel: { padding: 8, backgroundColor: 'white' },
  mono: { fontFamily: 'Menlo', fontSize: 11, marginBottom: 2 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap' },
});

export default LayerFilterUpdates;

/* end-example-doc */

const metadata: ExampleWithMetadata['metadata'] = {
  title: 'Layer filter updates (iOS bug repro)',
  tags: ['CircleLayer', 'CircleLayer#filter', 'CircleLayer#existing'],
  docs: `
Changes the \`filter\` of a style-defined layer (\`existing\`) and of a React-created layer, then counts the features drawn with \`queryRenderedFeaturesInRect\`.

Left: \`style-circles\`, defined in the style. Right: \`rn-circles\`, created with a \`ShapeSource\`. Each has 36 points, 6 of each name A–F.
`,
  excludeFromPercy: true,
};

(LayerFilterUpdates as unknown as ExampleWithMetadata).metadata = metadata;

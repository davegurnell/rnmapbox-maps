# iOS: after a constant filter such as ["boolean", true], later layer updates fail with "Expected to decode Array<Any> but found bool"

Full write-up, with screenshots, of a bug report for [rnmapbox/maps](https://github.com/rnmapbox/maps). The related report is [ISSUE1.md](ISSUE1.md). The repro screen is [`example/src/examples/SymbolCircleLayer/LayerFilterUpdates.tsx`](../example/src/examples/SymbolCircleLayer/LayerFilterUpdates.tsx) in this branch (Symbol/CircleLayer → "Layer filter updates (iOS bug repro)" in the example app).

Screenshots whose names contain `TMP` come from a run with temporary extra buttons (e.g. "TMP match all"). Those buttons aren't in the committed screen; each one set the filter shown in the text.

## Mapbox Version

11.33.0

## React Native Version

0.84.1

## Platform

iOS

## `@rnmapbox/maps` version

10.3.19 (`main` at 4a96f5b4)

## Standalone component to reproduce

The shape of the problem:

```javascript
const [filter, setFilter] = useState(['boolean', true]);

<ShapeSource id="points" shape={points}>
  <CircleLayer id="circles" filter={filter} />
</ShapeSource>

// Later:
setFilter(['in', ['get', 'name'], ['literal', ['A', 'B']]]); // iOS: never applied; error logged
```

The full repro is a screen in the example app, [`LayerFilterUpdates.tsx`](../example/src/examples/SymbolCircleLayer/LayerFilterUpdates.tsx), under Symbol/CircleLayer → "Layer filter updates (iOS bug repro)". It uses an inline `styleJSON` and needs no network or token.

It gives the same `filter` prop to two layers, each with 36 points (6 each named A–F):
- `style-circles` is defined in the style and used with `existing`.
- `rn-circles` is created by React with a `ShapeSource`.

The screen counts what each layer draws with `queryRenderedFeaturesInRect` and shows it next to the expected count.


## Observed behavior and steps to reproduce

1. Tap **Reset map**.
2. Tap **Filter: A only**. Both layers draw 6. Correct.
3. Tap **Filter: constant true** (`["boolean", true]`). Both layers draw 36. Correct.
4. Tap **Filter: in [A, B]**. Both layers still draw 36 (expected 12), and this is logged for each layer:

```
ERROR  Mapbox [error] updateLayer CircleLayer.style-circles The data couldn’t be read because it isn’t in the correct format. [RootCodingKeys(stringValue: "filter", intValue: nil)] Expected to decode Array<Any> but found bool instead.
ERROR  Mapbox [error] updateLayer CircleLayer.rn-circles The data couldn’t be read because it isn’t in the correct format. [RootCodingKeys(stringValue: "filter", intValue: nil)] Expected to decode Array<Any> but found bool instead.
```

<p><img src="ISSUE2/bug2-boolean-1-Filter-A-only.png" width="250"> <img src="ISSUE2/bug2-boolean-2-Filter-constant-true.png" width="250"> <img src="ISSUE2/bug2-boolean-3-Filter-in-A-B.png" width="250"></p>

What we saw:
- It affects both the `existing` layer and the React-created layer.
- **Filter: constant ==** (`["==", ["to-number", "1"], 1]`) fails the same way ([1](ISSUE2/bug2-eq-1-Filter-A-only.png), [2](ISSUE2/bug2-eq-2-Filter-constant.png), [3](ISSUE2/bug2-eq-3-Filter-in-A-B.png)).
- So do `['all', true]` and `['all']` ([1](ISSUE2/maint-all-bool-3-Filter-in-A-B.png), [2](ISSUE2/maint-all-empty-3-Filter-in-A-B.png)). That matters because [#2478](https://github.com/rnmapbox/maps/issues/2478) suggests an `['all', …]` filter as the way to reset a filter on iOS (see [ISSUE1.md](ISSUE1.md)).
- It happens without a previous filter too. Starting from a fresh map, constant true → in [A, B] → A only draws 36 every time, and every change logs the error ([1](ISSUE2/bug2-fresh-1-Filter-constant-true.png), [2](ISSUE2/bug2-fresh-2-Filter-in-A-B.png), [3](ISSUE2/bug2-fresh-3-Filter-A-only.png)). The layer stays stuck until the map is remounted.
- The React-created layer logs the error once in step 3, straight after the constant filter is applied, though it still draws correctly. The `existing` layer doesn't. The React layer is the only one with a `style` prop, so this is probably the style re-apply that runs on each render ([`RNMBXLayer.swift#L23-L32`](https://github.com/rnmapbox/maps/blob/4a96f5b4509808ed4d89b8a28924c30f1dffae93/ios/RNMBX/RNMBXLayer.swift#L23-L32)) failing the same way. We haven't checked separately whether style updates fail too.

Changing between real filters works: **A only** → **in [A, B]** draws 6, then 12 ([1](ISSUE2/control-1-Filter-A-only.png), [2](ISSUE2/control-2-Filter-in-A-B.png)).

We found this in an Expo app that highlights search results by changing the `filter` of an `existing` CircleLayer from a server-provided style. Versions there: @rnmapbox/maps 10.3.5, MapboxMaps 11.23.1, Expo SDK 57, React Native 0.86.2. The versions above are from the repro: the example app on `main`, iOS 26.2 simulator, Xcode 27.2. We haven't tested Android.

## Expected behavior

The new filter is applied and both layers draw 12, as `setFilter` does in mapbox-gl-js. `["boolean", true]` is a valid filter, so it shouldn't break later updates to the layer.

## Notes / preliminary analysis

Mapbox core works out a constant filter once and stores the result, so reading the layer back gives `"filter": true`. The error confirms this: at coding path `filter` the decoder "found bool".

rnmapbox applies every layer change with MapboxMaps' `StyleManager.updateLayer(withId:type:update:)`. That method reads the layer's current properties, decodes them into a typed layer, runs the update closure, and writes the result back. Decoding fails on the bool, so the closure never runs:

1. A filter change runs `optionsChanged()` ([`RNMBXLayer.swift#L288-L293`](https://github.com/rnmapbox/maps/blob/4a96f5b4509808ed4d89b8a28924c30f1dffae93/ios/RNMBX/RNMBXLayer.swift#L288-L293)), then `loggedApply` ([`#L164-L168`](https://github.com/rnmapbox/maps/blob/4a96f5b4509808ed4d89b8a28924c30f1dffae93/ios/RNMBX/RNMBXLayer.swift#L164-L168)), which adds the `updateLayer CircleLayer.<id>` prefix to the log.
2. `apply(style:)` calls `style.updateLayer(withId: id, type: LayerType.self)` ([`LayerPropsCommon.codepart-swift.ejs#L41-L50`](https://github.com/rnmapbox/maps/blob/4a96f5b4509808ed4d89b8a28924c30f1dffae93/ios/RNMBX/codeparts/LayerPropsCommon.codepart-swift.ejs#L41-L50); e.g. [`RNMBXCircleLayer.swift#L62-L71`](https://github.com/rnmapbox/maps/blob/4a96f5b4509808ed4d89b8a28924c30f1dffae93/ios/RNMBX/RNMBXCircleLayer.swift#L62-L71)). Its closure replaces the whole layer with rnmapbox's cached copy, so it never uses the decoded old layer.
3. In mapbox-maps-ios 11.33.0, [`StyleManager.swift#L193-L199`](https://github.com/mapbox/mapbox-maps-ios/blob/11.33.0/Sources/MapboxMaps/Style/StyleManager.swift#L193-L199) calls [`resolveUpdatedLayerProperties` (#L220-L225)](https://github.com/mapbox/mapbox-maps-ios/blob/11.33.0/Sources/MapboxMaps/Style/StyleManager.swift#L220-L225), which runs `var layer = try T(jsonObject: oldLayerProperties)`. This is the v11 equivalent of [v10.16.4 `Style.swift#L168`](https://github.com/mapbox/mapbox-maps-ios/blob/v10.16.4/Sources/MapboxMaps/Style/Style.swift#L168).
4. That decodes with `JSONDecoder` ([`Layer.swift#L24-L27`](https://github.com/mapbox/mapbox-maps-ios/blob/11.33.0/Sources/MapboxMaps/Style/Layer.swift#L24-L27)), then `decodeIfPresent(Exp.self, forKey: .filter)` ([`CircleLayer.swift#L188`](https://github.com/mapbox/mapbox-maps-ios/blob/11.33.0/Sources/MapboxMaps/Style/Generated/Layers/CircleLayer.swift#L188)). `Exp.init(from:)` starts with `decoder.unkeyedContainer()` ([`Expression.swift#L90-L91`](https://github.com/mapbox/mapbox-maps-ios/blob/11.33.0/Sources/MapboxMaps/Style/Types/Expression.swift#L90-L91)), which throws for a bare `true`.

So the decode failure itself is in mapbox-maps-ios: `Exp` can't decode the boolean filter that core hands back. Steps 3–4 are the same in 11.23.1, 11.33.0 and 11.36.0 (latest). rnmapbox hits it because every update goes through that read-decode-write round trip, even though rnmapbox discards the decoded layer.

This has come up before: [#2477](https://github.com/rnmapbox/maps/issues/2477) shows the same error with a number (`Expected to decode Array<Any> but found a number instead`, on an `existing` LineLayer). [#2478](https://github.com/rnmapbox/maps/issues/2478) closed it by changing how iOS clears filters; it didn't change the read-decode path. Upstream, [mapbox/mapbox-maps-ios#268](https://github.com/mapbox/mapbox-maps-ios/issues/268) and [mapbox/mapbox-maps-ios#577](https://github.com/mapbox/mapbox-maps-ios/issues/577) were the same kind of failure for other layer properties. We found no upstream report about filters.

A fix in rnmapbox could write the cached layer's properties without decoding the current ones first, e.g. with `style.setLayerProperties(for:properties:)`, or set `filter` with `setLayerProperty`.

**Workaround:** don't use a constant filter. For "match everything", use a filter that reads a feature property, so it can't be reduced to a constant:

```javascript
filter={['!', ['has', 'some_property_no_feature_has']]}
```

In the repro this works on both layers with no errors: A only (6) → match-all (36) → in [A, B] (12) → match-all (36) (screenshots [1](ISSUE2/workaround-1-Filter-A-only.png), [2](ISSUE2/workaround-2-TMP-match-all.png), [3](ISSUE2/workaround-3-Filter-in-A-B.png), [4](ISSUE2/workaround-4-TMP-match-all.png)). Avoid `['==', '1', '1']`: it's read as a legacy filter and matches nothing ([screenshot](ISSUE2/legacy-1-TMP-legacy.png)).

Once a layer is stuck, only remounting the map fixed it in the repro. We didn't try remounting just the layer. In the end we redesigned so that we never change the filter on the style's layer. We hide that layer with `visibility: 'none'` and draw search results on separate layers that we add and remove.

## Additional links and references

- Repro branch: https://github.com/davegurnell/rnmapbox-maps/tree/repro/ios-layer-filter-updates
- [ISSUE1.md](ISSUE1.md): a filter can't be cleared on iOS
- [#2477](https://github.com/rnmapbox/maps/issues/2477), [#2478](https://github.com/rnmapbox/maps/issues/2478): the same decode error, with a number
- Same code path, different bug: [#4268](https://github.com/rnmapbox/maps/issues/4268)
- Upstream, same kind of failure for other properties: [mapbox/mapbox-maps-ios#268](https://github.com/mapbox/mapbox-maps-ios/issues/268), [mapbox/mapbox-maps-ios#577](https://github.com/mapbox/mapbox-maps-ios/issues/577)

Happy to submit a PR for this if you'd like one.

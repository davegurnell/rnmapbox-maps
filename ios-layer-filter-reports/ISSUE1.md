# iOS: a layer's filter can't be cleared: undefined is ignored, and the ['all', …] alternatives from #2478 fail

Full write-up, with screenshots, of a bug report for [rnmapbox/maps](https://github.com/rnmapbox/maps). The related report is [ISSUE2.md](ISSUE2.md). The repro screen is [`example/src/examples/SymbolCircleLayer/LayerFilterUpdates.tsx`](../example/src/examples/SymbolCircleLayer/LayerFilterUpdates.tsx) in this branch (Symbol/CircleLayer → "Layer filter updates (iOS bug repro)" in the example app).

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
const [filter, setFilter] = useState(['==', ['get', 'name'], 'A']);

<ShapeSource id="points" shape={points}>
  <CircleLayer id="circles" filter={filter} />
</ShapeSource>

// Later:
setFilter(undefined); // iOS: only "A" features are still drawn
```

The full repro is a screen in the example app, [`LayerFilterUpdates.tsx`](../example/src/examples/SymbolCircleLayer/LayerFilterUpdates.tsx), under Symbol/CircleLayer → "Layer filter updates (iOS bug repro)". It uses an inline `styleJSON` and needs no network or token.

It gives the same `filter` prop to two layers, each with 36 points (6 each named A–F):
- `style-circles` is defined in the style and used with `existing`.
- `rn-circles` is created by React with a `ShapeSource`.

The screen counts what each layer draws with `queryRenderedFeaturesInRect` and shows it next to the expected count.


## Observed behavior and steps to reproduce

1. Tap **Reset map**. Both layers draw 36 points.
2. Tap **Filter: A only**. Both layers draw 6. Correct.
3. Tap **Filter: undefined**. Both layers still draw 6.

```
filter prop: undefined
BUG style layer (existing): 6 drawn, expected 36
BUG React layer (ShapeSource): 6 drawn, expected 36
```

<p><img src="ISSUE1/bug1-1-Filter-A-only.png" width="250"> <img src="ISSUE1/bug1-2-Filter-undefined.png" width="250"></p>

The old filter stays applied on both the `existing` layer and the React-created layer. Nothing is logged.

Changing between two real filters works: **A only** → **in [A, B]** draws 6, then 12 on both layers ([screenshot 1](ISSUE1/control-1-Filter-A-only.png), [screenshot 2](ISSUE1/control-2-Filter-in-A-B.png)).

We found this in an Expo app that highlights search results by changing the `filter` of an `existing` CircleLayer from a server-provided style. Versions there: @rnmapbox/maps 10.3.5, MapboxMaps 11.23.1, Expo SDK 57, React Native 0.86.2. The versions above are from the repro: the example app on `main`, iOS 26.2 simulator, Xcode 27.2. We haven't tested Android.

## Expected behavior

The filter is removed and both layers draw all 36 points, as `map.setFilter(id, undefined)` does in mapbox-gl-js.

Android seems to do this already: once a filter has been set, changing it back to empty replaces it with `all {}` ([`RNMBXLayer.kt#L122-L133`](https://github.com/rnmapbox/maps/blob/4a96f5b4509808ed4d89b8a28924c30f1dffae93/android/src/main/java/com/rnmapbox/rnmbx/components/styles/layers/RNMBXLayer.kt#L122-L133), from [#2651](https://github.com/rnmapbox/maps/issues/2651)). That's from reading the code; we haven't run it on Android.

## Notes / preliminary analysis

**History.** iOS used to clear the filter ([#472](https://github.com/rnmapbox/maps/issues/472), 2019). [#2478](https://github.com/rnmapbox/maps/issues/2478) (2022, fixing [#2477](https://github.com/rnmapbox/maps/issues/2477)) removed that on purpose. Its description says "`nil` on RCTMGLLayer only means that the filter was not touched yet. Use something like `['all', 'true']` expression to change an existing filter to nil/all filter." The concern is valid: an `existing` layer whose `filter` prop was never set mustn't lose the filter its style defines. But that advice doesn't work on iOS today. We tested each variant after **Filter: A only**, on both layers:

| Filter | Result |
|---|---|
| `['all', 'true']` (as written in [#2478](https://github.com/rnmapbox/maps/issues/2478)) | Rejected: `updateLayer CircleLayer.<id> Cannot set layer property: 'filter', error: filter value must be a non empty array`. Still draws 6. |
| `['all', true]` | Draws 36, but core reduces it to the constant `true`, so the next filter change fails with the decode error from [ISSUE2.md](ISSUE2.md). |
| `['all']` (what Android uses to clear) | Same as `['all', true]`. |

Screenshots: [`['all', 'true']`](ISSUE1/maint-all-str-2-TMP-all-str.png); [`['all', true]` then in [A, B]](ISSUE1/maint-all-bool-3-Filter-in-A-B.png); [`['all']` then in [A, B]](ISSUE1/maint-all-empty-3-Filter-in-A-B.png).

So on iOS there's currently no simple way to go from "filtered" back to "unfiltered".

**Where the change is dropped.**

In JS, `undefined` turns into `[]`, and on iOS an empty filter is treated as "no change":

1. [`src/utils/filterUtils.ts#L1-L7`](https://github.com/rnmapbox/maps/blob/4a96f5b4509808ed4d89b8a28924c30f1dffae93/src/utils/filterUtils.ts#L1-L7): `getFilter` returns `[]` for `undefined`. It's called from [`AbstractLayer.tsx#L43`](https://github.com/rnmapbox/maps/blob/4a96f5b4509808ed4d89b8a28924c30f1dffae93/src/components/AbstractLayer.tsx#L43).
2. [`ios/RNMBX/codeparts/LayerPropsCommon.codepart-swift.ejs#L16`](https://github.com/rnmapbox/maps/blob/4a96f5b4509808ed4d89b8a28924c30f1dffae93/ios/RNMBX/codeparts/LayerPropsCommon.codepart-swift.ejs#L16): `if let filter = filter, filter.count > 0 { ... }` has no `else`, so `layer.filter` keeps its old value. Every generated layer has this code, e.g. [`RNMBXCircleLayer.swift#L37`](https://github.com/rnmapbox/maps/blob/4a96f5b4509808ed4d89b8a28924c30f1dffae93/ios/RNMBX/RNMBXCircleLayer.swift#L37).
3. `apply(style:)` ([`codepart#L41-L50`](https://github.com/rnmapbox/maps/blob/4a96f5b4509808ed4d89b8a28924c30f1dffae93/ios/RNMBX/codeparts/LayerPropsCommon.codepart-swift.ejs#L41-L50)) then writes the cached layer, old filter included, back to the style.

The Fabric prop setter also ignores a `nil` filter ([`RNMBXFabricHelpers.h#L80-L83`](https://github.com/rnmapbox/maps/blob/4a96f5b4509808ed4d89b8a28924c30f1dffae93/ios/RNMBX/RNMBXFabricHelpers.h#L80-L83)). It isn't hit today, because JS sends `[]`.

**Possible fix.** Do what Android does, and only clear after a filter has been set, which keeps [#2478](https://github.com/rnmapbox/maps/issues/2478)'s protection for `existing` layers. On iOS, though, clear by setting `filter` to `nil` (removing the property), not to `all {}`: `all {}` is reduced to a constant and triggers the decode bug.

**Workaround:** to show everything, pass a filter that matches every feature instead of `undefined`. It has to read a feature property, so Mapbox can't reduce it to a constant:

```javascript
filter={['!', ['has', 'some_property_no_feature_has']]}
```

In the repro this works on both layers: A only (6) → match-all (36) → in [A, B] (12) → match-all (36) (screenshots [1](ISSUE1/workaround-1-Filter-A-only.png), [2](ISSUE1/workaround-2-TMP-match-all.png), [3](ISSUE1/workaround-3-Filter-in-A-B.png), [4](ISSUE1/workaround-4-TMP-match-all.png)). Two traps:
- A constant such as `['boolean', true]`, `['all', true]` or `['all']` works once, then breaks later updates. That's a separate bug, [ISSUE2.md](ISSUE2.md).
- `['==', '1', '1']` is read as a legacy filter ("property `1` equals `"1"`"), so it matches nothing. The repro draws 0 points ([screenshot](ISSUE1/legacy-1-TMP-legacy.png)). This is documented Mapbox behavior, but easy to hit here.

In the end we redesigned so that we never change the filter on the style's layer. We hide that layer with `visibility: 'none'` and draw search results on separate layers that we add and remove.

## Additional links and references

- Repro branch: https://github.com/davegurnell/rnmapbox-maps/tree/repro/ios-layer-filter-updates
- [#472](https://github.com/rnmapbox/maps/issues/472): iOS clearing added (2019)
- [#2477](https://github.com/rnmapbox/maps/issues/2477), [#2478](https://github.com/rnmapbox/maps/issues/2478): iOS clearing removed (2022), with the `['all', 'true']` advice
- [#2649](https://github.com/rnmapbox/maps/issues/2649), [#2651](https://github.com/rnmapbox/maps/issues/2651): Android clears an emptied filter with `all {}`
- [ISSUE2.md](ISSUE2.md): constant filters break later updates on iOS

Happy to submit a PR for this if you'd like one.

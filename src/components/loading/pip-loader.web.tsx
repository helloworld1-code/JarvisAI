import { View } from 'react-native';

import { DataView } from './data-view';
import { PARTS, RING_DOTS } from './pip-loader-shape';

/**
 * Pip with loading eyes, for the web. The parts' styles are inline and the animations are plain CSS keyed to data-pip
 * (loader-css.ts, in every page's head), so the page the server sends already moves while the app's scripts download,
 * and keeps moving untouched once the app takes the page over. The phone version is pip-loader.tsx.
 */
export function PipLoader() {
  return (
    <DataView dataSet={{ pip: 'loader' }} accessibilityRole="progressbar" accessibilityLabel="Loading" style={PARTS.box}>
      <View style={PARTS.stem} />
      <DataView dataSet={{ pip: 'ball' }} style={PARTS.ball} />
      <View style={PARTS.leftEar} />
      <View style={PARTS.rightEar} />
      <View style={PARTS.head}>
        <View style={PARTS.screen}>
          {RING_DOTS.map((dot) => (
            <DataView key={dot.key} dataSet={{ pip: `dot-${dot.step}` }} style={[PARTS.dot, { left: dot.left, top: dot.top }]} />
          ))}
        </View>
      </View>
    </DataView>
  );
}

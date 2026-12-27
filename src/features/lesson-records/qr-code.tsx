import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
// The QR maths only (no canvas or file code), so it works on phones and the web.
// @ts-expect-error: this file has no type declarations of its own.
import { create } from 'qrcode/lib/core/qrcode';

/** A QR code for `value`, drawn with SVG. Dark on white so every camera reads it. */
export function QrCode({ value, size = 220 }: { value: string; size?: number }) {
  const qr = create(value, { errorCorrectionLevel: 'M' }) as { modules: { size: number; data: Uint8Array } };
  const n = qr.modules.size;
  const margin = 4; // quiet zone, in modules
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (qr.modules.data[y * n + x]) d += `M${x + margin} ${y + margin}h1v1h-1z`;
    }
  }
  const total = n + margin * 2;
  return (
    <View role="img" accessibilityLabel="QR code for the parent to scan" style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={`0 0 ${total} ${total}`}>
        <Rect x={0} y={0} width={total} height={total} fill="#FFFFFF" />
        <Path d={d} fill="#000000" />
      </Svg>
    </View>
  );
}

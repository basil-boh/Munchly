import { Image, type ImageRef } from 'expo-image';
import { useCallback, useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Image as SvgImage } from 'react-native-svg';

type Props = {
  listingId: string;
  imageUrl: string;
  onImageRef: (listingId: string, ref: ImageRef | null) => void;
};

const PIN = 56;
const CX = PIN / 2;
const R_INNER = PIN / 2 - 4;
const R_RING = PIN / 2 - 2;

/**
 * Rasterizes a circular “card” thumbnail (photo + white ring) for expo-maps marker/annotation icons.
 * Uses react-native-svg → toDataURL → expo-image ImageRef.
 */
export function ListingMapPinImageLoader({ listingId, imageUrl, onImageRef }: Props) {
  const svgRef = useRef<Svg | null>(null);
  const genRef = useRef(0);
  const clipId = `lpc-${listingId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const pushRef = useCallback(
    (ref: ImageRef | null) => {
      onImageRef(listingId, ref);
    },
    [listingId, onImageRef]
  );

  const rasterize = useCallback(() => {
    const svg = svgRef.current;
    if (!svg || Platform.OS === 'web') return;
    const gen = genRef.current;
    requestAnimationFrame(() => {
      if (gen !== genRef.current) return;
      svg.toDataURL(
        (base64) => {
          if (gen !== genRef.current) return;
          if (!base64) {
            void fallbackSquare();
            return;
          }
          const uri = `data:image/png;base64,${base64}`;
          void Image.loadAsync(uri, { maxWidth: PIN, maxHeight: PIN })
            .then((ref) => pushRef(ref))
            .catch(() => void fallbackSquare());
        },
        { width: PIN, height: PIN }
      );
    });

    async function fallbackSquare() {
      if (gen !== genRef.current) return;
      try {
        const ref = await Image.loadAsync(imageUrl, { maxWidth: PIN, maxHeight: PIN });
        pushRef(ref);
      } catch {
        pushRef(null);
      }
    }
  }, [imageUrl, pushRef]);

  const onRasterLoaded = useCallback(() => {
    setTimeout(rasterize, 48);
  }, [rasterize]);

  useEffect(() => {
    genRef.current += 1;
    pushRef(null);
    return () => {
      genRef.current += 1;
      pushRef(null);
    };
  }, [listingId, imageUrl, pushRef]);

  if (Platform.OS === 'web') return null;

  return (
    <View style={styles.offscreen} pointerEvents="none" collapsable={false}>
      <Svg ref={svgRef} width={PIN} height={PIN}>
        <Defs>
          <ClipPath id={clipId}>
            <Circle cx={CX} cy={CX} r={R_INNER} />
          </ClipPath>
        </Defs>
        <G clipPath={`url(#${clipId})`}>
          <SvgImage
            width={PIN}
            height={PIN}
            href={imageUrl}
            preserveAspectRatio="xMidYMid slice"
            onLoad={onRasterLoaded}
          />
        </G>
        <Circle cx={CX} cy={CX} r={R_RING} stroke="#FFFFFF" strokeWidth={3} fill="none" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  offscreen: {
    position: 'absolute',
    left: -9999,
    top: 0,
    width: PIN,
    height: PIN,
    opacity: 0,
  },
});

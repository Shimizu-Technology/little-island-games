import type { ViewStyle } from 'react-native';

/** The same 10 pt dots in the board and its lesson. */
export const songDotStyles = {
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: 'rgba(255,248,232,.9)', backgroundColor: 'rgba(16,47,57,.35)' },
  filled: { backgroundColor: '#FFF8E8' },
  guide: { backgroundColor: 'rgba(255,214,90,.6)' },
  lit: { backgroundColor: '#FFD65A', borderColor: '#FFF8E8' },
} satisfies Record<string, ViewStyle>;

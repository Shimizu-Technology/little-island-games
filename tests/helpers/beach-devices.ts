/** Every viewport in the spec's framing table, in both modes, plus the landscape iPad. */
export const BEACH_DEVICES = [
  { label: '375x667', w: 375, h: 667, top: 20, bottom: 0 },
  { label: '390x844', w: 390, h: 844, top: 47, bottom: 34 },
  { label: '430x932', w: 430, h: 932, top: 59, bottom: 34 },
  { label: '744x1133', w: 744, h: 1133, top: 24, bottom: 20 },
  { label: '820x1180', w: 820, h: 1180, top: 24, bottom: 20 },
  { label: '1133x744', w: 1133, h: 744, top: 24, bottom: 20 },
  { label: '667x375', w: 667, h: 375, top: 0, bottom: 0 },
  { label: '844x390', w: 844, h: 390, top: 0, bottom: 21 },
  { label: '932x430', w: 932, h: 430, top: 0, bottom: 21 },
] as const;

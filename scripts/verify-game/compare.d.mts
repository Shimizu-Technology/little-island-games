export declare const POINT: number;
export declare const VISIBLE: number;
export declare const FRAME_LIMIT: number;
export declare function changed(a: Uint8Array, b: Uint8Array): number;
export declare function align(untouched: Uint8Array[], before: Uint8Array[]): number | null;
export declare function response(untouched: Uint8Array[], before: Uint8Array[], after: Uint8Array[]): { aligned: boolean; first: number | null; shares: number[] };

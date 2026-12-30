import { useEffect, useState } from "react";
import { showReef3DFrameMeter } from "./meter";

/** The optional Dev meter must not delay the reef or its Pause sheet when Expo config is unavailable. */
export function useReef3DFrameMeter(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let live = true;
    void import("expo-constants").then(
      ({ default: constants }) => { if (live) setEnabled(showReef3DFrameMeter(constants.expoConfig)); },
      () => { /* No Expo config means the optional meter stays off. */ },
    );
    return () => { live = false; };
  }, []);
  return enabled;
}

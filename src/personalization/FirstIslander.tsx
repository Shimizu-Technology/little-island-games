import React, { useState } from 'react';
import { useSheetsClear } from '../components/sheetPresence';
import { useStore } from '../state/Store';
import { Creator } from './Creator';
import { islanderPromptDue, personFor } from './model';

/**
 * Opens "Make your islander" on the map for a learner who has not made one yet. Closing it without
 * making one ("Make it later") is saved for that learner, so it does not open by itself again.
 */
export function FirstIslander({ allowed }: { allowed: boolean }) {
 const store = useStore(), clear = useSheetsClear(), [open, setOpen] = useState(() => islanderPromptDue(store.save));
 const [expected] = useState(() => ({ learner: store.save.learning?.active ?? 'family', epoch: store.epoch }));
 const close = () => { setOpen(false); if (!personFor(store.save).made) store.islanderLater(expected); };
 return open && allowed && clear ? <Creator onClose={close}/> : null;
}

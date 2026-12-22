// The letter-boundary form of the export guard's name match (scanFile, scripts/export-public.mjs),
// as tests/export-privacy-tree.test.ts checks docs/: a name counts unless a letter touches it.
// Every \b match the guard makes is a match here too. Built only from the guard's split list.
import { privateNames } from '../export-public.mjs';

/** A fresh global, case-insensitive pattern (callers may use it with replace or test). */
export const familyNamePattern = () => new RegExp(`(?<![a-z])(?:${privateNames.join('|')})(?![a-z])`, 'gi');
/** Whether `text` names a family member. Never returns or prints the match. */
export const namesFamilyMember = text => typeof text === 'string' && familyNamePattern().test(text);

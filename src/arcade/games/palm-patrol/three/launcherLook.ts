/**
 * Coco's four launcher and basket designs, as plain colours and names (the family's answer to Q1): one for
 * each star unlock, keyed by the saved outfit id. This file holds constants only, so both the 3D launcher
 * (`launcher.ts`) and the arcade's 2D pictures (`play/pictures.tsx`) draw from the same colours.
 */
import type { OutfitId } from '../../../progress';

export type LauncherDesignId = OutfitId;

export type LauncherDesign = {
  readonly id: LauncherDesignId;
  readonly name: string;
  readonly cart: string;
  readonly cartDeep: string;
  readonly trim: string;
  readonly basket: string;
  readonly basketWeave: string;
  readonly barrel: string;
  readonly barrelBand: string;
  readonly wheel: string;
  readonly hub: string;
};

export const LAUNCHER_DESIGNS: Record<LauncherDesignId, LauncherDesign> = {
  // Woven coconut wood with leaf trim.
  island: { id: 'island', name: 'Island launcher', cart: '#A8743F', cartDeep: '#7A5130', trim: '#5DB147', basket: '#D9A75A', basketWeave: '#A87437', barrel: '#8A5A33', barrelBand: '#E9C57A', wheel: '#6E4A2E', hub: '#E9C57A' },
  // A straw cart under a woven sun-hat canopy with a coral band.
  sunhat: { id: 'sunhat', name: 'Sun-hat basket', cart: '#E8C27A', cartDeep: '#C99A55', trim: '#FF7A66', basket: '#F4D894', basketWeave: '#D2A85E', barrel: '#B98245', barrelBand: '#FF7A66', wheel: '#9A6B3E', hub: '#FFD978' },
  // Grey driftwood planks, a navy trim, a brass compass and a little flag.
  explorer: { id: 'explorer', name: 'Ocean explorer', cart: '#B7A68C', cartDeep: '#8C7B64', trim: '#31466B', basket: '#C9B48E', basketWeave: '#8F7C5E', barrel: '#6F6253', barrelBand: '#D8A845', wheel: '#5B4E42', hub: '#D8A845' },
  // A deep night-blue shell cart with glowing star shells.
  starlight: { id: 'starlight', name: 'Starlight', cart: '#3E3A78', cartDeep: '#2B2858', trim: '#FFE27A', basket: '#6C64B8', basketWeave: '#4A438F', barrel: '#2F2C63', barrelBand: '#9FE6FF', wheel: '#29264F', hub: '#FFE27A' },
};

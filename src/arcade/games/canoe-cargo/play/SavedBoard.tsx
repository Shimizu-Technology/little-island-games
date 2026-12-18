import React from 'react';
import { useStore } from '../../../../state/Store';
import { cargoSettings } from '../../../../state/validation';
import { CargoBoard3D, type CargoBoardProps } from './Board';

/**
 * The 3D board with the family's saved Canoe Cargo settings (CC1.01's `showCargoButtons` and
 * `cargoDragFeel`, read through `cargoSettings` so an older save gets the defaults). The Pause sheet
 * changes them through the store, and the board shows the change when play resumes.
 */
export function CargoSavedBoard(p: CargoBoardProps) {
  const store = useStore();
  const saved = cargoSettings(store.save.settings);
  return <CargoBoard3D {...p} showButtons={saved.showCargoButtons} dragFeel={saved.cargoDragFeel}/>;
}

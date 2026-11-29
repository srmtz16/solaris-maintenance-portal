import type { AdminSystem } from './admin-system';
import type { EnergyReportDetails } from './energy-report-design';

/** Only the installation fields that already belong in the report. */
export type EnergySystemProfile = {
  systemCode: string; client: string; location: string;
  numPanels: number | null; panelPowerW: number | null; equipment: string;
};
export function energySystemProfile(system: AdminSystem): EnergySystemProfile {
  return {systemCode:system.systemCode,client:system.client.fullName,location:system.address,
    numPanels:system.numPanels,panelPowerW:system.panelPowerW,
    equipment:[system.panelBrand,system.inverterModel].filter(Boolean).join(' / ')};
}
export function capacityKwp(value: string): number | null {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*(?:kWp|kW)?\s*$/i.exec(value);
  const number = match ? Number(match[1].replace(',', '.')) : NaN;
  return Number.isFinite(number) && number > 0 ? number : null;
}
export function capacityReference(details: EnergyReportDetails): boolean {
  // Legacy reports explicitly documented this method, but did not store a basis.
  return details.referenceMode === 'capacity' || (!details.referenceMode &&
    /^calculad[oa] por capacidad instalada\.?$/i.test(details.reference.trim()));
}
export function synchronizeReportDetails(
  details: EnergyReportDetails | undefined, profile: EnergySystemProfile, systemCode: string,
): EnergyReportDetails {
  if (profile.systemCode !== systemCode) throw new Error('El expediente no corresponde al reporte.');
  const previous = details ?? {client:'',technician:'',location:'',systemType:'',modules:'',equipment:'',capacity:'',expectedDaily:null,reference:'',referenceMode:'capacity'};
  const currentCapacity = profile.numPanels !== null && profile.panelPowerW !== null &&
    profile.numPanels > 0 && profile.panelPowerW > 0 ? profile.numPanels * profile.panelPowerW / 1000 : null;
  const usesCapacity = capacityReference(previous);
  const originalCapacity = capacityKwp(previous.capacity);
  const basis = previous.referenceBasis ?? (usesCapacity && originalCapacity && previous.expectedDaily && previous.expectedDaily > 0
    ? {capacityKwp:originalCapacity,dailyKwh:previous.expectedDaily} : undefined);
  // Keep the original factor and full precision. Never scale an unrelated manual reference.
  const expectedDaily = usesCapacity
    ? (basis && currentCapacity ? basis.dailyKwh / basis.capacityKwp * currentCapacity : null)
    : previous.expectedDaily;
  return {...previous,client:profile.client,location:profile.location,
    modules:profile.numPanels === null ? '' : String(profile.numPanels),equipment:profile.equipment,
    capacity:currentCapacity === null ? '' : `${Number(currentCapacity.toFixed(6))} kWp`,
    expectedDaily,referenceMode:usesCapacity?'capacity':'manual',referenceBasis:usesCapacity?basis:undefined};
}

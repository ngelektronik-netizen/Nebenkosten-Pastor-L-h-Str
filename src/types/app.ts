export type DistributionKey = 'daire' | 'm2' | 'kisi';

export interface Apartment {
  id: string;
  name: string;
  sqm: number;
  persons: number;
  units: number; // Menge
  accentColor: string;
}

export interface UtilityProvider {
  id: string;
  providerName: string;
  categoryLabel: string;
  bankName: string;
  iban: string;
  kundennummer: string;
}

export interface BuildingConfig {
  address: string;
  city: string;
  activeYear: number;
  apartments: Apartment[];
  providers: UtilityProvider[];
}

export interface CostLineItem {
  id: string;
  label: string;
  amount: number;
  distributionKey: DistributionKey;
}

export interface CellStyleOverride {
  bg?: string;
  text?: string;
  border?: string;
}

export type SettlementMode = 'guthaben' | 'nachzahlung';

export interface NebenkostenYearData {
  year: number;
  monthlyItems: CostLineItem[];
  quarterlyItems: CostLineItem[];
  settlementMode: SettlementMode;
  settlementPersonOverrides: Record<string, number>;
  settlementItems: CostLineItem[];
  cellStyles: Record<string, CellStyleOverride>;
}

export type WasteType =
  | 'restmuell'
  | 'biotonne'
  | 'papiertonne'
  | 'gelber_sack'
  | 'schadstoff';

export interface WasteEvent {
  id: string;
  date: string; // YYYY-MM-DD
  type: WasteType;
  label: string;
  note?: string;
}

export interface CustomHoliday {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  kind: 'feiertag' | 'schulferien';
}

export interface WasteCalendarYearData {
  year: number;
  monthlyAssignments: Record<string, string>; // "01".."12" -> apartmentId
  snowWeeklyAssignments?: Record<string, string>; // "01".."53" -> apartmentId
  snowColor?: string;
  cellStyles?: Record<string, CellStyleOverride>;
  customHolidays: CustomHoliday[];
  sourceLabel: string;
}

export interface AccessRequest {
  uid: string;
  email: string;
  displayName: string;
  apartmentId: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MemberRecord {
  uid: string;
  email: string;
  displayName: string;
  apartmentId: string;
  role: 'member';
  status: 'approved' | 'revoked';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NrwHoliday {
  date: string; // YYYY-MM-DD
  name: string;
}

export interface SchoolHolidayPeriod {
  name: string;
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
}

export interface PrintSelection {
  monthly: boolean;
  providers: boolean;
  quarterly: boolean;
  settlement: boolean;
  wasteMonthly: boolean;
  wasteYearly: boolean;
}

export interface AnalyzedInvoiceResult {
  provider: string;
  category:
    | 'abwasser'
    | 'gas'
    | 'hauptwasser'
    | 'haushaltgebuehr'
    | 'papiertonne'
    | 'restmuell120'
    | 'restmuell240'
    | 'other';
  label: string;
  documentType: 'monthly_abschlag' | 'quarterly' | 'guthaben' | 'nachzahlung';
  amount: number;
  year: number;
  kundennummer: string;
  iban: string;
  billingPeriod: string;
  summary: string;
}

import type {
  Apartment,
  CostLineItem,
  DistributionKey,
} from '../types/app';

export function formatEur(value: number): string {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(value: number, decimals = 2): string {
  return new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function getDistributionLabel(
  key: DistributionKey,
  lang: 'tr' | 'de' = 'tr'
): string {
  if (lang === 'de') {
    switch (key) {
      case 'daire':
        return 'Pro Wohnung';
      case 'm2':
        return 'Nach m²';
      case 'kisi':
        return 'Nach Personen';
    }
  }
  switch (key) {
    case 'daire':
      return 'Daire Başı';
    case 'm2':
      return 'Metrekare (m²)';
    case 'kisi':
      return 'Kişi Sayısı';
  }
}

export function distributeAmount(
  amount: number,
  key: DistributionKey,
  apartments: Apartment[],
  personOverrides?: Record<string, number>
): Record<string, number> {
  const shares: Record<string, number> = {};
  if (apartments.length === 0) return shares;

  const weights = apartments.map((apt) => {
    if (key === 'm2') return Math.max(0, apt.sqm);
    if (key === 'kisi') {
      const p = personOverrides?.[apt.id] ?? apt.persons;
      return Math.max(0, p);
    }
    return Math.max(0, apt.units || 1);
  });

  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  if (totalWeight <= 0) {
    const equal = amount / apartments.length;
    apartments.forEach((apt) => {
      shares[apt.id] = Math.round(equal * 100) / 100;
    });
    return shares;
  }

  apartments.forEach((apt, idx) => {
    const raw = (amount * weights[idx]) / totalWeight;
    shares[apt.id] = Math.round(raw * 100) / 100;
  });

  return shares;
}

export interface ComputedTableRow {
  item: CostLineItem;
  shares: Record<string, number>;
  annualTotal: number;
}

export function computeCostTable(
  items: CostLineItem[],
  apartments: Apartment[],
  personOverrides?: Record<string, number>
) {
  const rows: ComputedTableRow[] = items.map((item) => ({
    item,
    shares: distributeAmount(
      item.amount,
      item.distributionKey,
      apartments,
      personOverrides
    ),
    annualTotal: Math.round(item.amount * 12 * 100) / 100,
  }));

  const totalAmount =
    Math.round(items.reduce((sum, i) => sum + i.amount, 0) * 100) / 100;

  const apartmentTotals: Record<string, number> = {};
  apartments.forEach((apt) => {
    const sum = rows.reduce((acc, r) => acc + (r.shares[apt.id] ?? 0), 0);
    apartmentTotals[apt.id] = Math.round(sum * 100) / 100;
  });

  const totalAnnual =
    Math.round(rows.reduce((sum, r) => sum + r.annualTotal, 0) * 100) / 100;

  return {
    rows,
    totalAmount,
    apartmentTotals,
    totalAnnual,
  };
}

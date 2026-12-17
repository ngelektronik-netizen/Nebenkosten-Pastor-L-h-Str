import React from 'react';
import { Printer, X } from 'lucide-react';
import type { PrintSelection } from '../types/app';
import { type Lang, useT } from '../lib/i18n';
import { MONTH_NAMES_DE, MONTH_NAMES_TR } from '../lib/nrwCalendar';

interface PrintModalProps {
  lang?: Lang;
  selection: PrintSelection;
  selectedYear: number;
  selectedMonth: number;
  onChange: (next: PrintSelection) => void;
  onExecutePrint: () => void;
  onClose: () => void;
}

export const PrintModal: React.FC<PrintModalProps> = ({
  lang = 'tr',
  selection,
  selectedYear,
  selectedMonth,
  onChange,
  onExecutePrint,
  onClose,
}) => {
  const toggle = (key: keyof PrintSelection) =>
    onChange({ ...selection, [key]: !selection[key] });

  const hasAny = Object.values(selection).some(Boolean);
  const de = lang === 'de';
  const t = useT(lang);
  const monthNames = de ? MONTH_NAMES_DE : MONTH_NAMES_TR;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 no-print">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-5 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {de ? 'Druckoptionen' : 'Yazdırma Seçenekleri'}
            </h2>
            <p className="text-xs text-slate-500">
              {de
                ? 'Wählen Sie die Bereiche zum gemeinsamen oder separaten Drucken.'
                : 'Beraber veya ayrı ayrı yazdırmak istediğiniz bölümleri seçin.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick presets */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              onChange({
                monthly: true,
                providers: true,
                quarterly: true,
                settlement: true,
                wasteMonthly: false,
                wasteYearly: false,
              })
            }
            className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
          >
            {de ? 'Alle Nebenkosten zusammen' : 'Tüm Yan Giderler Beraber'}
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                monthly: true,
                providers: true,
                quarterly: false,
                settlement: false,
                wasteMonthly: false,
                wasteYearly: false,
              })
            }
            className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
          >
            {de ? 'Nur Monatlich' : 'Sadece Aylık'}
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                monthly: false,
                providers: false,
                quarterly: true,
                settlement: false,
                wasteMonthly: false,
                wasteYearly: false,
              })
            }
            className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
          >
            {de ? 'Nur 3 Monate' : 'Sadece 3 Aylık'}
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                monthly: false,
                providers: false,
                quarterly: false,
                settlement: true,
                wasteMonthly: false,
                wasteYearly: false,
              })
            }
            className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
          >
            {de
              ? 'Nur Guthaben / Nachzahlung'
              : `Sadece ${t.settlementTitleGuthaben} / ${t.settlementTitleNachzahlung}`}
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                monthly: false,
                providers: false,
                quarterly: false,
                settlement: false,
                wasteMonthly: true,
                wasteYearly: true,
              })
            }
            className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
          >
            {de ? 'Monats- + Jahreskalender' : 'Aylık + Yıllık Çöp Takvimi'}
          </button>
        </div>

        <div className="space-y-2.5 text-sm">
          <div className="text-xs font-semibold text-slate-500">
            {t.navNebenkosten} ({selectedYear})
          </div>
          <label className="flex items-center gap-3 p-2.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
            <input
              type="checkbox"
              checked={selection.monthly}
              onChange={() => toggle('monthly')}
              className="rounded border-slate-300"
            />
            <span>{t.monthlyTitle}</span>
          </label>
          <label className="flex items-center gap-3 p-2.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
            <input
              type="checkbox"
              checked={selection.providers}
              onChange={() => toggle('providers')}
              className="rounded border-slate-300"
            />
            <span>{t.providersTitle}</span>
          </label>
          <label className="flex items-center gap-3 p-2.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
            <input
              type="checkbox"
              checked={selection.quarterly}
              onChange={() => toggle('quarterly')}
              className="rounded border-slate-300"
            />
            <span>
              {t.quarterlyTitle} &amp; {t.quartalZahlTitle}
            </span>
          </label>
          <label className="flex items-center gap-3 p-2.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
            <input
              type="checkbox"
              checked={selection.settlement}
              onChange={() => toggle('settlement')}
              className="rounded border-slate-300"
            />
            <span>
              {t.settlementTitleGuthaben} / {t.settlementTitleNachzahlung}
            </span>
          </label>

          <div className="text-xs font-semibold text-slate-500 pt-2">
            {t.wasteTitle} ({selectedYear})
          </div>
          <label className="flex items-center gap-3 p-2.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
            <input
              type="checkbox"
              checked={selection.wasteMonthly}
              onChange={() => toggle('wasteMonthly')}
              className="rounded border-slate-300"
            />
            <span>
              {t.monthlyView} ({monthNames[selectedMonth - 1]} {selectedYear})
            </span>
          </label>
          <label className="flex items-center gap-3 p-2.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
            <input
              type="checkbox"
              checked={selection.wasteYearly}
              onChange={() => toggle('wasteYearly')}
              className="rounded border-slate-300"
            />
            <span>
              {t.yearlyView} ({t.feiertagLegend} &amp; {t.schulferienLegend})
            </span>
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            disabled={!hasAny}
            onClick={onExecutePrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-40"
          >
            <Printer className="w-3.5 h-3.5" />
            {de ? 'Vorschau & Drucken' : 'Önizle ve Yazdır'}
          </button>
        </div>
      </div>
    </div>
  );
};

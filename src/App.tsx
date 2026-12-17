import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Clock,
  KeyRound,
  LogIn,
  LogOut,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  User,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  PRIMARY_ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isPrimaryAdminEmail,
} from './lib/firebase';
import {
  DEFAULT_BUILDING_CONFIG,
  createDefaultNebenkostenYear,
  createDefaultWasteCalendarYear,
} from './lib/defaults';
import { generateBurscheidScheduleEvents } from './lib/nrwCalendar';
import type {
  AccessRequest,
  BuildingConfig,
  MemberRecord,
  NebenkostenYearData,
  PrintSelection,
  WasteCalendarYearData,
  WasteEvent,
} from './types/app';
import { NebenkostenPage } from './components/NebenkostenPage';
import { WasteCalendarPage } from './components/WasteCalendarPage';
import { MembersAdminPage } from './components/MembersAdminPage';
import { PrintModal } from './components/PrintModal';
import { PrintSheet } from './components/PrintSheet';
import { type Lang, useT } from './lib/i18n';

type ActiveTab = 'nebenkosten' | 'waste' | 'members';

interface UndoSnapshot {
  year: number;
  building: BuildingConfig;
  yearData: NebenkostenYearData;
  calendarData: WasteCalendarYearData;
  wasteEvents: WasteEvent[];
}

interface AdminSettingsDoc {
  uid: string;
  passwordHash: string;
  salt: string;
  enabled: boolean;
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminSettings, setAdminSettings] = useState<AdminSettingsDoc | null>(null);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [adminUnlockInput, setAdminUnlockInput] = useState('');
  const [adminUnlockError, setAdminUnlockError] = useState<string | null>(null);
  const [showFirstAdminPwPrompt, setShowFirstAdminPwPrompt] = useState(false);
  const [firstAdminPw, setFirstAdminPw] = useState('');
  const [firstAdminPwConfirm, setFirstAdminPwConfirm] = useState('');
  const [firstAdminPwMsg, setFirstAdminPwMsg] = useState<string | null>(null);

  const [memberRecord, setMemberRecord] = useState<MemberRecord | null>(null);
  const [myRequest, setMyRequest] = useState<AccessRequest | null>(null);
  const [roleLoading, setRoleLoading] = useState(true);

  const [lang, setLang] = useState<Lang>(() => {
    if (typeof window === 'undefined') return 'tr';
    return localStorage.getItem('app_lang') === 'de' ? 'de' : 'tr';
  });
  const t = useT(lang);

  const handleChangeLang = (next: Lang) => {
    setLang(next);
    localStorage.setItem('app_lang', next);
  };

  const [activeTab, setActiveTab] = useState<ActiveTab>('nebenkosten');
  const [availableYears, setAvailableYears] = useState<number[]>([
    2024, 2025, 2026, 2027,
  ]);
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [selectedMonth, setSelectedMonth] = useState<number>(
    new Date().getMonth() + 1
  );

  const [building, setBuilding] = useState<BuildingConfig>(DEFAULT_BUILDING_CONFIG);
  const [yearData, setYearData] = useState<NebenkostenYearData>(() =>
    createDefaultNebenkostenYear(2026)
  );
  const [previousYearData, setPreviousYearData] =
    useState<NebenkostenYearData | null>(null);
  const [calendarData, setCalendarData] = useState<WasteCalendarYearData>(() =>
    createDefaultWasteCalendarYear(2026)
  );
  const [wasteEvents, setWasteEvents] = useState<WasteEvent[]>([]);
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // Admin management lists
  const [allRequests, setAllRequests] = useState<AccessRequest[]>([]);
  const [allMembers, setAllMembers] = useState<MemberRecord[]>([]);

  // Request form state for non-approved users
  const [reqName, setReqName] = useState('');
  const [reqApartmentId, setReqApartmentId] = useState('nihat');
  const [reqNote, setReqNote] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  // Print state
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [printMode, setPrintMode] = useState(false);
  const [printSelection, setPrintSelection] = useState<PrintSelection>({
    monthly: true,
    providers: true,
    quarterly: true,
    settlement: true,
    wasteMonthly: false,
    wasteYearly: false,
  });

  const seededYearsRef = useRef<Set<string>>(new Set());

  const formatAuthError = (err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    const msg = err instanceof Error ? err.message : String(err);

    if (code === 'auth/popup-blocked') {
      return 'Tarayıcı açılır pencereyi (popup) engelledi. Lütfen popup izni verin veya aşağıdaki "Yeni Sekmede Aç" seçeneğini kullanın.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Giriş penceresi tamamlanmadan kapatıldı. Tekrar deneyin.';
    }
    if (code === 'auth/unauthorized-domain') {
      return `Bu alan adı (${window.location.hostname}) Firebase yetkili alan adlarında tanımlı değil. Lütfen uygulamayı yeni sekmede açmayı deneyin veya Firebase Console > Authentication > Settings > Authorized domains bölümüne ekleyin.`;
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Firebase Console üzerinde Google ile Giriş (Sign-in provider) etkinleştirilmemiş.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Ağ bağlantısı hatası. İnternet bağlantınızı kontrol edip tekrar deneyin.';
    }
    return `Giriş yapılamadı (${code || 'hata'}): ${msg}`;
  };

  const handlePopupLogin = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Google signInWithPopup error:', err);
      setAuthError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleRedirectLogin = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      console.error('Google signInWithRedirect error:', err);
      setAuthError(formatAuthError(err));
      setSigningIn(false);
    }
  };

  // 1. Auth Listener + Redirect Result
  useEffect(() => {
    getRedirectResult(auth).catch((err) => {
      console.error('getRedirectResult error:', err);
      setAuthError(formatAuthError(err));
    });

    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        setAuthError(null);
        setReqName(u.displayName || u.email?.split('@')[0] || '');
      }
    });
    return unsub;
  }, []);

  // 2. Role & Approval Status Listener
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setIsAdmin(false);
      setMemberRecord(null);
      setMyRequest(null);
      setRoleLoading(false);
      return;
    }

    setRoleLoading(true);
    let cancelled = false;
    let unsubMember: (() => void) | undefined;
    let unsubReq: (() => void) | undefined;

    const checkRoles = async () => {
      try {
        const isPrimary =
          isPrimaryAdminEmail(user.email) && user.emailVerified;

        let adminDocExists = false;
        if (!isPrimary) {
          try {
            const admSnap = await getDoc(doc(db, 'admins', user.uid));
            adminDocExists = admSnap.exists();
          } catch {
            adminDocExists = false;
          }
        }

        if (cancelled) return;
        const adminFlag = isPrimary || adminDocExists;
        setIsAdmin(adminFlag);

        if (adminFlag) {
          try {
            const settingsSnap = await getDoc(doc(db, 'adminSettings', user.uid));
            if (settingsSnap.exists()) {
              const sData = settingsSnap.data() as AdminSettingsDoc;
              setAdminSettings(sData);
              const unlockedBefore =
                sessionStorage.getItem(`admin_unlocked_${user.uid}`) === '1';
              setAdminUnlocked(!sData.enabled || unlockedBefore);
              setShowFirstAdminPwPrompt(false);
            } else {
              setAdminSettings(null);
              setAdminUnlocked(true);
              setShowFirstAdminPwPrompt(true);
            }
          } catch {
            setAdminSettings(null);
            setAdminUnlocked(true);
          }
          setRoleLoading(false);
          return;
        }

        unsubMember = onSnapshot(
          doc(db, 'members', user.uid),
          (snap) => {
            setMemberRecord(
              snap.exists() ? (snap.data() as MemberRecord) : null
            );
            setRoleLoading(false);
          },
          (err) => {
            handleFirestoreError(err, OperationType.GET, `members/${user.uid}`);
          }
        );

        unsubReq = onSnapshot(
          doc(db, 'accessRequests', user.uid),
          (snap) => {
            setMyRequest(
              snap.exists() ? (snap.data() as AccessRequest) : null
            );
          },
          (err) => {
            handleFirestoreError(
              err,
              OperationType.GET,
              `accessRequests/${user.uid}`
            );
          }
        );
      } catch (err) {
        console.error('Role resolution error:', err);
        setRoleLoading(false);
      }
    };

    checkRoles();

    return () => {
      cancelled = true;
      if (unsubMember) unsubMember();
      if (unsubReq) unsubReq();
    };
  }, [authReady, user]);

  const isApprovedMember = memberRecord?.status === 'approved';
  const hasAppAccess = isAdmin || isApprovedMember;

  // 3. Admin live listeners for Access Requests & Members
  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setAllRequests([]);
      setAllMembers([]);
      return;
    }

    const reqQuery = query(collection(db, 'accessRequests'), limit(50));
    const unsubReqs = onSnapshot(
      reqQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as AccessRequest);
        setAllRequests(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'accessRequests');
      }
    );

    const memQuery = query(collection(db, 'members'), limit(50));
    const unsubMems = onSnapshot(
      memQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as MemberRecord);
        setAllMembers(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'members');
      }
    );

    return () => {
      unsubReqs();
      unsubMems();
    };
  }, [authReady, user, isAdmin]);

  // 4. Load Building Config
  useEffect(() => {
    if (!authReady || !user || !hasAppAccess) return;

    const configRef = doc(db, 'buildingConfig', 'main');
    const unsub = onSnapshot(
      configRef,
      async (snap) => {
        if (snap.exists()) {
          const data = snap.data() as BuildingConfig;
          setBuilding(data);
        } else if (isAdmin && !seededYearsRef.current.has('building')) {
          seededYearsRef.current.add('building');
          try {
            await setDoc(configRef, {
              ...DEFAULT_BUILDING_CONFIG,
              updatedAt: serverTimestamp(),
              updatedBy: user.uid,
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, 'buildingConfig/main');
          }
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, 'buildingConfig/main');
      }
    );

    return unsub;
  }, [authReady, user, hasAppAccess, isAdmin]);

  // 4b. Discover all persisted years in Firestore
  useEffect(() => {
    if (!authReady || !user || !hasAppAccess) return;
    let cancelled = false;
    const loadYears = async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'nebenkostenYears'), limit(30))
        );
        if (cancelled) return;
        const set = new Set<number>([2024, 2025, 2026, 2027]);
        snap.docs.forEach((d) => {
          const num = parseInt(d.id, 10);
          if (Number.isFinite(num) && num >= 2020 && num <= 2100) {
            set.add(num);
          }
        });
        setAvailableYears(Array.from(set).sort((a, b) => a - b));
      } catch {
        // non-fatal, keep defaults
      }
    };
    loadYears();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, hasAppAccess]);

  // 5. Load Nebenkosten Year Data
  useEffect(() => {
    if (!authReady || !user || !hasAppAccess) return;

    setDataLoading(true);
    const yearKey = String(selectedYear);
    const docRef = doc(db, 'nebenkostenYears', yearKey);

    const unsub = onSnapshot(
      docRef,
      async (snap) => {
        if (snap.exists()) {
          setYearData(snap.data() as NebenkostenYearData);
          setDataLoading(false);
        } else {
          const def = createDefaultNebenkostenYear(selectedYear);
          setYearData(def);
          setDataLoading(false);
          if (isAdmin && !seededYearsRef.current.has(`nk_${yearKey}`)) {
            seededYearsRef.current.add(`nk_${yearKey}`);
            try {
              await setDoc(docRef, {
                ...def,
                updatedAt: serverTimestamp(),
                updatedBy: user.uid,
              });
            } catch (err) {
              handleFirestoreError(
                err,
                OperationType.CREATE,
                `nebenkostenYears/${yearKey}`
              );
            }
          }
        }
      },
      (err) => {
        setDataLoading(false);
        setDataError(
          err instanceof Error ? err.message : 'Veriler yüklenirken hata oluştu.'
        );
        try {
          handleFirestoreError(
            err,
            OperationType.GET,
            `nebenkostenYears/${yearKey}`
          );
        } catch {
          // logged by handleFirestoreError
        }
      }
    );

    return unsub;
  }, [authReady, user, hasAppAccess, isAdmin, selectedYear]);

  // 5b. Load Previous Year Data (used as default basis for Guthaben / Nachzahlung)
  useEffect(() => {
    if (!authReady || !user || !hasAppAccess) {
      setPreviousYearData(null);
      return;
    }
    const prevKey = String(selectedYear - 1);
    const prevRef = doc(db, 'nebenkostenYears', prevKey);
    const unsub = onSnapshot(
      prevRef,
      (snap) => {
        if (snap.exists()) {
          setPreviousYearData(snap.data() as NebenkostenYearData);
        } else {
          setPreviousYearData(null);
        }
      },
      () => {
        setPreviousYearData(null);
      }
    );
    return unsub;
  }, [authReady, user, hasAppAccess, selectedYear]);

  // 6. Load Waste Calendar Year & Months
  const loadWasteMonths = useCallback(async (yearKey: string) => {
    try {
      const q = query(
        collection(db, 'wasteCalendarYears', yearKey, 'months'),
        limit(12)
      );
      const snap = await getDocs(q);
      const merged: WasteEvent[] = [];
      snap.docs.forEach((d) => {
        const mData = d.data() as { events?: WasteEvent[] };
        if (Array.isArray(mData.events)) {
          merged.push(...mData.events);
        }
      });
      setWasteEvents(merged.sort((a, b) => a.date.localeCompare(b.date)));
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.LIST,
        `wasteCalendarYears/${yearKey}/months`
      );
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user || !hasAppAccess) return;
    const yearKey = String(selectedYear);
    const calRef = doc(db, 'wasteCalendarYears', yearKey);

    const unsub = onSnapshot(
      calRef,
      async (snap) => {
        if (snap.exists()) {
          const data = snap.data() as WasteCalendarYearData;
          setCalendarData({
            ...createDefaultWasteCalendarYear(selectedYear),
            ...data,
            snowWeeklyAssignments: data.snowWeeklyAssignments ?? {},
            snowColor: data.snowColor ?? '#0284c7',
            cellStyles: data.cellStyles ?? {},
          });
          await loadWasteMonths(yearKey);
        } else {
          const defCal = createDefaultWasteCalendarYear(selectedYear);
          const defEvents = generateBurscheidScheduleEvents(selectedYear);
          setCalendarData(defCal);
          setWasteEvents(defEvents);

          if (isAdmin && !seededYearsRef.current.has(`wc_${yearKey}`)) {
            seededYearsRef.current.add(`wc_${yearKey}`);
            try {
              const batch = writeBatch(db);
              batch.set(calRef, {
                ...defCal,
                updatedAt: serverTimestamp(),
                updatedBy: user.uid,
              });
              for (let m = 1; m <= 12; m++) {
                const mKey = String(m).padStart(2, '0');
                const prefix = `${yearKey}-${mKey}-`;
                const mEvents = defEvents.filter((e) => e.date.startsWith(prefix));
                batch.set(
                  doc(db, 'wasteCalendarYears', yearKey, 'months', mKey),
                  {
                    monthKey: mKey,
                    events: mEvents,
                    updatedAt: serverTimestamp(),
                  }
                );
              }
              await batch.commit();
            } catch (err) {
              handleFirestoreError(
                err,
                OperationType.WRITE,
                `wasteCalendarYears/${yearKey}`
              );
            }
          }
        }
      },
      (err) => {
        handleFirestoreError(
          err,
          OperationType.GET,
          `wasteCalendarYears/${yearKey}`
        );
      }
    );

    return unsub;
  }, [authReady, user, hasAppAccess, isAdmin, selectedYear, loadWasteMonths]);

  const pushUndoSnapshot = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-24),
      {
        year: selectedYear,
        building: JSON.parse(JSON.stringify(building)) as BuildingConfig,
        yearData: JSON.parse(JSON.stringify(yearData)) as NebenkostenYearData,
        calendarData: JSON.parse(
          JSON.stringify(calendarData)
        ) as WasteCalendarYearData,
        wasteEvents: JSON.parse(JSON.stringify(wasteEvents)) as WasteEvent[],
      },
    ]);
  }, [selectedYear, building, yearData, calendarData, wasteEvents]);

  // Handlers for saving data (Admin only)
  const handleSaveBuilding = async (next: BuildingConfig) => {
    if (!user || !isAdmin) return;
    pushUndoSnapshot();
    setBuilding(next);
    try {
      await setDoc(doc(db, 'buildingConfig', 'main'), {
        address: next.address,
        city: next.city,
        activeYear: next.activeYear,
        apartments: next.apartments,
        providers: next.providers,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'buildingConfig/main');
    }
  };

  const handleSaveYearData = async (next: NebenkostenYearData) => {
    if (!user || !isAdmin) return;
    pushUndoSnapshot();
    setYearData(next);
    const yearKey = String(next.year);
    try {
      await setDoc(doc(db, 'nebenkostenYears', yearKey), {
        year: next.year,
        monthlyItems: next.monthlyItems,
        quarterlyItems: next.quarterlyItems,
        settlementMode: next.settlementMode,
        settlementPersonOverrides: next.settlementPersonOverrides,
        settlementItems: next.settlementItems,
        cellStyles: next.cellStyles,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `nebenkostenYears/${yearKey}`
      );
    }
  };

  const handleSaveCalendarData = async (next: WasteCalendarYearData) => {
    if (!user || !isAdmin) return;
    pushUndoSnapshot();
    const normalized: WasteCalendarYearData = {
      ...next,
      snowWeeklyAssignments: next.snowWeeklyAssignments ?? {},
      snowColor: next.snowColor ?? '#0284c7',
      cellStyles: next.cellStyles ?? {},
    };
    setCalendarData(normalized);
    const yearKey = String(normalized.year);
    try {
      await setDoc(doc(db, 'wasteCalendarYears', yearKey), {
        year: normalized.year,
        monthlyAssignments: normalized.monthlyAssignments,
        customHolidays: normalized.customHolidays,
        sourceLabel: normalized.sourceLabel,
        snowWeeklyAssignments: normalized.snowWeeklyAssignments,
        snowColor: normalized.snowColor,
        cellStyles: normalized.cellStyles,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `wasteCalendarYears/${yearKey}`
      );
    }
  };

  const handleSaveWasteEvents = async (
    nextEvents: WasteEvent[],
    sourceLabel?: string
  ) => {
    if (!user || !isAdmin) return;
    pushUndoSnapshot();
    const yearKey = String(selectedYear);
    setWasteEvents(nextEvents);
    try {
      const batch = writeBatch(db);
      if (sourceLabel) {
        batch.update(doc(db, 'wasteCalendarYears', yearKey), {
          sourceLabel,
          updatedAt: serverTimestamp(),
          updatedBy: user.uid,
        });
      }
      for (let m = 1; m <= 12; m++) {
        const mKey = String(m).padStart(2, '0');
        const prefix = `${yearKey}-${mKey}-`;
        const mEvents = nextEvents
          .filter((e) => e.date.startsWith(prefix))
          .slice(0, 45);
        batch.set(doc(db, 'wasteCalendarYears', yearKey, 'months', mKey), {
          monthKey: mKey,
          events: mEvents,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `wasteCalendarYears/${yearKey}/months`
      );
    }
  };

  const handleUndo = async () => {
    if (!user || !isAdmin || undoStack.length === 0) return;
    const snap = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));

    if (snap.year !== selectedYear) {
      setSelectedYear(snap.year);
    }
    setBuilding(snap.building);
    setYearData(snap.yearData);
    setCalendarData(snap.calendarData);
    setWasteEvents(snap.wasteEvents);

    const yearKey = String(snap.year);
    try {
      await setDoc(doc(db, 'buildingConfig', 'main'), {
        address: snap.building.address,
        city: snap.building.city,
        activeYear: snap.building.activeYear,
        apartments: snap.building.apartments,
        providers: snap.building.providers,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      await setDoc(doc(db, 'nebenkostenYears', yearKey), {
        year: snap.yearData.year,
        monthlyItems: snap.yearData.monthlyItems,
        quarterlyItems: snap.yearData.quarterlyItems,
        settlementMode: snap.yearData.settlementMode,
        settlementPersonOverrides: snap.yearData.settlementPersonOverrides,
        settlementItems: snap.yearData.settlementItems,
        cellStyles: snap.yearData.cellStyles,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      await setDoc(doc(db, 'wasteCalendarYears', yearKey), {
        year: snap.calendarData.year,
        monthlyAssignments: snap.calendarData.monthlyAssignments,
        customHolidays: snap.calendarData.customHolidays,
        sourceLabel: snap.calendarData.sourceLabel,
        snowWeeklyAssignments: snap.calendarData.snowWeeklyAssignments ?? {},
        snowColor: snap.calendarData.snowColor ?? '#0284c7',
        cellStyles: snap.calendarData.cellStyles ?? {},
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      const batch = writeBatch(db);
      for (let m = 1; m <= 12; m++) {
        const mKey = String(m).padStart(2, '0');
        const prefix = `${yearKey}-${mKey}-`;
        const mEvents = snap.wasteEvents
          .filter((e) => e.date.startsWith(prefix))
          .slice(0, 45);
        batch.set(doc(db, 'wasteCalendarYears', yearKey, 'months', mKey), {
          monthKey: mKey,
          events: mEvents,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `undo/${yearKey}`);
    }
  };

  const handleAddYear = async (newYear: number) => {
    if (!user || !isAdmin) return;
    if (!availableYears.includes(newYear)) {
      setAvailableYears((prev) =>
        Array.from(new Set([...prev, newYear])).sort((a, b) => a - b)
      );
    }

    const yearKey = String(newYear);
    const nkRef = doc(db, 'nebenkostenYears', yearKey);
    const existing = await getDoc(nkRef);
    if (!existing.exists()) {
      const def = createDefaultNebenkostenYear(newYear);
      // Carry forward line items & colors from current year while saving current apartment person snapshot
      const personSnap: Record<string, number> = {};
      building.apartments.forEach((a) => {
        personSnap[a.id] = a.persons;
      });
      const seededNk: NebenkostenYearData = {
        ...def,
        year: newYear,
        monthlyItems: JSON.parse(JSON.stringify(yearData.monthlyItems)),
        quarterlyItems: JSON.parse(JSON.stringify(yearData.quarterlyItems)),
        settlementPersonOverrides: personSnap,
        cellStyles: JSON.parse(JSON.stringify(yearData.cellStyles)),
      };
      seededYearsRef.current.add(`nk_${yearKey}`);
      await setDoc(nkRef, {
        ...seededNk,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
    }

    const calRef = doc(db, 'wasteCalendarYears', yearKey);
    const existingCal = await getDoc(calRef);
    if (!existingCal.exists()) {
      const defCal = createDefaultWasteCalendarYear(newYear);
      const defEvents = generateBurscheidScheduleEvents(newYear);
      seededYearsRef.current.add(`wc_${yearKey}`);
      const batch = writeBatch(db);
      batch.set(calRef, {
        ...defCal,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      for (let m = 1; m <= 12; m++) {
        const mKey = String(m).padStart(2, '0');
        const prefix = `${yearKey}-${mKey}-`;
        const mEvents = defEvents.filter((e) => e.date.startsWith(prefix));
        batch.set(doc(db, 'wasteCalendarYears', yearKey, 'months', mKey), {
          monthKey: mKey,
          events: mEvents,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    setSelectedYear(newYear);
  };

  // Member request submission
  const handleSubmitAccessRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !reqName.trim()) return;
    setSubmittingReq(true);
    try {
      const ref = doc(db, 'accessRequests', user.uid);
      if (myRequest) {
        await updateDoc(ref, {
          displayName: reqName.trim().slice(0, 100),
          apartmentId: reqApartmentId,
          note: reqNote.trim().slice(0, 400),
          status: 'pending',
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          uid: user.uid,
          email: user.email || '',
          displayName: reqName.trim().slice(0, 100),
          apartmentId: reqApartmentId,
          note: reqNote.trim().slice(0, 400),
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `accessRequests/${user.uid}`
      );
    } finally {
      setSubmittingReq(false);
    }
  };

  // Admin approval & rejection
  const handleApproveRequest = async (req: AccessRequest) => {
    if (!isAdmin) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'accessRequests', req.uid), {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'members', req.uid), {
        uid: req.uid,
        email: req.email,
        displayName: req.displayName,
        apartmentId: req.apartmentId,
        role: 'member',
        status: 'approved',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `members/${req.uid}`
      );
    }
  };

  const handleRejectRequest = async (req: AccessRequest) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'accessRequests', req.uid), {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `accessRequests/${req.uid}`
      );
    }
  };

  const handleDeleteRequest = async (req: AccessRequest) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'accessRequests', req.uid));
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `accessRequests/${req.uid}`
      );
    }
  };

  const handleSaveAdminPassword = async (password: string) => {
    if (!user || !isAdmin) return;
    const salt = `${user.uid.slice(0, 8)}_${Date.now()}`;
    const passwordHash = await hashPassword(password, salt);
    const payload: AdminSettingsDoc = {
      uid: user.uid,
      passwordHash,
      salt,
      enabled: true,
    };
    try {
      await setDoc(doc(db, 'adminSettings', user.uid), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      setAdminSettings(payload);
      setAdminUnlocked(true);
      setShowFirstAdminPwPrompt(false);
      sessionStorage.setItem(`admin_unlocked_${user.uid}`, '1');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `adminSettings/${user.uid}`
      );
    }
  };

  const handleDisableAdminPassword = async () => {
    if (!user || !isAdmin) return;
    try {
      await deleteDoc(doc(db, 'adminSettings', user.uid));
      setAdminSettings(null);
      setAdminUnlocked(true);
      sessionStorage.removeItem(`admin_unlocked_${user.uid}`);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `adminSettings/${user.uid}`
      );
    }
  };

  const handleUnlockAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !adminSettings) return;
    setAdminUnlockError(null);
    const hash = await hashPassword(adminUnlockInput, adminSettings.salt);
    if (hash === adminSettings.passwordHash) {
      sessionStorage.setItem(`admin_unlocked_${user.uid}`, '1');
      setAdminUnlocked(true);
      setAdminUnlockInput('');
    } else {
      setAdminUnlockError('Admin parolası hatalı. Lütfen tekrar deneyin.');
    }
  };

  const handleUpdateMember = async (
    member: MemberRecord,
    updates: Partial<Pick<MemberRecord, 'apartmentId' | 'status'>>
  ) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'members', member.uid), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `members/${member.uid}`);
    }
  };

  const pendingRequests = allRequests.filter(
    (r) => r.status === 'pending' && !isPrimaryAdminEmail(r.email)
  );

  // Print Mode View
  if (printMode && hasAppAccess) {
    return (
      <PrintSheet
        lang={lang}
        selection={printSelection}
        building={building}
        yearData={yearData}
        previousYearData={previousYearData}
        calendarData={calendarData}
        wasteEvents={wasteEvents}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        onExit={() => setPrintMode(false)}
      />
    );
  }

  // Loading gate
  if (!authReady || (user && roleLoading)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-600">Yükleniyor...</div>
      </div>
    );
  }

  // Unauthenticated Screen
  if (!user) {
    const inIframe =
      typeof window !== 'undefined' && window.self !== window.top;
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-500">
              Stadt Burscheid · 3 Daireli Konut Yönetimi
            </p>
            <h1 className="text-2xl font-bold text-slate-900">
              Pastor-Löh-Str. 37
            </h1>
            <p className="text-sm text-slate-600">
              Nebenkosten gider dağılımları ve Müllabfuhrkalender sayfasına erişmek için Google hesabınızla giriş yapın.
            </p>
          </div>

          {authError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 space-y-2">
              <p className="font-medium">{authError}</p>
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={signingIn}
              onClick={handlePopupLogin}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              {signingIn ? 'Giriş penceresi açılıyor...' : 'İlk Admin Girişi (Yönetici)'}
            </button>

            <button
              type="button"
              disabled={signingIn}
              onClick={handlePopupLogin}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-slate-100 text-slate-900 rounded-lg hover:bg-slate-200 transition-colors disabled:opacity-50"
            >
              <LogIn className="w-4 h-4" />
              Üye Girişi / Erişim Talebi
            </button>

            {inIframe && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Giriş Penceresi Açılmıyorsa Yeni Sekmede Aç
              </a>
            )}

            {!inIframe && (
              <button
                type="button"
                disabled={signingIn}
                onClick={handleRedirectLogin}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                Alternatif Yönlendirme ile Giriş Yap
              </button>
            )}
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Admin hesabınız (<strong>ngelektronik@gmail.com</strong> / <strong>ngelektronik@googlemail.com</strong>) ile giriş yaptığınızda doğrudan tam yetkiyle açılır ve kendi parolanızı belirleyebilirsiniz. Diğer üyeler talep göndererek onay bekler.
          </p>
        </div>
      </div>
    );
  }

  // Admin Password Unlock Screen (Only shown if Admin configured a custom password)
  if (isAdmin && adminSettings?.enabled && !adminUnlocked) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <KeyRound className="w-4 h-4" />
              Admin Parola Doğrulaması
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              Hoş Geldiniz, Admin
            </h1>
            <p className="text-xs text-slate-600">
              Hesabınız ({user.email}) için belirlediğiniz Admin parolasını girin.
            </p>
          </div>

          {adminUnlockError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
              {adminUnlockError}
            </div>
          )}

          <form onSubmit={handleUnlockAdmin} className="space-y-3">
            <input
              type="password"
              required
              autoFocus
              value={adminUnlockInput}
              onChange={(e) => setAdminUnlockInput(e.target.value)}
              placeholder="Admin parolanız"
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              className="w-full px-4 py-2.5 text-sm font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
            >
              Yönetim Panelini Aç
            </button>
          </form>

          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            Çıkış Yap
          </button>
        </div>
      </div>
    );
  }

  // Non-approved Member Request Screen
  if (!hasAppAccess) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8">
          <span className="text-base font-bold text-slate-900 whitespace-nowrap shrink-0">
            Pastor-Löh-Str. 37
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-600 hidden sm:inline">
              {user.email}
            </span>
            <button
              type="button"
              onClick={async () => {
                await signOut(auth);
                await handlePopupLogin();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
            >
              Hesap Değiştir
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Çıkış Yap
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex items-center justify-between gap-2">
              <span>
                Giriş yapılan hesap: <strong>{user.email}</strong>
              </span>
              {!user.emailVerified && (
                <span className="text-rose-700 font-semibold">Doğrulanmamış</span>
              )}
            </div>

            {myRequest?.status === 'pending' ? (
              <div className="space-y-4">
                <div className="inline-flex items-center gap-2 text-amber-700 font-semibold text-sm">
                  <Clock className="w-4 h-4" />
                  Onay Bekleniyor
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  Giriş Talebiniz İletildi
                </h2>
                <p className="text-sm text-slate-600">
                  Admin ({PRIMARY_ADMIN_EMAIL}) talebinizi gördüğünde ve onayladığında bu ekran otomatik olarak açılacaktır.
                </p>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-1">
                  <div>
                    Ad Soyad: <strong>{myRequest.displayName}</strong>
                  </div>
                  <div>
                    E-Posta: <strong>{myRequest.email}</strong>
                  </div>
                  <div>
                    Daire: <strong>{myRequest.apartmentId}</strong>
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitAccessRequest} className="space-y-4">
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-slate-900">
                    Üye Giriş Talebi Gönder
                  </h2>
                  <p className="text-xs text-slate-600">
                    {myRequest?.status === 'rejected'
                      ? 'Önceki talebiniz reddedildi. Bilgilerinizi güncelleyip yeniden talep gönderebilirsiniz.'
                      : 'Sayfaları görüntülemek ve Drucken yapabilmek için Admin onayı gereklidir. Admin iseniz yukarıdan ngelektronik@gmail.com hesabıyla giriş yapın.'}
                  </p>
                </div>

                <label className="block space-y-1 text-sm">
                  <span className="text-xs font-medium text-slate-600">
                    Adınız Soyadınız
                  </span>
                  <input
                    type="text"
                    required
                    value={reqName}
                    onChange={(e) => setReqName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>

                <label className="block space-y-1 text-sm">
                  <span className="text-xs font-medium text-slate-600">
                    Daireniz
                  </span>
                  <select
                    value={reqApartmentId}
                    onChange={(e) => setReqApartmentId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="nihat">Daire 1 · Nihat</option>
                    <option value="mevlut">Daire 2 · Mevlüt</option>
                    <option value="emre">Daire 3 · Emre</option>
                  </select>
                </label>

                <label className="block space-y-1 text-sm">
                  <span className="text-xs font-medium text-slate-600">
                    Admin&apos;e Mesaj (Opsiyonel)
                  </span>
                  <textarea
                    rows={3}
                    value={reqNote}
                    onChange={(e) => setReqNote(e.target.value)}
                    placeholder="Örn. Merhaba, yeni dönem faturalarını görmek için onay rica ediyorum."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </label>

                <button
                  type="submit"
                  disabled={submittingReq}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  {submittingReq ? 'Gönderiliyor...' : 'Giriş Talebi Gönder'}
                </button>
              </form>
            )}
          </div>
        </main>
      </div>
    );
  }

  // Main Authenticated App (Admin or Approved Member)
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-8 no-print">
        {/* Zone 1: Single wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('nebenkosten')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          Pastor-Löh-Str. 37
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav className="flex items-center gap-6 text-sm font-medium overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('nebenkosten')}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
              activeTab === 'nebenkosten'
                ? 'text-slate-900 border-b-2 border-slate-900'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.navNebenkosten}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('waste')}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
              activeTab === 'waste'
                ? 'text-slate-900 border-b-2 border-slate-900'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.navWaste}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('members')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                activeTab === 'members'
                  ? 'text-slate-900 border-b-2 border-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.navMembers}{pendingRequests.length > 0 ? ` (${pendingRequests.length})` : ''}
            </button>
          )}
        </nav>

        {/* Zone 3: Language switch + account action */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => handleChangeLang('tr')}
              className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                lang === 'tr'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              TR
            </button>
            <button
              type="button"
              onClick={() => handleChangeLang('de')}
              className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                lang === 'de'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              DE
            </button>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-600 whitespace-nowrap shrink-0">
            {isAdmin ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <UserCheck className="w-3.5 h-3.5 text-blue-600" />
            )}
            {isAdmin ? t.admin : memberRecord?.displayName || user.displayName}
          </span>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.logout}
          </button>
        </div>
      </header>

      {/* Admin Live Notification Banner when new member requests arrive */}
      {isAdmin && pendingRequests.length > 0 && activeTab !== 'members' && (
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 no-print">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>
                  {lang === 'de'
                    ? `${pendingRequests.length} neue Beitrittsanfrage(n):`
                    : `${pendingRequests.length} yeni üyelik talebi:`}
                </strong>{' '}
                {pendingRequests.map((r) => `${r.displayName} (${r.email})`).join(', ')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('members')}
              className="px-3 py-1 bg-amber-700 text-white rounded-md font-medium hover:bg-amber-800 whitespace-nowrap"
            >
              {lang === 'de' ? 'Anfrage prüfen & freigeben' : 'Talebi İncele & Onayla'}
            </button>
          </div>
        </div>
      )}

      {/* First-time Admin Password Setup Card (Only visible to Admin) */}
      {isAdmin && showFirstAdminPwPrompt && (
        <div className="bg-slate-900 text-white px-6 py-4 no-print">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                {lang === 'de'
                  ? 'Erster Admin-Zugang · Eigenes Passwort festlegen (nur für Sie)'
                  : 'İlk Admin Girişi · Kendi Parolanızı Belirleyin (Sadece Sizin İçin)'}
              </div>
              <p className="text-xs text-slate-300">
                {lang === 'de'
                  ? 'Optional können Sie ein eigenes Passwort für den Admin-Bereich festlegen. Andere Mitglieder sehen dies nicht.'
                  : 'İsterseniz Admin girişiniz için özel bir parola belirleyebilirsiniz. Diğer üyeler bu parolayı görmez.'}
              </p>
              {firstAdminPwMsg && (
                <p className="text-xs text-amber-300 pt-1">{firstAdminPwMsg}</p>
              )}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setFirstAdminPwMsg(null);
                if (firstAdminPw.trim().length < 4) {
                  setFirstAdminPwMsg(
                    lang === 'de'
                      ? 'Das Passwort muss mindestens 4 Zeichen lang sein.'
                      : 'Parola en az 4 karakter olmalıdır.'
                  );
                  return;
                }
                if (firstAdminPw !== firstAdminPwConfirm) {
                  setFirstAdminPwMsg(
                    lang === 'de'
                      ? 'Die Passwörter stimmen nicht überein.'
                      : 'Girilen parolalar eşleşmiyor.'
                  );
                  return;
                }
                await handleSaveAdminPassword(firstAdminPw);
                setFirstAdminPw('');
                setFirstAdminPwConfirm('');
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="password"
                value={firstAdminPw}
                onChange={(e) => setFirstAdminPw(e.target.value)}
                placeholder={lang === 'de' ? 'Ihr Passwort (min. 4 Zeichen)' : 'Parolanız (min 4 karakter)'}
                className="px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded-lg text-white placeholder:text-slate-400"
              />
              <input
                type="password"
                value={firstAdminPwConfirm}
                onChange={(e) => setFirstAdminPwConfirm(e.target.value)}
                placeholder={lang === 'de' ? 'Passwort bestätigen' : 'Parolayı doğrulayın'}
                className="px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded-lg text-white placeholder:text-slate-400"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500"
              >
                {t.save}
              </button>
              <button
                type="button"
                onClick={() => setShowFirstAdminPwPrompt(false)}
                className="px-3 py-1.5 text-xs text-slate-300 hover:text-white"
              >
                {lang === 'de' ? 'Später' : 'Şimdilik Geç'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-4">
        {dataError && (
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
            <strong>Veritabanı Hatası:</strong> {dataError}
          </div>
        )}
        {dataLoading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
            {t.loadingData}
          </div>
        ) : activeTab === 'nebenkosten' ? (
          <NebenkostenPage
            lang={lang}
            isAdmin={isAdmin}
            canUndo={undoStack.length > 0}
            onUndo={handleUndo}
            availableYears={availableYears}
            onAddYear={handleAddYear}
            building={building}
            yearData={yearData}
            previousYearData={previousYearData}
            selectedYear={selectedYear}
            onChangeYear={setSelectedYear}
            onSaveBuilding={handleSaveBuilding}
            onSaveYearData={handleSaveYearData}
            onOpenPrintModal={() => setShowPrintModal(true)}
          />
        ) : activeTab === 'waste' ? (
          <WasteCalendarPage
            lang={lang}
            isAdmin={isAdmin}
            canUndo={undoStack.length > 0}
            onUndo={handleUndo}
            availableYears={availableYears}
            onAddYear={handleAddYear}
            building={building}
            selectedYear={selectedYear}
            selectedMonth={selectedMonth}
            calendarData={calendarData}
            events={wasteEvents}
            onChangeYear={setSelectedYear}
            onChangeMonth={setSelectedMonth}
            onSaveCalendarData={handleSaveCalendarData}
            onSaveEvents={handleSaveWasteEvents}
            onOpenPrintModal={() => setShowPrintModal(true)}
          />
        ) : (
          isAdmin && (
            <MembersAdminPage
              apartments={building.apartments}
              requests={allRequests}
              members={allMembers}
              hasAdminPassword={Boolean(adminSettings?.enabled)}
              onSaveAdminPassword={handleSaveAdminPassword}
              onDisableAdminPassword={handleDisableAdminPassword}
              onApproveRequest={handleApproveRequest}
              onRejectRequest={handleRejectRequest}
              onDeleteRequest={handleDeleteRequest}
              onUpdateMember={handleUpdateMember}
            />
          )
        )}
      </main>

      {showPrintModal && (
        <PrintModal
          lang={lang}
          selection={printSelection}
          selectedYear={selectedYear}
          selectedMonth={selectedMonth}
          onChange={setPrintSelection}
          onExecutePrint={() => {
            setShowPrintModal(false);
            setPrintMode(true);
            setTimeout(() => window.print(), 250);
          }}
          onClose={() => setShowPrintModal(false)}
        />
      )}
    </div>
  );
}

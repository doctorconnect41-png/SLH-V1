import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import {
  Activity,
  LayoutDashboard,
  Users,
  Calendar,
  Stethoscope,
  ClipboardList,
  BedDouble,
  FileText,
  Pill,
  Truck,
  FlaskConical,
  Receipt,
  FolderOpen,
  BarChart3,
  ArrowLeftRight,
  ShieldCheck,
  Building2,
  Search,
  Bell,
  LogOut,
  Menu,
  X,
  RefreshCw,
  HardDriveDownload,
} from 'lucide-react';
import { auth, clip, db, googleProvider, newId, nowDisplay, testConnection, todayStr } from './lib/firebase';
import {
  createImmutableRecord,
  createRecord,
  fetchCollection,
  hasPermission,
  logAudit,
  readSetting,
  removeRecord,
  saveSetting,
  updateRecord,
} from './lib/dataService';
import { CBP_LAB_TEST_DEF, LFT_LAB_TEST_DEF, LIPID_LAB_TEST_DEF, isSeeded, seedSampleHospitalData } from './lib/seed';
import { deleteFileBlob, formatBytes, saveFileBlob } from './lib/docVault';
import { downloadFullBackupZip } from './lib/backup';
import {
  Admission,
  AppNotification,
  Appointment,
  AuditLog,
  Consultation,
  DEFAULT_BRANDING,
  DashboardWidgetId,
  Distributor,
  Doctor,
  Expense,
  HmsModule,
  HospitalBrandingConfig,
  HospitalDocument,
  Invoice,
  LabOrder,
  LabTest,
  Medicine,
  Patient,
  PharmacyPurchase,
  PharmacySale,
  Prescription,
  RoleTemplate,
  StaffInvite,
  StaffMember,
  StockLog,
  WardBed,
  defaultPermissionsForRole,
  mergeBrandingConfig,
} from './lib/types';
import { setActiveBranding } from './lib/pdf';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { PatientDashboard } from './components/PatientDashboard';
import { DashboardView } from './components/modules/DashboardView';
import { PatientsView } from './components/modules/PatientsView';
import { AppointmentsView } from './components/modules/AppointmentsView';
import { DoctorsView } from './components/modules/DoctorsView';
import { OpdView } from './components/modules/OpdView';
import { IpdView } from './components/modules/IpdView';
import { PrescriptionsView } from './components/modules/PrescriptionsView';
import { PharmacyView } from './components/modules/PharmacyView';
import { DistributorsView } from './components/modules/DistributorsView';
import { DistributorBillPayload, DistributorPaymentPayload } from './components/modules/DistributorCardPanel';
import { LabView } from './components/modules/LabView';
import { BillingView } from './components/modules/BillingView';
import { DocumentsView } from './components/modules/DocumentsView';
import { StaffRolesView } from './components/modules/StaffRolesView';
import { ImportExportView, LastBackupMeta } from './components/modules/ImportExportView';
import { ReportsView } from './components/modules/ReportsView';
import { HospitalProfileView } from './components/modules/HospitalProfileView';
import { ToastContainer, ToastItem, btnPrimaryCls, btnSecondaryCls } from './components/ui/Primitives';

const SUPER_ADMIN_EMAIL = 'doctorconnect41@gmail.com';
const IDLE_LOGOUT_MS = 30 * 60 * 1000;

const NAV_ITEMS: {
  id: HmsModule;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  activeCls: string;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, iconColor: 'text-[#0D9488]', activeCls: 'bg-[#CCFBF1]/80 text-[#0F766E]' },
  { id: 'patients', label: 'Patients', icon: Users, iconColor: 'text-[#0284C7]', activeCls: 'bg-[#E0F2FE] text-[#0369A1]' },
  { id: 'appointments', label: 'Appointments', icon: Calendar, iconColor: 'text-[#4F46E5]', activeCls: 'bg-[#E0E7FF] text-[#4338CA]' },
  { id: 'doctors', label: 'Doctors', icon: Stethoscope, iconColor: 'text-[#0891B2]', activeCls: 'bg-[#CFFAFE] text-[#0E7490]' },
  { id: 'opd', label: 'OPD Queue', icon: ClipboardList, iconColor: 'text-[#2563EB]', activeCls: 'bg-[#DBEAFE] text-[#1D4ED8]' },
  { id: 'ipd', label: 'IPD & Wards', icon: BedDouble, iconColor: 'text-[#7C3AED]', activeCls: 'bg-[#EDE9FE] text-[#6D28D9]' },
  { id: 'prescriptions', label: 'Prescriptions', icon: FileText, iconColor: 'text-[#0D9488]', activeCls: 'bg-[#CCFBF1]/80 text-[#0F766E]' },
  { id: 'pharmacy', label: 'Pharmacy POS', icon: Pill, iconColor: 'text-[#059669]', activeCls: 'bg-[#D1FAE5] text-[#047857]' },
  { id: 'distributors', label: 'Distributors', icon: Truck, iconColor: 'text-[#D97706]', activeCls: 'bg-[#FEF3C7] text-[#B45309]' },
  { id: 'laboratory', label: 'Laboratory', icon: FlaskConical, iconColor: 'text-[#0284C7]', activeCls: 'bg-[#E0F2FE] text-[#0369A1]' },
  { id: 'billing', label: 'Billing & Expenses', icon: Receipt, iconColor: 'text-[#E11D48]', activeCls: 'bg-[#FFE4E6] text-[#BE123C]' },
  { id: 'documents', label: 'Documents', icon: FolderOpen, iconColor: 'text-[#D97706]', activeCls: 'bg-[#FEF3C7] text-[#B45309]' },
  { id: 'reports', label: 'Reports & Daily Close', icon: BarChart3, iconColor: 'text-[#4F46E5]', activeCls: 'bg-[#E0E7FF] text-[#4338CA]' },
  { id: 'import_export', label: 'Import / Export', icon: ArrowLeftRight, iconColor: 'text-[#0891B2]', activeCls: 'bg-[#CFFAFE] text-[#0E7490]' },
  { id: 'staff', label: 'Staff & Roles', icon: ShieldCheck, iconColor: 'text-[#7C3AED]', activeCls: 'bg-[#EDE9FE] text-[#6D28D9]' },
  { id: 'settings', label: 'Hospital Profile', icon: Building2, iconColor: 'text-[#0F766E]', activeCls: 'bg-[#CCFBF1]/80 text-[#0F766E]' },
];

const DEFAULT_WIDGETS: Record<DashboardWidgetId, boolean> = {
  kpis: true,
  revenue_chart: true,
  pharmacy_summary: true,
  lab_summary: true,
  alerts: true,
  recent_patients: true,
  recent_transactions: true,
};

function HmsShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [staff, setStaff] = useState<StaffMember | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [accessPending, setAccessPending] = useState(false);

  const [activeModule, setActiveModule] = useState<HmsModule>('dashboard');
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [intentPatient, setIntentPatient] = useState<Patient | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);

  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seedStatus, setSeedStatus] = useState('');
  const [alreadySeeded, setAlreadySeeded] = useState(true);
  const [widgets, setWidgets] = useState<Record<DashboardWidgetId, boolean>>(DEFAULT_WIDGETS);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Core HMS state collections
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [wards, setWards] = useState<WardBed[]>([]);
  const [admissions, setAdmissions] = useState<Admission[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [distributors, setDistributors] = useState<Distributor[]>([]);
  const [pharmacyPurchases, setPharmacyPurchases] = useState<PharmacyPurchase[]>([]);
  const [pharmacySales, setPharmacySales] = useState<PharmacySale[]>([]);
  const [labTests, setLabTests] = useState<LabTest[]>([]);
  const [labOrders, setLabOrders] = useState<LabOrder[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [documents, setDocuments] = useState<HospitalDocument[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [stockLogs, setStockLogs] = useState<StockLog[]>([]);
  const [roles, setRoles] = useState<RoleTemplate[]>([]);
  const [invites, setInvites] = useState<StaffInvite[]>([]);
  const [lastBackup, setLastBackup] = useState<LastBackupMeta | null>(null);
  const [quickBackingUp, setQuickBackingUp] = useState(false);
  const [branding, setBranding] = useState<HospitalBrandingConfig>(DEFAULT_BRANDING);

  const toast = useCallback((type: ToastItem['type'], message: string) => {
    const id = newId('t');
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), type === 'error' ? 12000 : 4500);
  }, []);

  // Test Firestore connection on boot
  useEffect(() => {
    testConnection();
  }, []);

  // Auto-logout on prolonged inactivity (30 min)
  const idleTimer = useRef<number | null>(null);
  useEffect(() => {
    if (!user) return;
    const reset = () => {
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(() => {
        signOut(auth);
        toast('info', 'Signed out after 30 minutes of inactivity for security.');
      }, IDLE_LOGOUT_MS);
    };
    const events = ['mousemove', 'keydown', 'click'];
    events.forEach((e) => window.addEventListener(e, reset));
    reset();
    return () => {
      events.forEach((e) => window.removeEventListener(e, reset));
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
    };
  }, [user, toast]);

  const loadAllData = useCallback(async (activeStaff: StaffMember) => {
    setLoadingData(true);
    try {
      const [
        pts,
        docs,
        apts,
        cons,
        rxs,
        wds,
        adms,
        meds,
        dists,
        purs,
        sales,
        lt,
        lo,
        invs,
        exps,
        hdocs,
        stf,
        notifs,
        stLogs,
        roleDocs,
        seedFlag,
        widgetPref,
        lastBackupPref,
        brandingPref,
      ] = await Promise.all([
        fetchCollection<Patient>('patients', 250),
        fetchCollection<Doctor>('doctors', 100),
        fetchCollection<Appointment>('appointments', 250),
        fetchCollection<Consultation>('consultations', 200),
        fetchCollection<Prescription>('prescriptions', 200),
        fetchCollection<WardBed>('wards', 100),
        fetchCollection<Admission>('admissions', 150),
        fetchCollection<Medicine>('medicines', 250),
        fetchCollection<Distributor>('distributors', 100),
        fetchCollection<PharmacyPurchase>('pharmacyPurchases', 150),
        fetchCollection<PharmacySale>('pharmacySales', 200),
        fetchCollection<LabTest>('labTests', 250),
        fetchCollection<LabOrder>('labOrders', 200),
        fetchCollection<Invoice>('invoices', 250),
        fetchCollection<Expense>('expenses', 250),
        fetchCollection<HospitalDocument>('documents', 200),
        fetchCollection<StaffMember>('staff', 100),
        fetchCollection<AppNotification>('notifications', 80),
        fetchCollection<StockLog>('stockLogs', 150),
        fetchCollection<RoleTemplate>('roles', 30),
        isSeeded(),
        readSetting('dashboard-widgets'),
        readSetting('last-backup'),
        readSetting('hospital-profile'),
      ]);
      setPatients(pts);
      setDoctors(docs);
      setAppointments(apts);
      setConsultations(cons);
      setPrescriptions(rxs);
      setWards(wds);
      setAdmissions(adms);
      setMedicines(meds);
      setDistributors(dists);
      setPharmacyPurchases(purs);
      setPharmacySales(sales);
      let finalLabTests = lt;
      const standardDefs = [CBP_LAB_TEST_DEF, LFT_LAB_TEST_DEF, LIPID_LAB_TEST_DEF];
      const matchesDefByName = (t: LabTest, def: (typeof standardDefs)[number]) => {
        if (t.department === 'Package' || t.category === 'Health Package') return false;
        const nm = (t.name || '').toLowerCase();
        const cd = (t.testCode || '').toLowerCase();
        if (def.id === 'lt_cbp') {
          return (
            cd === 'lab-cbp' ||
            nm.includes('cbp') ||
            nm.includes('complete blood picture') ||
            nm.includes('complete blood pitchure')
          );
        }
        if (def.id === 'lt_lft') {
          return nm.includes('liver function') || nm === 'lft' || nm.includes('(lft)') || /\blft\b/.test(nm);
        }
        return nm.includes('lipid profile') || nm.includes('lipid');
      };
      const findStandardMatch = (list: LabTest[], def: (typeof standardDefs)[number]) =>
        list.find((t) => matchesDefByName(t, def));
      const hasAllStandardTests = (list: LabTest[]) =>
        standardDefs.every((def) => {
          const match = findStandardMatch(list, def);
          return Boolean(match && (match.parameters?.length || 0) >= def.parameters.length && match.status === 'Active');
        });
      if (hasPermission(activeStaff, 'laboratory', 'create') && !hasAllStandardTests(lt)) {
        try {
          const isAdminUser = activeStaff.role === 'Super Admin' || activeStaff.role === 'Hospital Admin';
          const alreadySynced = isAdminUser ? await readSetting('lab-master-tests-v5') : null;
          if (!alreadySynced) {
            let added = 0;
            let updated = 0;
            const errors: string[] = [];
            for (const def of standardDefs) {
              try {
                const match = findStandardMatch(lt, def);
                const { id: defId, ...rest } = def;
                if (match) {
                  if ((match.parameters?.length || 0) < def.parameters.length || match.status !== 'Active') {
                    try {
                      await updateRecord('labTests', match.id, {
                        name: def.name,
                        category: def.category,
                        sampleType: def.sampleType,
                        specimenReq: def.specimenReq,
                        department: def.department,
                        price: typeof match.price === 'number' && match.price > 0 ? match.price : def.price,
                        processingTime: match.processingTime || def.processingTime,
                        parameters: def.parameters,
                        instructions: def.instructions,
                        status: 'Active',
                      } as Record<string, unknown>);
                      updated += 1;
                    } catch (updErr) {
                      console.warn(`Update failed for ${match.id}, creating fresh ${def.name}:`, updErr);
                      await createRecord('labTests', newId('lt'), rest as unknown as Record<string, unknown>);
                      added += 1;
                    }
                  }
                } else {
                  const idTaken = lt.some((t) => t.id === defId);
                  const targetId = idTaken ? newId('lt') : defId;
                  await createRecord('labTests', targetId, rest as unknown as Record<string, unknown>);
                  added += 1;
                }
              } catch (syncErr) {
                const msg = syncErr instanceof Error ? syncErr.message : String(syncErr);
                console.error(`Failed syncing ${def.name}:`, msg);
                errors.push(def.name);
              }
            }
            if (added > 0 || updated > 0) {
              finalLabTests = await fetchCollection<LabTest>('labTests', 250);
              toast('success', `Test Master updated (${added} added, ${updated} updated).`);
            }
            if (errors.length > 0) {
              toast('error', `Could not save to Test Master: ${errors.join(', ')}.`);
            } else if (isAdminUser && hasAllStandardTests(finalLabTests)) {
              try {
                await saveSetting('lab-master-tests-v5', { synced: true, date: todayStr() });
              } catch {
                // Non-blocking flag write
              }
            }
          }
        } catch (err) {
          console.error('Lab template auto-sync failed:', err);
          toast('error', 'Could not sync standard tests to Test Master.');
        }
      }
      setLabTests(finalLabTests);
      setLabOrders(lo);
      setInvoices(invs);
      setExpenses(exps);
      setDocuments(hdocs);
      setStaffList(stf);
      setNotifications(notifs);
      setStockLogs(stLogs.sort((a, b) => (b.dateStr || '').localeCompare(a.dateStr || '')));
      setRoles(roleDocs);
      setAlreadySeeded(seedFlag || pts.length > 0);
      if (widgetPref) {
        setWidgets({ ...DEFAULT_WIDGETS, ...(widgetPref as Partial<Record<DashboardWidgetId, boolean>>) });
      }
      if (lastBackupPref) {
        setLastBackup(lastBackupPref as LastBackupMeta);
      }
      if (brandingPref) {
        const merged = mergeBrandingConfig(brandingPref as Partial<HospitalBrandingConfig>);
        setBranding(merged);
        setActiveBranding(merged);
      } else {
        setActiveBranding(DEFAULT_BRANDING);
      }

      if (activeStaff.role === 'Super Admin' || activeStaff.role === 'Hospital Admin') {
        const [logs, invDocs] = await Promise.all([
          fetchCollection<AuditLog>('auditLogs', 120),
          fetchCollection<StaffInvite>('staffInvites', 100),
        ]);
        setAuditLogs(logs.sort((a, b) => (b.timestampStr || '').localeCompare(a.timestampStr || '')));
        setInvites(invDocs);
      }
    } finally {
      setLoadingData(false);
    }
  }, [toast]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAccessPending(false);
      if (!u) {
        setStaff(null);
        setAuthReady(true);
        return;
      }
      try {
        const staffRef = doc(db, 'staff', u.uid);
        const snap = await getDoc(staffRef);
        let resolved: StaffMember | null = null;
        if (snap.exists()) {
          resolved = { id: snap.id, ...(snap.data() as Omit<StaffMember, 'id'>) };
          if (resolved.active) {
            await updateRecord('staff', u.uid, { lastLoginAt: nowDisplay() });
          }
        } else if (u.email === SUPER_ADMIN_EMAIL && u.emailVerified) {
          const profile = {
            uid: u.uid,
            name: u.displayName || 'Hospital Super Admin',
            email: u.email,
            role: 'Super Admin',
            department: 'Administration',
            phone: '',
            active: true,
            twoFactorEnabled: false,
            permissions: defaultPermissionsForRole('Super Admin'),
            lastLoginAt: nowDisplay(),
            createdBy: u.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(staffRef, profile);
          resolved = { id: u.uid, uid: u.uid, name: profile.name, email: profile.email, role: profile.role, active: true, permissions: profile.permissions, createdBy: u.uid };
        } else if (u.email && u.emailVerified) {
          const emailLower = u.email.trim().toLowerCase();
          const inviteRef = doc(db, 'staffInvites', emailLower);
          const inviteSnap = await getDoc(inviteRef);
          if (inviteSnap.exists()) {
            const inv = inviteSnap.data() as Omit<StaffInvite, 'id'>;
            if (inv.status === 'Pending') {
              const profile = {
                uid: u.uid,
                name: inv.name || u.displayName || emailLower,
                email: emailLower,
                role: inv.role,
                department: inv.department || '',
                phone: inv.phone || '',
                active: true,
                twoFactorEnabled: Boolean(inv.twoFactorEnabled),
                permissions: inv.permissions || defaultPermissionsForRole(inv.role),
                lastLoginAt: nowDisplay(),
                createdBy: u.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              };
              await setDoc(staffRef, profile);
              await updateDoc(inviteRef, { status: 'Accepted', updatedAt: serverTimestamp() });
              resolved = {
                id: u.uid,
                uid: u.uid,
                name: profile.name,
                email: profile.email,
                role: profile.role,
                department: profile.department,
                phone: profile.phone,
                active: true,
                twoFactorEnabled: profile.twoFactorEnabled,
                permissions: profile.permissions,
                createdBy: u.uid,
              };
            }
          }
        }

        if (!resolved || !resolved.active) {
          setStaff(null);
          setAccessPending(true);
          setAuthReady(true);
          return;
        }
        setStaff(resolved);
        await loadAllData(resolved);
        await logAudit(resolved, 'LOGIN', 'auth', `${resolved.name} signed in.`);
      } catch (err) {
        console.error('Auth init error:', err);
        setAuthError(err instanceof Error ? err.message : 'Unable to verify staff account.');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [loadAllData]);

  const handleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled or failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSeed = async () => {
    if (!staff) return;
    setSeeding(true);
    try {
      await seedSampleHospitalData(setSeedStatus);
      await loadAllData(staff);
      await logAudit(staff, 'SEED', 'settings', 'Loaded sample hospital records.');
      toast('success', 'Sample hospital records loaded across all modules.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to load sample data.');
    } finally {
      setSeeding(false);
      setSeedStatus('');
    }
  };

  const isAdmin = staff?.role === 'Super Admin' || staff?.role === 'Hospital Admin';
  const canSeeFinance = isAdmin || hasPermission(staff, 'billing', 'view');

  const visibleNav = useMemo(
    () => NAV_ITEMS.filter((item) => isAdmin || hasPermission(staff, item.id, 'view')),
    [isAdmin, staff]
  );

  const globalResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    return patients
      .filter(
        (p) =>
          p.status !== 'Merged' &&
          (p.fullName.toLowerCase().includes(q) ||
            p.patientCode.toLowerCase().includes(q) ||
            p.uhid.toLowerCase().includes(q) ||
            p.phone.includes(q))
      )
      .slice(0, 6);
  }, [globalQuery, patients]);

  const unreadNotifs = notifications.filter((n) => !n.read).length;

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || null,
    [patients, selectedPatientId]
  );

  const handleAddDistributorBill = async (payload: DistributorBillPayload) => {
    if (!staff) return;
    const { distributor, purchase, stockAdditions, paidMode, referenceNo } = payload;
    const id = newId('pur');
    await createRecord('pharmacyPurchases', id, purchase as unknown as Record<string, unknown>);

    // Auto-increment stock for any linked pharmacy medicines
    for (const add of stockAdditions) {
      const med = medicines.find((m) => m.id === add.medicineId);
      if (med && add.addQty > 0) {
        const newQty = med.stockQty + add.addQty;
        await updateRecord('medicines', med.id, { stockQty: newQty });
        await createImmutableRecord('stockLogs', newId('slog'), {
          medicineId: med.id,
          medicineName: med.name,
          batchNo: med.batchNo,
          actionType: 'Purchase',
          previousQty: med.stockQty,
          changeQty: add.addQty,
          newQty,
          reason: `Bill ${purchase.invoiceNo} (${purchase.poNumber})`,
          actorName: staff.name,
          dateStr: nowDisplay(),
        });
      }
    }

    const paidNow = Math.max(0, purchase.paidAmount || 0);
    const addedDue = Math.max(0, purchase.totalAmount - paidNow);
    await updateRecord('distributors', distributor.id, {
      currentBalance: (distributor.currentBalance || 0) + addedDue,
    });

    if (paidNow > 0) {
      const expCat = distributor.distributorType === 'Laboratory' ? 'Lab Reagents & Supplies' : 'Medical Consumables';
      await createRecord('expenses', newId('exp'), {
        voucherNo: `EXP-${String(expenses.length + 1).padStart(4, '0')}`,
        date: purchase.invoiceDate || todayStr(),
        category: expCat,
        description: `Bill payment for ${purchase.invoiceNo} (${distributor.distributorCode})`,
        vendor: distributor.companyName,
        amount: paidNow,
        paymentMode: paidMode || 'Bank Transfer',
        ...(referenceNo ? { referenceNo } : {}),
        paidBy: staff.name,
        notes: `${distributor.distributorCode} · PO ${purchase.poNumber}`,
      });
    }

    await logAudit(
      staff,
      'PURCHASE',
      distributor.distributorType === 'Laboratory' ? 'laboratory' : 'pharmacy',
      `Added bill ${purchase.invoiceNo} (${purchase.items.length} items, INR ${purchase.totalAmount}) for ${distributor.companyName}.`,
      id
    );
    await refresh();
    toast('success', `Bill ${purchase.invoiceNo} saved for ${distributor.companyName}.`);
  };

  const handleAddDistributorPayment = async (payload: DistributorPaymentPayload) => {
    if (!staff) return;
    const { distributor, amount, date, paymentMode, referenceNo, notes, targetPurchaseId } = payload;
    const amt = Math.max(0, Number(amount) || 0);
    if (amt <= 0) return;

    await updateRecord('distributors', distributor.id, {
      currentBalance: Math.max(0, (distributor.currentBalance || 0) - amt),
    });

    // Allocate payment across specific bill or oldest unpaid bills
    let remaining = amt;
    const distBills = pharmacyPurchases
      .filter((p) => p.supplierId === distributor.id && (p.totalAmount || 0) - (p.paidAmount || 0) > 0)
      .sort((a, b) => (a.invoiceDate || '').localeCompare(b.invoiceDate || ''));
    const ordered = targetPurchaseId
      ? [
          ...distBills.filter((b) => b.id === targetPurchaseId),
          ...distBills.filter((b) => b.id !== targetPurchaseId),
        ]
      : distBills;

    for (const bill of ordered) {
      if (remaining <= 0) break;
      const due = Math.max(0, bill.totalAmount - (bill.paidAmount || 0));
      const apply = Math.min(due, remaining);
      if (apply > 0) {
        const nextPaid = (bill.paidAmount || 0) + apply;
        await updateRecord('pharmacyPurchases', bill.id, {
          paidAmount: nextPaid,
          paymentStatus: nextPaid >= bill.totalAmount ? 'Paid' : 'Partial',
        });
        remaining -= apply;
      }
    }

    const expCat = distributor.distributorType === 'Laboratory' ? 'Lab Reagents & Supplies' : 'Medical Consumables';
    await createRecord('expenses', newId('exp'), {
      voucherNo: `EXP-${String(expenses.length + 1).padStart(4, '0')}`,
      date: date || todayStr(),
      category: expCat,
      description: `Distributor payment to ${distributor.companyName} (${distributor.distributorCode})`,
      vendor: distributor.companyName,
      amount: amt,
      paymentMode,
      ...(referenceNo ? { referenceNo } : {}),
      paidBy: staff.name,
      notes: `${distributor.distributorCode}${notes ? ` · ${notes}` : ''}`.slice(0, 580),
    });

    await logAudit(staff, 'PAYMENT', 'distributors', `Paid INR ${amt} (${paymentMode}) to ${distributor.companyName}.`, distributor.id);
    await refresh();
    toast('success', `Recorded payment of INR ${amt} to ${distributor.companyName}.`);
  };

  const handleImportMedicines = async (rows: Record<string, unknown>[]) => {
    const pick = (row: Record<string, unknown>, keys: string[]): unknown => {
      const rowKeys = Object.keys(row);
      for (const k of keys) {
        if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== '') return row[k];
        const matchKey = rowKeys.find((rk) => rk.trim().toLowerCase() === k.toLowerCase());
        if (matchKey && row[matchKey] !== undefined && row[matchKey] !== null && String(row[matchKey]).trim() !== '') {
          return row[matchKey];
        }
      }
      return undefined;
    };
    const toNum = (v: unknown, fallback = 0): number => {
      if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v : fallback;
      const cleaned = String(v ?? '').replace(/[₹,%\s]/g, '').replace(/^rs\.?/i, '');
      const n = Number(cleaned);
      return Number.isFinite(n) && n >= 0 ? n : fallback;
    };
    const normalizeDateStr = (v: unknown, fallback: string): string => {
      if (v === undefined || v === null || String(v).trim() === '') return clip(fallback, 30);
      if (v instanceof Date && !Number.isNaN(v.getTime())) {
        return v.toISOString().slice(0, 10);
      }
      if (typeof v === 'number' && Number.isFinite(v) && v > 20000 && v < 100000) {
        const d = new Date(Math.round((v - 25569) * 86400 * 1000));
        if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
      }
      const s = String(v).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      const parsed = new Date(s);
      if (!Number.isNaN(parsed.getTime()) && s.length > 15) {
        return parsed.toISOString().slice(0, 10);
      }
      return clip(s, 30);
    };

    const existingBatchKeys = new Set(
      medicines.map((m) => `${m.name.trim().toLowerCase()}::${m.batchNo.trim().toLowerCase()}`)
    );
    let added = 0;
    for (const r of rows) {
      const rawName = pick(r, ['name', 'Drug Name', 'Drug Name / Composition', 'Medicine Name', 'Medicine', 'Item Name']);
      const name = clip(String(rawName ?? ''), 160);
      if (!name) continue;
      const batchNo = clip(String(pick(r, ['batchNo', 'Batch', 'Batch No', 'Batch Number']) ?? 'B-IMP'), 60) || 'B-IMP';
      const dedupKey = `${name.toLowerCase()}::${batchNo.toLowerCase()}`;
      if (existingBatchKeys.has(dedupKey)) continue;
      existingBatchKeys.add(dedupKey);

      const mrp = toNum(pick(r, ['mrp', 'MRP', 'MRP (₹)']), 0);
      const sellingPrice = toNum(pick(r, ['sellingPrice', 'Selling Price', 'Selling Price / Pack (₹)', 'Sell Price', 'Selling Price (₹)']), mrp);
      const purchasePrice = toNum(pick(r, ['purchasePrice', 'Purchase Price', 'Rate (₹)', 'Rate', 'Cost']), 0);
      const adjustedRate = toNum(pick(r, ['adjustedRate', 'Adj. Rate (₹)', 'Adj Rate']), purchasePrice);
      const discountPercent = toNum(pick(r, ['discountPercent', 'Discount (%)', 'Discount']), 0);
      const gstPercent = toNum(pick(r, ['gstPercent', 'GST (%)', 'GST']), 12);
      const marginPercentRaw = pick(r, ['marginPercent', 'Margin (%)', 'Margin']);
      const marginPercent = marginPercentRaw !== undefined ? toNum(marginPercentRaw, 0) : undefined;
      const stockQty = toNum(pick(r, ['stockQty', 'Qty', 'Qty (Packs)', 'Qty (Stock)', 'Stock']), 0);
      const freeQty = toNum(pick(r, ['freeQty', 'Free', 'Free (Packs)', 'Free Qty']), 0);
      const looseQty = toNum(pick(r, ['looseQty', 'Loose', 'Loose (Units)', 'Loose Qty']), 0);
      const minStock = toNum(pick(r, ['minStock', 'Min Stock']), 10);

      const composition = clip(String(pick(r, ['composition', 'Composition', 'Salt', 'genericName', 'Generic Name']) ?? ''), 240);
      const genericName = clip(String(pick(r, ['genericName', 'Generic Name', 'composition', 'Composition']) ?? ''), 160);
      const brandName = clip(String(pick(r, ['brandName', 'Brand Name', 'Brand']) ?? ''), 120);
      const category = clip(String(pick(r, ['category', 'Category']) ?? 'General'), 80) || 'General';
      const pack = clip(String(pick(r, ['pack', 'Pack', 'unit', 'Unit']) ?? ''), 40);
      const expiryDate = normalizeDateStr(pick(r, ['expiryDate', 'Expiry Date', 'Expiry', 'Exp']), todayStr()) || todayStr();
      const boxNumber = clip(String(pick(r, ['boxNumber', 'Box Number', 'Box', 'rackNo', 'Rack No']) ?? ''), 30);
      const hsnCode = clip(String(pick(r, ['hsnCode', 'HSN Code', 'HSN']) ?? ''), 30);
      const mfgDate = clip(String(pick(r, ['mfgDate', 'MFG', 'MFG Date']) ?? ''), 40);
      const manufacturer = clip(String(pick(r, ['manufacturer', 'Manufacturer', 'Company']) ?? ''), 120);
      const preferredSupplierName = clip(String(pick(r, ['preferredSupplierName', 'Supplier', 'Supplier Name']) ?? ''), 140);

      await createRecord('medicines', newId('med'), {
        medicineCode: clip(`MED-${101 + medicines.length + added}`, 40),
        name,
        ...(genericName ? { genericName } : {}),
        ...(composition ? { composition } : {}),
        ...(brandName ? { brandName } : {}),
        category,
        ...(manufacturer ? { manufacturer } : {}),
        ...(mfgDate ? { mfgDate } : {}),
        ...(pack ? { pack, unit: pack } : {}),
        ...(hsnCode ? { hsnCode } : {}),
        ...(boxNumber ? { boxNumber, rackNo: boxNumber } : {}),
        batchNo,
        expiryDate,
        stockQty,
        freeQty,
        looseQty,
        minStock,
        gstPercent,
        discountPercent,
        purchasePrice,
        adjustedRate,
        ...(marginPercent !== undefined ? { marginPercent } : {}),
        mrp: mrp > 0 ? mrp : sellingPrice,
        sellingPrice: sellingPrice > 0 ? sellingPrice : mrp,
        ...(preferredSupplierName ? { preferredSupplierName } : {}),
      });
      added++;
    }
    await refresh();
    toast('success', `Imported ${added} medicine(s)${rows.length > added ? ` (${rows.length - added} skipped)` : ''}.`);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-[#64748B]">
        Initializing Shri Lakshmi Hospital & Diabetes Specialty Center...
      </div>
    );
  }

  if (!user) {
    return <LoginView onSignIn={handleSignIn} loading={authLoading} error={authError} />;
  }

  if (accessPending || !staff) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
        <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-xl p-6 text-center space-y-4">
          <div className="w-11 h-11 rounded-lg bg-amber-50 text-[#D97706] flex items-center justify-center mx-auto">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-semibold text-[#0F172A]">Staff Access Pending</h2>
          <p className="text-sm text-[#64748B] leading-relaxed">
            Your account (<strong>{user.email}</strong>) is authenticated, but does not yet have an active staff role at Shri Lakshmi Hospital & Diabetes Specialty Center. Contact your Hospital Administrator to activate access.
          </p>
          <button onClick={() => signOut(auth)} className={btnSecondaryCls}>Sign Out</button>
        </div>
      </div>
    );
  }

  const refresh = () => loadAllData(staff);

  return (
    <div className="min-h-screen flex text-[#0F172A]">
      {/* Mobile Sidebar Overlay */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 bg-[#0F172A]/40 lg:hidden no-print" onClick={() => setMobileNavOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-white/95 backdrop-blur border-r border-[#DCE6EE] flex flex-col transition-transform duration-200 no-print ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-[#DCE6EE] bg-gradient-to-r from-[#F0FDFA] to-[#F0F9FF] flex items-center justify-between shrink-0">
          <button
            onClick={() => { setActiveModule('dashboard'); setSelectedPatientId(null); setMobileNavOpen(false); }}
            className="flex items-center gap-2.5 cursor-pointer min-w-0"
          >
            {branding.hospital.logoDataUrl ? (
              <img
                src={branding.hospital.logoDataUrl}
                alt={branding.hospital.name}
                className="w-8 h-8 rounded-lg object-contain bg-white border border-[#DCE6EE] p-0.5 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#0F766E] to-[#0284C7] text-white shadow-sm flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4" />
              </div>
            )}
            <span className="text-sm font-semibold tracking-tight text-[#0F172A] leading-tight text-left truncate">
              {branding.hospital.name || 'Shri Lakshmi Hospital'}
            </span>
          </button>
          <button onClick={() => setMobileNavOpen(false)} className="lg:hidden text-[#64748B] cursor-pointer" aria-label="Close menu">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id && !selectedPatientId;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveModule(item.id);
                  setSelectedPatientId(null);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? item.activeCls
                    : 'text-[#475569] hover:bg-[#F1F6F9] hover:text-[#0F172A]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? '' : item.iconColor}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#DCE6EE] bg-[#F8FAFC]/80 shrink-0">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#0D9488] to-[#0284C7] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {(staff.name || 'S').split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#0F172A] truncate">{staff.name}</div>
                <div className="text-[11px] text-[#5B6B7F] truncate">{staff.role}</div>
              </div>
            </div>
            <button
              onClick={() => signOut(auth)}
              title="Sign Out"
              className="p-2 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-red-50 transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/90 backdrop-blur border-b border-[#DCE6EE] px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="relative max-w-md w-full">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Quick search patient (ID, UHID, name, phone)..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:bg-white focus:border-[#0F766E] transition-colors"
              />
              {globalResults.length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#E2E8F0] rounded-xl shadow-lg py-1.5 z-50">
                  {globalResults.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        setSelectedPatientId(p.id);
                        setGlobalQuery('');
                      }}
                      className="w-full px-4 py-2 text-left hover:bg-[#F8FAFC] flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#0F172A] truncate">{p.fullName}</div>
                        <div className="text-[11px] text-[#64748B] font-mono tabular-nums">{p.patientCode} · {p.uhid}</div>
                      </div>
                      <span className="text-[11px] text-[#0F766E] shrink-0">Open Profile</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(isAdmin || hasPermission(staff, 'import_export', 'export')) && (
              <button
                disabled={quickBackingUp}
                onClick={async () => {
                  setQuickBackingUp(true);
                  try {
                    const { payload, filesIncluded } = await downloadFullBackupZip(staff.name, staff.email, isAdmin);
                    await logAudit(staff, 'BACKUP', 'settings', `Downloaded full day-close backup (${payload.totalRecords} records, ${filesIncluded} files).`);
                    await refresh();
                    toast('success', `Day-close backup saved (${payload.totalRecords} records, ${filesIncluded} files).`);
                  } catch (err) {
                    toast('error', err instanceof Error ? err.message : 'Backup download failed.');
                  } finally {
                    setQuickBackingUp(false);
                  }
                }}
                className={`${btnSecondaryCls} hidden md:inline-flex`}
                title={lastBackup?.dateStr === todayStr() ? 'Backed up today — click to save another copy' : 'Download full day-close recovery file (.zip)'}
              >
                <HardDriveDownload className="w-4 h-4 text-[#0F766E]" />
                <span>{quickBackingUp ? 'Backing up...' : 'Day-Close Backup'}</span>
              </button>
            )}
            <button
              onClick={refresh}
              disabled={loadingData}
              className="p-2 rounded-lg text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
              title="Refresh Data"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>
            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-lg text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
                title="Alerts & Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#DC2626] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadNotifs}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#E2E8F0] rounded-xl shadow-lg p-3 z-50">
                  <div className="flex items-center justify-between px-2 pb-2 border-b border-[#E2E8F0]">
                    <span className="text-xs font-semibold text-[#0F172A]">Operational Alerts</span>
                    <button onClick={() => setNotifOpen(false)} className="text-xs text-[#64748B] hover:text-[#0F172A] cursor-pointer">Close</button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#F1F5F9]">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[#64748B]">No alerts right now.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={async () => {
                            if (!n.read) {
                              await updateRecord('notifications', n.id, { read: true }, false);
                              setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                            }
                            if (n.targetModule) setActiveModule(n.targetModule as HmsModule);
                            setNotifOpen(false);
                          }}
                          className={`w-full text-left p-2.5 hover:bg-[#F8FAFC] cursor-pointer ${n.read ? 'opacity-65' : ''}`}
                        >
                          <div className={`text-xs font-semibold ${n.severity === 'critical' ? 'text-[#DC2626]' : n.severity === 'warning' ? 'text-[#D97706]' : 'text-[#0F766E]'}`}>
                            {n.title}
                          </div>
                          <p className="text-[11px] text-[#64748B] mt-0.5">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <button
              onClick={() => { setActiveModule('patients'); setSelectedPatientId(null); }}
              className={`${btnPrimaryCls} hidden sm:inline-flex`}
            >
              Patients
            </button>
          </div>
        </header>

        {/* Workspace Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {selectedPatient ? (
            <PatientDashboard
              patient={selectedPatient}
              appointments={appointments}
              consultations={consultations}
              prescriptions={prescriptions}
              pharmacySales={pharmacySales}
              labOrders={labOrders}
              invoices={invoices}
              documents={documents}
              admissions={admissions}
              onBack={() => setSelectedPatientId(null)}
              onBookAppointment={(p) => { setIntentPatient(p); setSelectedPatientId(null); setActiveModule('appointments'); }}
              onNewPrescription={(p) => { setIntentPatient(p); setSelectedPatientId(null); setActiveModule('prescriptions'); }}
              onOrderLab={(p) => { setIntentPatient(p); setSelectedPatientId(null); setActiveModule('laboratory'); }}
              onUploadDocument={async (p, files, cat) => {
                for (const file of Array.from(files)) {
                  const id = newId('doc');
                  await saveFileBlob(id, file);
                  await createImmutableRecord('documents', id, {
                    patientId: p.id,
                    patientName: p.fullName,
                    fileName: file.name,
                    category: cat,
                    tags: [],
                    description: '',
                    fileType: file.type || 'application/octet-stream',
                    fileSizeLabel: formatBytes(file.size),
                    storageRef: id,
                    uploadedBy: staff.name,
                    uploadedDate: todayStr(),
                    archived: false,
                  });
                }
                await logAudit(staff, 'UPLOAD', 'documents', `Uploaded ${files.length} file(s) for ${p.fullName}.`);
                await refresh();
                toast('success', `Uploaded ${files.length} document(s).`);
              }}
              onDeleteDocument={async (d) => {
                await removeRecord('documents', d.id);
                await deleteFileBlob(d.storageRef || d.id);
                await refresh();
                toast('success', 'Document removed.');
              }}
              canDeleteDoc={isAdmin}
              canSeeFinance={canSeeFinance}
            />
          ) : activeModule === 'dashboard' ? (
            <DashboardView
              patients={patients}
              doctors={doctors}
              staffList={staffList}
              appointments={appointments}
              admissions={admissions}
              invoices={invoices}
              pharmacySales={pharmacySales}
              pharmacyPurchases={pharmacyPurchases}
              medicines={medicines}
              distributors={distributors}
              labOrders={labOrders}
              notifications={notifications}
              widgets={widgets}
              onToggleWidget={async (id) => {
                const next = { ...widgets, [id]: !widgets[id] };
                setWidgets(next);
                if (isAdmin) await saveSetting('dashboard-widgets', next);
              }}
              onNavigate={(m) => setActiveModule(m as HmsModule)}
              onOpenPatient={(id) => setSelectedPatientId(id)}
              showSeedCta={isAdmin && !alreadySeeded && patients.length === 0}
              seeding={seeding}
              seedStatus={seedStatus}
              onSeedData={handleSeed}
              canSeeFinance={canSeeFinance}
            />
          ) : activeModule === 'patients' ? (
            <PatientsView
              patients={patients}
              appointments={appointments}
              prescriptions={prescriptions}
              onSave={async (data, existingId) => {
                if (existingId) {
                  await updateRecord('patients', existingId, data as Record<string, unknown>);
                  await logAudit(staff, 'UPDATE', 'patients', `Updated patient ${data.fullName}.`, existingId);
                  toast('success', 'Patient updated.');
                } else {
                  const id = newId('pat');
                  const seq = String(patients.length + 1).padStart(3, '0');
                  await createRecord('patients', id, {
                    ...data,
                    patientCode: `PAT-2026-${seq}`,
                    uhid: `UHID-${88100 + patients.length + 1}`,
                    registrationDate: data.registrationDate || todayStr(),
                    status: 'Active',
                    createdByName: staff.name,
                  });
                  await logAudit(staff, 'CREATE', 'patients', `Registered patient ${data.fullName}.`, id);
                  toast('success', `Registered ${data.fullName} (PAT-2026-${seq}).`);
                }
                await refresh();
              }}
              onMerge={async (sourceId, targetId) => {
                await updateRecord('patients', sourceId, { status: 'Merged', mergedIntoId: targetId });
                await logAudit(staff, 'MERGE', 'patients', `Merged ${sourceId} into ${targetId}.`, targetId);
                await refresh();
                toast('success', 'Duplicate patient record merged.');
              }}
              onDelete={async (id) => {
                await removeRecord('patients', id);
                await logAudit(staff, 'DELETE', 'patients', `Deleted patient ${id}.`, id);
                await refresh();
                toast('success', 'Patient deleted.');
              }}
              onOpenPatient={(id) => setSelectedPatientId(id)}
              canCreate={hasPermission(staff, 'patients', 'create')}
              canEdit={hasPermission(staff, 'patients', 'edit')}
              canDelete={hasPermission(staff, 'patients', 'delete')}
            />
          ) : activeModule === 'appointments' ? (
            <AppointmentsView
              appointments={appointments}
              patients={patients}
              doctors={doctors}
              labTests={labTests}
              labOrders={labOrders}
              admissions={admissions}
              invoices={invoices}
              documents={documents}
              staffName={staff.name}
              initialPatient={intentPatient}
              onClearInitialPatient={() => setIntentPatient(null)}
              onCreate={async (data) => {
                const id = newId('apt');
                await createRecord('appointments', id, data as unknown as Record<string, unknown>);
                await logAudit(staff, 'CREATE', 'appointments', `Booked ${data.appointmentNo} for ${data.patientName}.`, id);
                await refresh();
                toast('success', `Appointment booked (Token #${data.tokenNo}).`);
              }}
              onUpdateStatus={async (id, status) => {
                await updateRecord('appointments', id, { status });
                await refresh();
                toast('success', `Appointment marked ${status}.`);
              }}
              onCreateLabOrder={async (order) => {
                const id = newId('lo');
                await createRecord('labOrders', id, order as unknown as Record<string, unknown>);
                await logAudit(staff, 'ORDER', 'laboratory', `Ordered ${order.testName} from appointment for ${order.patientName}.`, id);
                await refresh();
                toast('success', `Blood test order ${order.orderNo} created.`);
              }}
              onUpdateLabOrder={async (id, patch) => {
                await updateRecord('labOrders', id, patch as unknown as Record<string, unknown>);
                await logAudit(staff, 'UPDATE', 'laboratory', `Updated lab order ${id} from appointments.`, id);
                await refresh();
                toast('success', 'Lab report saved.');
              }}
              onCreateInvoice={async (inv) => {
                const id = newId('inv');
                await createRecord('invoices', id, inv as unknown as Record<string, unknown>);
                await logAudit(staff, 'CREATE', 'billing', `Created ${inv.invoiceNo} (${inv.category}) from appointments for ${inv.patientName}.`, id);
                await refresh();
                toast('success', `Bill ${inv.invoiceNo} generated.`);
              }}
              onUpdateAppointmentPayment={async (id, patch) => {
                await updateRecord('appointments', id, patch as unknown as Record<string, unknown>);
                await logAudit(staff, 'UPDATE', 'appointments', `Saved bill payment (${patch.paymentMode || 'Cash'}, paid INR ${patch.paidAmount ?? 0}, due INR ${patch.balanceDue ?? 0}).`, id);
                await refresh();
                toast('success', 'Appointment bill payment saved.');
              }}
              onUpdateAppointment={async (id, patch) => {
                await updateRecord('appointments', id, patch as unknown as Record<string, unknown>);
                await logAudit(
                  staff,
                  'UPDATE',
                  'appointments',
                  `Updated appointment (${patch.followUpDate ? `Follow-up: ${patch.followUpDate}` : 'No follow-up date'}${patch.remarks ? `, Remarks saved` : ''}${patch.status ? `, Status: ${patch.status}` : ''}).`,
                  id
                );
                await refresh();
                toast('success', 'Follow-up details saved.');
              }}
              onUploadDocuments={async (p, files, cat, desc, tags) => {
                const list = Array.from(files);
                for (const file of list) {
                  const id = newId('doc');
                  await saveFileBlob(id, file);
                  await createImmutableRecord('documents', id, {
                    patientId: p.id,
                    patientName: p.fullName.slice(0, 140),
                    fileName: file.name.slice(0, 200),
                    category: cat.slice(0, 80),
                    tags: tags.slice(0, 10),
                    description: desc.slice(0, 600),
                    fileType: (file.type || 'application/octet-stream').slice(0, 100),
                    fileSizeLabel: formatBytes(file.size).slice(0, 40),
                    storageRef: id,
                    uploadedBy: staff.name.slice(0, 120),
                    uploadedDate: todayStr(),
                    archived: false,
                  });
                }
                await logAudit(staff, 'UPLOAD', 'documents', `Uploaded ${list.length} file(s) from appointment for ${p.fullName}.`);
                await refresh();
                toast('success', `Saved ${list.length} file(s) to patient record.`);
              }}
              onDeleteDocument={async (d) => {
                await removeRecord('documents', d.id);
                await deleteFileBlob(d.storageRef || d.id);
                await refresh();
                toast('success', 'Document deleted.');
              }}
              onOpenPatient={(id) => setSelectedPatientId(id)}
              canCreate={hasPermission(staff, 'appointments', 'create')}
              canEdit={hasPermission(staff, 'appointments', 'edit')}
              canCreateLab={hasPermission(staff, 'laboratory', 'create')}
              canEditLab={hasPermission(staff, 'laboratory', 'edit')}
              canApproveLab={isAdmin || hasPermission(staff, 'laboratory', 'approve')}
              canCreateInvoice={hasPermission(staff, 'billing', 'create') || isAdmin}
              canUploadDocs={hasPermission(staff, 'documents', 'create') || hasPermission(staff, 'appointments', 'edit') || isAdmin}
              canDeleteDocs={isAdmin}
              canSeeFinance={canSeeFinance}
            />
          ) : activeModule === 'doctors' ? (
            <DoctorsView
              doctors={doctors}
              appointments={appointments}
              onSave={async (data, id) => {
                if (id) {
                  await updateRecord('doctors', id, data as Record<string, unknown>);
                  toast('success', 'Doctor profile updated.');
                } else {
                  const docId = newId('doc');
                  await createRecord('doctors', docId, {
                    ...data,
                    doctorCode: `DOC-${101 + doctors.length}`,
                  });
                  toast('success', 'Doctor added.');
                }
                await refresh();
              }}
              canCreate={hasPermission(staff, 'doctors', 'create')}
              canEdit={hasPermission(staff, 'doctors', 'edit')}
            />
          ) : activeModule === 'opd' ? (
            <OpdView
              appointments={appointments}
              consultations={consultations}
              patients={patients}
              doctors={doctors}
              onSaveConsultation={async (c) => {
                const id = newId('con');
                await createRecord('consultations', id, c as unknown as Record<string, unknown>);
                await logAudit(staff, 'CREATE', 'opd', `Recorded consultation for ${c.patientName}.`, id);
                await refresh();
                toast('success', 'Consultation saved.');
              }}
              onOpenPatient={(id) => setSelectedPatientId(id)}
              onWriteRx={(p) => { setIntentPatient(p); setActiveModule('prescriptions'); }}
              onOrderLab={(p) => { setIntentPatient(p); setActiveModule('laboratory'); }}
              canCreate={hasPermission(staff, 'opd', 'create')}
            />
          ) : activeModule === 'ipd' ? (
            <IpdView
              wards={wards}
              admissions={admissions}
              patients={patients}
              doctors={doctors}
              onAdmit={async (adm, ward) => {
                const admId = newId('adm');
                await createRecord('admissions', admId, adm as unknown as Record<string, unknown>);
                await updateRecord('wards', ward.id, {
                  status: 'Occupied',
                  patientId: adm.patientId,
                  patientName: adm.patientName,
                  admissionId: admId,
                });
                await logAudit(staff, 'ADMIT', 'ipd', `Admitted ${adm.patientName} to ${ward.bedNo}.`, admId);
                await refresh();
                toast('success', `${adm.patientName} admitted to Bed ${ward.bedNo}.`);
              }}
              onUpdateAdmission={async (id, patch) => {
                await updateRecord('admissions', id, patch as Record<string, unknown>);
                await refresh();
                toast('success', 'Nursing notes & MAR updated.');
              }}
              onDischarge={async (adm, summary) => {
                await updateRecord('admissions', adm.id, {
                  status: 'Discharged',
                  dischargeDate: todayStr(),
                  dischargeSummary: summary,
                });
                await updateRecord('wards', adm.wardId, {
                  status: 'Available',
                  patientId: '',
                  patientName: '',
                  admissionId: '',
                });
                const days = Math.max(1, Math.ceil((Date.now() - new Date(adm.admissionDate).getTime()) / (1000 * 60 * 60 * 24)));
                const total = days * (adm.dailyCharges || 2500);
                const dep = adm.depositAmount || 0;
                const invId = newId('inv');
                await createRecord('invoices', invId, {
                  invoiceNo: `INV-2026-${String(invoices.length + 1).padStart(3, '0')}`,
                  patientId: adm.patientId,
                  patientName: adm.patientName,
                  category: 'Admission & Bed Charges',
                  items: [{ name: `${adm.wardName} Stay (${days} day(s)) - Bed ${adm.bedNo}`, qty: days, unitPrice: adm.dailyCharges || 2500, gstPercent: 0, amount: total }],
                  subtotal: total,
                  discount: 0,
                  gstAmount: 0,
                  depositApplied: dep,
                  totalAmount: total,
                  paidAmount: Math.min(total, dep),
                  balanceDue: Math.max(0, total - dep),
                  paymentMode: 'Cash',
                  paymentStatus: dep >= total ? 'Paid' : dep > 0 ? 'Partial' : 'Pending',
                  paymentHistory: dep > 0 ? [{ date: todayStr(), amount: Math.min(total, dep), mode: 'Cash', type: 'Initial', by: staff.name }] : [],
                  cashierName: staff.name,
                  date: todayStr(),
                });
                await refresh();
                toast('success', `${adm.patientName} discharged & final invoice generated.`);
              }}
              onAddBed={async (bed) => {
                const id = newId('bed');
                await createRecord('wards', id, bed as unknown as Record<string, unknown>, false);
                await refresh();
                toast('success', `Bed ${bed.bedNo} added.`);
              }}
              onOpenPatient={(id) => setSelectedPatientId(id)}
              canCreate={hasPermission(staff, 'ipd', 'create')}
              canEdit={hasPermission(staff, 'ipd', 'edit')}
            />
          ) : activeModule === 'prescriptions' ? (
            <PrescriptionsView
              prescriptions={prescriptions}
              patients={patients}
              doctors={doctors}
              medicines={medicines}
              labTests={labTests}
              staffName={staff.name}
              initialPatient={intentPatient}
              onClearInitialPatient={() => setIntentPatient(null)}
              onCreate={async (rx) => {
                const id = newId('rx');
                await createRecord('prescriptions', id, rx as unknown as Record<string, unknown>);
                await logAudit(staff, 'CREATE', 'prescriptions', `Created ${rx.rxNumber} for ${rx.patientName}.`, id);
                await refresh();
                toast('success', `Prescription ${rx.rxNumber} saved.`);
              }}
              onUpdate={async (id, patch) => {
                await updateRecord('prescriptions', id, patch as Record<string, unknown>);
                await logAudit(staff, 'UPDATE', 'prescriptions', `Updated prescription ${id} (v${patch.revisionCount || 2}).`, id);
                await refresh();
                toast('success', `Prescription revision v${patch.revisionCount || 2} saved.`);
              }}
              onOpenPatient={(id) => setSelectedPatientId(id)}
              canCreate={hasPermission(staff, 'prescriptions', 'create')}
              canEdit={hasPermission(staff, 'prescriptions', 'edit')}
            />
          ) : activeModule === 'pharmacy' ? (
            <PharmacyView
              medicines={medicines}
              sales={pharmacySales}
              purchases={pharmacyPurchases}
              distributors={distributors}
              invoices={invoices}
              patients={patients}
              stockLogs={stockLogs}
              staffName={staff.name}
              onSaveMedicine={async (m, id) => {
                if (id) {
                  await updateRecord('medicines', id, m as Record<string, unknown>);
                  toast('success', 'Medicine updated.');
                } else {
                  const mid = newId('med');
                  await createRecord('medicines', mid, { ...m, medicineCode: `MED-${101 + medicines.length}` });
                  toast('success', 'Medicine added to inventory.');
                }
                await refresh();
              }}
              onCreateSale={async (sale, updates) => {
                const id = newId('sale');
                await createRecord('pharmacySales', id, sale as unknown as Record<string, unknown>);
                for (const u of updates) {
                  const prevMed = medicines.find((m) => m.id === u.id);
                  const medPatch: Record<string, unknown> = { stockQty: u.newQty };
                  if (u.newLooseQty !== undefined) medPatch.looseQty = u.newLooseQty;
                  await updateRecord('medicines', u.id, medPatch);
                  if (prevMed) {
                    await createImmutableRecord('stockLogs', newId('slog'), {
                      medicineId: prevMed.id,
                      medicineName: prevMed.name,
                      batchNo: prevMed.batchNo,
                      actionType: 'Sale',
                      previousQty: prevMed.stockQty,
                      changeQty: u.newQty - prevMed.stockQty,
                      newQty: u.newQty,
                      reason: `POS ${sale.invoiceNo}${u.newLooseQty !== undefined ? ` (Loose: ${u.newLooseQty})` : ''}`,
                      actorName: staff.name,
                      dateStr: nowDisplay(),
                    });
                  }
                }
                // Sync unpaid/credit pharmacy bills to the patient's unified billing ledger
                const paidAmt = sale.paidAmount ?? 0;
                if (sale.patientId && paidAmt < sale.totalAmount) {
                  const bal = Math.max(0, sale.totalAmount - paidAmt);
                  await createRecord('invoices', newId('inv'), {
                    invoiceNo: `INV-PHM-${String(invoices.length + 1).padStart(3, '0')}`,
                    patientId: sale.patientId,
                    patientName: sale.patientName,
                    category: 'Pharmacy Charges',
                    items: sale.items,
                    subtotal: sale.subtotal ?? sale.totalAmount,
                    discount: sale.discount ?? 0,
                    gstAmount: sale.gstAmount ?? 0,
                    totalAmount: sale.totalAmount,
                    paidAmount: paidAmt,
                    balanceDue: bal,
                    paymentMode: sale.paymentMode,
                    paymentStatus: paidAmt > 0 ? 'Partial' : 'Pending',
                    paymentHistory: paidAmt > 0 ? [{ date: sale.saleDate, amount: paidAmt, mode: sale.paymentMode, type: 'Initial', by: staff.name }] : [],
                    cashierName: staff.name,
                    notes: `Linked from Pharmacy Bill ${sale.invoiceNo}`,
                    date: sale.saleDate,
                  });
                }
                await logAudit(staff, 'SALE', 'pharmacy', `POS Invoice ${sale.invoiceNo} (INR ${sale.totalAmount}).`, id);
                await refresh();
                toast('success', `Sale completed · Invoice ${sale.invoiceNo}`);
              }}
              onReturnSale={async (sale, reason) => {
                await updateRecord('pharmacySales', sale.id, { status: 'Returned', paymentStatus: 'Refunded', returnReason: reason });
                await refresh();
                toast('info', `Invoice ${sale.invoiceNo} marked returned.`);
              }}
              onCreatePurchase={async (p, medId, addQty) => {
                const id = newId('pur');
                await createRecord('pharmacyPurchases', id, p as unknown as Record<string, unknown>);
                const med = medicines.find((m) => m.id === medId);
                if (med) {
                  const newQty = med.stockQty + addQty;
                  await updateRecord('medicines', medId, { stockQty: newQty });
                  await createImmutableRecord('stockLogs', newId('slog'), {
                    medicineId: med.id,
                    medicineName: med.name,
                    batchNo: med.batchNo,
                    actionType: 'Purchase',
                    previousQty: med.stockQty,
                    changeQty: addQty,
                    newQty,
                    reason: `PO ${p.poNumber}`,
                    actorName: staff.name,
                    dateStr: nowDisplay(),
                  });
                }
                const dist = distributors.find((d) => d.id === p.supplierId);
                if (dist) await updateRecord('distributors', dist.id, { currentBalance: (dist.currentBalance || 0) + p.totalAmount });
                await logAudit(staff, 'PURCHASE', 'pharmacy', `Approved PO ${p.poNumber} from ${p.supplierName}.`, id);
                await refresh();
                toast('success', `Purchase approved & stock increased by ${addQty}.`);
              }}
              onAdjustStock={async (med, newQty, actionType, reason) => {
                await updateRecord('medicines', med.id, { stockQty: newQty });
                await createImmutableRecord('stockLogs', newId('slog'), {
                  medicineId: med.id,
                  medicineName: med.name,
                  batchNo: med.batchNo,
                  actionType,
                  previousQty: med.stockQty,
                  changeQty: newQty - med.stockQty,
                  newQty,
                  reason,
                  actorName: staff.name,
                  dateStr: nowDisplay(),
                });
                await logAudit(staff, 'STOCK_AUDIT', 'pharmacy', `${actionType}: ${med.name} (${med.stockQty} → ${newQty}).`, med.id);
                await refresh();
                toast('success', `${actionType} logged for ${med.name}.`);
              }}
              onSaveDistributor={async (d, id) => {
                if (id) {
                  await updateRecord('distributors', id, d as Record<string, unknown>);
                  toast('success', 'Pharmacy distributor updated.');
                } else {
                  const did = newId('dist');
                  await createRecord('distributors', did, {
                    ...d,
                    distributorType: d.distributorType || 'Pharmacy',
                    distributorCode: `DIST-${String(distributors.length + 1).padStart(3, '0')}`,
                    currentBalance: d.openingBalance || 0,
                  });
                  toast('success', 'Pharmacy distributor added.');
                }
                await refresh();
              }}
              onAddDistributorBill={handleAddDistributorBill}
              onAddDistributorPayment={handleAddDistributorPayment}
              onImportMedicines={handleImportMedicines}
              onNotify={(msg) => toast('success', msg)}
              onError={(msg) => toast('error', msg)}
              expenses={expenses}
              canCreate={hasPermission(staff, 'pharmacy', 'create')}
              canEdit={hasPermission(staff, 'pharmacy', 'edit')}
              canExport={isAdmin || hasPermission(staff, 'pharmacy', 'export') || hasPermission(staff, 'import_export', 'export')}
              canSeeFinance={canSeeFinance}
            />
          ) : activeModule === 'distributors' ? (
            <DistributorsView
              distributors={distributors}
              purchases={pharmacyPurchases}
              expenses={expenses}
              medicines={medicines}
              onSave={async (d, id) => {
                if (id) {
                  await updateRecord('distributors', id, d as Record<string, unknown>);
                  toast('success', 'Distributor updated.');
                } else {
                  const did = newId('dist');
                  await createRecord('distributors', did, {
                    ...d,
                    distributorCode: `DIST-${String(distributors.length + 1).padStart(3, '0')}`,
                    currentBalance: d.openingBalance || 0,
                  });
                  toast('success', 'Distributor added.');
                }
                await refresh();
              }}
              onAddBill={handleAddDistributorBill}
              onAddPayment={handleAddDistributorPayment}
              canCreate={hasPermission(staff, 'distributors', 'create')}
              canEdit={hasPermission(staff, 'distributors', 'edit')}
              canSeeFinance={canSeeFinance}
            />
          ) : activeModule === 'laboratory' ? (
            <LabView
              labTests={labTests}
              labOrders={labOrders}
              patients={patients}
              doctors={doctors}
              distributors={distributors}
              purchases={pharmacyPurchases}
              expenses={expenses}
              staffName={staff.name}
              initialPatient={intentPatient}
              onClearInitialPatient={() => setIntentPatient(null)}
              onSaveDistributor={async (d, id) => {
                if (id) {
                  await updateRecord('distributors', id, d as Record<string, unknown>);
                  toast('success', 'Lab distributor updated.');
                } else {
                  const did = newId('dist');
                  await createRecord('distributors', did, {
                    ...d,
                    distributorType: d.distributorType || 'Laboratory',
                    distributorCode: `DIST-${String(distributors.length + 1).padStart(3, '0')}`,
                    currentBalance: d.openingBalance || 0,
                  });
                  toast('success', 'Lab distributor added.');
                }
                await refresh();
              }}
              onAddDistributorBill={handleAddDistributorBill}
              onAddDistributorPayment={handleAddDistributorPayment}
              onSaveTest={async (t, id) => {
                if (id) {
                  await updateRecord('labTests', id, t as Record<string, unknown>);
                  await logAudit(staff, 'UPDATE', 'laboratory', `Updated lab ${t.department === 'Package' ? 'package' : 'test'} ${t.name || id}.`, id);
                  toast('success', t.department === 'Package' ? 'Lab package updated.' : 'Lab test updated.');
                } else {
                  const newTestId = newId('lt');
                  await createRecord('labTests', newTestId, t as Record<string, unknown>);
                  await logAudit(staff, 'CREATE', 'laboratory', `Added lab ${t.department === 'Package' ? 'package' : 'test'} ${t.name || newTestId}.`, newTestId);
                  toast('success', t.department === 'Package' ? 'Lab package added.' : 'Lab test added to master.');
                }
                await refresh();
              }}
              onImportTests={async (items) => {
                let added = 0;
                let updated = 0;
                for (const item of items) {
                  if (item.existingId) {
                    await updateRecord('labTests', item.existingId, item.data as Record<string, unknown>);
                    updated += 1;
                  } else {
                    const newTestId = newId('lt');
                    await createRecord('labTests', newTestId, item.data as Record<string, unknown>);
                    added += 1;
                  }
                }
                await logAudit(staff, 'IMPORT', 'laboratory', `Imported Test Master file (${added} added, ${updated} updated).`);
                await refresh();
                toast('success', `Test Master import complete: ${added} added, ${updated} updated.`);
                return { added, updated };
              }}
              onDeleteTest={async (id) => {
                const target = labTests.find((x) => x.id === id);
                await removeRecord('labTests', id);
                await logAudit(staff, 'DELETE', 'laboratory', `Deleted lab ${target?.department === 'Package' ? 'package' : 'test'} ${target?.name || id}.`, id);
                await refresh();
                toast('info', target?.department === 'Package' ? 'Lab package deleted.' : 'Lab test deleted.');
              }}
              onCreateOrder={async (o) => {
                const id = newId('lo');
                await createRecord('labOrders', id, o as unknown as Record<string, unknown>);
                await logAudit(staff, 'ORDER', 'laboratory', `Ordered ${o.testName} for ${o.patientName}.`, id);
                await refresh();
                toast('success', `Lab order ${o.orderNo} created.`);
              }}
              onCreateOrders={async (orders) => {
                if (orders.length === 0) return;
                for (const o of orders) {
                  const id = newId('lo');
                  await createRecord('labOrders', id, o as unknown as Record<string, unknown>);
                  await logAudit(staff, 'ORDER', 'laboratory', `Ordered ${o.testName} for ${o.patientName}.`, id);
                }
                await refresh();
                if (orders.length === 1) {
                  toast('success', `Lab order ${orders[0].orderNo} created.`);
                } else {
                  const total = orders.reduce((s, x) => s + x.price, 0);
                  toast(
                    'success',
                    `Created ${orders.length} lab orders (${orders[0].orderNo}–${orders[orders.length - 1].orderNo}) for ${orders[0].patientName} · ₹${total.toLocaleString('en-IN')}.`
                  );
                }
              }}
              onUpdateOrder={async (id, patch) => {
                await updateRecord('labOrders', id, patch as Record<string, unknown>);
                if (patch.hasCritical) {
                  await createImmutableRecord('notifications', newId('notif'), {
                    type: 'Critical Lab',
                    title: 'Critical lab result flagged',
                    message: `Order ${id} has critical abnormal parameters requiring doctor review.`,
                    severity: 'critical',
                    targetModule: 'laboratory',
                    read: false,
                    dateStr: todayStr(),
                  });
                }
                await refresh();
                toast('success', 'Lab order updated.');
              }}
              onDeleteOrder={async (id) => {
                const target = labOrders.find((x) => x.id === id);
                await removeRecord('labOrders', id);
                await logAudit(staff, 'DELETE', 'laboratory', `Deleted lab order ${target?.orderNo || id}.`, id);
                await refresh();
                toast('info', 'Lab order deleted.');
              }}
              onOpenPatient={(id) => setSelectedPatientId(id)}
              canCreate={hasPermission(staff, 'laboratory', 'create')}
              canEdit={hasPermission(staff, 'laboratory', 'edit')}
              canApprove={hasPermission(staff, 'laboratory', 'approve')}
              canDelete={isAdmin}
            />
          ) : activeModule === 'billing' ? (
            <BillingView
              invoices={invoices}
              expenses={expenses}
              patients={patients}
              staffName={staff.name}
              onCreateInvoice={async (inv) => {
                const id = newId('inv');
                await createRecord('invoices', id, inv as unknown as Record<string, unknown>);
                await logAudit(staff, 'CREATE', 'billing', `Created ${inv.invoiceNo} for ${inv.patientName}.`, id);
                await refresh();
                toast('success', `Invoice ${inv.invoiceNo} generated.`);
              }}
              onRecordPayment={async (inv, amt, mode) => {
                const newPaid = inv.paidAmount + amt;
                const bal = Math.max(0, inv.totalAmount - newPaid);
                const prevHist = inv.paymentHistory ? [...inv.paymentHistory] : [];
                if (prevHist.length === 0 && inv.paidAmount > 0) {
                  prevHist.push({ date: inv.date, amount: inv.paidAmount, mode: inv.paymentMode || 'Cash', type: 'Initial', by: inv.cashierName || staff.name });
                }
                const nextHist = [...prevHist, { date: todayStr(), amount: amt, mode, type: 'Due Received' as const, by: staff.name }].slice(-25);
                await updateRecord('invoices', inv.id, {
                  paidAmount: newPaid,
                  balanceDue: bal,
                  paymentMode: mode,
                  paymentStatus: bal === 0 ? 'Paid' : 'Partial',
                  paymentHistory: nextHist,
                });
                await logAudit(staff, 'PAYMENT', 'billing', `Collected INR ${amt} (${mode}) due on ${inv.invoiceNo}.`, inv.id);
                await refresh();
                toast('success', `Recorded payment of INR ${amt}.`);
              }}
              onRefundInvoice={async (inv, amt, mode, reason) => {
                const prevHist = inv.paymentHistory ? [...inv.paymentHistory] : [];
                if (prevHist.length === 0 && inv.paidAmount > 0) {
                  prevHist.push({ date: inv.date, amount: inv.paidAmount, mode: inv.paymentMode || 'Cash', type: 'Initial', by: inv.cashierName || staff.name });
                }
                const nextHist = [...prevHist, { date: todayStr(), amount: amt, mode, type: 'Refund' as const, by: staff.name }].slice(-25);
                const remainingPaid = Math.max(0, inv.paidAmount - amt);
                const noteText = reason ? `${inv.notes ? inv.notes + ' · ' : ''}Refund: ${reason}`.slice(0, 580) : (inv.notes || '');
                await updateRecord('invoices', inv.id, {
                  paidAmount: remainingPaid,
                  balanceDue: 0,
                  paymentStatus: 'Refunded',
                  paymentHistory: nextHist,
                  ...(noteText ? { notes: noteText } : {}),
                });
                await logAudit(staff, 'REFUND', 'billing', `Refunded INR ${amt} (${mode}) on ${inv.invoiceNo}.`, inv.id);
                await refresh();
                toast('info', `Refunded INR ${amt} on ${inv.invoiceNo}.`);
              }}
              onCancelInvoice={async (inv) => {
                await updateRecord('invoices', inv.id, { paymentStatus: 'Cancelled', balanceDue: 0 });
                await refresh();
                toast('info', `Invoice ${inv.invoiceNo} cancelled.`);
              }}
              onCreateExpense={async (exp) => {
                const id = newId('exp');
                await createRecord('expenses', id, exp as unknown as Record<string, unknown>);
                await logAudit(staff, 'CREATE', 'billing', `Expense ${exp.voucherNo}: ${exp.category} INR ${exp.amount} (${exp.paymentMode}).`, id);
                await refresh();
                toast('success', `Expense ${exp.voucherNo} recorded.`);
              }}
              onDeleteExpense={async (id) => {
                await removeRecord('expenses', id);
                await logAudit(staff, 'DELETE', 'billing', `Deleted expense voucher ${id}.`, id);
                await refresh();
                toast('info', 'Expense voucher deleted.');
              }}
              onOpenPatient={(id) => setSelectedPatientId(id)}
              canCreate={hasPermission(staff, 'billing', 'create')}
              canEdit={hasPermission(staff, 'billing', 'edit')}
              canApprove={hasPermission(staff, 'billing', 'approve')}
              canDeleteExpense={isAdmin}
            />
          ) : activeModule === 'documents' ? (
            <DocumentsView
              documents={documents}
              patients={patients}
              onUpload={async (p, files, cat, desc, tags) => {
                for (const file of Array.from(files)) {
                  const id = newId('doc');
                  await saveFileBlob(id, file);
                  await createImmutableRecord('documents', id, {
                    patientId: p.id,
                    patientName: p.fullName,
                    fileName: file.name,
                    category: cat,
                    tags: tags.slice(0, 10),
                    description: desc,
                    fileType: file.type || 'application/octet-stream',
                    fileSizeLabel: formatBytes(file.size),
                    storageRef: id,
                    uploadedBy: staff.name,
                    uploadedDate: todayStr(),
                    archived: false,
                  });
                }
                await refresh();
                toast('success', `Uploaded ${files.length} document(s).`);
              }}
              onDelete={async (d) => {
                await removeRecord('documents', d.id);
                await deleteFileBlob(d.storageRef || d.id);
                await refresh();
                toast('success', 'Document deleted.');
              }}
              onOpenPatient={(id) => setSelectedPatientId(id)}
              onNotify={(msg) => toast('success', msg)}
              canCreate={hasPermission(staff, 'documents', 'create')}
              canDelete={isAdmin}
            />
          ) : activeModule === 'reports' ? (
            <ReportsView
              patients={patients}
              doctors={doctors}
              appointments={appointments}
              admissions={admissions}
              invoices={invoices}
              expenses={expenses}
              pharmacySales={pharmacySales}
              medicines={medicines}
              labOrders={labOrders}
              canSeeFinance={canSeeFinance}
            />
          ) : activeModule === 'import_export' ? (
            <ImportExportView
              patients={patients}
              appointments={appointments}
              prescriptions={prescriptions}
              medicines={medicines}
              distributors={distributors}
              pharmacySales={pharmacySales}
              pharmacyPurchases={pharmacyPurchases}
              labOrders={labOrders}
              invoices={invoices}
              staffList={staffList}
              documents={documents}
              lastBackup={lastBackup}
              isAdmin={isAdmin}
              currentStaffName={staff.name}
              currentStaffEmail={staff.email}
              consultationsCount={consultations.length}
              admissionsCount={admissions.length}
              expensesCount={expenses.length}
              onClearPatientAndBillingData={async ({ includeExpenses }, onProgress) => {
                if (!isAdmin) throw new Error('Only administrators can delete hospital data.');
                const collections = [
                  { name: 'patients', label: 'patients' },
                  { name: 'appointments', label: 'appointments' },
                  { name: 'consultations', label: 'OPD consultations' },
                  { name: 'prescriptions', label: 'prescriptions' },
                  { name: 'admissions', label: 'IPD admissions' },
                  { name: 'labOrders', label: 'lab orders & reports' },
                  { name: 'documents', label: 'patient documents' },
                  { name: 'invoices', label: 'billing invoices' },
                  { name: 'pharmacySales', label: 'pharmacy sales' },
                  ...(includeExpenses ? [{ name: 'expenses', label: 'hospital expenses' }] : []),
                ];
                const details: Record<string, number> = {};
                let deletedTotal = 0;

                for (const col of collections) {
                  let colDeleted = 0;
                  while (true) {
                    onProgress?.(`Deleting ${col.label} (${colDeleted} removed)...`);
                    const snap = await getDocs(query(collection(db, col.name), limit(250)));
                    if (snap.empty) break;
                    for (const d of snap.docs) {
                      if (col.name === 'documents') {
                        try {
                          await deleteFileBlob(d.id);
                        } catch {
                          // Best-effort local blob removal
                        }
                      }
                      await deleteDoc(doc(db, col.name, d.id));
                      colDeleted += 1;
                      deletedTotal += 1;
                    }
                    if (snap.size < 250) break;
                  }
                  details[col.name] = colDeleted;
                }

                // Reset any beds that were marked Occupied by deleted admissions
                onProgress?.('Resetting occupied ward beds...');
                const wardSnap = await getDocs(query(collection(db, 'wards'), limit(200)));
                for (const wd of wardSnap.docs) {
                  const data = wd.data();
                  if (data.status === 'Occupied' || data.patientId || data.admissionId) {
                    await updateRecord('wards', wd.id, {
                      status: 'Available',
                      patientId: '',
                      patientName: '',
                      admissionId: '',
                    });
                  }
                }

                await logAudit(
                  staff,
                  'BULK_DELETE',
                  'settings',
                  `Cleared ${deletedTotal} patient & billing record(s) (expenses ${includeExpenses ? 'included' : 'kept'}).`
                );
                await refresh();
                return { deletedTotal, details };
              }}
              onBackupDone={async () => {
                await logAudit(staff, 'BACKUP', 'settings', 'Downloaded full recovery backup file.');
                await refresh();
              }}
              onRestored={async () => {
                await logAudit(staff, 'RESTORE', 'settings', 'Restored hospital records from backup file.');
                await refresh();
              }}
              onNotify={(msg) => toast('success', msg)}
              onError={(msg) => toast('error', msg)}
              onImportPatients={async (rows) => {
                const phones = new Set(patients.map((p) => p.phone.replace(/\D/g, '')));
                let added = 0;
                for (const r of rows) {
                  const phone = clip(String(r.phone ?? r.Phone ?? r.Mobile ?? ''), 32);
                  const fullName = clip(String(r.fullName ?? r['Full Name'] ?? r.name ?? r.Name ?? ''), 140);
                  const phoneDigits = phone.replace(/\D/g, '');
                  if (!fullName || !phone || (phoneDigits && phones.has(phoneDigits))) continue;
                  if (phoneDigits) phones.add(phoneDigits);
                  const id = newId('pat');
                  const seq = String(patients.length + added + 1).padStart(3, '0');
                  const genderRaw = String(r.gender ?? r.Gender ?? '').trim().toLowerCase();
                  const gender = genderRaw === 'female' || genderRaw === 'f' ? 'Female' : genderRaw === 'other' ? 'Other' : 'Male';
                  const ageNum = Number(r.age ?? r.Age);
                  await createRecord('patients', id, {
                    patientCode: clip(`PAT-2026-${seq}`, 40),
                    uhid: clip(`UHID-${88100 + patients.length + added + 1}`, 40),
                    fullName,
                    gender,
                    age: Number.isFinite(ageNum) && ageNum > 0 ? ageNum : undefined,
                    phone,
                    email: clip(String(r.email ?? r.Email ?? ''), 160),
                    bloodGroup: clip(String(r.bloodGroup ?? r['Blood Group'] ?? ''), 12),
                    city: clip(String(r.city ?? r.City ?? ''), 80),
                    allergies: clip(String(r.allergies ?? r.Allergies ?? ''), 800),
                    registrationDate: clip(todayStr(), 40),
                    status: 'Active',
                    createdByName: clip(staff.name, 120),
                  });
                  added++;
                }
                await refresh();
                toast('success', `Imported ${added} new patient(s) (duplicates skipped).`);
              }}
              onImportMedicines={handleImportMedicines}
              canExport={isAdmin || hasPermission(staff, 'import_export', 'export')}
              canImport={isAdmin || hasPermission(staff, 'import_export', 'create')}
            />
          ) : activeModule === 'settings' ? (
            <HospitalProfileView
              branding={branding}
              canEdit={isAdmin}
              onSave={async (cfg) => {
                await saveSetting('hospital-profile', cfg as unknown as Record<string, unknown>);
                setBranding(cfg);
                setActiveBranding(cfg);
                await logAudit(staff, 'UPDATE', 'settings', 'Updated Hospital, Pharmacy, and Lab profiles & letterhead settings.');
                toast('success', 'Hospital, Pharmacy & Lab profiles and letterheads saved.');
              }}
            />
          ) : (
            <StaffRolesView
              staffList={staffList}
              auditLogs={auditLogs}
              roles={roles}
              invites={invites}
              currentStaff={staff}
              onSaveStaff={async (data, id) => {
                if (id) {
                  await updateRecord('staff', id, data as Record<string, unknown>);
                  toast('success', 'Staff permissions updated.');
                } else {
                  const sid = newId('staff');
                  await createRecord('staff', sid, data as Record<string, unknown>);
                  toast('success', `Staff account added for ${data.email}.`);
                }
                await refresh();
              }}
              onDeleteStaff={async (id) => {
                await removeRecord('staff', id);
                await refresh();
                toast('success', 'Staff account removed.');
              }}
              onSaveRole={async (roleData) => {
                const roleId = roleData.roleName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                const existing = roles.find((r) => r.id === roleId);
                await setDoc(doc(db, 'roles', roleId), {
                  roleName: roleData.roleName,
                  description: roleData.description,
                  permissions: roleData.permissions,
                  isSystem: existing ? existing.isSystem : roleData.isSystem,
                  createdBy: existing ? existing.createdBy : staff.uid || staff.id,
                  updatedAt: serverTimestamp(),
                });
                await logAudit(staff, 'ROLE_TEMPLATE', 'staff', `Saved custom role template for ${roleData.roleName}.`, roleId);
                await refresh();
                toast('success', `Custom template saved for ${roleData.roleName}.`);
              }}
              onCreateInvite={async (invite) => {
                const emailLower = invite.email.trim().toLowerCase();
                await setDoc(doc(db, 'staffInvites', emailLower), {
                  ...invite,
                  email: emailLower,
                  status: 'Pending',
                  createdBy: staff.uid || staff.id,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                await logAudit(staff, 'INVITE', 'staff', `Invited ${emailLower} as ${invite.role}.`, emailLower);
                await refresh();
                toast('success', `Invite created for ${emailLower}. Role auto-links on first Google sign-in.`);
              }}
              onDeleteInvite={async (id) => {
                await removeRecord('staffInvites', id);
                await refresh();
                toast('info', `Removed invite for ${id}.`);
              }}
              isAdmin={isAdmin}
            />
          )}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HmsShell />
    </ErrorBoundary>
  );
}

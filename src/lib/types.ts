export const STAFF_ROLES = [
  'Super Admin',
  'Hospital Admin',
  'Receptionist',
  'Doctor',
  'Nurse',
  'Pharmacist',
  'Pharmacy Manager',
  'Laboratory Technician',
  'Lab Manager',
  'Accountant',
  'Billing Operator',
  'Inventory Manager',
  'Store Manager',
  'HR Manager',
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export const HMS_MODULES = [
  'dashboard',
  'patients',
  'appointments',
  'doctors',
  'opd',
  'ipd',
  'prescriptions',
  'pharmacy',
  'distributors',
  'laboratory',
  'billing',
  'documents',
  'reports',
  'import_export',
  'staff',
  'settings',
] as const;

export type HmsModule = (typeof HMS_MODULES)[number];

export const PERMISSION_ACTIONS = [
  'view',
  'create',
  'edit',
  'delete',
  'print',
  'export',
  'approve',
] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export type ModulePermissions = Record<PermissionAction, boolean>;
export type PermissionsMap = Partial<Record<HmsModule, ModulePermissions>>;

export const FULL_PERM: ModulePermissions = {
  view: true,
  create: true,
  edit: true,
  delete: true,
  print: true,
  export: true,
  approve: true,
};

export const READ_ONLY_PERM: ModulePermissions = {
  view: true,
  create: false,
  edit: false,
  delete: false,
  print: true,
  export: false,
  approve: false,
};

export const NO_PERM: ModulePermissions = {
  view: false,
  create: false,
  edit: false,
  delete: false,
  print: false,
  export: false,
  approve: false,
};

export function defaultPermissionsForRole(role: string): PermissionsMap {
  const map: PermissionsMap = {};
  const setAll = (p: ModulePermissions) => {
    HMS_MODULES.forEach((m) => {
      map[m] = { ...p };
    });
  };
  if (role === 'Super Admin' || role === 'Hospital Admin') {
    setAll(FULL_PERM);
    return map;
  }
  setAll(NO_PERM);
  map.dashboard = { ...READ_ONLY_PERM };

  switch (role) {
    case 'Doctor':
      ['patients', 'appointments', 'opd', 'ipd', 'prescriptions', 'laboratory', 'documents'].forEach((m) => {
        map[m as HmsModule] = { view: true, create: true, edit: true, delete: false, print: true, export: true, approve: true };
      });
      map.doctors = { ...READ_ONLY_PERM };
      map.pharmacy = { ...READ_ONLY_PERM };
      break;
    case 'Receptionist':
      ['patients', 'appointments', 'opd', 'doctors', 'documents'].forEach((m) => {
        map[m as HmsModule] = { view: true, create: true, edit: true, delete: false, print: true, export: false, approve: false };
      });
      map.billing = { view: true, create: true, edit: false, delete: false, print: true, export: false, approve: false };
      break;
    case 'Nurse':
      ['patients', 'ipd', 'opd', 'appointments', 'prescriptions', 'laboratory', 'documents'].forEach((m) => {
        map[m as HmsModule] = { view: true, create: true, edit: true, delete: false, print: true, export: false, approve: false };
      });
      break;
    case 'Pharmacist':
    case 'Pharmacy Manager':
      map.pharmacy = { view: true, create: true, edit: true, delete: role === 'Pharmacy Manager', print: true, export: true, approve: role === 'Pharmacy Manager' };
      map.distributors = { view: true, create: role === 'Pharmacy Manager', edit: role === 'Pharmacy Manager', delete: false, print: true, export: true, approve: role === 'Pharmacy Manager' };
      map.patients = { ...READ_ONLY_PERM };
      map.prescriptions = { ...READ_ONLY_PERM };
      map.reports = { view: role === 'Pharmacy Manager', create: false, edit: false, delete: false, print: true, export: role === 'Pharmacy Manager', approve: false };
      break;
    case 'Laboratory Technician':
    case 'Lab Manager':
      map.laboratory = { view: true, create: true, edit: true, delete: role === 'Lab Manager', print: true, export: true, approve: role === 'Lab Manager' };
      map.patients = { ...READ_ONLY_PERM };
      map.documents = { view: true, create: true, edit: false, delete: false, print: true, export: false, approve: false };
      break;
    case 'Accountant':
    case 'Billing Operator':
      map.billing = { view: true, create: true, edit: true, delete: false, print: true, export: true, approve: role === 'Accountant' };
      map.reports = { view: true, create: false, edit: false, delete: false, print: true, export: true, approve: false };
      map.distributors = { ...READ_ONLY_PERM };
      map.pharmacy = { ...READ_ONLY_PERM };
      map.patients = { ...READ_ONLY_PERM };
      break;
    case 'Inventory Manager':
    case 'Store Manager':
      map.pharmacy = { view: true, create: true, edit: true, delete: false, print: true, export: true, approve: true };
      map.distributors = { view: true, create: true, edit: true, delete: false, print: true, export: true, approve: true };
      map.reports = { ...READ_ONLY_PERM };
      break;
    case 'HR Manager':
      map.staff = { view: true, create: true, edit: true, delete: false, print: true, export: true, approve: true };
      map.doctors = { view: true, create: true, edit: true, delete: false, print: true, export: true, approve: false };
      map.reports = { ...READ_ONLY_PERM };
      break;
    default:
      break;
  }
  return map;
}

export interface StaffMember {
  id: string;
  uid?: string;
  name: string;
  email: string;
  role: string;
  department?: string;
  phone?: string;
  active: boolean;
  twoFactorEnabled?: boolean;
  permissions?: PermissionsMap;
  lastLoginAt?: string;
  createdBy: string;
}

export interface RoleTemplate {
  id: string;
  roleName: string;
  description: string;
  permissions: PermissionsMap;
  isSystem: boolean;
  createdBy: string;
}

export interface Patient {
  id: string;
  patientCode: string;
  uhid: string;
  fullName: string;
  age?: number;
  dob?: string;
  gender: 'Male' | 'Female' | 'Other';
  phone: string;
  altPhone?: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  pinCode?: string;
  bloodGroup?: string;
  emergencyContact?: string;
  guardianName?: string;
  category?: string;
  insuranceProvider?: string;
  insurancePolicyNo?: string;
  medicalHistory?: string;
  allergies?: string;
  existingConditions?: string;
  registrationDate?: string;
  status: 'Active' | 'Merged' | 'Archived';
  mergedIntoId?: string;
  createdBy: string;
  createdByName?: string;
}

export interface Doctor {
  id: string;
  doctorCode: string;
  name: string;
  photoUrl?: string;
  specialization: string;
  qualifications?: string;
  regNumber?: string;
  department: string;
  phone?: string;
  email?: string;
  fee: number;
  availableDays?: string[];
  timings?: string;
  leaveStatus?: string;
  status: 'Active' | 'On Leave' | 'Inactive';
  createdBy: string;
}

export interface Appointment {
  id: string;
  appointmentNo: string;
  tokenNo: number;
  patientId: string;
  patientName: string;
  patientCode?: string;
  doctorId: string;
  doctorName: string;
  department?: string;
  date: string;
  timeSlot: string;
  visitType?: 'OPD' | 'Walk-in' | 'Follow-up' | 'Online';
  status: 'Booked' | 'Confirmed' | 'Waiting' | 'In Consultation' | 'Completed' | 'Cancelled' | 'No Show';
  fee: number;
  discount?: number;
  discountType?: 'amount' | 'percent';
  discountValue?: number;
  paidAmount?: number;
  balanceDue?: number;
  paymentMode?: string;
  paymentStatus?: 'Paid' | 'Partial' | 'Pending';
  splitPayments?: SplitPayment[];
  notes?: string;
  followUpDate?: string;
  remarks?: string;
  createdBy: string;
}

export interface Consultation {
  id: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  appointmentId?: string;
  date: string;
  vitals?: {
    bp?: string;
    pulse?: string;
    temp?: string;
    spo2?: string;
    weight?: string;
    height?: string;
  };
  symptoms: string;
  diagnosis: string;
  clinicalNotes?: string;
  treatmentPlan?: string;
  followUpDate?: string;
  createdBy: string;
}

export interface RxMedicineItem {
  name: string;
  genericName?: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: number;
  foodTiming: string;
  instructions?: string;
}

export interface RxRevision {
  version: number;
  date: string;
  editedBy: string;
  summary: string;
}

export interface Prescription {
  id: string;
  rxNumber: string;
  patientId: string;
  patientName: string;
  patientCode?: string;
  doctorId: string;
  doctorName: string;
  doctorQualifications?: string;
  doctorRegNo?: string;
  consultationId?: string;
  date: string;
  symptoms?: string;
  diagnosis: string;
  medicines: RxMedicineItem[];
  labTestsRecommended?: string[];
  instructions?: string;
  followUpDate?: string;
  revisionCount?: number;
  revisions?: RxRevision[];
  createdBy: string;
}

export interface WardBed {
  id: string;
  wardName: string;
  wardType: string;
  floor?: string;
  roomNo: string;
  bedNo: string;
  dailyRate: number;
  status: 'Available' | 'Occupied' | 'Cleaning' | 'Maintenance';
  patientId?: string;
  patientName?: string;
  admissionId?: string;
  createdBy: string;
}

export interface MarEntry {
  time: string;
  medicine: string;
  dose: string;
  givenBy: string;
}

export interface Admission {
  id: string;
  admissionNo: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  wardId: string;
  wardName?: string;
  bedNo: string;
  admissionDate: string;
  dischargeDate?: string;
  diagnosis?: string;
  nursingNotes?: string;
  treatmentSummary?: string;
  dischargeSummary?: string;
  marLog?: MarEntry[];
  depositAmount?: number;
  dailyCharges?: number;
  status: 'Admitted' | 'Discharged' | 'Transferred';
  createdBy: string;
}

export interface Medicine {
  id: string;
  medicineCode: string;
  name: string;
  genericName?: string;
  brandName?: string;
  composition?: string;
  category: string;
  manufacturer?: string;
  mfgDate?: string;
  strength?: string;
  dosageForm?: string;
  pack?: string;
  unit?: string;
  hsnCode?: string;
  gstPercent?: number;
  barcode?: string;
  rackNo?: string;
  boxNumber?: string;
  minStock: number;
  reorderQty?: number;
  batchNo: string;
  expiryDate: string;
  purchasePrice?: number;
  discountPercent?: number;
  adjustedRate?: number;
  marginPercent?: number;
  mrp?: number;
  sellingPrice: number;
  stockQty: number;
  freeQty?: number;
  looseQty?: number;
  preferredSupplierId?: string;
  preferredSupplierName?: string;
  createdBy: string;
}

export interface Distributor {
  id: string;
  distributorCode: string;
  companyName: string;
  contactPerson?: string;
  phone: string;
  email?: string;
  address?: string;
  gstin?: string;
  drugLicenseNo?: string;
  state?: string;
  pinCode?: string;
  paymentTerms?: string;
  openingBalance?: number;
  currentBalance?: number;
  distributorType?: 'Pharmacy' | 'Laboratory' | 'Both';
  supplyNotes?: string;
  status: 'Active' | 'Inactive';
  createdBy: string;
}

export interface LineItem {
  name: string;
  batchNo?: string;
  expiryDate?: string;
  qty: number;
  unitPrice: number;
  gstPercent?: number;
  discount?: number;
  amount: number;
  medicineId?: string;
  freeQty?: number;
  saleUnit?: 'Pack' | 'Loose';
  packSize?: number;
}

export interface PharmacyPurchase {
  id: string;
  poNumber: string;
  invoiceNo: string;
  invoiceDate: string;
  supplierId: string;
  supplierName: string;
  items: LineItem[];
  subtotal?: number;
  discount?: number;
  discountType?: 'amount' | 'percent';
  discountValue?: number;
  gstAmount?: number;
  totalAmount: number;
  paidAmount?: number;
  paymentStatus: 'Paid' | 'Partial' | 'Pending';
  status: 'Draft' | 'Approved' | 'Returned';
  createdBy: string;
}

export interface SplitPayment {
  mode: 'Cash' | 'UPI' | 'Card' | 'Bank Transfer' | 'Credit';
  amount: number;
}

export interface PharmacySale {
  id: string;
  invoiceNo: string;
  patientId?: string;
  patientName: string;
  prescriptionId?: string;
  items: LineItem[];
  subtotal?: number;
  discount?: number;
  discountType?: 'amount' | 'percent';
  discountValue?: number;
  gstAmount?: number;
  totalAmount: number;
  paidAmount?: number;
  paymentMode: 'Cash' | 'UPI' | 'Card' | 'Bank Transfer' | 'Credit' | 'Mixed';
  splitPayments?: SplitPayment[];
  paymentStatus: 'Paid' | 'Partial' | 'Pending' | 'Refunded';
  billingStaff?: string;
  saleDate: string;
  returnReason?: string;
  status: 'Completed' | 'Returned' | 'Cancelled';
  createdBy: string;
}

export interface LabParameter {
  name: string;
  unit: string;
  refRange: string;
  value?: string;
  flag?: 'Normal' | 'High' | 'Low' | 'Critical' | 'Abnormal';
  inputType?: 'number' | 'text' | 'select';
  options?: string[];
  section?: string;
}

export interface LabTest {
  id: string;
  testCode: string;
  name: string;
  category: string;
  sampleType: string;
  specimenReq?: string;
  department?: string;
  price: number;
  processingTime?: string;
  parameters: LabParameter[];
  instructions?: string;
  status: 'Active' | 'Inactive';
  createdBy: string;
}

export interface LabOrder {
  id: string;
  orderNo: string;
  patientId: string;
  patientName: string;
  doctorId?: string;
  doctorName?: string;
  appointmentId?: string;
  testId?: string;
  testName: string;
  category?: string;
  sampleType?: string;
  sampleBarcode?: string;
  collectionDate?: string;
  collectedBy?: string;
  priority?: 'Routine' | 'Urgent' | 'STAT';
  clinicalNotes?: string;
  sampleStatus: 'Pending Collection' | 'Collected' | 'Accepted' | 'Rejected';
  rejectionReason?: string;
  reportStatus:
    | 'Pending'
    | 'Draft'
    | 'Entered'
    | 'Pending Verification'
    | 'Verified'
    | 'Approved'
    | 'Released'
    | 'Cancelled';
  parameters?: LabParameter[];
  hasCritical?: boolean;
  remarks?: string;
  technicianName?: string;
  verifiedBy?: string;
  price: number;
  paymentStatus?: 'Paid' | 'Pending';
  orderedDate: string;
  createdBy: string;
}

export interface PaymentEntry {
  date: string;
  amount: number;
  mode: string;
  type: 'Initial' | 'Due Received' | 'Refund';
  by?: string;
}

export interface Invoice {
  id: string;
  invoiceNo: string;
  patientId: string;
  patientName: string;
  category: string;
  items: LineItem[];
  subtotal?: number;
  discount?: number;
  discountType?: 'amount' | 'percent';
  discountValue?: number;
  gstAmount?: number;
  depositApplied?: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  paymentMode?: string;
  splitPayments?: SplitPayment[];
  paymentStatus: 'Paid' | 'Partial' | 'Pending' | 'Refunded' | 'Cancelled';
  paymentHistory?: PaymentEntry[];
  cashierName?: string;
  notes?: string;
  date: string;
  createdBy: string;
}

export const EXPENSE_CATEGORIES = [
  'Salaries & Wages',
  'Electricity & Utilities',
  'Water & Internet',
  'Rent & Lease',
  'Medical Consumables',
  'Lab Reagents & Supplies',
  'Equipment Maintenance',
  'Housekeeping & Hygiene',
  'Diesel & Generator',
  'Marketing & Printing',
  'Staff Refreshments',
  'Doctor Payouts',
  'Miscellaneous',
] as const;

export interface Expense {
  id: string;
  voucherNo: string;
  date: string;
  category: string;
  description: string;
  vendor?: string;
  amount: number;
  paymentMode: 'Cash' | 'UPI' | 'Card' | 'Bank Transfer';
  referenceNo?: string;
  paidBy?: string;
  notes?: string;
  createdBy: string;
}

export interface HospitalDocument {
  id: string;
  patientId: string;
  patientName: string;
  fileName: string;
  category: string;
  tags?: string[];
  description?: string;
  fileType: string;
  fileSizeLabel?: string;
  storageRef?: string;
  uploadedBy: string;
  uploadedDate: string;
  archived: boolean;
  createdBy: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorEmail?: string;
  actorRole: string;
  action: string;
  module: string;
  recordId?: string;
  summary: string;
  timestampStr: string;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  targetModule?: string;
  read: boolean;
  dateStr?: string;
  createdBy: string;
}

export interface HospitalProfile {
  name: string;
  labName?: string;
  pharmacyName?: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  regNo: string;
}

export const DEFAULT_HOSPITAL: HospitalProfile = {
  name: 'Shri Lakshmi Hospital & Diabetes Specialty Center',
  labName: 'Shri Lakshmi Diagnostics',
  pharmacyName: 'Shri Lakshmi Pharmacy',
  address: '420 Parkview Avenue, Medical District, Bengaluru 560001',
  phone: '+91 80 4120 8900',
  email: 'desk@shrilakshmihospital.org',
  gstin: '29AADCM1234F1Z5',
  regNo: 'KPME/BLR/2024/0892',
};

export type LetterheadStyle = 'classic' | 'modern-band' | 'centered' | 'minimal' | 'preprinted';
export type LogoPosition = 'left' | 'center' | 'right';

export interface EntityBranding {
  name: string;
  tagline?: string;
  address: string;
  phone: string;
  email: string;
  website?: string;
  regNo: string;
  licenseLabel?: string;
  gstin?: string;
  logoDataUrl?: string;
  accentColor: string;
  letterheadStyle: LetterheadStyle;
  logoPosition: LogoPosition;
  logoSizeMm: number;
  topMarginMm: number;
  bottomMarginMm: number;
  headerFontSizePt: number;
  showLogo: boolean;
  showTopBar: boolean;
  showDivider: boolean;
  showFooter: boolean;
  footerText?: string;
  signatureLabel?: string;
}

export interface HospitalBrandingConfig {
  hospital: EntityBranding;
  pharmacy: EntityBranding;
  lab: EntityBranding;
}

export const DEFAULT_BRANDING: HospitalBrandingConfig = {
  hospital: {
    name: DEFAULT_HOSPITAL.name,
    tagline: 'Multi-Specialty & Comprehensive Diabetes Care',
    address: DEFAULT_HOSPITAL.address,
    phone: DEFAULT_HOSPITAL.phone,
    email: DEFAULT_HOSPITAL.email,
    website: 'www.shrilakshmihospital.org',
    regNo: DEFAULT_HOSPITAL.regNo,
    licenseLabel: 'Reg',
    gstin: DEFAULT_HOSPITAL.gstin,
    logoDataUrl: '',
    accentColor: '#0F766E',
    letterheadStyle: 'classic',
    logoPosition: 'left',
    logoSizeMm: 18,
    topMarginMm: 0,
    bottomMarginMm: 14,
    headerFontSizePt: 14,
    showLogo: true,
    showTopBar: true,
    showDivider: true,
    showFooter: true,
    footerText: 'Emergency 24x7 · Please bring this document during your follow-up visit.',
    signatureLabel: 'Authorized Medical Signatory',
  },
  pharmacy: {
    name: DEFAULT_HOSPITAL.pharmacyName || 'Shri Lakshmi Pharmacy',
    tagline: '24-Hour In-House Retail & Diabetes Pharmacy',
    address: DEFAULT_HOSPITAL.address,
    phone: DEFAULT_HOSPITAL.phone,
    email: 'pharmacy@shrilakshmihospital.org',
    website: 'www.shrilakshmihospital.org',
    regNo: 'KA-B12-104892 / KA-B12-104893',
    licenseLabel: 'DL No',
    gstin: DEFAULT_HOSPITAL.gstin,
    logoDataUrl: '',
    accentColor: '#0F766E',
    letterheadStyle: 'classic',
    logoPosition: 'left',
    logoSizeMm: 16,
    topMarginMm: 0,
    bottomMarginMm: 14,
    headerFontSizePt: 15,
    showLogo: true,
    showTopBar: true,
    showDivider: true,
    showFooter: true,
    footerText: 'Medicines sold once cannot be returned without valid bill. Check batch & expiry.',
    signatureLabel: 'Registered Pharmacist',
  },
  lab: {
    name: DEFAULT_HOSPITAL.labName || 'Shri Lakshmi Diagnostics',
    tagline: 'Clinical Biochemistry, Pathology & Diabetes Diagnostics',
    address: DEFAULT_HOSPITAL.address,
    phone: DEFAULT_HOSPITAL.phone,
    email: 'diagnostics@shrilakshmihospital.org',
    website: 'www.shrilakshmihospital.org',
    regNo: 'KPME/LAB/BLR/2024/0314',
    licenseLabel: 'Lab Reg',
    gstin: DEFAULT_HOSPITAL.gstin,
    logoDataUrl: '',
    accentColor: '#0F172A',
    letterheadStyle: 'classic',
    logoPosition: 'left',
    logoSizeMm: 17,
    topMarginMm: 0,
    bottomMarginMm: 14,
    headerFontSizePt: 15,
    showLogo: true,
    showTopBar: true,
    showDivider: true,
    showFooter: true,
    footerText: 'End of Report · Clinical correlation advised. Sample results valid as received.',
    signatureLabel: 'Authorized Pathologist Signatory',
  },
};

export function mergeBrandingConfig(raw?: Partial<HospitalBrandingConfig> | null): HospitalBrandingConfig {
  return {
    hospital: { ...DEFAULT_BRANDING.hospital, ...(raw?.hospital || {}) },
    pharmacy: { ...DEFAULT_BRANDING.pharmacy, ...(raw?.pharmacy || {}) },
    lab: { ...DEFAULT_BRANDING.lab, ...(raw?.lab || {}) },
  };
}

export interface StaffInvite {
  id: string;
  email: string;
  name: string;
  role: string;
  department?: string;
  phone?: string;
  twoFactorEnabled?: boolean;
  permissions?: PermissionsMap;
  status: 'Pending' | 'Accepted' | 'Revoked';
  createdBy: string;
}

export interface StockLog {
  id: string;
  medicineId: string;
  medicineName: string;
  batchNo?: string;
  actionType: 'Adjustment' | 'Physical Audit' | 'Expiry Disposal' | 'Damage' | 'Purchase' | 'Sale' | 'Return';
  previousQty: number;
  changeQty: number;
  newQty: number;
  reason?: string;
  actorName: string;
  dateStr: string;
  createdBy: string;
}

export type DashboardWidgetId =
  | 'kpis'
  | 'revenue_chart'
  | 'pharmacy_summary'
  | 'lab_summary'
  | 'alerts'
  | 'recent_patients'
  | 'recent_transactions';

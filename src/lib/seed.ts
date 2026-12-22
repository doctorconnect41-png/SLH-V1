import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, serverTimestamp, todayStr } from './firebase';
import { createRecord, createImmutableRecord, saveSetting } from './dataService';
import { STAFF_ROLES, defaultPermissionsForRole } from './types';

function daysFromToday(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

export async function isSeeded(): Promise<boolean> {
  if (!auth.currentUser) return false;
  try {
    const snap = await getDoc(doc(db, 'settings', 'seed-status'));
    return snap.exists();
  } catch {
    return false;
  }
}

export const CBP_LAB_TEST_DEF = {
  id: 'lt_cbp',
  testCode: 'LAB-CBP',
  name: 'Complete Blood Picture - CBP',
  category: 'Hematology',
  sampleType: 'EDTA Whole Blood',
  specimenReq: '3ml Lavender top tube',
  department: 'Hematology',
  price: 450,
  processingTime: '2 hours',
  parameters: [
    { name: 'Haemoglobin (Hb)', unit: 'g/dL', refRange: '12-15', inputType: 'number' as const },
    { name: 'Haematocrit (HCT)', unit: '%', refRange: '40-50', inputType: 'number' as const },
    { name: 'RBC Count', unit: '10^12/L', refRange: '3.8-4.8', inputType: 'number' as const },
    { name: 'MCV', unit: 'fl', refRange: '81-101', inputType: 'number' as const },
    { name: 'MCH', unit: 'pg', refRange: '27-32', inputType: 'number' as const },
    { name: 'MCHC', unit: 'g/dL', refRange: '32.5-34.5', inputType: 'number' as const },
    { name: 'RDW-CV', unit: '%', refRange: '11.6-14.0', inputType: 'number' as const },
    { name: 'Platelet Count (PLT)', unit: '10^9/L', refRange: '150-410', inputType: 'number' as const },
    { name: 'Total WBC Count', unit: '10^9/L', refRange: '4.0-10.0', inputType: 'number' as const },
    { name: 'Neutrophils', unit: '%', refRange: '40-70', inputType: 'number' as const },
    { name: 'Lymphocytes', unit: '%', refRange: '20-40', inputType: 'number' as const },
    { name: 'Monocytes', unit: '%', refRange: '2-10', inputType: 'number' as const },
    { name: 'Eosinophils', unit: '%', refRange: '1-6', inputType: 'number' as const },
    { name: 'Basophils', unit: '%', refRange: '1-2', inputType: 'number' as const },
    { name: 'Absolute Neutrophils Count', unit: '10^9/L', refRange: '2.0-7.0', inputType: 'number' as const },
    { name: 'Absolute Lymphocyte Count', unit: '10^9/L', refRange: '1.0-3.0', inputType: 'number' as const },
    { name: 'Absolute Monocyte Count', unit: '10^9/L', refRange: '0.2-1.0', inputType: 'number' as const },
    { name: 'Absolute Eosinophils Count', unit: '10^9/L', refRange: '0.02-0.5', inputType: 'number' as const },
    { name: 'Absolute Basophil Count', unit: '10^9/L', refRange: '0.0-0.3', inputType: 'number' as const },
    { name: 'Morphology', unit: '', refRange: '-', inputType: 'text' as const },
  ],
  instructions: 'No fasting required. Methods: Noncynmeth, Cell Impedance, Microscopy, Calculated, PAPs Staining.',
  status: 'Active' as const,
};

export const LFT_LAB_TEST_DEF = {
  id: 'lt_lft',
  testCode: 'LAB-003',
  name: 'Liver Function Test (LFT)',
  category: 'Biochemistry',
  sampleType: 'Serum',
  specimenReq: '3ml SST tube',
  department: 'Biochemistry',
  price: 850,
  processingTime: '4 hours',
  parameters: [
    { name: 'Bilirubin (Total)', unit: 'mg/dL', refRange: '0.3-1.2', inputType: 'number' as const },
    { name: 'Bilirubin (Direct)', unit: 'mg/dL', refRange: '0.0-0.3', inputType: 'number' as const },
    { name: 'Bilirubin (Indirect)', unit: 'mg/dL', refRange: '0.2-1.0', inputType: 'number' as const },
    { name: 'Aspartate Aminotransferase (AST/SGOT)', unit: 'U/L', refRange: '15-37', inputType: 'number' as const },
    { name: 'Alanine Aminotransferase (ALT/SGPT)', unit: 'U/L', refRange: '0-55', inputType: 'number' as const },
    { name: 'Alkaline Phosphatase (ALP)', unit: 'U/L', refRange: '30-120', inputType: 'number' as const },
    { name: 'Gamma Glutamyl Transpeptidase (GGTP)', unit: 'U/L', refRange: '5-55', inputType: 'number' as const },
    { name: 'Protein - Total', unit: 'g/dL', refRange: '6.4-8.2', inputType: 'number' as const },
    { name: 'Albumin', unit: 'g/dL', refRange: '3.4-5.0', inputType: 'number' as const },
    { name: 'Globulin', unit: 'g/dL', refRange: '2.0-4.2', inputType: 'number' as const },
    { name: 'A:G Ratio', unit: 'Ratio', refRange: '0.8-2.0', inputType: 'number' as const },
    { name: 'SGOT/SGPT Ratio', unit: 'Ratio', refRange: '<1.0', inputType: 'number' as const },
  ],
  instructions: 'Fasting preferred. Methods: DPD, IFCC, Kinetic PNPP-AMP, Biuret, BCG, Calculated.',
  status: 'Active' as const,
};

export const LIPID_LAB_TEST_DEF = {
  id: 'lt_lipid',
  testCode: 'LAB-002',
  name: 'Lipid Profile',
  category: 'Biochemistry',
  sampleType: 'Serum',
  specimenReq: '4ml Plain tube',
  department: 'Biochemistry',
  price: 750,
  processingTime: '4 hours',
  parameters: [
    { name: 'Cholesterol Total', unit: 'mg/dL', refRange: '< 200', inputType: 'number' as const },
    { name: 'Triglycerides-TGL', unit: 'mg/dL', refRange: '< 150', inputType: 'number' as const },
    { name: 'Cholesterol-HDL', unit: 'mg/dL', refRange: '40-60', inputType: 'number' as const },
    { name: 'Cholesterol-LDL', unit: 'mg/dL', refRange: '< 100', inputType: 'number' as const },
    { name: 'Cholesterol-VLDL', unit: 'mg/dL', refRange: '7-35', inputType: 'number' as const },
    { name: 'Non HDL Cholesterol', unit: 'mg/dL', refRange: '< 130', inputType: 'number' as const },
    { name: 'Cholesterol Total / HDL Ratio', unit: 'Ratio', refRange: '0-4.0', inputType: 'number' as const },
    { name: 'LDL/HDL Ratio', unit: 'Ratio', refRange: '0-3.5', inputType: 'number' as const },
    { name: 'HDL/LDL Ratio', unit: 'Ratio', refRange: '< 3.5', inputType: 'number' as const },
  ],
  instructions: '10-12 hours overnight fasting required. Methods: CHOD-POD, GPO-POD, Enzymatic, Calculated.',
  status: 'Active' as const,
};

export async function seedSampleHospitalData(onProgress?: (msg: string) => void): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Must be signed in as admin to load sample data.');
  const today = todayStr();

  onProgress?.('Seeding hospital role templates...');
  for (const roleName of STAFF_ROLES) {
    const roleId = `role_${roleName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    await setDoc(doc(db, 'roles', roleId), {
      roleName,
      description: `Default operational permissions for ${roleName}.`,
      permissions: defaultPermissionsForRole(roleName),
      isSystem: true,
      createdBy: uid,
      updatedAt: serverTimestamp(),
    });
  }

  onProgress?.('Seeding doctor profiles...');
  const doctors = [
    {
      id: 'doc_menon',
      doctorCode: 'DOC-101',
      name: 'Dr. Rajesh Menon',
      photoUrl: '/src/assets/images/doctor_cardiology_1797746504677.jpg',
      specialization: 'Interventional Cardiology',
      qualifications: 'MBBS, MD, DM (Cardiology)',
      regNumber: 'KMC-48219',
      department: 'Cardiology',
      phone: '+91 98450 11201',
      email: 'r.menon@shrilakshmihospital.org',
      fee: 900,
      availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      timings: '09:30 AM - 04:30 PM',
      leaveStatus: '',
      status: 'Active',
    },
    {
      id: 'doc_thompson',
      doctorCode: 'DOC-102',
      name: 'Dr. Sarah Thompson',
      photoUrl: '/src/assets/images/doctor_pediatrics_1797746506082.jpg',
      specialization: 'Pediatrics & Neonatology',
      qualifications: 'MBBS, MD (Pediatrics)',
      regNumber: 'KMC-51042',
      department: 'Pediatrics',
      phone: '+91 98450 11202',
      email: 's.thompson@shrilakshmihospital.org',
      fee: 700,
      availableDays: ['Mon', 'Tue', 'Wed', 'Fri', 'Sat'],
      timings: '10:00 AM - 05:00 PM',
      leaveStatus: '',
      status: 'Active',
    },
    {
      id: 'doc_croft',
      doctorCode: 'DOC-103',
      name: 'Dr. Alexander Croft',
      photoUrl: '/src/assets/images/doctor_orthopedics_1797746507004.jpg',
      specialization: 'Orthopedic Surgery',
      qualifications: 'MBBS, MS (Ortho), MCh',
      regNumber: 'KMC-44910',
      department: 'Orthopedics',
      phone: '+91 98450 11203',
      email: 'a.croft@shrilakshmihospital.org',
      fee: 850,
      availableDays: ['Mon', 'Wed', 'Thu', 'Fri', 'Sat'],
      timings: '09:00 AM - 03:30 PM',
      leaveStatus: '',
      status: 'Active',
    },
    {
      id: 'doc_reed',
      doctorCode: 'DOC-104',
      name: 'Dr. Evelyn Reed',
      photoUrl: '/src/assets/images/doctor_pathology_1797746507878.jpg',
      specialization: 'Clinical Pathology & Diagnostics',
      qualifications: 'MBBS, MD, PhD (Pathology)',
      regNumber: 'KMC-39104',
      department: 'Pathology',
      phone: '+91 98450 11204',
      email: 'e.reed@shrilakshmihospital.org',
      fee: 600,
      availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      timings: '08:30 AM - 04:00 PM',
      leaveStatus: '',
      status: 'Active',
    },
  ];
  for (const d of doctors) {
    const { id, ...rest } = d;
    await createRecord('doctors', id, rest);
  }

  onProgress?.('Seeding patients...');
  const patients = [
    {
      id: 'pat_arjun',
      patientCode: 'PAT-2026-001',
      uhid: 'UHID-88101',
      fullName: 'Arjun Deshmukh',
      age: 54,
      dob: '1972-04-12',
      gender: 'Male',
      phone: '+91 98801 44510',
      whatsapp: '+91 98801 44510',
      email: 'arjun.d@example.com',
      address: '18 Indiranagar 2nd Stage',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560038',
      bloodGroup: 'O+',
      emergencyContact: 'Meera Deshmukh (+91 98801 44511)',
      category: 'Insurance',
      insuranceProvider: 'Star Health Care',
      insurancePolicyNo: 'SH-992014',
      medicalHistory: 'Hypertension diagnosed 2019; mild dyslipidemia.',
      allergies: 'Penicillin',
      existingConditions: 'Hypertension',
      registrationDate: daysFromToday(-35),
      status: 'Active',
      createdByName: 'Front Desk',
    },
    {
      id: 'pat_kavya',
      patientCode: 'PAT-2026-002',
      uhid: 'UHID-88102',
      fullName: 'Kavya Nair',
      age: 29,
      dob: '1997-08-22',
      gender: 'Female',
      phone: '+91 99002 67812',
      whatsapp: '+91 99002 67812',
      email: 'kavya.nair@example.com',
      address: '42 Koramangala 4th Block',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560034',
      bloodGroup: 'A+',
      emergencyContact: 'Rohan Nair (+91 99002 67813)',
      category: 'General',
      medicalHistory: 'Seasonal allergic rhinitis.',
      allergies: 'Dust mites',
      existingConditions: 'None',
      registrationDate: daysFromToday(-18),
      status: 'Active',
      createdByName: 'Front Desk',
    },
    {
      id: 'pat_vikram',
      patientCode: 'PAT-2026-003',
      uhid: 'UHID-88103',
      fullName: 'Vikramaditya Rao',
      age: 63,
      dob: '1963-11-04',
      gender: 'Male',
      phone: '+91 98440 22319',
      email: 'vikram.rao@example.com',
      address: '9 Jayanagar 3rd Block',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560011',
      bloodGroup: 'B+',
      emergencyContact: 'Ananya Rao (+91 98440 22320)',
      category: 'Senior Citizen',
      insuranceProvider: 'HDFC Ergo Health',
      insurancePolicyNo: 'HE-445821',
      medicalHistory: 'Type 2 Diabetes, knee osteoarthritis.',
      allergies: 'Sulfa drugs',
      existingConditions: 'Type 2 Diabetes, Osteoarthritis',
      registrationDate: daysFromToday(-12),
      status: 'Active',
      createdByName: 'Front Desk',
    },
    {
      id: 'pat_anvi',
      patientCode: 'PAT-2026-004',
      uhid: 'UHID-88104',
      fullName: 'Anvi Kulkarni',
      age: 7,
      dob: '2019-06-15',
      gender: 'Female',
      phone: '+91 97410 88741',
      guardianName: 'Siddharth Kulkarni',
      address: '77 HSR Layout Sector 2',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560102',
      bloodGroup: 'AB+',
      emergencyContact: 'Siddharth Kulkarni (+91 97410 88741)',
      category: 'Pediatric',
      medicalHistory: 'Up to date with immunizations.',
      allergies: 'No known allergies',
      existingConditions: 'None',
      registrationDate: daysFromToday(-3),
      status: 'Active',
      createdByName: 'Front Desk',
    },
    {
      id: 'pat_farhan',
      patientCode: 'PAT-2026-005',
      uhid: 'UHID-88105',
      fullName: 'Farhan Siddiqui',
      age: 41,
      dob: '1985-01-30',
      gender: 'Male',
      phone: '+91 96112 55091',
      address: '12 Whitefield Main Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560066',
      bloodGroup: 'O-',
      emergencyContact: 'Zoya Siddiqui (+91 96112 55092)',
      category: 'Corporate',
      insuranceProvider: 'ICICI Lombard',
      insurancePolicyNo: 'IL-771209',
      medicalHistory: 'ACL reconstruction 2023.',
      allergies: 'None',
      existingConditions: 'Post-op right knee rehab',
      registrationDate: today,
      status: 'Active',
      createdByName: 'Front Desk',
    },
  ];
  for (const p of patients) {
    const { id, ...rest } = p;
    await createRecord('patients', id, rest);
  }

  onProgress?.('Seeding wards, beds & IPD admissions...');
  const beds = [
    { id: 'bed_icu1', wardName: 'ICU', wardType: 'ICU', floor: '3rd', roomNo: 'ICU-A', bedNo: 'ICU-01', dailyRate: 8500, status: 'Occupied', patientId: 'pat_vikram', patientName: 'Vikramaditya Rao', admissionId: 'adm_101' },
    { id: 'bed_icu2', wardName: 'ICU', wardType: 'ICU', floor: '3rd', roomNo: 'ICU-A', bedNo: 'ICU-02', dailyRate: 8500, status: 'Available' },
    { id: 'bed_pvt1', wardName: 'Private Suite', wardType: 'Private', floor: '2nd', roomNo: '201', bedNo: 'P-201', dailyRate: 4500, status: 'Occupied', patientId: 'pat_arjun', patientName: 'Arjun Deshmukh', admissionId: 'adm_102' },
    { id: 'bed_pvt2', wardName: 'Private Suite', wardType: 'Private', floor: '2nd', roomNo: '202', bedNo: 'P-202', dailyRate: 4500, status: 'Available' },
    { id: 'bed_gen1', wardName: 'General Ward A', wardType: 'General', floor: '1st', roomNo: '101', bedNo: 'G-101', dailyRate: 1800, status: 'Available' },
    { id: 'bed_gen2', wardName: 'General Ward A', wardType: 'General', floor: '1st', roomNo: '101', bedNo: 'G-102', dailyRate: 1800, status: 'Cleaning' },
    { id: 'bed_ped1', wardName: 'Pediatric Ward', wardType: 'Pediatric', floor: '2nd', roomNo: '210', bedNo: 'PD-01', dailyRate: 2800, status: 'Available' },
    { id: 'bed_ped2', wardName: 'Pediatric Ward', wardType: 'Pediatric', floor: '2nd', roomNo: '210', bedNo: 'PD-02', dailyRate: 2800, status: 'Available' },
  ];
  for (const b of beds) {
    const { id, ...rest } = b;
    await createRecord('wards', id, rest, false);
  }

  await createRecord('admissions', 'adm_101', {
    admissionNo: 'IPD-2026-101',
    patientId: 'pat_vikram',
    patientName: 'Vikramaditya Rao',
    doctorId: 'doc_croft',
    doctorName: 'Dr. Alexander Croft',
    wardId: 'bed_icu1',
    wardName: 'ICU',
    bedNo: 'ICU-01',
    admissionDate: daysFromToday(-2),
    diagnosis: 'Post-operative monitoring — Right knee arthroplasty',
    nursingNotes: 'Vitals stable. Pain controlled at 3/10 with analgesic infusion. Physiotherapy consult planned.',
    treatmentSummary: 'IV antibiotics, DVT prophylaxis, daily glucose monitoring.',
    marLog: [
      { time: '08:00 AM', medicine: 'Ceftriaxone 1g IV', dose: '1g', givenBy: 'Nurse Priya' },
      { time: '02:00 PM', medicine: 'Paracetamol IV', dose: '1g', givenBy: 'Nurse Priya' },
    ],
    depositAmount: 25000,
    dailyCharges: 8500,
    status: 'Admitted',
  });

  await createRecord('admissions', 'adm_102', {
    admissionNo: 'IPD-2026-102',
    patientId: 'pat_arjun',
    patientName: 'Arjun Deshmukh',
    doctorId: 'doc_menon',
    doctorName: 'Dr. Rajesh Menon',
    wardId: 'bed_pvt1',
    wardName: 'Private Suite',
    bedNo: 'P-201',
    admissionDate: daysFromToday(-1),
    diagnosis: 'Unstable angina — observation & telemetry',
    nursingNotes: 'Serial ECG normal. BP 132/84 mmHg. Asymptomatic overnight.',
    treatmentSummary: 'Dual antiplatelet therapy, statin optimization, coronary angiography scheduled.',
    marLog: [{ time: '09:00 AM', medicine: 'Aspirin 75mg', dose: '1 tab', givenBy: 'Nurse Anjali' }],
    depositAmount: 15000,
    dailyCharges: 4500,
    status: 'Admitted',
  });

  onProgress?.('Seeding appointments, consultations & prescriptions...');
  const appointments = [
    { id: 'apt_1', appointmentNo: 'APT-001', tokenNo: 1, patientId: 'pat_arjun', patientName: 'Arjun Deshmukh', patientCode: 'PAT-2026-001', doctorId: 'doc_menon', doctorName: 'Dr. Rajesh Menon', department: 'Cardiology', date: today, timeSlot: '09:30 AM', visitType: 'Follow-up', status: 'Completed', fee: 900, notes: 'Chest discomfort review' },
    { id: 'apt_2', appointmentNo: 'APT-002', tokenNo: 2, patientId: 'pat_kavya', patientName: 'Kavya Nair', patientCode: 'PAT-2026-002', doctorId: 'doc_menon', doctorName: 'Dr. Rajesh Menon', department: 'Cardiology', date: today, timeSlot: '10:15 AM', visitType: 'OPD', status: 'In Consultation', fee: 900, notes: 'Palpitations after exercise' },
    { id: 'apt_3', appointmentNo: 'APT-003', tokenNo: 3, patientId: 'pat_anvi', patientName: 'Anvi Kulkarni', patientCode: 'PAT-2026-004', doctorId: 'doc_thompson', doctorName: 'Dr. Sarah Thompson', department: 'Pediatrics', date: today, timeSlot: '11:00 AM', visitType: 'Walk-in', status: 'Waiting', fee: 700, notes: 'Fever since 2 days' },
    { id: 'apt_4', appointmentNo: 'APT-004', tokenNo: 4, patientId: 'pat_farhan', patientName: 'Farhan Siddiqui', patientCode: 'PAT-2026-005', doctorId: 'doc_croft', doctorName: 'Dr. Alexander Croft', department: 'Orthopedics', date: today, timeSlot: '11:45 AM', visitType: 'Online', status: 'Confirmed', fee: 850, notes: 'Rehab clearance & MRI review' },
    { id: 'apt_5', appointmentNo: 'APT-005', tokenNo: 5, patientId: 'pat_vikram', patientName: 'Vikramaditya Rao', patientCode: 'PAT-2026-003', doctorId: 'doc_croft', doctorName: 'Dr. Alexander Croft', department: 'Orthopedics', date: daysFromToday(3), timeSlot: '10:00 AM', visitType: 'Follow-up', status: 'Booked', fee: 850, notes: 'Suture review' },
  ];
  for (const a of appointments) {
    const { id, ...rest } = a;
    await createRecord('appointments', id, rest);
  }

  await createRecord('consultations', 'con_1', {
    patientId: 'pat_arjun',
    patientName: 'Arjun Deshmukh',
    doctorId: 'doc_menon',
    doctorName: 'Dr. Rajesh Menon',
    appointmentId: 'apt_1',
    date: today,
    vitals: { bp: '134/86', pulse: '78', temp: '98.4', spo2: '98%', weight: '78 kg', height: '174 cm' },
    symptoms: 'Occasional retrosternal heaviness on exertion for 4 days.',
    diagnosis: 'Essential hypertension with suspected exertional angina',
    clinicalNotes: 'Heart sounds S1 S2 normal. No murmurs. ECG shows mild ST flattening.',
    treatmentPlan: 'Continue Telmisartan, add Atorvastatin 20mg, order Lipid Profile & Troponin-I.',
    followUpDate: daysFromToday(7),
  });

  await createRecord('prescriptions', 'rx_1', {
    rxNumber: 'RX-2026-001',
    patientId: 'pat_arjun',
    patientName: 'Arjun Deshmukh',
    patientCode: 'PAT-2026-001',
    doctorId: 'doc_menon',
    doctorName: 'Dr. Rajesh Menon',
    doctorQualifications: 'MBBS, MD, DM (Cardiology)',
    doctorRegNo: 'KMC-48219',
    consultationId: 'con_1',
    date: today,
    symptoms: 'Exertional chest heaviness, fatigue',
    diagnosis: 'Hypertension · Suspected Exertional Angina',
    medicines: [
      { name: 'Telmisartan 40mg', genericName: 'Telmisartan', dosage: '1 tab', frequency: 'Once daily', duration: '30 days', quantity: 30, foodTiming: 'Before breakfast' },
      { name: 'Atorvastatin 20mg', genericName: 'Atorvastatin', dosage: '1 tab', frequency: 'Nightly', duration: '30 days', quantity: 30, foodTiming: 'After dinner' },
      { name: 'Ecosprin 75mg', genericName: 'Aspirin', dosage: '1 tab', frequency: 'Once daily', duration: '30 days', quantity: 30, foodTiming: 'After lunch' },
    ],
    labTestsRecommended: ['Lipid Profile', 'Complete Blood Count (CBC)'],
    instructions: 'Avoid heavy exertion. Monitor BP morning & evening. Report immediately if chest pain persists.',
    followUpDate: daysFromToday(7),
    revisionCount: 1,
  });

  onProgress?.('Seeding pharmacy distributors & inventory...');
  const distributors = [
    { id: 'dist_cipla', distributorCode: 'DIST-001', companyName: 'Apex Pharma Distributors', contactPerson: 'Ramesh Shetty', phone: '+91 80 2661 1122', email: 'orders@apexpharma.in', address: 'Peenya Industrial Area, Bengaluru', gstin: '29AABCA4410K1Z2', drugLicenseNo: 'KA-B2-145210', state: 'Karnataka', pinCode: '560058', paymentTerms: 'Net 30', openingBalance: 12000, currentBalance: 24500, status: 'Active' },
    { id: 'dist_metro', distributorCode: 'DIST-002', companyName: 'Metro MedSupply Pvt Ltd', contactPerson: 'Neha Joshi', phone: '+91 80 4110 8899', email: 'billing@metromedsupply.in', address: 'Yeshwanthpur, Bengaluru', gstin: '29AACCM8821D1Z9', drugLicenseNo: 'KA-B2-198744', state: 'Karnataka', pinCode: '560022', paymentTerms: 'Net 15', openingBalance: 0, currentBalance: 8900, status: 'Active' },
  ];
  for (const dist of distributors) {
    const { id, ...rest } = dist;
    await createRecord('distributors', id, rest);
  }

  const medicines = [
    { id: 'med_1', medicineCode: 'MED-101', name: 'Telmisartan 40mg Tablet', genericName: 'Telmisartan', brandName: 'Telma 40', category: 'Cardiac', manufacturer: 'Glenmark', strength: '40mg', dosageForm: 'Tablet', pack: 'Strip of 10', unit: 'Strip of 10', hsnCode: '3004', gstPercent: 12, barcode: '890123456001', rackNo: 'A-1', minStock: 40, reorderQty: 100, batchNo: 'TM26A1', expiryDate: daysFromToday(240), purchasePrice: 62, mrp: 115, sellingPrice: 98, stockQty: 180, looseQty: 0, preferredSupplierId: 'dist_cipla', preferredSupplierName: 'Apex Pharma Distributors' },
    { id: 'med_2', medicineCode: 'MED-102', name: 'Atorvastatin 20mg Tablet', genericName: 'Atorvastatin', brandName: 'Atorva 20', category: 'Cardiac', manufacturer: 'Zydus', strength: '20mg', dosageForm: 'Tablet', pack: 'Strip of 10', unit: 'Strip of 10', hsnCode: '3004', gstPercent: 12, barcode: '890123456002', rackNo: 'A-2', minStock: 50, reorderQty: 120, batchNo: 'AT26B4', expiryDate: daysFromToday(180), purchasePrice: 54, mrp: 108, sellingPrice: 92, stockQty: 26, looseQty: 0, preferredSupplierId: 'dist_cipla', preferredSupplierName: 'Apex Pharma Distributors' },
    { id: 'med_3', medicineCode: 'MED-103', name: 'Paracetamol 650mg Tablet', genericName: 'Acetaminophen', brandName: 'Dolo 650', category: 'Analgesic', manufacturer: 'Micro Labs', strength: '650mg', dosageForm: 'Tablet', pack: 'Strip of 15', unit: 'Strip of 15', hsnCode: '3004', gstPercent: 12, barcode: '890123456003', rackNo: 'B-1', minStock: 100, reorderQty: 250, batchNo: 'DL26C9', expiryDate: daysFromToday(365), purchasePrice: 18, mrp: 34, sellingPrice: 30, stockQty: 420, looseQty: 0, preferredSupplierId: 'dist_metro', preferredSupplierName: 'Metro MedSupply Pvt Ltd' },
    { id: 'med_4', medicineCode: 'MED-104', name: 'Amoxicillin + Clavulanate 625mg', genericName: 'Amoxicillin Clavulanate', brandName: 'Augmentin 625', category: 'Antibiotic', manufacturer: 'GSK', strength: '625mg', dosageForm: 'Tablet', pack: 'Strip of 10', unit: 'Strip of 10', hsnCode: '3004', gstPercent: 12, barcode: '890123456004', rackNo: 'C-2', minStock: 30, reorderQty: 80, batchNo: 'AG26D2', expiryDate: daysFromToday(22), purchasePrice: 145, mrp: 223, sellingPrice: 205, stockQty: 44, looseQty: 0, preferredSupplierId: 'dist_cipla', preferredSupplierName: 'Apex Pharma Distributors' },
    { id: 'med_5', medicineCode: 'MED-105', name: 'Pantoprazole 40mg Capsule', genericName: 'Pantoprazole', brandName: 'Pan 40', category: 'Gastro', manufacturer: 'Alkem', strength: '40mg', dosageForm: 'Tablet', pack: 'Strip of 15', unit: 'Strip of 15', hsnCode: '3004', gstPercent: 12, barcode: '890123456005', rackNo: 'B-4', minStock: 60, reorderQty: 150, batchNo: 'PN26E1', expiryDate: daysFromToday(-14), purchasePrice: 82, mrp: 155, sellingPrice: 138, stockQty: 18, looseQty: 0, preferredSupplierId: 'dist_metro', preferredSupplierName: 'Metro MedSupply Pvt Ltd' },
    { id: 'med_6', medicineCode: 'MED-106', name: 'Ecosprin 75mg Tablet', genericName: 'Aspirin', brandName: 'Ecosprin 75', category: 'Cardiac', manufacturer: 'USV', strength: '75mg', dosageForm: 'Tablet', pack: 'Strip of 14', unit: 'Strip of 14', hsnCode: '3004', gstPercent: 12, barcode: '890123456006', rackNo: 'A-3', minStock: 50, reorderQty: 120, batchNo: 'EC26F3', expiryDate: daysFromToday(48), purchasePrice: 4, mrp: 7, sellingPrice: 6, stockQty: 310, looseQty: 0, preferredSupplierId: 'dist_cipla', preferredSupplierName: 'Apex Pharma Distributors' },
  ];
  for (const m of medicines) {
    const { id, ...rest } = m;
    await createRecord('medicines', id, rest);
  }

  await createRecord('pharmacyPurchases', 'pur_1', {
    poNumber: 'PO-2026-001',
    invoiceNo: 'APX-8821',
    invoiceDate: daysFromToday(-5),
    supplierId: 'dist_cipla',
    supplierName: 'Apex Pharma Distributors',
    items: [
      { name: 'Telmisartan 40mg Tablet', batchNo: 'TM26A1', expiryDate: daysFromToday(240), qty: 200, unitPrice: 62, gstPercent: 12, amount: 12400 },
      { name: 'Atorvastatin 20mg Tablet', batchNo: 'AT26B4', expiryDate: daysFromToday(180), qty: 100, unitPrice: 54, gstPercent: 12, amount: 5400 },
    ],
    subtotal: 17800,
    discount: 0,
    gstAmount: 2136,
    totalAmount: 19936,
    paidAmount: 7436,
    paymentStatus: 'Partial',
    status: 'Approved',
  });

  await createRecord('pharmacySales', 'sale_1', {
    invoiceNo: 'PHM-2026-001',
    patientId: 'pat_arjun',
    patientName: 'Arjun Deshmukh',
    prescriptionId: 'rx_1',
    items: [
      { name: 'Telmisartan 40mg Tablet', batchNo: 'TM26A1', expiryDate: daysFromToday(240), qty: 3, unitPrice: 98, gstPercent: 12, amount: 294 },
      { name: 'Ecosprin 75mg Tablet', batchNo: 'EC26F3', expiryDate: daysFromToday(48), qty: 2, unitPrice: 6, gstPercent: 12, amount: 12 },
    ],
    subtotal: 306,
    discount: 0,
    gstAmount: 36.72,
    totalAmount: 343,
    paidAmount: 343,
    paymentMode: 'UPI',
    paymentStatus: 'Paid',
    billingStaff: 'Pharmacy Desk',
    saleDate: today,
    status: 'Completed',
  });

  onProgress?.('Seeding laboratory tests & orders...');
  const labTests = [
    {
      id: 'lt_cbc',
      testCode: 'LAB-001',
      name: 'Complete Blood Count (CBC)',
      category: 'Hematology',
      sampleType: 'EDTA Whole Blood',
      specimenReq: '3ml Lavender top tube',
      department: 'Hematology',
      price: 450,
      processingTime: '2 hours',
      parameters: [
        { name: 'Hemoglobin', unit: 'g/dL', refRange: '13.0 - 17.0', inputType: 'number' },
        { name: 'WBC Count', unit: 'cells/mcL', refRange: '4000 - 11000', inputType: 'number' },
        { name: 'Platelet Count', unit: 'lakh/mcL', refRange: '1.5 - 4.5', inputType: 'number' },
      ],
      instructions: 'No fasting required.',
      status: 'Active',
    },
    LIPID_LAB_TEST_DEF,
    LFT_LAB_TEST_DEF,
    {
      id: 'lt_hba1c',
      testCode: 'LAB-004',
      name: 'HbA1c (Glycated Hemoglobin)',
      category: 'Endocrinology',
      sampleType: 'EDTA Whole Blood',
      specimenReq: '2ml Lavender top tube',
      department: 'Biochemistry',
      price: 550,
      processingTime: '3 hours',
      parameters: [
        { name: 'HbA1c', unit: '%', refRange: '4.0 - 5.6', inputType: 'number' },
      ],
      instructions: 'Random sample acceptable.',
      status: 'Active',
    },
    CBP_LAB_TEST_DEF,
  ];
  for (const t of labTests) {
    const { id, ...rest } = t;
    await createRecord('labTests', id, rest);
  }

  await createRecord('labOrders', 'lo_1', {
    orderNo: 'LO-2026-001',
    patientId: 'pat_arjun',
    patientName: 'Arjun Deshmukh',
    doctorId: 'doc_menon',
    doctorName: 'Dr. Rajesh Menon',
    testId: 'lt_lipid',
    testName: 'Lipid Profile',
    category: 'Biochemistry',
    sampleType: 'Serum',
    sampleBarcode: 'SB-901244',
    collectionDate: today,
    collectedBy: 'Phlebotomist Kiran',
    priority: 'Urgent',
    sampleStatus: 'Accepted',
    reportStatus: 'Released',
    parameters: [
      { name: 'Total Cholesterol', unit: 'mg/dL', refRange: '< 200', value: '248', flag: 'High' },
      { name: 'LDL Cholesterol', unit: 'mg/dL', refRange: '< 100', value: '162', flag: 'Critical' },
      { name: 'HDL Cholesterol', unit: 'mg/dL', refRange: '> 40', value: '44', flag: 'Normal' },
      { name: 'Triglycerides', unit: 'mg/dL', refRange: '< 150', value: '190', flag: 'High' },
    ],
    hasCritical: true,
    remarks: 'Elevated LDL cholesterol. Recommend cardiologist follow-up and statin dose titration.',
    technicianName: 'Tech Manish',
    verifiedBy: 'Dr. Evelyn Reed',
    price: 750,
    paymentStatus: 'Paid',
    orderedDate: today,
  });

  await createRecord('labOrders', 'lo_2', {
    orderNo: 'LO-2026-002',
    patientId: 'pat_anvi',
    patientName: 'Anvi Kulkarni',
    doctorId: 'doc_thompson',
    doctorName: 'Dr. Sarah Thompson',
    testId: 'lt_cbc',
    testName: 'Complete Blood Count (CBC)',
    category: 'Hematology',
    sampleType: 'EDTA Whole Blood',
    sampleBarcode: 'SB-901245',
    collectionDate: today,
    collectedBy: 'Phlebotomist Kiran',
    priority: 'Routine',
    sampleStatus: 'Collected',
    reportStatus: 'Pending Verification',
    parameters: [
      { name: 'Hemoglobin', unit: 'g/dL', refRange: '11.5 - 15.5', value: '12.4', flag: 'Normal' },
      { name: 'WBC Count', unit: 'cells/mcL', refRange: '4500 - 13500', value: '14200', flag: 'High' },
      { name: 'Platelet Count', unit: 'lakh/mcL', refRange: '1.5 - 4.5', value: '2.9', flag: 'Normal' },
    ],
    hasCritical: false,
    remarks: 'Mild leukocytosis consistent with acute febrile illness.',
    technicianName: 'Tech Manish',
    price: 450,
    paymentStatus: 'Paid',
    orderedDate: today,
  });

  await createRecord('labOrders', 'lo_3', {
    orderNo: 'LO-2026-003',
    patientId: 'pat_vikram',
    patientName: 'Vikramaditya Rao',
    doctorId: 'doc_croft',
    doctorName: 'Dr. Alexander Croft',
    testId: 'lt_hba1c',
    testName: 'HbA1c (Glycated Hemoglobin)',
    category: 'Endocrinology',
    sampleType: 'EDTA Whole Blood',
    sampleBarcode: 'SB-901246',
    priority: 'Routine',
    sampleStatus: 'Pending Collection',
    reportStatus: 'Pending',
    parameters: [{ name: 'HbA1c', unit: '%', refRange: '4.0 - 5.6', value: '' }],
    hasCritical: false,
    price: 550,
    paymentStatus: 'Pending',
    orderedDate: today,
  });

  onProgress?.('Seeding billing invoices, documents & alerts...');
  const invoices = [
    { id: 'inv_1', invoiceNo: 'INV-2026-001', patientId: 'pat_arjun', patientName: 'Arjun Deshmukh', category: 'Consultation Fees', items: [{ name: 'Cardiology Consultation - Dr. Rajesh Menon', qty: 1, unitPrice: 900, gstPercent: 0, amount: 900 }], subtotal: 900, discount: 0, gstAmount: 0, depositApplied: 0, totalAmount: 900, paidAmount: 900, balanceDue: 0, paymentMode: 'UPI', paymentStatus: 'Paid', cashierName: 'Billing Desk', date: today },
    { id: 'inv_2', invoiceNo: 'INV-2026-002', patientId: 'pat_arjun', patientName: 'Arjun Deshmukh', category: 'Laboratory Charges', items: [{ name: 'Lipid Profile Panel', qty: 1, unitPrice: 750, gstPercent: 0, amount: 750 }], subtotal: 750, discount: 0, gstAmount: 0, depositApplied: 0, totalAmount: 750, paidAmount: 750, balanceDue: 0, paymentMode: 'Card', paymentStatus: 'Paid', cashierName: 'Billing Desk', date: today },
    { id: 'inv_3', invoiceNo: 'INV-2026-003', patientId: 'pat_vikram', patientName: 'Vikramaditya Rao', category: 'Admission & Bed Charges', items: [{ name: 'ICU Stay - 2 Days', qty: 2, unitPrice: 8500, gstPercent: 0, amount: 17000 }, { name: 'Nursing & Procedure Charges', qty: 1, unitPrice: 6500, gstPercent: 0, amount: 6500 }], subtotal: 23500, discount: 1000, gstAmount: 0, depositApplied: 10000, totalAmount: 22500, paidAmount: 10000, balanceDue: 12500, paymentMode: 'Bank Transfer', paymentStatus: 'Partial', cashierName: 'Billing Desk', date: today },
    { id: 'inv_4', invoiceNo: 'INV-2026-004', patientId: 'pat_anvi', patientName: 'Anvi Kulkarni', category: 'Consultation Fees', items: [{ name: 'Pediatrics Walk-in - Dr. Sarah Thompson', qty: 1, unitPrice: 700, gstPercent: 0, amount: 700 }], subtotal: 700, discount: 0, gstAmount: 0, depositApplied: 0, totalAmount: 700, paidAmount: 700, balanceDue: 0, paymentMode: 'Cash', paymentStatus: 'Paid', cashierName: 'Billing Desk', date: today },
  ];
  for (const inv of invoices) {
    const { id, ...rest } = inv;
    await createRecord('invoices', id, rest);
  }

  await createImmutableRecord('documents', 'docfile_1', {
    patientId: 'pat_arjun',
    patientName: 'Arjun Deshmukh',
    fileName: 'Baseline_ECG_Report.pdf',
    category: 'Previous Medical Reports',
    tags: ['cardiology', 'ecg'],
    description: '12-lead resting ECG taken during OPD assessment.',
    fileType: 'application/pdf',
    fileSizeLabel: '420 KB',
    storageRef: 'sample',
    uploadedBy: 'Dr. Rajesh Menon',
    uploadedDate: today,
    archived: false,
  });

  await createImmutableRecord('notifications', 'notif_1', {
    type: 'Low Stock',
    title: 'Low stock: Atorvastatin 20mg',
    message: '26 strips remaining (below minimum threshold of 50). Reorder 120 strips from Apex Pharma.',
    severity: 'warning',
    targetModule: 'pharmacy',
    read: false,
    dateStr: today,
  });
  await createImmutableRecord('notifications', 'notif_2', {
    type: 'Expired',
    title: 'Expired batch: Pantoprazole 40mg',
    message: 'Batch PN26E1 expired 14 days ago. Sales blocked automatically — record disposal/return.',
    severity: 'critical',
    targetModule: 'pharmacy',
    read: false,
    dateStr: today,
  });
  await createImmutableRecord('notifications', 'notif_3', {
    type: 'Critical Lab',
    title: 'Critical LDL result: Arjun Deshmukh',
    message: 'Order LO-2026-001 reported LDL 162 mg/dL. Dr. Rajesh Menon notified.',
    severity: 'critical',
    targetModule: 'laboratory',
    read: false,
    dateStr: today,
  });

  await saveSetting('seed-status', { seeded: true, seededAt: today });
}

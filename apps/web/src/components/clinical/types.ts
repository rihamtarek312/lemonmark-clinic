export interface History {
  id: string; version: number; bloodGroup: string | null; allergies: string[]; chronicConditions: string | null; surgicalHistory: string | null;
  familyHistory: string | null; gynecologicHistory: string | null; obstetricSummary: string | null; gravida: number | null; para: number | null;
  abortions: number | null; currentMedications: string | null; notes: string | null; createdAt: string;
}
export interface RxItem { drugName: string; strength: string | null; dose: string; route: string | null; frequency: string; duration: string | null; instructions: string | null }
export interface Encounter {
  id: string; status: 'DRAFT' | 'FINALIZED' | 'AMENDED'; encounterDate: string; patientId: string; doctorId: string;
  chiefComplaint: string | null; examination: string | null; assessment: string | null; plan: string | null;
  bpSystolic: number | null; bpDiastolic: number | null; pulse: number | null; temperatureC: string | null; weightKg: string | null; heightCm: string | null;
  followUpDate: string | null; supersedesId: string | null; amendmentReason: string | null; finalizedAt: string | null;
  diagnoses: { id: string; code: string | null; description: string; isPrimary: boolean }[];
  prescriptions: { id: string; status: 'DRAFT' | 'FINAL'; notes: string | null; issuedAt: string | null; items: RxItem[] }[];
  labOrders?: { id: string; tests: string[]; notes: string | null }[];
  doctor?: { nameAr: string; nameEn: string };
  patient?: { id: string; fullName: string; mrn: string; dateOfBirth: string | null };
}
export interface LabResult { id: string; testName: string; value: string; unit: string | null; referenceRange: string | null; flag: string | null; takenAt: string; visibleToPatient: boolean }
export interface Ultrasound { id: string; kind: string; findings: string; impression: string | null; performedAt: string; visibleToPatient: boolean }
export interface Chart {
  patient: { id: string; fullName: string; mrn: string; phone: string; dateOfBirth: string | null; emergencyContact: string | null; maritalStatus: 'SINGLE' | 'MARRIED' | 'DIVORCED' | 'WIDOWED' | null; husbandName: string | null; marriageDate: string | null };
  history: History | null;
  encounters: Encounter[];
  labResults: LabResult[];
  ultrasounds: Ultrasound[];
  upcoming: { id: string; startAt: string; reference: string }[];
}

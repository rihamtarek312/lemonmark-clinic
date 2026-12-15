/** Permission catalog. Enforced on the backend; clients only use it for UI hints. */
export const PERMISSIONS = {
  TENANT_SETTINGS_MANAGE: 'tenant.settings.manage',
  BRANCH_MANAGE: 'branch.manage',
  STAFF_MANAGE: 'staff.manage',
  ROLE_MANAGE: 'role.manage',
  SERVICE_MANAGE: 'service.manage',
  SCHEDULE_MANAGE: 'schedule.manage',
  DOCTOR_MANAGE: 'doctor.manage',
  PATIENT_REGISTER: 'patient.register',
  PATIENT_DEMOGRAPHICS_READ: 'patient.demographics.read',
  APPOINTMENT_READ: 'appointment.read',
  APPOINTMENT_MANAGE: 'appointment.manage',
  QUEUE_READ: 'queue.read',
  QUEUE_OPERATE: 'queue.operate',
  QUEUE_REORDER: 'queue.reorder',
  QUEUE_PRIORITIZE: 'queue.prioritize',
  QUEUE_CONTROL: 'queue.control',
  CLINICAL_READ: 'clinical.read',
  CLINICAL_WRITE: 'clinical.write',
  IVF_LAB_WRITE: 'ivf.lab.write',
  BILLING_COLLECT: 'billing.collect',
  FINANCE_READ: 'finance.read',
  FINANCE_MANAGE: 'finance.manage',
  CRM_MANAGE: 'crm.manage',
  AUDIT_READ: 'audit.read',
} as const;
export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
export const ALL_PERMISSIONS: Permission[] = Object.values(PERMISSIONS);

const P = PERMISSIONS;

/** Default tenant roles. Tenants can clone/customise these via custom roles. */
export const DEFAULT_ROLES: Record<string, { nameEn: string; nameAr: string; permissions: Permission[] }> = {
  CLINIC_OWNER: { nameEn: 'Clinic Owner', nameAr: 'مالك العيادة', permissions: ALL_PERMISSIONS },
  CLINIC_MANAGER: {
    nameEn: 'Clinic Manager',
    nameAr: 'مدير العيادة',
    permissions: ALL_PERMISSIONS.filter((p) => p !== P.CLINICAL_WRITE),
  },
  DOCTOR: {
    nameEn: 'Doctor',
    nameAr: 'طبيب',
    permissions: [
      P.PATIENT_DEMOGRAPHICS_READ, P.APPOINTMENT_READ, P.QUEUE_READ, P.QUEUE_OPERATE,
      P.QUEUE_PRIORITIZE, P.CLINICAL_READ, P.CLINICAL_WRITE,
    ],
  },
  NURSE: {
    nameEn: 'Nurse',
    nameAr: 'ممرضة',
    permissions: [P.PATIENT_DEMOGRAPHICS_READ, P.APPOINTMENT_READ, P.QUEUE_READ, P.QUEUE_OPERATE, P.CLINICAL_READ],
  },
  EMBRYOLOGIST: {
    nameEn: 'Embryologist',
    nameAr: 'أخصائي أجنة',
    permissions: [P.PATIENT_DEMOGRAPHICS_READ, P.CLINICAL_READ, P.IVF_LAB_WRITE],
  },
  RECEPTIONIST: {
    nameEn: 'Receptionist',
    nameAr: 'موظف استقبال',
    permissions: [
      P.PATIENT_REGISTER, P.PATIENT_DEMOGRAPHICS_READ, P.APPOINTMENT_READ, P.APPOINTMENT_MANAGE,
      P.QUEUE_READ, P.QUEUE_OPERATE, P.QUEUE_CONTROL, P.BILLING_COLLECT,
    ],
  },
  ACCOUNTANT: {
    nameEn: 'Accountant',
    nameAr: 'محاسب',
    permissions: [P.APPOINTMENT_READ, P.PATIENT_DEMOGRAPHICS_READ, P.BILLING_COLLECT, P.FINANCE_READ, P.FINANCE_MANAGE],
  },
  CALL_CENTER_AGENT: {
    nameEn: 'Call Center Agent',
    nameAr: 'موظف كول سنتر',
    permissions: [P.PATIENT_REGISTER, P.PATIENT_DEMOGRAPHICS_READ, P.APPOINTMENT_READ, P.APPOINTMENT_MANAGE, P.CRM_MANAGE],
  },
  MARKETING_MANAGER: {
    nameEn: 'Marketing Manager',
    nameAr: 'مدير التسويق',
    permissions: [P.CRM_MANAGE],
  },
};

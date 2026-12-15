/** API contract types shared by web and mobile clients. Dates are ISO-8601 strings. */
import type { QueueState } from './queue';

export type BilingualText = { ar: string; en: string };

export interface PublicClinic {
  slug: string;
  name: BilingualText;
  logoUrl: string | null;
  brandPrimary: string;
  timezone: string;
  currency: string;
  onlinePaymentEnabled: boolean;
  /** Website booking without SMS: reception confirms by phone. */
  bookingRequests: boolean;
  branches: { id: string; name: BilingualText; address: string | null }[];
}

export interface PublicDoctor {
  id: string;
  name: BilingualText;
  title: BilingualText;
  bio: BilingualText | null;
  branchIds: string[];
  serviceIds: string[];
  /** ISO weekdays (1 = Monday … 7 = Sunday) the doctor works at each public branch. */
  workdays: { branchId: string; weekday: number }[];
}

export interface PublicService {
  id: string;
  name: BilingualText;
  durationMinutes: number;
  /** null when the clinic hides prices online. */
  priceEgp: string | null;
}

export interface Slot {
  startAt: string;
  endAt: string;
  label: string; // local HH:mm in clinic timezone
}

export type AppointmentStatus =
  | 'BOOKED'
  | 'CONFIRMED'
  | 'CHECKED_IN'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW'
  | 'RESCHEDULED';

export type AppointmentSource = 'PATIENT_APP' | 'WEBSITE' | 'RECEPTION' | 'CALL_CENTER' | 'WALK_IN';

export interface AppointmentView {
  id: string;
  reference: string;
  status: AppointmentStatus;
  source: AppointmentSource;
  startAt: string;
  endAt: string;
  serviceDate: string;
  doctor: { id: string; name: BilingualText };
  service: { id: string; name: BilingualText; durationMinutes: number };
  branch: { id: string; name: BilingualText };
  patient?: { id: string; fullName: string; phone: string; mrn: string };
  queue?: { ticketId: string; ticketLabel: string; state: QueueState } | null;
  paymentMethod: 'CLINIC' | 'ONLINE';
}

export interface StaffQueueTicket {
  id: string;
  label: string;
  number: number;
  state: QueueState;
  priority: number;
  position: number;
  patient: { id: string; fullName: string; mrn: string };
  appointmentId: string | null;
  serviceName: BilingualText;
  checkedInAt: string | null;
  calledAt: string | null;
  callCount: number;
}

export interface StaffQueueView {
  doctorId: string;
  branchId: string;
  serviceDate: string;
  paused: boolean;
  delayMinutes: number;
  tickets: StaffQueueTicket[];
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

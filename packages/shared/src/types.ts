/** API contract types shared by web and mobile clients. Dates are ISO-8601 strings. */
import type { QueueState } from './queue';

export type BilingualText = { ar: string; en: string };

export interface PublicClinic {
  slug: string;
  name: BilingualText;
  logoUrl: string | null;
  brandPrimary: string;
  /** Page background on the public site (null = default). */
  publicBackground: string | null;
  timezone: string;
  currency: string;
  onlinePaymentEnabled: boolean;
  /** Website booking without SMS: reception confirms by phone. */
  bookingRequests: boolean;
  branches: { id: string; name: BilingualText; address: string | null; phone: string | null }[];
}

export interface PublicDoctor {
  id: string;
  name: BilingualText;
  title: BilingualText;
  bio: BilingualText | null;
  branchIds: string[];
  serviceIds: string[];
  /** ISO weekdays (1 = Monday … 7 = Sunday) the doctor works at each public branch. */
  workdays: { branchId: string; weekday: number; startTime?: string; endTime?: string }[];
  photoUrl: string | null;
  credentials: BilingualText[];
  socialLinks: Partial<Record<'instagram' | 'facebook' | 'tiktok' | 'whatsapp' | 'website', string>>;
}

export interface PublicService {
  id: string;
  name: BilingualText;
  durationMinutes: number;
  /** null when the clinic hides prices online. */
  priceEgp: string | null;
  /** Grouping on the booking page (e.g. Laser, Derma); null = ungrouped. */
  category: BilingualText | null;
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
  /** Opens the no-login tracking page: /{locale}/t/{trackToken}. */
  trackToken?: string | null;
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

/** No-login tracking page for one booking. Never includes the patient's name or any clinical data. */
export interface PublicTracking {
  reference: string;
  status: AppointmentStatus;
  clinic: { name: BilingualText; brandPrimary: string; publicBackground: string | null; slug: string };
  doctor: { name: BilingualText; photoUrl: string | null };
  service: BilingualText;
  branch: { name: BilingualText; address: string | null; phone: string | null };
  startAt: string;
  serviceDate: string;
  isToday: boolean;
  queue: {
    myTicket: string;
    myState: QueueState;
    currentTicket: string | null;
    patientsAhead: number;
    estimatedWaitMinutes: number | null;
    paused: boolean;
  } | null;
  updatedAt: string;
}

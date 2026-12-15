/**
 * Queue ticket state machine — single source of truth shared by API, web and mobile.
 * The API enforces it; clients use it only to decide which buttons to show.
 */
export const QUEUE_STATES = [
  'BOOKED',
  'CONFIRMED',
  'CHECKED_IN',
  'WAITING',
  'CALLED',
  'IN_CONSULTATION',
  'COMPLETED',
  'SKIPPED',
  'NO_SHOW',
  'CANCELLED',
] as const;
export type QueueState = (typeof QUEUE_STATES)[number];

export type QueueAction =
  | 'CHECK_IN'
  | 'CALL'
  | 'RECALL'
  | 'START'
  | 'COMPLETE'
  | 'SKIP'
  | 'RESTORE'
  | 'NO_SHOW'
  | 'CANCEL';

/** action -> allowed source states -> resulting state */
export const QUEUE_TRANSITIONS: Record<QueueAction, { from: QueueState[]; to: QueueState }> = {
  CHECK_IN: { from: ['BOOKED', 'CONFIRMED'], to: 'WAITING' },
  CALL: { from: ['WAITING'], to: 'CALLED' },
  RECALL: { from: ['CALLED'], to: 'CALLED' },
  START: { from: ['CALLED'], to: 'IN_CONSULTATION' },
  COMPLETE: { from: ['IN_CONSULTATION', 'CALLED'], to: 'COMPLETED' },
  SKIP: { from: ['WAITING', 'CALLED'], to: 'SKIPPED' },
  RESTORE: { from: ['SKIPPED'], to: 'WAITING' },
  NO_SHOW: { from: ['BOOKED', 'CONFIRMED', 'SKIPPED', 'CALLED'], to: 'NO_SHOW' },
  CANCEL: { from: ['BOOKED', 'CONFIRMED', 'WAITING'], to: 'CANCELLED' },
};

export function canTransition(state: QueueState, action: QueueAction): boolean {
  return QUEUE_TRANSITIONS[action].from.includes(state);
}

export function nextState(state: QueueState, action: QueueAction): QueueState {
  if (!canTransition(state, action)) {
    throw new Error(`Invalid queue transition: ${action} from ${state}`);
  }
  return QUEUE_TRANSITIONS[action].to;
}

/** States in which a ticket is still "in line" and counts toward patients-ahead. */
export const ACTIVE_LINE_STATES: QueueState[] = ['WAITING', 'CALLED', 'IN_CONSULTATION'];

/** Public-safe snapshot of a queue: never contains names or medical information. */
export interface PublicQueueSnapshot {
  doctorId: string;
  serviceDate: string;
  paused: boolean;
  delayMinutes: number;
  currentTicket: string | null;
  waitingCount: number;
  updatedAt: string;
}

export interface PatientQueueView extends PublicQueueSnapshot {
  ticketId: string;
  myTicket: string;
  myState: QueueState;
  patientsAhead: number;
  /** Estimate only; always display as approximate. */
  estimatedWaitMinutes: number | null;
}

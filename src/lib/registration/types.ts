import type { FieldIssue, Sex } from './schema.js'

/** Error codes are keys of registration.errors in the locales. */
export type ApiErrorCode =
  | 'validation'
  | 'invoiceFull'
  | 'alreadyRegistered'
  | 'changeConflict'
  | 'resultsClosed'
  | 'competitionsClosed'
  | 'tshirtClosed'
  | 'closed'
  | 'notFound'
  | 'rateLimited'
  | 'server'

export interface ApiError {
  error: ApiErrorCode
  issues?: FieldIssue[]
}

export interface CreatedRegistration {
  accessCode: string
  invoiceNumber: string | null
  emailSent: boolean
}

export interface EditableAthlete {
  id: string
  firstName: string
  lastName: string
  sex: Sex
  weightClass: string
  total: number
  cwo: boolean
  amcr: boolean
  university: string | null
  tshirtSize: string | null
}

export interface EditableRegistration {
  kind: 'individual' | 'team'
  teamName: string | null
  invoiceNumber: string | null
  athletes: EditableAthlete[]
}

/** Lookup answer: every registration on the invoice that includes the e-mail. */
export interface LookupResult {
  registrations: EditableRegistration[]
  permissions: { results: boolean; competitions: boolean; tshirts: boolean }
}

export interface UpdatedRegistration {
  changed: number
  emailSent: boolean
}

export interface StartlistEntry {
  kind: 'individual' | 'team'
  teamName: string | null
  firstName: string
  lastName: string
  sex: Sex
  /** Null for athletes registered before nationality was asked and not yet filled in. */
  nationality: string | null
  weightClass: string
  total: number
  cwo: boolean
  amcr: boolean
  university: string | null
  /** Id of the schedule group, null when it is not published or not yet known. */
  group: number | null
}

export interface ScheduleCategory {
  sex: Sex
  weightClass: string
  /** A or B when the category is split between two groups. */
  part: 'A' | 'B' | null
  count: number
}

export interface ScheduleGroup {
  id: number
  /** ISO date, e.g. 2026-12-21. */
  day: string
  /** HH:MM; null for items without athletes, such as the award ceremony. */
  weighIn: string | null
  introduction: string | null
  start: string
  name: string
  nameEn: string
  note: string | null
  noteEn: string | null
  competition: boolean
  count: number | null
  categories: ScheduleCategory[]
}

export interface Startlist {
  publishedAt: string | null
  isFinal: boolean
  entries: StartlistEntry[]
  /** Empty for start lists published before the schedule existed. */
  schedule: ScheduleGroup[]
}

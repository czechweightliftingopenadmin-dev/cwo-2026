import {
  canChangeRegistration,
  editFormState,
  features,
  registrationFormState,
  tshirtState,
} from '../../src/config/features.js'
import type { Features } from '../../src/config/features.js'
import {
  generateAccessCode,
  lookupSchema,
  parseIdentifier,
  registrationSchemaFor,
  toFieldIssues,
  updateSchema,
  weightClassesFor,
} from '../../src/lib/registration/schema.js'
import type { FieldIssue } from '../../src/lib/registration/schema.js'
import type {
  CreatedRegistration,
  EditableRegistration,
  LookupResult,
  ApiErrorCode,
  UpdatedRegistration,
} from '../../src/lib/registration/types.js'
import { apiError, hashClient, json, readJson } from './http.js'
import type { EmailMessage, Mailer } from './mailer.js'
import type { EmailLogEntry, Store, StoredRegistration } from './store.js'
import { registrationEmail, updateEmail } from './templates.js'

export interface Deps {
  store: Store
  mailer: Mailer
  now: () => Date
  /** Switches from src/config/features.ts; tests pass their own. */
  features?: Features
}

/** Lookups and updates allowed per client address in 15 minutes. */
export const lookupLimit = 10
const noStore = { 'cache-control': 'no-store' }

function guard(handler: (request: Request, deps: Deps) => Promise<Response>) {
  return async (request: Request, deps: Deps | (() => Deps)) => {
    try {
      return await handler(request, typeof deps === 'function' ? deps() : deps)
    } catch (error) {
      console.error(error)
      return apiError('server')
    }
  }
}

async function sendAndLog(
  deps: Deps,
  message: EmailMessage,
  log: Pick<EmailLogEntry, 'registrationId' | 'kind'>,
): Promise<boolean> {
  try {
    const providerId = await deps.mailer.send(message)
    await deps.store.logEmail({ ...log, recipients: message.to, status: 'sent', providerId })
    return true
  } catch (error) {
    console.error('E-mail failed', error)
    await deps.store.logEmail({
      ...log,
      recipients: message.to,
      status: 'failed',
      error: error instanceof Error ? error.message : String(error),
    })
    return false
  }
}

export const createRegistration = guard(async (request, deps) => {
  const body = await readJson(request)
  // A filled hidden field means a bot; answer like a success and store nothing.
  if (body && typeof body === 'object' && 'website' in body && body.website) {
    return json(
      { accessCode: generateAccessCode(false), invoiceNumber: null, emailSent: true },
      201,
    )
  }
  const config = deps.features ?? features
  if (registrationFormState(deps.now(), config) !== 'open') return apiError('closed')

  const tshirts = tshirtState(deps.now(), config) === 'open'
  const parsed = registrationSchemaFor({ tshirts }).safeParse(body)
  if (!parsed.success) return apiError('validation', toFieldIssues(parsed.error))
  const registration = parsed.data

  for (let attempt = 0; attempt < 3; attempt++) {
    const accessCode = generateAccessCode(registration.invoiceNumber !== null)
    const result = await deps.store.createRegistration(registration, accessCode)
    if ('conflict' in result) {
      if (result.conflict === 'invoiceFull') return apiError('invoiceFull')
      if (result.conflict === 'duplicateAthlete') return apiError('alreadyRegistered')
      continue
    }
    // Confirm what was saved: a taken-over AM ČR registration adds AM ČR and the school.
    const saved = {
      ...registration,
      athletes: registration.athletes.map((athlete, index) => ({
        ...athlete,
        ...result.competitions?.[index],
      })),
    }
    const emailSent = await sendAndLog(deps, registrationEmail(saved, accessCode), {
      registrationId: result.id,
      kind: 'registration',
    })
    const created: CreatedRegistration = {
      accessCode,
      invoiceNumber: registration.invoiceNumber,
      emailSent,
    }
    return json(created, 201, noStore)
  }
  throw new Error('Could not generate a unique access code')
})

/** Shared start of lookup and update: window, rate limit and finding the registrations. */
async function authorise(
  request: Request,
  deps: Deps,
  body: { identifier: string; email: string },
): Promise<Response | StoredRegistration[]> {
  if (!canChangeRegistration(deps.now(), deps.features ?? features)) return apiError('closed')
  const attempts = await deps.store.recordLookupAttempt(await hashClient(request))
  if (attempts > lookupLimit) return apiError('rateLimited')
  const identifier = parseIdentifier(body.identifier)
  const registrations = identifier ? await deps.store.findRegistrations(identifier, body.email) : []
  // One answer for every miss, so the endpoint does not reveal which invoices exist.
  return registrations.length ? registrations : apiError('notFound')
}

function changePermissions(deps: Deps) {
  const config = deps.features ?? features
  const now = deps.now()
  const competitions = registrationFormState(now, config) === 'open' && config.editForm !== 'off'
  return {
    results: editFormState(now, config) === 'open',
    competitions,
    // The size of an ordered T-shirt is fixed; adding CWO still chooses one.
    tshirts: competitions && tshirtState(now, config) === 'open',
  }
}

export const lookupRegistration = guard(async (request, deps) => {
  const parsed = lookupSchema.safeParse(await readJson(request))
  if (!parsed.success) return apiError('validation', toFieldIssues(parsed.error))
  const registrations = await authorise(request, deps, parsed.data)
  if (registrations instanceof Response) return registrations

  const result: LookupResult = {
    registrations: registrations.map((registration): EditableRegistration => ({
      kind: registration.kind,
      teamName: registration.teamName,
      invoiceNumber: registration.invoiceNumber,
      athletes: registration.athletes.map(({ email: _email, ...athlete }) => athlete),
    })),
    permissions: changePermissions(deps),
  }
  return json(result, 200, noStore)
})

export const updateRegistration = guard(async (request, deps) => {
  const parsed = updateSchema.safeParse(await readJson(request))
  if (!parsed.success) return apiError('validation', toFieldIssues(parsed.error))
  const registrations = await authorise(request, deps, parsed.data)
  if (registrations instanceof Response) return registrations

  const issues: FieldIssue[] = []
  const permissions = changePermissions(deps)
  let blocked: ApiErrorCode | undefined
  parsed.data.changes.forEach((change, index) => {
    const registration = registrations.find((item) =>
      item.athletes.some((athlete) => athlete.id === change.athleteId),
    )
    const before = registration?.athletes.find((athlete) => athlete.id === change.athleteId)
    if (!registration || !before)
      issues.push({ path: `changes.${index}.athleteId`, message: 'required' })
    else if (
      change.weightClass !== undefined &&
      !weightClassesFor(before.sex).includes(change.weightClass)
    )
      issues.push({ path: `changes.${index}.weightClass`, message: 'required' })
    else {
      if (
        change.weightClass !== undefined &&
        (before.weightClass !== change.weightClass || before.total !== change.total) &&
        !permissions.results
      )
        blocked = 'resultsClosed'
      if (
        (change.addCwo ||
          change.addAmcr ||
          (change.university !== undefined && change.university !== before.university)) &&
        !permissions.competitions
      )
        blocked = 'competitionsClosed'
      if (
        change.tshirtSize !== undefined &&
        change.tshirtSize !== before.tshirtSize &&
        !permissions.tshirts
      )
        blocked = permissions.competitions ? 'tshirtClosed' : 'competitionsClosed'
      // Adding CWO needs a size while T-shirts are chosen; afterwards one sent is dropped.
      if (change.addCwo && !change.addCwo.tshirtSize && permissions.tshirts)
        issues.push({ path: `changes.${index}.addCwo.tshirtSize`, message: 'required' })
      if (change.addCwo && !permissions.tshirts) delete change.addCwo.tshirtSize
      if (change.tshirtSize !== undefined && !before.cwo)
        issues.push({ path: `changes.${index}.tshirtSize`, message: 'invalid' })
      if (change.university !== undefined && !before.amcr)
        issues.push({ path: `changes.${index}.university`, message: 'invalid' })
    }
  })
  if (issues.length) return apiError('validation', issues)
  if (blocked) return apiError(blocked)

  // The database rechecks ownership and windows under locks and commits all changes
  // together. Notifications use the actual before/after values from that transaction.
  const applied = await deps.store.applyChanges(
    parseIdentifier(parsed.data.identifier)!,
    parsed.data.email,
    parsed.data.changes,
    // T-shirt changes are checked above; the database only knows the two windows.
    { results: permissions.results, competitions: permissions.competitions },
  )
  if ('error' in applied) {
    const invoiceIssues =
      applied.error === 'invoiceFull' || applied.error === 'alreadyRegistered'
        ? parsed.data.changes.flatMap((change, index) =>
            change.addCwo
              ? [{ path: `changes.${index}.addCwo.invoiceNumber`, message: applied.error }]
              : [],
          )
        : undefined
    return apiError(applied.error, invoiceIssues?.length ? invoiceIssues : undefined)
  }
  const result: UpdatedRegistration = { changed: applied.changed, emailSent: applied.changed > 0 }
  for (const { registration, changes } of applied.registrations) {
    const sent = await sendAndLog(deps, updateEmail(registration, changes, parsed.data.language), {
      registrationId: registration.id,
      kind: 'update',
    })
    result.emailSent &&= sent
  }
  return json(result, 200, noStore)
})

export const getStartlist = guard(async (_request, deps) =>
  json(await deps.store.latestStartlist(), 200, {
    'cache-control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
  }),
)

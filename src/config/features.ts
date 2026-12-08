import { applicationWindow, registrationWindows, windowState } from './registration.js'
import type { TimeWindow, WindowState } from './registration.js'

/**
 * Přepínače sekcí a formulářů. Po změně stačí web znovu nasadit.
 *
 *   'auto' — řídí se termíny v src/config/registration.ts
 *   'on'   — zobrazeno / otevřeno hned, bez ohledu na termín
 *   'off'  — skryto / zavřeno
 *
 * Formuláře hlídá podle stejného nastavení i server, takže 'on' u formuláře
 * znamená, že registrace opravdu jde odeslat.
 */

/** Produkce: czechweightliftingopen.cz (větev main, databáze cwo-prod). */
const production = {
  /**
   * Sekce Registrace v menu a na stránce. 'on': informace jsou vidět hned, formuláře se ukážou
   * podle termínů a tlačítko v úvodu od 1. 11. do konce posledního cenového pásma (13. 12.).
   * 'auto': jen od otevření registrace do konce změn.
   */
  registrationSection: 'on',
  /** Registrační formulář. 'auto': 1. 11. – 15. 12. */
  registrationForm: 'auto',
  /** Kategorie/dvojboj: 'auto' 7.–15. 12. Přidání soutěže, škola a tričko se řídí
   *  registrationForm. 'off' zde vypíná všechny změny včetně doplňování soutěží. */
  editForm: 'auto',
  /** Sekce Startovní listina. 'auto': od 7. 12. */
  startlist: 'auto',
  /** Výběr a změna velikosti trička (registrace, přidání CWO, změna). 'auto': jen do 7. 12.;
   *  trička jsou objednaná 8. 12., pak se pole pro tričko nikde neukazuje. */
  tshirts: 'auto',
} satisfies Features

/** Dev a lokální vývoj (větev dev, databáze cwo-dev): vše zapnuté, ať jde všechno testovat. */
const testing = {
  registrationSection: 'on',
  registrationForm: 'on',
  editForm: 'on',
  startlist: 'on',
  /** Jako na produkci, ať je na dev vidět, že se trička už nevybírají. */
  tshirts: 'auto',
} satisfies Features

// The server knows its environment from VERCEL_ENV; the page gets VITE_DEPLOY_ENV, set
// to "production" only in the Vercel production environment.
const deployEnv =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
    ?.VERCEL_ENV ??
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_DEPLOY_ENV

export const isProduction = deployEnv === 'production'
export const features: Features = isProduction ? production : testing

export type Switch = 'auto' | 'on' | 'off'
export type Features = Record<
  'registrationSection' | 'registrationForm' | 'editForm' | 'startlist' | 'tshirts',
  Switch
>

export function resolve(value: Switch, window: TimeWindow, now = new Date()): WindowState {
  if (value === 'on') return 'open'
  if (value === 'off') return 'closed'
  return windowState(window, now)
}

export const registrationFormState = (now = new Date(), config: Features = features) =>
  resolve(config.registrationForm, registrationWindows.registration, now)

export const editFormState = (now = new Date(), config: Features = features) =>
  resolve(config.editForm, registrationWindows.edits, now)

export const tshirtState = (now = new Date(), config: Features = features) =>
  resolve(config.tshirts, registrationWindows.tshirts, now)

/** The changes tab also allows adding a competition throughout registration.
 *  Explicitly switching edits off closes the whole changes tab. */
export const canChangeRegistration = (now = new Date(), config: Features = features) =>
  config.editForm !== 'off' &&
  (editFormState(now, config) === 'open' || registrationFormState(now, config) === 'open')

/** A form can be sent right now: registration, or changes to one. */
export const isRegistrationOpen = (now = new Date(), config: Features = features) =>
  registrationFormState(now, config) === 'open' || editFormState(now, config) === 'open'

/** The hero's registration button: while registering is open, until applying ends. */
export const showRegisterButton = (now = new Date(), config: Features = features) =>
  registrationFormState(now, config) === 'open' &&
  (config.registrationForm === 'on' || windowState(applicationWindow, now) === 'open')

export function isVisible(
  section: 'registration' | 'startlist',
  now = new Date(),
  config: Features = features,
): boolean {
  if (section === 'startlist')
    return (
      config.startlist === 'on' ||
      (config.startlist === 'auto' &&
        windowState(registrationWindows.startlist, now) !== 'upcoming')
    )
  if (config.registrationSection !== 'auto') return config.registrationSection === 'on'
  return isRegistrationOpen(now, config)
}

/** Content sections in page order; their labels are numbered by position. */
export function visibleSections(now = new Date(), config: Features = features) {
  return (['about', 'registration', 'startlist', 'venue', 'contact', 'partners'] as const).filter(
    (id) => (id !== 'registration' && id !== 'startlist') || isVisible(id, now, config),
  )
}

export function sectionNumber(id: ReturnType<typeof visibleSections>[number], now = new Date()) {
  return String(visibleSections(now).indexOf(id) + 1).padStart(2, '0')
}

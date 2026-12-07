import { expect, test } from '@playwright/test'
import type { Locator, Page, Route } from '@playwright/test'
import {
  editFormState,
  isVisible,
  registrationFormState,
  showRegisterButton,
} from '../src/config/features'

// Expectations follow src/config/features.ts, so flipping a switch never breaks the tests.
const duringRegistration = new Date('2026-11-20T12:00:00+01:00')
const duringEdits = new Date('2026-12-10T12:00:00+01:00')
const afterEdits = new Date('2026-12-17T12:00:00+01:00')
const formOpen = registrationFormState(duringRegistration) === 'open'

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

async function open(page: Page, date: Date) {
  await page.clock.setFixedTime(date)
  await page.goto('/#registration')
}

const section = (page: Page) => page.locator('#registration')

/** A new step starts at the top of the forms, already in place rather than still scrolling. */
async function expectStepInPlace(page: Page) {
  const position = () =>
    page.evaluate(() => ({
      scrollY: window.scrollY,
      top: document.querySelector('.registration-forms')!.getBoundingClientRect().top,
    }))
  const before = await position()
  await page.waitForTimeout(400)
  const after = await position()
  expect(after.scrollY).toBe(before.scrollY)
  expect(after.top).toBeGreaterThanOrEqual(-20)
  expect(after.top).toBeLessThan(page.viewportSize()!.height / 2)
}

/** Picks an option in the custom select; the list renders at the end of the page. */
async function choose(field: Locator, option: string) {
  await field.click()
  await field.page().getByRole('option', { name: option, exact: true }).click()
}

test('sections and navigation follow the switches', async ({ page }) => {
  const october = new Date('2026-10-25T12:00:00+02:00')
  await page.clock.setFixedTime(october)
  await page.goto('/')
  for (const id of ['registration', 'startlist'] as const) {
    await expect(page.locator(`#${id}`)).toHaveCount(isVisible(id, october) ? 1 : 0)
    await expect(page.locator(`.nav-link[href="#${id}"]`)).toHaveCount(
      isVisible(id, october) ? 1 : 0,
    )
  }
  await expect(page.locator('#about .section-label > span')).toHaveText('01 /')
})

test('the hero links to registration and adds the event to a calendar', async ({ page }) => {
  await open(page, duringRegistration)
  await page.goto('/')
  const hero = page.locator('#home')
  if (isVisible('registration', duringRegistration) && showRegisterButton(duringRegistration)) {
    await expect(hero.locator('a[href="#registration"]')).toHaveCount(1)
    await expect(hero.locator('a[href*="forms.gle"]')).toHaveCount(0)
    await hero.getByRole('link', { name: 'Registrace' }).click()
    await expect(page.locator('#registration')).toBeFocused()
    await expect(page).toHaveURL(/#registration$/)
  }
  await hero.getByRole('button', { name: 'Přidat do kalendáře' }).click()
  const monday = page.getByRole('link', { name: 'Pondělí 21. 12.: Google Kalendář' })
  await expect(monday).toHaveAttribute('href', /dates=20261221%2F20261222/)
  await expect(page.getByRole('link', { name: 'Úterý 22. 12.: Google Kalendář' })).toHaveAttribute(
    'href',
    /dates=20261222%2F20261223/,
  )
  const whole = page.getByRole('link', { name: /^Celá soutěž: Apple/ })
  await expect(whole).toHaveAttribute('download', 'cwo-2026.ics')
  const href = decodeURIComponent((await whole.getAttribute('href')) ?? '')
  expect(href).toContain('DTSTART;VALUE=DATE:20261221')
  expect(href).toContain('DTEND;VALUE=DATE:20261223')
})

test('the application and payment lead back to athlete details, including from the edit tab', async ({
  page,
}) => {
  test.skip(!formOpen, 'Registration form is switched off')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, duringEdits)
  const registration = section(page)
  const steps = registration.locator('.registration-steps > li')
  await expect(steps).toHaveCount(2)
  await expect(steps.nth(0)).toContainText('Číslo faktury si uschovej')
  await expect(steps.nth(1)).toContainText('Po zaplacení se vrať sem')
  await expect(registration.getByRole('link', { name: 'Přihláška a platba' })).toHaveAttribute(
    'href',
    'https://forms.gle/sq6Bbdaxo1xmtaJN7',
  )
  await expect(registration.locator('.registration-amcr-note')).toContainText('pouze na AM ČR')
  await expect(registration.locator('.registration-amcr-note')).toContainText(
    'Google přihláška ani faktura nejsou potřeba',
  )
  if (editFormState(duringEdits) === 'open') {
    await registration.getByRole('button', { name: 'Změna registrace', exact: true }).click()
  }
  await registration.getByRole('link', { name: 'Už mám zaplaceno — doplnit údaje' }).click()
  await expect(page).toHaveURL(/#registration-details$/)
  await expect(page.locator('#registration-details')).toBeFocused()
  await expect(registration.getByLabel('Číslo faktury')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const leftEdges = await registration.evaluate((element) =>
    ['.registration-steps', '.registration-amcr-note', '.data-table'].map(
      (selector) => element.querySelector(selector)!.getBoundingClientRect().left,
    ),
  )
  expect(Math.max(...leftEdges) - Math.min(...leftEdges)).toBeLessThan(1)
})

test('an individual registers after fixing errors and reviewing the data', async ({ page }) => {
  test.skip(!formOpen, 'Registration form is switched off')
  let sent: Record<string, unknown> | undefined
  await page.route('**/api/register', (route) => {
    sent = route.request().postDataJSON() as Record<string, unknown>
    return json(route, 201, {
      accessCode: 'CW-ABCD-EFGH',
      invoiceNumber: '12345678',
      emailSent: true,
    })
  })
  await open(page, duringRegistration)
  const form = section(page)

  await form.getByRole('button', { name: 'Pokračovat ke kontrole' }).click()
  await expect(form.getByText(/Oprav prosím \d+ chyb/)).toBeVisible()
  await expect(form.getByLabel('Číslo faktury')).toBeFocused()

  await form.getByLabel('Číslo faktury').fill('1234 5678')
  await form.getByRole('radio', { name: 'Žena' }).check()
  await form.getByLabel('Jméno', { exact: true }).fill('Jana')
  await form.getByLabel('Příjmení').fill('Nováková')
  await form.getByLabel('Datum narození').pressSequentially('01052000')
  await expect(form.getByLabel('Datum narození')).toHaveValue('01. 05. 2000')
  await choose(form.getByLabel('Národnost', { exact: true }), 'Česko (CZE)')
  await expect(form.getByLabel('Národnost', { exact: true })).toHaveValue('Česko (CZE)')
  await choose(form.getByLabel('Hmotnostní kategorie'), '61 kg')
  await form.getByLabel('Dvojboj (kg)').fill('150')
  await form.getByLabel('E-mail').fill('Jana@Example.cz')
  await form.getByLabel('Telefon').fill('+420 777 123 456')
  await choose(form.getByLabel('Velikost trička (unisex)'), 'M')
  await form.getByText('Souhlasím se zpracováním').click()
  await form.getByRole('button', { name: 'Pokračovat ke kontrole' }).click()

  await expect(form.getByRole('heading', { name: 'Zkontroluj údaje' })).toBeVisible()
  await expectStepInPlace(page)
  await expect(form).toContainText('12345678')
  await expect(form).toContainText('jana@example.cz')
  await expect(form).toContainText('Česko (CZE)')
  await form.getByRole('button', { name: 'Odeslat registraci' }).click()

  await expect(form.getByRole('heading', { name: 'Registrace je hotová' })).toBeVisible()
  await expectStepInPlace(page)
  await expect(form).toContainText('CW-ABCD-EFGH')
  expect(sent).toMatchObject({
    kind: 'individual',
    invoiceNumber: '12345678',
    website: '',
    athletes: [{ nationality: 'CZE' }],
  })

  // The draft is cleared after a successful registration.
  await page.reload()
  await expect(section(page).getByLabel('Číslo faktury')).toHaveValue('')
})

test('a team keeps the typed data, takes a 4th member and sees a taken invoice', async ({
  page,
}) => {
  await page.route('**/api/register', (route) => json(route, 409, { error: 'invoiceFull' }))
  await open(page, duringRegistration)
  const form = section(page)
  await form.getByLabel('Jméno', { exact: true }).fill('Jana')
  await form.getByRole('radio', { name: 'Tým' }).check()
  await expect(form.locator('.athlete-card')).toHaveCount(3)
  await expect(form.locator('#registration-athletes-0-firstName')).toHaveValue('Jana')
  await form.getByRole('button', { name: 'Přidat 4. člena' }).click()
  await expect(form.locator('.athlete-card')).toHaveCount(4)
  await form.getByRole('button', { name: 'Odebrat 4. člena' }).click()

  await form.getByLabel('Název týmu').fill('Brno Barbell')
  await form.getByLabel('Číslo faktury').fill('12345678')
  const people = [
    ['Jana', 'F', '61'],
    ['Petr', 'M', '75'],
    ['Eva', 'F', '57'],
  ] as const
  for (const [index, [name, sex, weightClass]] of people.entries()) {
    const card = form.locator('.athlete-card').nth(index)
    await card.getByRole('radio', { name: sex === 'F' ? 'Žena' : 'Muž' }).check()
    await card.getByLabel('Jméno', { exact: true }).fill(name)
    await card.getByLabel('Příjmení').fill('Testová')
    await card.getByLabel('Datum narození').fill('1.1.1999')
    // Searching works in Czech and English, without diacritics.
    const nationality = card.getByLabel('Národnost', { exact: true })
    await nationality.fill(index === 1 ? 'slovak' : 'cesko')
    await page
      .getByRole('option', { name: index === 1 ? 'Slovensko (SVK)' : 'Česko (CZE)', exact: true })
      .click()
    await choose(card.getByLabel('Hmotnostní kategorie'), `${weightClass} kg`)
    await card.getByLabel('Dvojboj (kg)').fill('180')
    await card.getByLabel('E-mail').fill(`${name.toLowerCase()}@example.cz`)
    await card.getByLabel('Telefon').fill('777123456')
    await choose(card.getByLabel('Velikost trička (unisex)'), 'L')
  }
  await form.getByText('Souhlasím se zpracováním').click()
  await form.getByRole('button', { name: 'Pokračovat ke kontrole' }).click()
  await form.getByRole('button', { name: 'Odeslat registraci' }).click()

  await expect(form.getByLabel('Číslo faktury')).toBeFocused()
  await expect(form).toContainText('Na toto číslo faktury jsou už registrovaní 4 lidé.')
})

test('the birth date can be picked in the calendar', async ({ page }) => {
  test.skip(!formOpen, 'Registration form is switched off')
  await open(page, duringRegistration)
  const form = section(page)
  await form.getByRole('button', { name: 'Vybrat datum v kalendáři' }).click()
  const calendar = page.locator('.calendar-panel')
  await choose(calendar.getByLabel('Vyberte rok'), '1998')
  await choose(calendar.getByLabel('Vyberte měsíc'), 'březen')
  await calendar.getByRole('button', { name: /14\. března 1998/ }).click()
  await expect(form.getByLabel('Datum narození')).toHaveValue('14. 03. 1998')
  await expect(calendar).toBeHidden()
})

test('an AM ČR athlete registers without an invoice', async ({ page }) => {
  test.skip(!formOpen, 'Registration form is switched off')
  await open(page, duringRegistration)
  const form = section(page)
  await form.getByText('Czech Weightlifting Open', { exact: true }).click()
  await form.getByText('Akademické mistrovství ČR').click()
  await expect(form.getByLabel('Číslo faktury')).toHaveCount(0)
  await expect(form.getByLabel('Velikost trička (unisex)')).toHaveCount(0)
  await expect(form.getByLabel('Vysoká nebo vyšší odborná škola')).toBeVisible()
})

test('results change from 7 December with the invoice and e-mail', async ({ page }) => {
  test.skip(editFormState(duringEdits) !== 'open', 'Edit form is switched off')
  const athleteId = '6f1b8c1e-1f7a-4a8e-9c55-1d2b3c4d5e6f'
  let update: Record<string, unknown> | undefined
  await page.route('**/api/lookup', (route) =>
    json(route, 200, {
      permissions: { results: true, competitions: true },
      registrations: [
        {
          kind: 'individual',
          teamName: null,
          invoiceNumber: '12345678',
          athletes: [
            {
              id: athleteId,
              firstName: 'Jana',
              lastName: 'Nováková',
              sex: 'F',
              weightClass: '61',
              total: 150,
              cwo: true,
              amcr: false,
              university: null,
              tshirtSize: 'M',
            },
          ],
        },
      ],
    }),
  )
  await page.route('**/api/update', (route) => {
    update = route.request().postDataJSON() as Record<string, unknown>
    return json(route, 200, { changed: 1, emailSent: true })
  })
  await page.route('**/api/startlist', (route) =>
    json(route, 200, { publishedAt: null, isFinal: false, entries: [] }),
  )
  await open(page, duringEdits)
  const form = section(page)
  // The switcher only exists while registration is open as well.
  const editTab = form.getByRole('button', { name: 'Změna registrace' })
  if (await editTab.count()) await editTab.click()
  await form.getByLabel('Číslo faktury nebo kód registrace').fill('12345678')
  await form.getByLabel('E-mail z registrace').fill('jana@example.cz')
  await form.getByRole('button', { name: 'Najít registraci' }).click()

  await expect(form.getByText('Jana Nováková')).toBeVisible()
  await choose(form.getByLabel('Hmotnostní kategorie'), '69 kg')
  await form.getByLabel('Dvojboj (kg)').fill('155')
  await form.getByRole('button', { name: 'Uložit změny' }).click()
  await expect(form.getByRole('heading', { name: /Změny jsou uložené/ })).toBeVisible()
  expect(update).toMatchObject({ changes: [{ athleteId, weightClass: '69', total: 155 }] })
})

test('the start list shows the latest snapshot by category', async ({ page }) => {
  test.skip(!isVisible('startlist', afterEdits), 'Start list is switched off')
  const entry = {
    kind: 'individual',
    teamName: null,
    nationality: 'CZE',
    cwo: true,
    amcr: false,
    university: null,
    group: null,
  }
  const session = {
    weighIn: '08:00',
    introduction: '10:00',
    note: null,
    noteEn: null,
    competition: true,
  }
  await page.route('**/api/startlist', (route) =>
    json(route, 200, {
      publishedAt: '2026-12-16T22:59:00Z',
      isFinal: true,
      schedule: [
        {
          ...session,
          id: 1,
          day: '2026-12-21',
          start: '10:15',
          name: 'Ženy do 49, do 53 a do 57 kg',
          nameEn: 'Women 49, 53 and 57 kg',
          count: 1,
          categories: [{ sex: 'F', weightClass: '49', part: null, count: 1 }],
        },
        {
          ...session,
          id: 10,
          day: '2026-12-22',
          weighIn: null,
          introduction: null,
          start: '19:00',
          name: 'Vyhlášení soutěží',
          nameEn: 'Award ceremony',
          note: 'CWO TEAM 1.–6. místo',
          noteEn: 'CWO TEAM places 1–6',
          competition: false,
          count: null,
          categories: [],
        },
      ],
      entries: [
        {
          ...entry,
          firstName: 'Jana',
          lastName: 'Nováková',
          sex: 'F',
          weightClass: '61',
          total: 150,
        },
        {
          ...entry,
          firstName: 'Eva',
          lastName: 'Malá',
          sex: 'F',
          nationality: null,
          weightClass: '49',
          total: 120,
          group: 1,
        },
        { ...entry, firstName: 'Petr', lastName: 'Novák', sex: 'M', weightClass: '75', total: 250 },
        {
          ...entry,
          kind: 'team',
          teamName: 'Brno Barbell',
          firstName: 'Tom',
          lastName: 'Silný',
          sex: 'M',
          weightClass: '95',
          total: 280,
        },
      ],
    }),
  )
  await page.clock.setFixedTime(afterEdits)
  await page.goto('/#startlist')
  const list = page.locator('#startlist')
  await expect(list.getByText('Finální')).toBeVisible()
  await expect(list).toContainText('Aktualizováno 16. 12. 2026 23:59')
  await expect(list.locator('.startlist-group h3')).toHaveText([/Ženy 49 kg/, /Ženy 61 kg/])
  // Nationality as a three-letter code; older registrations not yet filled in show a dash.
  await expect(list.getByRole('row', { name: /Jana Nováková/ })).toContainText('CZE')
  await expect(list.getByTitle('Česko').first()).toBeVisible()
  await expect(
    list
      .getByRole('row', { name: /Eva Malá/ })
      .getByRole('cell')
      .first(),
  ).toHaveText('—')
  // Team members also lift in their own category, with the team under the name.
  await list.getByRole('button', { name: 'Muži' }).click()
  await expect(list.locator('.startlist-group h3')).toHaveText([/Muži 75 kg/, /Muži 95 kg/])
  await expect(list.getByRole('rowheader', { name: /Tom Silný/ })).toContainText('Brno Barbell')
  await list.getByRole('button', { name: 'CWO Teams' }).click()
  await expect(list.locator('.startlist-group h3')).toHaveText([/Brno Barbell/])
  await expect(list).toContainText('Tom Silný')
})

test('the start list shows the schedule and each athlete’s session', async ({ page }) => {
  test.skip(!isVisible('startlist', afterEdits), 'Start list is switched off')
  await page.route('**/api/startlist', (route) =>
    json(route, 200, {
      publishedAt: '2026-12-16T22:59:00Z',
      isFinal: true,
      entries: [
        {
          kind: 'individual',
          teamName: null,
          firstName: 'Eva',
          lastName: 'Malá',
          sex: 'F',
          nationality: 'CZE',
          weightClass: '49',
          total: 120,
          cwo: true,
          amcr: false,
          university: null,
          group: 1,
        },
      ],
      schedule: [
        {
          id: 1,
          day: '2026-12-21',
          weighIn: '08:00',
          introduction: '10:00',
          start: '10:15',
          name: 'Ženy do 49, do 53 a do 57 kg',
          nameEn: 'Women 49, 53 and 57 kg',
          note: null,
          noteEn: null,
          competition: true,
          count: 1,
          categories: [
            { sex: 'F', weightClass: '49', part: null, count: 1 },
            { sex: 'F', weightClass: '53', part: null, count: 0 },
          ],
        },
        {
          id: 10,
          day: '2026-12-22',
          weighIn: null,
          introduction: null,
          start: '19:00',
          name: 'Vyhlášení soutěží',
          nameEn: 'Award ceremony',
          note: 'CWO TEAM 1.–6. místo',
          noteEn: 'CWO TEAM places 1–6',
          competition: false,
          count: null,
          categories: [],
        },
      ],
    }),
  )
  await page.clock.setFixedTime(afterEdits)
  await page.goto('/#startlist')
  const list = page.locator('#startlist')
  await expect(list.getByText('Finální')).toBeVisible()
  // The weigh-in in small type, then the start of the athlete's group.
  const eva = list
    .getByRole('row', { name: /Eva Malá/ })
    .getByRole('cell')
    .last()
  await expect(eva.locator('.startlist-team')).toHaveText('Vážení 08:00')
  await expect(eva).toHaveText('Vážení 08:00Začátek Po 10:15')
  await list.getByRole('button', { name: 'Harmonogram' }).click()
  await expect(list.locator('.startlist-group h3')).toHaveText([
    'Pondělí 21. prosince',
    'Úterý 22. prosince',
  ])
  const first = list.getByRole('row', { name: /Ženy do 49/ })
  await expect(first).toContainText('49 kg: 1 · 53 kg: 0')
  await expect(first.getByRole('cell')).toHaveText(['08:00', '10:00', '10:15', '1'])
  await expect(list.getByRole('row', { name: /Vyhlášení/ }).getByRole('cell')).toHaveText([
    '—',
    '—',
    '19:00',
    '—',
  ])
  await expect(list).toContainText('CWO TEAM 1.–6. místo')
  // A final start list has a final schedule.
  await expect(list).not.toContainText('Předběžný harmonogram')
})

test('a schedule before the final start list is clearly provisional', async ({ page }) => {
  test.skip(!isVisible('startlist', afterEdits), 'Start list is switched off')
  await page.route('**/api/startlist', (route) =>
    json(route, 200, {
      publishedAt: '2026-12-06T22:59:00Z',
      isFinal: false,
      entries: [
        {
          kind: 'individual',
          teamName: null,
          firstName: 'Eva',
          lastName: 'Malá',
          sex: 'F',
          nationality: 'CZE',
          weightClass: '49',
          total: 120,
          cwo: true,
          amcr: false,
          university: null,
          group: 1,
        },
      ],
      schedule: [
        {
          id: 1,
          day: '2026-12-21',
          weighIn: '08:00',
          introduction: '10:00',
          start: '10:15',
          name: 'Ženy do 49 kg',
          nameEn: 'Women 49 kg',
          note: null,
          noteEn: null,
          competition: true,
          count: 1,
          categories: [{ sex: 'F', weightClass: '49', part: null, count: 1 }],
        },
      ],
    }),
  )
  await page.clock.setFixedTime(afterEdits)
  await page.goto('/#startlist')
  const list = page.locator('#startlist')
  await expect(
    list.getByRole('columnheader', { name: 'Vážení a začátek (předběžně)' }),
  ).toBeVisible()
  await list.getByRole('button', { name: 'Předběžný harmonogram' }).click()
  await expect(list.getByRole('note')).toHaveText(
    'Předběžný harmonogram. Časy i rozdělení do skupin se ještě mohou změnit. Závazný harmonogram zveřejníme s finální startovní listinou.',
  )
})

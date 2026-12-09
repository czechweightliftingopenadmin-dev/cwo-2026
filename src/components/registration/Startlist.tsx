import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { bodyweightCategories } from '../../config/competition'
import { sectionNumber } from '../../config/features'
import { fetchStartlist } from '../../lib/registration/api'
import {
  countryName,
  formatDateTime,
  formatScheduleDay,
  formatSessionStart,
  kg,
} from '../../lib/registration/format'
import type {
  ScheduleGroup,
  Startlist as StartlistData,
  StartlistEntry,
} from '../../lib/registration/types'

// The structure of earlier start lists: women and men by category, CWO and AM ČR together
// and team members included, then CWO Teams. The schedule follows when it is published.
type Filter = 'women' | 'men' | 'teams' | 'schedule'
type Status = 'loading' | 'error' | 'ready'

const categoryOrder = (entry: StartlistEntry) => {
  const list: readonly string[] =
    entry.sex === 'F' ? bodyweightCategories.women : bodyweightCategories.men
  return list.indexOf(entry.weightClass)
}

interface Group {
  title: string
  /** A or B when the category is split between two sessions. */
  part: string | null
  entries: StartlistEntry[]
}

function groupBy(
  entries: StartlistEntry[],
  title: (entry: StartlistEntry) => string,
  part: (entry: StartlistEntry) => string | null = () => null,
): Group[] {
  const groups = new Map<string, Group>()
  for (const entry of entries) {
    const key = `${title(entry)} ${part(entry) ?? ''}`
    const group = groups.get(key) ?? { title: title(entry), part: part(entry), entries: [] }
    group.entries.push(entry)
    groups.set(key, group)
  }
  return [...groups.values()]
}

function Schedule({ groups, isFinal }: { groups: ScheduleGroup[]; isFinal: boolean }) {
  const { t, i18n } = useTranslation()
  const english = i18n.language === 'en'
  const days = [...new Set(groups.map((group) => group.day))]
  return (
    <>
      {!isFinal && (
        <div className="notice notice-warning schedule-note" role="note">
          <p>
            <strong>{t('startlist.scheduleProvisionalTitle')}</strong>{' '}
            {t('startlist.scheduleProvisional')}
          </p>
        </div>
      )}
      {days.map((day) => (
        <div key={day} className="startlist-group">
          <h3>{formatScheduleDay(day, i18n.language)}</h3>
          <div className="table-scroll">
            <table className="data-table schedule-table">
              <thead>
                <tr>
                  <th scope="col">{t('startlist.session')}</th>
                  <th scope="col" className="time">
                    {t('startlist.weighIn')}
                  </th>
                  <th scope="col" className="time">
                    {t('startlist.introduction')}
                  </th>
                  <th scope="col" className="time">
                    {t('startlist.start')}
                  </th>
                  <th scope="col" className="numeric">
                    {t('startlist.registered')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups
                  .filter((group) => group.day === day)
                  .map((group) => {
                    const note = english ? group.noteEn : group.note
                    const categories = group.categories
                      .map(
                        (category) =>
                          `${kg(category.weightClass)}${category.part ? ` ${category.part}` : ''}: ${category.count}`,
                      )
                      .join(' · ')
                    return (
                      <tr key={group.id}>
                        <th scope="row">
                          {english ? group.nameEn : group.name}
                          {(note ?? categories) && (
                            <span className="startlist-team">{note ?? categories}</span>
                          )}
                        </th>
                        <td>{group.weighIn ?? '—'}</td>
                        <td>{group.introduction ?? '—'}</td>
                        <td>
                          <strong>{group.start}</strong>
                        </td>
                        <td className="numeric">{group.count ?? '—'}</td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  )
}

export function Startlist() {
  const { t, i18n } = useTranslation()
  const [status, setStatus] = useState<Status>('loading')
  const [data, setData] = useState<StartlistData | null>(null)
  const [filter, setFilter] = useState<Filter>('women')

  const load = useCallback(async () => {
    setStatus('loading')
    const response = await fetchStartlist()
    if (response.ok) {
      setData(response.data)
      setStatus('ready')
    } else {
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const entries = data?.entries ?? []
  const schedule = data?.schedule ?? []
  const sessions = new Map(schedule.map((group) => [group.id, group]))
  /** A or B for an athlete whose category is split between two sessions. */
  const partOf = (entry: StartlistEntry) =>
    (entry.group === null ? undefined : sessions.get(entry.group))?.categories.find(
      (category) => category.sex === entry.sex && category.weightClass === entry.weightClass,
    )?.part ?? null
  const sessionOrder = (entry: StartlistEntry) => {
    const group = entry.group === null ? undefined : sessions.get(entry.group)
    return partOf(entry) && group ? `${group.day} ${group.start}` : ''
  }
  const partBadge = (part: string) => (
    <span className="group-part" data-part={part}>
      {t('startlist.groupPart', { part })}
    </span>
  )
  const byCategoryThenTotal = (a: StartlistEntry, b: StartlistEntry) =>
    categoryOrder(a) - categoryOrder(b) ||
    // The two groups of a split category in the order they compete, not A before B.
    sessionOrder(a).localeCompare(sessionOrder(b)) ||
    b.total - a.total ||
    a.lastName.localeCompare(b.lastName, 'cs')
  const session = (entry: StartlistEntry) => {
    const group = entry.group === null ? undefined : sessions.get(entry.group)
    if (!group) return '—'
    const part = partOf(entry)
    // The group's letter, the weigh-in in small type, like a team under a name, then the start.
    return (
      <>
        {part && partBadge(part)}
        {group.weighIn && (
          <span className="startlist-team">
            {t('startlist.weighIn')} {group.weighIn}
          </span>
        )}
        {t('startlist.start')} {formatSessionStart(group.day, group.start, i18n.language)}
      </>
    )
  }
  const filters: Filter[] =
    schedule.length > 0 ? ['women', 'men', 'teams', 'schedule'] : ['women', 'men', 'teams']
  const isTeams = filter === 'teams'
  const isSchedule = filter === 'schedule'
  const showSession = !isTeams && schedule.length > 0
  const groups: Group[] = isSchedule
    ? []
    : isTeams
      ? groupBy(
          entries
            .filter((entry) => entry.kind === 'team')
            .sort((a, b) => (a.teamName ?? '').localeCompare(b.teamName ?? '', 'cs')),
          (entry) => entry.teamName ?? '',
        )
      : groupBy(
          entries
            .filter((entry) => entry.sex === (filter === 'women' ? 'F' : 'M'))
            .sort(byCategoryThenTotal),
          (entry) => `${t(`startlist.${filter}`)} ${kg(entry.weightClass)}`,
          partOf,
        )

  const mark = (value: boolean) => (
    <>
      <span aria-hidden="true">{value ? '✓' : '—'}</span>
      <span className="sr-only">{t(value ? 'startlist.yes' : 'startlist.no')}</span>
    </>
  )

  return (
    <section
      id="startlist"
      tabIndex={-1}
      className="content-section startlist-section"
      aria-labelledby="startlist-title"
    >
      <div className="about-content">
        <div className="section-label">
          <span>{sectionNumber('startlist')} /</span>
          <h2 id="startlist-title" className="section-title">
            {t('startlist.title')}
          </h2>
        </div>
        {status === 'loading' ? (
          <p className="notice" role="status">
            {t('startlist.loading')}
          </p>
        ) : status === 'error' ? (
          <div className="notice notice-error" role="alert">
            <p>{t('startlist.error')}</p>
            <button type="button" className="button button-secondary" onClick={() => void load()}>
              {t('startlist.retry')}
            </button>
          </div>
        ) : (
          <>
            <div className="startlist-meta">
              {data?.publishedAt && (
                <p className="muted-copy">
                  {t('startlist.updated', {
                    date: formatDateTime(data.publishedAt, i18n.language),
                  })}
                </p>
              )}
              {data?.isFinal && <span className="badge">{t('startlist.final')}</span>}
            </div>
            <div className="tabs" role="group" aria-label={t('startlist.filterLabel')}>
              {filters.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {value === 'schedule' && !data?.isFinal
                    ? t('startlist.scheduleTabProvisional')
                    : t(`startlist.${value}`)}
                </button>
              ))}
            </div>
            {isSchedule ? (
              <Schedule groups={schedule} isFinal={data?.isFinal ?? false} />
            ) : groups.length === 0 ? (
              <p className="notice">{t('startlist.empty')}</p>
            ) : (
              groups.map((group) => (
                <div
                  key={`${group.title} ${group.part ?? ''}`}
                  className="startlist-group"
                  data-part={group.part ?? undefined}
                >
                  <h3>
                    {group.title}
                    {group.part && partBadge(group.part)}
                    <span className="muted-copy">
                      {t('startlist.count', { count: group.entries.length })}
                    </span>
                  </h3>
                  <div className="table-scroll">
                    <table
                      className="data-table startlist-table"
                      data-layout={isTeams ? 'team' : showSession ? 'session' : 'category'}
                    >
                      {/* Fixed widths, so every category lines up instead of fitting its own names. */}
                      <colgroup>
                        <col />
                        <col className="col-nationality" />
                        {isTeams && <col className="col-category" />}
                        <col className="col-total" />
                        {!isTeams && (
                          <>
                            <col className="col-university" />
                            <col className="col-mark" />
                            <col className="col-mark" />
                          </>
                        )}
                        {showSession && <col className="col-session" />}
                      </colgroup>
                      <thead>
                        <tr>
                          <th scope="col">{t('startlist.name')}</th>
                          <th scope="col">{t('startlist.nationality')}</th>
                          {isTeams && <th scope="col">{t('startlist.weightClass')}</th>}
                          <th scope="col" className="numeric">
                            {t('startlist.total')}
                          </th>
                          {!isTeams && (
                            <>
                              <th scope="col">{t('startlist.university')}</th>
                              <th scope="col" className="mark">
                                {t('startlist.amcr')}
                              </th>
                              <th scope="col" className="mark">
                                {t('startlist.cwo')}
                              </th>
                            </>
                          )}
                          {showSession && (
                            <th scope="col">
                              {t(
                                data?.isFinal
                                  ? 'startlist.sessionTimes'
                                  : 'startlist.sessionTimesProvisional',
                              )}
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {group.entries.map((entry, index) => (
                          <tr key={index}>
                            <th scope="row">
                              {entry.firstName} {entry.lastName}
                              {!isTeams && entry.teamName && (
                                <span className="startlist-team">{entry.teamName}</span>
                              )}
                            </th>
                            <td>
                              {entry.nationality ? (
                                <abbr title={countryName(entry.nationality, i18n.language)}>
                                  {entry.nationality}
                                </abbr>
                              ) : (
                                '—'
                              )}
                            </td>
                            {isTeams && <td>{kg(entry.weightClass)}</td>}
                            <td className="numeric">{kg(entry.total)}</td>
                            {!isTeams && (
                              <>
                                <td>{entry.university ?? '—'}</td>
                                <td className="mark">{mark(entry.amcr)}</td>
                                <td className="mark">{mark(entry.cwo)}</td>
                              </>
                            )}
                            {showSession && <td>{session(entry)}</td>}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
          </>
        )}
      </div>
    </section>
  )
}

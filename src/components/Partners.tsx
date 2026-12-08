import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { sectionNumber } from '../config/features'
import { logoSize, partnerLogo, partners } from '../config/partners'
import type { Partner } from '../config/partners'

/** The logo, as a link to the partner's site when it has one. */
function PartnerLink({ partner, inStrip = false }: { partner: Partner; inStrip?: boolean }) {
  const { width, height } = logoSize(partner)
  const logo = (
    <img
      className="partner-logo"
      src={partnerLogo(partner)}
      alt={partner.name}
      width={width}
      height={height}
      style={{ '--logo-width': `${width}px` } as CSSProperties}
      loading="lazy"
      decoding="async"
    />
  )
  if (!partner.url) return <span className="partner-link">{logo}</span>
  return (
    <a
      className="partner-link"
      href={partner.url}
      target="_blank"
      rel="noopener noreferrer"
      // The strip is hidden from the keyboard: the grid holds the same links in a fixed order.
      tabIndex={inStrip ? -1 : undefined}
      aria-describedby={inStrip ? undefined : 'partners-new-tab'}
    >
      {logo}
    </a>
  )
}

/** Every logo at the bottom of the page in one grid, in the banner's order. */
export function Partners() {
  const { t } = useTranslation()
  return (
    <section
      id="partners"
      tabIndex={-1}
      className="content-section partners-section"
      aria-labelledby="partners-title"
    >
      <div className="section-label">
        <span>{sectionNumber('partners')} /</span>
        <h2 id="partners-title" className="section-title">
          {t('partners.title')}
        </h2>
      </div>
      <ul className="partners-grid">
        {partners.map((partner) => (
          <li key={partner.id} className="partner-tile">
            <PartnerLink partner={partner} />
          </li>
        ))}
      </ul>
      <span id="partners-new-tab" className="sr-only">
        {t('partners.newTab')}
      </span>
    </section>
  )
}

/** A strip of every logo sliding past; a click opens the partner's site. Screen readers and
 *  the keyboard skip it, because the partners section holds the same links. */
export function PartnerStrip() {
  // Two identical halves; the animation moves by one half and starts over seamlessly.
  const half = (copy: number) =>
    partners.map((partner) => (
      <li key={`${copy}-${partner.id}`}>
        <PartnerLink partner={partner} inStrip />
      </li>
    ))
  return (
    <div className="partner-strip" aria-hidden="true">
      <ul className="partner-strip-track">
        {half(0)}
        {half(1)}
      </ul>
    </div>
  )
}

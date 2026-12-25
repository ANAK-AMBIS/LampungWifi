import Link from 'next/link'
import Image from 'next/image'
import { formatDate, formatMbps } from '../lib/format'
import { imageKind } from '../lib/images.js'
import { localizeLabel } from '../lib/constants'
import { UserBadge } from './UserBadge'

export function SectionHeader({ eyebrow, title, description, action }) {
  return (
    <div className="section-header">
      <div>
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h2>{title}</h2>
        {description ? <p>{description}</p> : null}
      </div>
      {action ? <div className="section-header__action">{action}</div> : null}
    </div>
  )
}

export function RatingInline({ place }) {
  if (!place.review_count) return <span>Belum ada ulasan</span>
  return (
    <span className="rating-inline">
      <span aria-hidden="true">★</span>
      <span className="sr-only">Rating</span>
      {Number(place.avg_rating ?? 0).toFixed(1)}
      <small>({place.review_count} ulasan)</small>
    </span>
  )
}

export function FacilityList({ place }) {
  const facilities = [
    place.has_power_outlets && ['hgi-plug-01', 'Colokan'],
    place.quiet_zone && ['hgi-volume-low', 'Tenang'],
    place.open_24_hours && ['hgi-clock-01', '24 jam'],
  ].filter(Boolean)
  if (!facilities.length) return null

  return (
    <ul className="facility-list" aria-label="Fasilitas">
      {facilities.map(([icon, label]) => (
        <li key={label}>
          <i className={`hgi-stroke ${icon}`} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  )
}

/** Foto kiriman pengguna. Alamat yang tidak dikenal tidak dimuat sama sekali. */
export function UserImage({ src, alt = '', width, height, sizes, className, priority = false }) {
  const kind = imageKind(src)
  if (kind === 'remote') {
    return <Image className={className} src={src} alt={alt} width={width} height={height} sizes={sizes} priority={priority} />
  }
  if (kind === 'inline') {
    return <img className={className} src={src} alt={alt} width={width} height={height} loading={priority ? 'eager' : 'lazy'} />
  }
  return null
}

export function PlaceCard({ place }) {
  return (
    <Link href={`/places/${place.id}`} className={`place-card tone--${place.image_tone || 'lagoon'}`}>
      <div className="place-card__media tone-media">
        {imageKind(place.image_url) ? (
          <UserImage src={place.image_url} width={640} height={360} sizes="(max-width: 760px) 100vw, 33vw" />
        ) : (
          <CategoryIcon category={place.category} size={44} />
        )}
        {place.wifi_speed_mbps ? (
          <span className="place-card__speed">
            <strong>{formatMbps(place.wifi_speed_mbps)}</strong> Mbps
          </span>
        ) : place.wifi_available === false ? (
          <span className="place-card__speed place-card__speed--unknown">WiFi belum pasti</span>
        ) : null}
      </div>
      <div className="place-card__body">
        <div className="place-card__meta">
          <span>{localizeLabel(place.category)}</span>
          <RatingInline place={place} />
        </div>
        <h3>{place.name}</h3>
        {place.address ? <p className="place-card__address">{place.address}</p> : null}
        <FacilityList place={place} />
      </div>
    </Link>
  )
}

export function ReviewCard({ review }) {
  return (
    <article className="review-card">
      <div className="review-card__head">
        <div>
          <strong>{review.author_name}</strong>
          <UserBadge role={review.author_role} isTrusted={review.author_is_trusted} />
          <span>{formatDate(review.created_at)}</span>
        </div>
        <div className="review-card__ratings">
          <span>Kecepatan {review.rating_speed}/5</span>
          <span>Kenyamanan {review.rating_comfort}/5</span>
        </div>
      </div>
      <UserImage className="review-card__image" src={review.image_url} width={720} height={420} sizes="(max-width: 760px) 100vw, 50vw" />
      {review.review_title ? <h3>{review.review_title}</h3> : null}
      <p>{review.comment}</p>
    </article>
  )
}

export function MetricTile({ label, value }) {
  return (
    <article className="metric-tile">
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  )
}

export function MetricRow({ label, value, note }) {
  return (
    <div className="metric-row">
      <div>
        <strong>{label}</strong>
        {note ? <small>{note}</small> : null}
      </div>
      <span>{value}</span>
    </div>
  )
}

export function StarMeter({ label, value }) {
  const rounded = Math.round(value)
  const hasValue = value != null && Number(value) > 0
  const numeric = hasValue ? Number(value).toFixed(1) : null

  return (
    <div className="star-meter">
      <span>{label}</span>
      <div className="star-meter__row">
        <div className="star-meter__stars" aria-label={`${numeric ?? "belum ada rating"} dari 5`}>
          {[1, 2, 3, 4, 5].map((item) => (
            <span key={item} className={item <= rounded ? 'is-filled' : ''}>
              ★
            </span>
          ))}
        </div>
        <strong className="star-meter__value">{numeric ? `${numeric} / 5` : "-"}</strong>
      </div>
    </div>
  )
}

export function StatusPill({ children, tone = 'muted' }) {
  return <span className={`status-pill status-pill--${tone}`}>{children}</span>
}

export function CategoryIcon({ category, size = 28 }) {
  const icons = {
    'Cafe / Coffee Shop': 'hgi-coffee-02',
    'Coworking Space': 'hgi-computer',
    Library: 'hgi-book-open-02',
    'Campus Lounge': 'hgi-mortarboard-02',
    Restaurant: 'hgi-restaurant-01',
    'Rest Area': 'hgi-sofa-01',
  }
  return (
    <i
      className={`hgi-stroke ${icons[category] || 'hgi-computer'}`}
      style={{ fontSize: size }}
      aria-hidden="true"
    />
  )
}

export function LoadingGrid() {
  return (
    <div className="loading-grid" role="status" aria-label="Memuat">
      {[1, 2, 3].map((item) => (
        <div key={item} className="loading-card" />
      ))}
    </div>
  )
}

export function InfoBanner({ children, tone = 'muted', style, className }) {
  return <div className={`info-banner info-banner--${tone}${className ? ` ${className}` : ''}`} style={style}>{children}</div>
}

export function LockGate({ title = 'Login untuk melihat', description, rows = [], compact = false, className }) {
  return (
    <div className={`lock-gate${compact ? ' lock-gate--compact' : ''}${className ? ` ${className}` : ''}`}>
      <div className="lock-gate__blur" aria-hidden="true">
        {rows.length ? (
          rows.map((row, index) => (
            <div className="lock-gate__row" key={index}>
              <span>{row.label}</span>
              <strong>{row.value}</strong>
            </div>
          ))
        ) : (
          <div className="lock-gate__row">
            <span>SSID</span>
            <strong>••••••••••</strong>
          </div>
        )}
      </div>
      <div className="lock-gate__overlay">
        <i className="hgi-stroke hgi-lock lock-gate__icon" aria-hidden="true" />
        <strong>{title}</strong>
        {description ? <span>{description}</span> : null}
      </div>
    </div>
  )
}

export function EmptyState({ title, description, action }) {
  return (
    <article className="empty-state">
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </article>
  )
}

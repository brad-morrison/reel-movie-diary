// Season logging. A TV entry can stand for one season of a show: it carries
// `season` (the TMDB season number, 0 for specials), `episodeCount` (how many
// episodes that season has) and `episodes`, a map of episode number to the
// date it was watched ('' when the date isn't known). TV entries without
// `season` are whole-series logs and behave exactly as they always have.
import { movieKey } from './profile.js'

export const hasSeason = (entry) =>
  entry?.type === 'tv' && entry.season != null && entry.season !== '' && Number.isFinite(Number(entry.season))

// The rating and Top 20 place belong to the show, so those keep using
// movieKey. A diary card is narrower than that: one season of the show.
export function logKey(entry) {
  const key = movieKey(entry)
  return hasSeason(entry) ? `${key}:s${Number(entry.season)}` : key
}

export function seasonLabel(entry, { short = false } = {}) {
  if (!hasSeason(entry)) return ''
  const number = Number(entry.season)
  if (number === 0) return short ? 'SP' : 'Specials'
  return short ? `S${number}` : `Season ${number}`
}

// Followers receive a count instead of the per-episode dates, so read either.
export const watchedEpisodeCount = (entry) =>
  entry?.episodes ? Object.keys(entry.episodes).length : Number(entry?.episodesWatched) || 0

export function seasonProgress(entry) {
  const watched = watchedEpisodeCount(entry)
  const total = Math.max(Number(entry?.episodeCount) || 0, watched)
  return { watched, total, complete: total > 0 && watched >= total }
}

export function progressLabel(entry) {
  const { watched, total, complete } = seasonProgress(entry)
  if (!total) return ''
  if (complete) return `${total} ${total === 1 ? 'episode' : 'episodes'}`
  return `${watched} of ${total} episodes`
}

// The most recent dated episode decides where the season sits in the diary.
export function latestEpisodeDate(episodes = {}) {
  let latest = ''
  for (const date of Object.values(episodes || {})) if (date && date > latest) latest = date
  return latest
}

// "The Bear · Season 2" for toasts and lists that have no room for a badge.
export function entryTitle(entry) {
  const label = seasonLabel(entry)
  return label ? `${entry.title} · ${label}` : (entry?.title || '')
}

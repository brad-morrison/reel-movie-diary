// Lightweight TMDB client. All calls take the user's API key (v3).
// If no key is set, the app falls back to fully manual entry.
const BASE = 'https://api.themoviedb.org/3'
const IMG = 'https://image.tmdb.org/t/p'

export const posterUrl = (path, size = 'w500') =>
  path ? `${IMG}/${size}${path}` : ''
export const backdropUrl = (path, size = 'w1280') =>
  path ? `${IMG}/${size}${path}` : ''

const GENRE_MAP = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy',
  80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family',
  14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music',
  9648: 'Mystery', 10749: 'Romance', 878: 'Science Fiction',
  10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western',
  10759: 'Action', 10762: 'Kids', 10763: 'News', 10764: 'Reality',
  10765: 'Science Fiction', 10766: 'Soap', 10767: 'Talk', 10768: 'War',
}

export async function searchTitles(query, key) {
  if (!key || !query.trim()) return []
  const url = `${BASE}/search/multi?api_key=${key}&query=${encodeURIComponent(
    query,
  )}&include_adult=false`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`TMDB ${res.status}`)
  const data = await res.json()
  return (data.results || [])
    .filter((r) => r.media_type === 'movie' || r.media_type === 'tv')
    .slice(0, 8)
    .map((r) => {
      const isTv = r.media_type === 'tv'
      const date = isTv ? r.first_air_date : r.release_date
      return {
        tmdbId: r.id,
        type: isTv ? 'tv' : 'movie',
        title: isTv ? r.name : r.title,
        year: date ? Number(date.slice(0, 4)) : undefined,
        poster: posterUrl(r.poster_path),
        backdrop: backdropUrl(r.backdrop_path),
        overview: r.overview || '',
        genres: (r.genre_ids || []).map((id) => GENRE_MAP[id]).filter(Boolean),
        voteAverage: r.vote_average,
      }
    })
}

export async function fetchTitleDetails(entry, key) {
  if (!key || entry?.tmdbId == null) return null
  const type = entry.type === 'tv' ? 'tv' : 'movie'
  const res = await fetch(`${BASE}/${type}/${entry.tmdbId}?api_key=${key}&append_to_response=credits`)
  if (!res.ok) throw new Error(`TMDB ${res.status}`)
  const data = await res.json()
  const crewDirectors = (data.credits?.crew || []).filter((person) => person.job === 'Director').map((person) => person.name)
  const creators = (data.created_by || []).map((person) => person.name)
  const date = type === 'tv' ? data.first_air_date : data.release_date
  return {
    overview: data.overview || entry.overview || '',
    genres: (data.genres || []).map((genre) => genre.name),
    directors: [...new Set(type === 'tv' && creators.length ? creators : crewDirectors)],
    cast: (data.credits?.cast || []).slice(0, 8).map((person) => ({
      id: person.id,
      name: person.name,
      character: person.character || '',
      profile: posterUrl(person.profile_path, 'w185'),
    })),
    runtime: type === 'tv' ? data.episode_run_time?.[0] : data.runtime,
    releaseDate: date || '',
    voteAverage: data.vote_average || entry.voteAverage,
    backdrop: backdropUrl(data.backdrop_path) || entry.backdrop || '',
    poster: posterUrl(data.poster_path) || entry.poster || '',
  }
}

// ---- Seasons & episodes ---------------------------------------------------
// Both modals ask for the same season while a show is being logged, so the
// responses are shared for the session. A failed request is forgotten so the
// next attempt goes back to the network.
const seasonCache = new Map()

function cached(cacheKey, load) {
  if (!seasonCache.has(cacheKey)) {
    const request = load().catch((error) => {
      seasonCache.delete(cacheKey)
      throw error
    })
    seasonCache.set(cacheKey, request)
  }
  return seasonCache.get(cacheKey)
}

// The seasons of a show, numbered seasons first and specials last.
export function fetchShowSeasons(tmdbId, key) {
  if (!key || tmdbId == null) return Promise.resolve([])
  return cached(`show:${tmdbId}`, async () => {
    const res = await fetch(`${BASE}/tv/${tmdbId}?api_key=${key}`)
    if (!res.ok) throw new Error(`TMDB ${res.status}`)
    const data = await res.json()
    return (data.seasons || [])
      .filter((season) => Number.isFinite(season.season_number) && season.episode_count > 0)
      .map((season) => ({
        number: season.season_number,
        name: season.name || '',
        episodeCount: season.episode_count,
        airDate: season.air_date || '',
        poster: posterUrl(season.poster_path),
      }))
      .sort((a, b) => (a.number === 0) - (b.number === 0) || a.number - b.number)
  })
}

export function fetchSeasonEpisodes(tmdbId, seasonNumber, key) {
  if (!key || tmdbId == null || seasonNumber == null) return Promise.resolve(null)
  return cached(`season:${tmdbId}:${seasonNumber}`, async () => {
    const res = await fetch(`${BASE}/tv/${tmdbId}/season/${seasonNumber}?api_key=${key}`)
    if (!res.ok) throw new Error(`TMDB ${res.status}`)
    const data = await res.json()
    return {
      poster: posterUrl(data.poster_path),
      episodes: (data.episodes || [])
        .filter((episode) => Number.isFinite(episode.episode_number))
        .map((episode) => ({
          number: episode.episode_number,
          name: episode.name || '',
          airDate: episode.air_date || '',
        }))
        .sort((a, b) => a.number - b.number),
    }
  })
}

export async function fetchPosterOptions(entry, key) {
  if (!key || !entry?.title) return { posters: [], identity: {} }
  let identity = {}
  let tmdbId = entry.tmdbId
  let type = entry.type === 'tv' ? 'tv' : 'movie'
  if (tmdbId == null) {
    const match = await enrichEntry(entry, key)
    if (!match?.tmdbId) return { posters: [], identity: {} }
    identity = match
    tmdbId = match.tmdbId
    type = match.type === 'tv' ? 'tv' : 'movie'
  }
  const res = await fetch(`${BASE}/${type}/${tmdbId}/images?api_key=${key}&include_image_language=en,null`)
  if (!res.ok) throw new Error(`TMDB ${res.status}`)
  const data = await res.json()
  const byVotes = (a, b) => (b.vote_count || 0) - (a.vote_count || 0) || (b.vote_average || 0) - (a.vote_average || 0)
  // A season card leads with that season's own artwork, then the show's.
  let seasonPosters = []
  if (type === 'tv' && entry.type === 'tv' && entry.season != null && entry.season !== '') {
    try {
      const seasonRes = await fetch(`${BASE}/tv/${tmdbId}/season/${Number(entry.season)}/images?api_key=${key}&include_image_language=en,null`)
      if (seasonRes.ok) seasonPosters = ((await seasonRes.json()).posters || []).sort(byVotes)
    } catch {}
  }
  const seen = new Set()
  const posters = [...seasonPosters, ...(data.posters || []).sort(byVotes)]
    .filter((image) => image.file_path && !seen.has(image.file_path) && seen.add(image.file_path))
    .slice(0, 40)
    .map((image) => ({
      path: image.file_path,
      preview: posterUrl(image.file_path, 'w342'),
      full: posterUrl(image.file_path, 'w500'),
      language: image.iso_639_1 || '',
    }))
  return { posters, identity: { ...identity, tmdbId, type } }
}

export async function verifyKey(key) {
  try {
    const res = await fetch(`${BASE}/configuration?api_key=${key}`)
    return res.ok
  } catch {
    return false
  }
}

export async function fetchAudienceRating(entry, key) {
  if (!key || !entry?.title) return 0
  if (entry.tmdbId != null) {
    try {
      const type = entry.type === 'tv' ? 'tv' : 'movie'
      const res = await fetch(`${BASE}/${type}/${entry.tmdbId}?api_key=${key}`)
      if (res.ok) return Number((await res.json()).vote_average) || 0
    } catch {}
  }
  const patch = await enrichEntry(entry, key)
  return Number(patch?.voteAverage) || 0
}

// ---- Artwork enrichment ---------------------------------------------------
const normTitle = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '')

// Strip "- Season 3" / "Xmas Special" style suffixes so a season entry still
// matches its parent show. Returns the cleaned title + whether it looks like TV.
function cleanTitle(title) {
  let t = title || ''
  const forcedTv = /season\s*\d+|xmas special|:\s*season|\bpart\s*\d+\b/i.test(t)
  t = t
    .replace(/[\s\-:]+season\s*\d+.*$/i, '')
    .replace(/\bseason\s*\d+.*$/i, '')
    .replace(/[\s\-:]+xmas special.*$/i, '')
    .replace(/xmas special.*$/i, '')
    .replace(/[-:]\s*$/, '')
    .trim()
  return { t: t || title, forcedTv }
}

const yearOf = (r, type) =>
  String((type === 'tv' ? r.first_air_date : r.release_date) || '').slice(0, 4)

function pickBest(results, title, year, type) {
  const target = normTitle(title)
  return (
    results.find((r) => normTitle(r.title || r.name) === target && (!year || yearOf(r, type) === String(year))) ||
    results.find((r) => normTitle(r.title || r.name) === target) ||
    (year && results.find((r) => yearOf(r, type) === String(year))) ||
    results.find((r) => r.poster_path) ||
    results[0]
  )
}

// Look a single entry up on TMDB and return a patch of artwork/metadata.
// Never overwrites the user's own genres/overview if already present.
export async function enrichEntry(entry, key) {
  if (!key || !entry?.title) return null
  const c = cleanTitle(entry.title)
  const order = c.forcedTv || entry.type === 'tv' ? ['tv', 'movie'] : ['movie', 'tv']
  const q = encodeURIComponent(c.t)
  const yr = entry.year

  for (const t of order) {
    let results = []
    try {
      const yq = yr ? (t === 'tv' ? `&first_air_date_year=${yr}` : `&year=${yr}`) : ''
      results = (await (await fetch(`${BASE}/search/${t}?api_key=${key}&query=${q}${yq}`)).json()).results || []
      if (!results.length) {
        results = (await (await fetch(`${BASE}/search/${t}?api_key=${key}&query=${q}`)).json()).results || []
      }
    } catch {
      results = []
    }
    if (!results.length) continue
    const best = pickBest(results, c.t, yr, t)
    if (!best || !best.poster_path) continue
    const date = t === 'tv' ? best.first_air_date : best.release_date
    return {
      poster: posterUrl(best.poster_path),
      backdrop: backdropUrl(best.backdrop_path),
      overview: entry.overview || best.overview || '',
      voteAverage: best.vote_average,
      tmdbId: best.id,
      type: t,
      year: entry.year || (date ? Number(date.slice(0, 4)) : undefined),
      genres: entry.genres?.length
        ? entry.genres
        : (best.genre_ids || []).map((id) => GENRE_MAP[id]).filter(Boolean),
    }
  }
  return null
}

// Enrich every entry that has no poster. Returns a fresh entries array plus a
// summary. onProgress(done, total, enriched) fires after each batch.
export async function enrichMissing(entries, key, onProgress) {
  const byId = new Map(entries.map((e) => [e.id, { ...e }]))
  const todo = entries.filter((e) => !e.poster)
  const notFound = []
  let done = 0
  let enriched = 0
  const CONCURRENCY = 8

  for (let i = 0; i < todo.length; i += CONCURRENCY) {
    const chunk = todo.slice(i, i + CONCURRENCY)
    const patches = await Promise.all(chunk.map((e) => enrichEntry(e, key).catch(() => null)))
    chunk.forEach((e, j) => {
      const patch = patches[j]
      if (patch && patch.poster) {
        Object.assign(byId.get(e.id), patch)
        enriched++
      } else {
        notFound.push(e.title)
      }
      done++
    })
    onProgress?.(done, todo.length, enriched)
  }

  return { entries: Array.from(byId.values()), attempted: todo.length, enriched, notFound }
}

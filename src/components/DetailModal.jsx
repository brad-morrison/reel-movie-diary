import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import Rating from './Rating.jsx'
import TagPicker from './TagPicker.jsx'
import Top20Button from './Top20Button.jsx'
import EpisodeChecklist, { isUnaired } from './EpisodeChecklist.jsx'
import { useEscape } from '../lib/useEscape.js'
import { fetchSeasonEpisodes, searchTitles } from '../lib/tmdb.js'
import { hasSeason, latestEpisodeDate, progressLabel, seasonLabel, seasonProgress } from '../lib/seasons.js'
import {
  IconX, IconCheck, IconCalendar, IconTrash, IconStar, IconSearch, IconImage,
} from '../lib/icons.jsx'

function fmtDate(d) {
  if (!d) return 'Undated'
  try {
    return new Date(d + 'T00:00:00').toLocaleDateString(undefined, {
      year: 'numeric', month: 'long', day: 'numeric',
    })
  } catch {
    return d
  }
}

const today = () => new Date().toISOString().slice(0, 10)
const hasEpisode = (map, number) => Object.prototype.hasOwnProperty.call(map || {}, number)

// The episode list of a season card. Ticks save straight away, dated with the
// day chosen above the list. Mounted with a key per entry so nothing fetched
// for one season can be written onto another.
function SeasonEpisodes({ entry, tmdbKey, onUpdate }) {
  const [data, setData] = useState({ status: 'loading', episodes: [] })
  const [markDate, setMarkDate] = useState(today())
  const watched = entry.episodes || {}
  const season = Number(entry.season)

  useEffect(() => {
    if (!tmdbKey || entry.tmdbId == null) {
      setData({ status: 'offline', episodes: [] })
      return
    }
    let active = true
    setData({ status: 'loading', episodes: [] })
    fetchSeasonEpisodes(entry.tmdbId, season, tmdbKey)
      .then((result) => { if (active) setData({ status: 'ready', episodes: result?.episodes || [] }) })
      .catch(() => { if (active) setData({ status: 'offline', episodes: [] }) })
    return () => { active = false }
  }, [entry.tmdbId, season, tmdbKey])

  // Without TMDB the season is still editable as a plain numbered list, and
  // an episode TMDB no longer lists is kept rather than silently hidden.
  const episodes = useMemo(() => {
    const listed = data.status === 'ready' ? data.episodes : []
    const known = new Set(listed.map((episode) => episode.number))
    const highest = listed.length ? 0 : Number(entry.episodeCount) || 0
    const extra = new Set(Object.keys(watched).map(Number).filter((number) => Number.isFinite(number) && !known.has(number)))
    for (let number = 1; number <= highest; number += 1) extra.add(number)
    return [...listed, ...[...extra].map((number) => ({ number, name: '', airDate: '' }))].sort((a, b) => a.number - b.number)
  }, [data, entry.episodeCount, watched])

  // Keep the stored episode total in step with TMDB so progress on the card
  // stays right when a running season gains episodes.
  const listedCount = data.status === 'ready' ? data.episodes.length : 0
  useEffect(() => {
    if (listedCount && listedCount !== Number(entry.episodeCount)) onUpdate(entry.id, { episodeCount: listedCount })
  }, [listedCount, entry.id, entry.episodeCount])

  function save(next) {
    const patch = { episodes: next }
    const latest = latestEpisodeDate(next)
    if (latest && latest !== entry.watchedDate) patch.watchedDate = latest
    onUpdate(entry.id, patch)
  }
  function toggle(number) {
    const next = { ...watched }
    if (hasEpisode(next, number)) delete next[number]
    else next[number] = markDate
    save(next)
  }
  function markThrough(limit) {
    const next = { ...watched }
    for (const episode of episodes) {
      if (episode.number <= limit && !hasEpisode(next, episode.number) && !isUnaired(episode)) next[episode.number] = markDate
    }
    save(next)
  }

  return (
    <div className="detail-section">
      <h4>Episodes · {progressLabel({ ...entry, episodeCount: episodes.length || entry.episodeCount }) || 'none logged'}</h4>
      <div className="episode-mark-date">
        <label htmlFor="episode-mark-date">New ticks are dated</label>
        <input id="episode-mark-date" type="date" value={markDate} max={today()} onChange={(event) => setMarkDate(event.target.value)} />
        <button type="button" onClick={() => setMarkDate(markDate ? '' : today())}>{markDate ? 'No date' : 'Use today'}</button>
      </div>
      <EpisodeChecklist
        status={data.status === 'loading' ? 'loading' : 'ready'}
        episodes={episodes}
        watched={watched}
        allLabel="Mark the rest watched"
        onToggle={toggle}
        onUpTo={markThrough}
        onAll={() => markThrough(Infinity)}
      />
    </div>
  )
}

export default function DetailModal({ entry, viewings = [], otherSeasons = [], tmdbKey = '', platforms = [], people = [], top20Full = false, nestedOpen = false, onAddPlatform, onAddPerson, onToggleTop20, onSelectViewing, onChangeArtwork, onClose, onUpdate, onDelete }) {
  const [confirmDel, setConfirmDel] = useState(false)
  const [repairOpen, setRepairOpen] = useState(false)
  const [repairQuery, setRepairQuery] = useState('')
  const [repairResults, setRepairResults] = useState([])
  const [repairLoading, setRepairLoading] = useState(false)
  const [repairError, setRepairError] = useState('')
  useEscape(() => { if (!nestedOpen) onClose() })

  useEffect(() => {
    setConfirmDel(false)
    setRepairOpen(false)
  }, [entry.id])

  useEffect(() => {
    if (!repairOpen || !tmdbKey || !repairQuery.trim()) {
      setRepairResults([])
      return
    }
    setRepairLoading(true)
    setRepairError('')
    const timer = setTimeout(async () => {
      try {
        setRepairResults(await searchTitles(repairQuery, tmdbKey))
      } catch {
        setRepairError('Search failed — check your TMDB key in Settings.')
      } finally {
        setRepairLoading(false)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [repairOpen, repairQuery, tmdbKey])

  function openRepair() {
    setRepairQuery(entry.title)
    setRepairLoading(true)
    setRepairOpen(true)
    setConfirmDel(false)
  }

  function chooseRepair(result) {
    onUpdate(entry.id, {
      title: result.title,
      year: result.year || undefined,
      type: result.type,
      poster: result.poster || '',
      backdrop: result.backdrop || '',
      overview: result.overview || '',
      genres: result.genres || [],
      tmdbId: result.tmdbId,
      voteAverage: result.voteAverage,
    })
    setRepairOpen(false)
    setRepairResults([])
  }

  return (
    <motion.div
      className="overlay fullscreen-mobile-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="modal detail-modal"
        initial={{ opacity: 0, y: 40, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="icon-btn modal-sticky-close" onClick={onClose} aria-label="Close"><IconX size={18} /></button>
        <div className="detail">
          <div className="detail-backdrop">
            {entry.backdrop || entry.poster ? (
              <img src={entry.backdrop || entry.poster} alt="" />
            ) : (
              <div style={{ width: '100%', height: '100%', background: 'linear-gradient(160deg,#1a1a26,#101019)' }} />
            )}
            <div className="veil" />
          </div>

          <div className="detail-body">
            <div className="detail-top">
              {entry.poster ? (
                <img className="detail-poster" src={entry.poster} alt={entry.title} />
              ) : (
                <div className="detail-poster poster-fallback" style={{ position: 'relative' }}>
                  <div className="pf-title">{entry.title}</div>
                </div>
              )}
              <div className="detail-headings">
                <h2>{entry.title}</h2>
                <div className="sub">
                  <span>{entry.year}</span>
                  <span className="genre-tag" style={{ padding: '4px 10px' }}>
                    {entry.type === 'tv' ? (seasonLabel(entry) || 'TV Series') : 'Film'}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <IconCalendar size={14} /> {fmtDate(entry.watchedDate)}
                  </span>
                  {entry.firstTime && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--gold)' }}>
                      <IconCheck size={14} /> First time
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="detail-section">
              <h4>Your rating</h4>
              <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
                <Rating big value={entry.rating} onChange={(r) => onUpdate(entry.id, { rating: r })} />
                <button className={`chip ${entry.firstTime ? 'on' : ''}`} onClick={() => onUpdate(entry.id, { firstTime: !entry.firstTime })}>
                  <IconCheck size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} /> First time
                </button>
              </div>
              <div style={{ marginTop: 16 }}>
                <Top20Button active={!!entry.top20} full={top20Full} onToggle={() => onToggleTop20(entry)} />
              </div>
            </div>

            {hasSeason(entry) && <SeasonEpisodes key={entry.id} entry={entry} tmdbKey={tmdbKey} onUpdate={onUpdate} />}

            {otherSeasons.length > 0 && (
              <div className="detail-section">
                <h4>{hasSeason(entry) ? 'Other seasons in your diary' : 'Seasons in your diary'}</h4>
                <div className="season-picker">
                  {otherSeasons.map((item) => {
                    const { watched, total, complete } = seasonProgress(item)
                    return (
                      <button type="button" className="chip season-chip" key={item.id} onClick={() => onSelectViewing?.(item)}>
                        {seasonLabel(item) || 'Whole series'}
                        {hasSeason(item) && total > 0 && (complete ? <IconCheck size={12} /> : <small>{watched}/{total}</small>)}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="detail-section">
              <h4>Times watched · {viewings.length || 1}</h4>
              <div className="viewing-list">
                {(viewings.length ? viewings : [entry]).map((viewing, index, list) => (
                  <button type="button" className={`viewing-row ${viewing.id === entry.id ? 'current' : ''}`} key={viewing.id} onClick={() => onSelectViewing?.(viewing)}>
                    <span className="viewing-number">{list.length - index}</span>
                    <div>
                      <strong>{fmtDate(viewing.watchedDate)}</strong>
                      <span>
                        {viewing.firstTime ? 'First watch' : 'Rewatch'}
                        {viewing.platform ? ` · ${viewing.platform}` : ''}
                        {viewing.companions?.length ? ` · with ${viewing.companions.join(', ')}` : ''}
                      </span>
                    </div>
                    {viewing.id === entry.id && <span className="viewing-current">Selected</span>}
                  </button>
                ))}
              </div>
            </div>

            <div className="detail-section">
              <h4>Where did you watch it?</h4>
              <TagPicker
                options={platforms}
                value={entry.platform || ''}
                onChange={(v) => onUpdate(entry.id, { platform: v })}
                onAddOption={onAddPlatform}
                placeholder="e.g. Netflix"
              />
            </div>

            <div className="detail-section">
              <h4>Who did you watch it with?</h4>
              <TagPicker
                multi
                accent="rose"
                options={people}
                value={entry.companions || []}
                onChange={(v) => onUpdate(entry.id, { companions: v })}
                onAddOption={onAddPerson}
                placeholder="Add a name"
              />
            </div>

            {entry.overview && (
              <div className="detail-section">
                <h4>Overview</h4>
                <p>{entry.overview}</p>
              </div>
            )}

            {entry.genres?.length > 0 && (
              <div className="detail-section">
                <h4>Genres</h4>
                <div className="genre-tags">
                  {entry.genres.map((g) => (
                    <span key={g} className="genre-tag">{g}</span>
                  ))}
                </div>
              </div>
            )}

            <AnimatePresence>
              {repairOpen && (
                <motion.div className="detail-section repair-search" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                  <div className="repair-head">
                    <div><h4>Find the correct movie</h4><p>Your watch details and rating will be preserved.</p></div>
                    <button className="icon-btn" onClick={() => setRepairOpen(false)}><IconX size={15} /></button>
                  </div>
                  <div className="search-box">
                    <IconSearch size={18} />
                    <input autoFocus value={repairQuery} onChange={(e) => setRepairQuery(e.target.value)} placeholder="Search TMDB…" />
                  </div>
                  {repairLoading && <p className="dim repair-message">Searching…</p>}
                  {repairError && <p className="repair-message repair-error">{repairError}</p>}
                  {!repairLoading && repairQuery && !repairError && repairResults.length === 0 && <p className="dim repair-message">No matches found.</p>}
                  <div className="repair-results">
                    {repairResults.slice(0, 6).map((result) => (
                      <button key={`${result.type}-${result.tmdbId}`} className="repair-result" onClick={() => chooseRepair(result)}>
                        {result.poster ? <img src={result.poster} alt="" /> : <span className="repair-result-poster">No art</span>}
                        <span><strong>{result.title}</strong><small>{result.year || '—'} · {result.type === 'tv' ? 'TV' : 'Film'}</small></span>
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="detail-actions">
              {confirmDel ? (
                <>
                  <button className="btn btn-ghost" onClick={() => setConfirmDel(false)} style={{ flex: 1, justifyContent: 'center' }}>
                    Cancel
                  </button>
                  <button
                    className="btn"
                    onClick={() => onDelete(entry.id)}
                    style={{ flex: 1, justifyContent: 'center', background: 'var(--rose)', color: '#fff' }}
                  >
                    <IconTrash size={16} /> Delete forever
                  </button>
                </>
              ) : (
                <>
                  <button className="btn btn-ghost" onClick={() => onChangeArtwork(entry)} title="Choose or upload a different poster">
                    <IconImage size={16} /> Change poster
                  </button>
                  <button className="btn btn-ghost" onClick={openRepair} disabled={!tmdbKey} title={!tmdbKey ? 'Connect TMDB in Settings first' : 'Search TMDB for the correct title'}>
                    <IconSearch size={16} /> Find correct movie
                  </button>
                  <button className="btn btn-ghost" onClick={() => setConfirmDel(true)} style={{ color: 'var(--rose)' }}>
                    <IconTrash size={16} /> Remove from diary
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

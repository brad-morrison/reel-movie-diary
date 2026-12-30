import { IconCheck } from '../lib/icons.jsx'

const today = () => new Date().toISOString().slice(0, 10)
const has = (map, number) => Object.prototype.hasOwnProperty.call(map || {}, number)

export const isUnaired = (episode) => !!episode.airDate && episode.airDate > today()

function shortDate(value) {
  if (!value) return ''
  const date = new Date(`${value}T12:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

// The episode list for one season. `watched` holds episodes already saved in
// the diary (episode number → date); `picked` holds ticks that haven't been
// saved yet. With `locked`, saved episodes are shown but can't be changed.
export default function EpisodeChecklist({
  episodes = [], watched = {}, picked = [], locked = false, status = 'ready',
  allLabel = 'Whole season', onToggle, onUpTo, onAll, onClear, onRetry,
}) {
  if (status === 'loading') return <p className="dim episode-status">Loading episodes…</p>
  if (status === 'error') {
    return (
      <p className="episode-status episode-status-error">
        Couldn’t load the episode list.
        {onRetry && <button type="button" onClick={onRetry}>Try again</button>}
      </p>
    )
  }
  if (!episodes.length) return <p className="dim episode-status">No episodes are listed for this season yet.</p>

  const pickedSet = new Set(picked)
  const isOn = (episode) => has(watched, episode.number) || pickedSet.has(episode.number)
  const available = episodes.filter((episode) => !isOn(episode) && !isUnaired(episode))
  const firstAvailable = available[0]?.number
  const done = episodes.filter(isOn).length

  return (
    <div className="episode-picker">
      <div className="episode-picker-bar">
        <span><strong>{done}</strong> of {episodes.length} watched</span>
        <div className="episode-picker-actions">
          {onClear && picked.length > 0 && <button type="button" className="quiet" onClick={onClear}>Clear</button>}
          {onAll && available.length > 0 && <button type="button" onClick={onAll}>{allLabel}</button>}
        </div>
      </div>
      <div className="episode-list">
        {episodes.map((episode) => {
          const saved = has(watched, episode.number)
          const on = saved || pickedSet.has(episode.number)
          const future = isUnaired(episode)
          const note = saved
            ? (shortDate(watched[episode.number]) || 'Watched')
            : future ? `Airs ${shortDate(episode.airDate)}` : ''
          return (
            <div key={episode.number} className={`episode-row${on ? ' on' : ''}${saved && locked ? ' locked' : ''}${future ? ' future' : ''}`}>
              <button
                type="button"
                className="episode-toggle"
                aria-pressed={on}
                disabled={(future && !on) || (saved && locked)}
                onClick={() => onToggle?.(episode.number)}
              >
                <span className="episode-check">{on && <IconCheck size={12} />}</span>
                <span className="episode-number">{episode.number}</span>
                <span className="episode-name">{episode.name || `Episode ${episode.number}`}</span>
                {note && <span className="episode-note">{note}</span>}
              </button>
              {onUpTo && !on && !future && episode.number !== firstAvailable && (
                <button type="button" className="episode-upto" onClick={() => onUpTo(episode.number)} title="Tick this episode and every one before it">
                  Up to here
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

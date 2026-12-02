export default function SemesterTimetable({ schedule = [], onChange, startDate, endDate }) {
  function update(index, field, value) {
    onChange(schedule.map((session, current) => current === index ? { ...session, [field]: value } : session));
  }

  return (
    <div className="semester-timetable">
      {(startDate || endDate) && <div className="semester-range"><strong>Course period</strong><span>{startDate ? new Date(`${startDate}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : 'Not set'} → {endDate ? new Date(`${endDate}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : 'Not set'}</span></div>}
      <div className="table-scroll">
        <table>
          <thead><tr><th>Date</th><th>Start</th><th>End</th><th>Topic</th><th>Location</th>{onChange && <th>Action</th>}</tr></thead>
          <tbody>
            {schedule.map((session, index) => (
              <tr key={index}>
                {onChange ? (
                  <>
                    <td>{session.day && !session.date && <span className="cell-subtext">Previous: {session.day}</span>}<input type="date" aria-label={`Session ${index + 1} date`} value={session.date || ''} onChange={event => update(index, 'date', event.target.value)} required={!session.day} /></td>
                    <td><input type="time" aria-label={`Session ${index + 1} start`} value={session.start || ''} onChange={event => update(index, 'start', event.target.value)} required={!session.day || !!session.date} /></td>
                    <td><input type="time" aria-label={`Session ${index + 1} end`} value={session.end || ''} onChange={event => update(index, 'end', event.target.value)} required={!session.day || !!session.date} /></td>
                    <td><input aria-label={`Session ${index + 1} topic`} value={session.topic || ''} onChange={event => update(index, 'topic', event.target.value)} maxLength="160" /></td>
                    <td><input aria-label={`Session ${index + 1} location`} value={session.location || ''} onChange={event => update(index, 'location', event.target.value)} maxLength="160" /></td>
                    <td><button type="button" className="button button-quiet button-small danger-text" onClick={() => onChange(schedule.filter((_, current) => current !== index))}>Remove</button></td>
                  </>
                ) : (
                  <><td>{session.date || session.day || '—'}</td><td>{session.start || '—'}</td><td>{session.end || '—'}</td><td>{session.topic || '—'}</td><td>{session.location || '—'}</td></>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!schedule.length && <p className="muted small-text">No semester sessions have been added.</p>}
      {onChange && <button type="button" className="button button-secondary button-small" disabled={schedule.length >= 100} onClick={() => onChange([...schedule, { date: '', start: '', end: '', topic: '', location: '' }])}>Add session</button>}
    </div>
  );
}

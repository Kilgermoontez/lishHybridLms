function validateCourse(data, partial = false) {
  data = data || {};
  const errors = [];
  if (!partial || data.title !== undefined) {
    if (typeof data.title !== 'string' || data.title.trim().length < 3 || data.title.trim().length > 160) {
      errors.push('Course title must be between 3 and 160 characters.');
    }
  }
  if (data.price !== undefined && (!Number.isFinite(Number(data.price)) || Number(data.price) < 0)) {
    errors.push('Course price must be zero or more.');
  }
  if (data.status !== undefined && !['draft', 'published'].includes(data.status)) {
    errors.push('Course status must be draft or published.');
  }
  if (data.completionAt !== undefined && data.completionAt !== '' && Number.isNaN(Date.parse(data.completionAt))) {
    errors.push('Course completion time must be a valid date and time.');
  }
  if (data.applicationDeadline !== undefined && data.applicationDeadline !== '' && Number.isNaN(Date.parse(data.applicationDeadline))) {
    errors.push('Application deadline must be a valid date and time.');
  }
  if (data.startDate && (Number.isNaN(Date.parse(`${data.startDate}T00:00:00Z`)) || data.startDate.length !== 10)) {
    errors.push('Course start date must be a valid date.');
  }
  if (data.endDate && (Number.isNaN(Date.parse(`${data.endDate}T00:00:00Z`)) || data.endDate.length !== 10)) {
    errors.push('Course end date must be a valid date.');
  }
  if (data.startDate && data.endDate && data.endDate < data.startDate) {
    errors.push('Course end date must be on or after its start date.');
  }
  for (const field of ['description', 'content', 'category', 'level', 'duration']) {
    if (data[field] !== undefined && typeof data[field] !== 'string') {
      errors.push(`${field} must be text.`);
    }
    if (Array.isArray(data.schedule)) {
      for (const session of data.schedule) {
        if (!session || typeof session !== 'object' || Array.isArray(session)) {
          errors.push('Every timetable session must be an object.');
          continue;
        }
        if (session.date) {
          const validDate = typeof session.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(session.date)
            && !Number.isNaN(Date.parse(`${session.date}T00:00:00Z`))
            && new Date(`${session.date}T00:00:00Z`).toISOString().slice(0, 10) === session.date;
          const validTime = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
          if (!validDate || !validTime(session.start) || !validTime(session.end) || session.start >= session.end) {
            errors.push('Dated timetable sessions need a valid date and an end time after the start time.');
          }
        } else if (typeof session.day !== 'string' || !session.day.trim()) {
          errors.push('Every timetable session needs a date.');
        }
        for (const field of ['topic', 'location']) {
          if (session[field] !== undefined && (typeof session[field] !== 'string' || session[field].length > 160)) {
            errors.push(`Timetable ${field} must be 160 characters or fewer.`);
          }
        }
      }
    }
    if (data.deliveryMode !== undefined && !['online', 'hybrid'].includes(data.deliveryMode)) {
      errors.push('Delivery mode must be online or hybrid.');
    }
    if (data.department !== undefined &&
        (typeof data.department !== 'string' || data.department.trim().length > 120)) {
      errors.push('Department must be 120 characters or fewer.');
    }
    for (const field of ['schedule', 'modules']) {
      if (data[field] !== undefined && (!Array.isArray(data[field]) || data[field].length > 100)) {
        errors.push(`${field} must be a list with no more than 100 entries.`);
      }
    }
  }
  if (typeof data.category === 'string' && data.category.trim().length > 80) {
    errors.push('Course category must be 80 characters or fewer.');
  }
  if (typeof data.level === 'string' && data.level.trim().length > 60) {
    errors.push('Course level must be 60 characters or fewer.');
  }
  if (typeof data.duration === 'string' && data.duration.trim().length > 80) {
    errors.push('Course duration must be 80 characters or fewer.');
  }
  if (typeof data.description === 'string' && data.description.length > 1500) {
    errors.push('Course description must be 1500 characters or fewer.');
  }
  if (typeof data.content === 'string' && data.content.length > 30000) {
    errors.push('Course materials must be 30000 characters or fewer.');
  }
  return errors;
}

module.exports = { validateCourse };

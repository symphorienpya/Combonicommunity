(() => {
  const config = window.DEADLINE_PAGE;
  const events = config.events || [];
  const monthHeading = document.getElementById('calendar-month');
  const calendarGrid = document.getElementById('calendar-grid');
  const eventList = document.getElementById('calendar-event-list');
  const calendarView = document.querySelector('[data-calendar-view]');
  const listView = document.querySelector('[data-list-view]');
  let visibleMonth = new Date();
  visibleMonth.setDate(1);
  let selectedDate = '';

  const logoutButton = document.getElementById('logout-button');
  if (logoutButton) {
    logoutButton.addEventListener('click', async () => {
      logoutButton.disabled = true;
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}'
        });
      } finally {
        window.location.assign('/login');
      }
    });
  }

  if (!monthHeading || !calendarGrid || !eventList) return;

  function monthKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  function renderEvents(monthEvents) {
    const shown = selectedDate
      ? monthEvents.filter((item) => item.next_deadline === selectedDate)
      : monthEvents;
    eventList.replaceChildren();
    if (!shown.length) {
      const empty = document.createElement('p');
      empty.className = 'calendar-empty';
      empty.textContent = selectedDate ? 'No deadlines on this date.' : 'No deadlines in this month.';
      eventList.append(empty);
      return;
    }
    shown.forEach((item) => {
      const link = document.createElement('a');
      link.className = 'calendar-event';
      link.href = `/records/${encodeURIComponent(item.id)}`;
      const date = document.createElement('span');
      date.className = 'calendar-event-date';
      date.textContent = new Date(`${item.next_deadline}T12:00:00Z`).toLocaleDateString('en', {
        weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'
      });
      const copy = document.createElement('span');
      copy.className = 'calendar-event-copy';
      const name = document.createElement('strong');
      name.textContent = item.name;
      const detail = document.createElement('small');
      detail.textContent = `${item.record_type} · ${item.primary_category}`;
      copy.append(name, detail);
      link.append(date, copy);
      eventList.append(link);
    });
  }

  function renderCalendar() {
    const year = visibleMonth.getFullYear();
    const month = visibleMonth.getMonth();
    const monthEvents = events.filter((item) => item.next_deadline.startsWith(monthKey(visibleMonth)));
    const eventsByDate = new Map();
    monthEvents.forEach((item) => {
      eventsByDate.set(item.next_deadline, (eventsByDate.get(item.next_deadline) || 0) + 1);
    });
    monthHeading.textContent = visibleMonth.toLocaleDateString('en', { month: 'long', year: 'numeric' });
    calendarGrid.replaceChildren();
    ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].forEach((day) => {
      const heading = document.createElement('span');
      heading.className = 'calendar-weekday';
      heading.setAttribute('role', 'columnheader');
      heading.textContent = day;
      calendarGrid.append(heading);
    });
    const firstWeekday = new Date(year, month, 1).getDay();
    for (let blank = 0; blank < firstWeekday; blank += 1) {
      const spacer = document.createElement('span');
      spacer.className = 'calendar-day calendar-day-empty';
      calendarGrid.append(spacer);
    }
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const count = eventsByDate.get(key) || 0;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `calendar-day${count ? ' has-deadline' : ''}${selectedDate === key ? ' selected' : ''}`;
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', `${day}, ${count} deadline${count === 1 ? '' : 's'}`);
      cell.dataset.calendarDate = key;
      const number = document.createElement('span');
      number.textContent = String(day);
      cell.append(number);
      if (count) {
        const badge = document.createElement('small');
        badge.textContent = String(count);
        cell.append(badge);
      }
      calendarGrid.append(cell);
    }
    calendarGrid.querySelectorAll('[data-calendar-date]').forEach((button) => {
      button.addEventListener('click', () => {
        selectedDate = selectedDate === button.dataset.calendarDate ? '' : button.dataset.calendarDate;
        renderCalendar();
      });
    });
    renderEvents(monthEvents);
  }

  document.querySelectorAll('[data-deadline-view]').forEach((button) => {
    button.addEventListener('click', () => {
      const showCalendar = button.dataset.deadlineView === 'calendar';
      calendarView.hidden = !showCalendar;
      listView.hidden = showCalendar;
      document.querySelectorAll('[data-deadline-view]').forEach((toggle) => {
        const selected = toggle === button;
        toggle.classList.toggle('selected', selected);
        toggle.setAttribute('aria-pressed', String(selected));
      });
    });
  });
  document.querySelectorAll('[data-month-change]').forEach((button) => {
    button.addEventListener('click', () => {
      visibleMonth.setMonth(visibleMonth.getMonth() + Number(button.dataset.monthChange));
      selectedDate = '';
      renderCalendar();
    });
  });

  renderCalendar();
})();

async function showOrganizerLink() {
  const link = document.getElementById('organizer-link');
  try {
    const response = await fetch('/api/auth/me');
    if (response.ok) {
      const { role } = await response.json();
      link.hidden = role !== 'organizer';
    }
  } catch {
    // Keep the link hidden when the current session cannot be read.
  }
}

showOrganizerLink();

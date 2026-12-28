// FOUC prevention: apply the saved theme before first paint (dark by default).
try {
  if (localStorage.getItem('openstudio-theme') === 'light') {
    document.documentElement.classList.add('light');
  }
} catch {
  /* storage unavailable — default dark */
}

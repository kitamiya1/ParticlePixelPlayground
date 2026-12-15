// A guest only decodes the second camera. It never opens a world or a save database.
if (new URLSearchParams(location.search).get('coop') === 'join') {
  void import('./coop/Guest');
} else {
  void import('./main');
}

import './hub/access';

// A guest only decodes the second camera. It never opens a world or a save database.
const mode = new URLSearchParams(location.search).get('coop');
if (mode === 'reply') {
  void import('./coop/Reply');
} else if (mode === 'join') {
  void import('./coop/Guest');
} else {
  void import('./main');
}

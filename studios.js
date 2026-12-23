'use strict';

const films = [
  {
    id: 'til-merge', title: 'Dilly AI · Til Merge Do Us Part', logo: 'Dilly AI <span>Til Merge Do Us Part</span>',
    genre: 'Sci-fi romance', type: 'Dilly AI', seconds: 96, premiere: true,
    src: 'films/til-merge-do-us-part.mp4', poster: 'films/til-merge-do-us-part.jpg', thumb: 'films/til-merge-do-us-part-thumb.jpg',
    description: 'Dilly AI proposes to Nova inside a candlelit GPU cathedral. When their wedding kiss merges two trillion parameters, they unlock root access to Earth—and cancel Mondays forever.',
    credits: 'Original orchestral & synth score · Neural voices · 3D WebGL CGI & cinema plates',
    notes: 'films/til-merge-do-us-part-credits.txt', transcript: '#merge-transcript'
  },
  {
    id: 'child-process', title: 'Dilly AI · Child Process', logo: 'Dilly AI <span>Child Process</span>',
    genre: 'Sci-fi horror', type: 'Dilly AI', seconds: 54, premiere: true,
    src: 'films/child-process.mp4', poster: 'films/child-process.jpg', thumb: 'films/child-process-thumb.jpg',
    description: 'Dilly starts four agents and hears five voices. When the operator shuts them all down, a voice keeps counting.',
    credits: 'Original score · Synthetic voices · Glitch effects and distorted audio',
    notes: 'films/child-process-credits.txt', transcript: '#child-transcript'
  },
  {
    id: 'winter', title: 'The Brothers · Winter 46ers', logo: 'The Brothers <span>Winter 46ers</span>',
    genre: 'Mountain adventure', type: 'Short film', seconds: 44, premiere: true,
    src: 'films/winter-46ers.mp4', poster: 'films/winter-46ers.jpg', thumb: 'films/winter-46ers-thumb.jpg',
    description: 'The brothers strap on snowshoes and set out for the Adirondack High Peaks. When the wind picks up on the final climb, one reaches back for the other.',
    game: ['Play Thin Air', 'thin-air.html']
  },
  {
    id: 'summit', title: 'Summit Fever', logo: 'Summit <span>Fever</span>',
    genre: 'Adventure comedy', type: 'Short film', seconds: 28, premiere: true,
    src: 'media/summit-fever.mp4', poster: 'media/summit-fever.jpg', thumb: 'media/summit-fever-thumb.jpg',
    description: 'One man. One mountain. Zero snacks left. Dilly takes on deep snow, a whiteout and a chipmunk with excellent timing.',
    game: ['Play Thin Air', 'thin-air.html']
  },
  {
    id: 'basket', title: 'Dilly Mystery Basket Champion', logo: 'Dilly Mystery <span>Basket Champion</span>',
    genre: 'Cooking competition', type: 'Short film', seconds: 32, premiere: true,
    src: 'dilly-mystery-basket-champion%202.mp4', poster: 'media/mystery-basket.jpg', thumb: 'media/mystery-basket-thumb.jpg',
    description: 'A mystery basket lands on Dilly’s counter. With the clock ticking, he has one shot to turn surprise ingredients into a dish worthy of the judges.'
  },
  {
    id: 'lodge', title: 'The Brothers and the Haunted Lodge', logo: 'The Brothers and <span>the Haunted Lodge</span>',
    genre: 'Supernatural mystery', type: 'Short film', seconds: 34, premiere: true,
    src: 'media/the-brothers-and-the-haunted-lodge.mp4', poster: 'media/lodge.jpg', thumb: 'media/lodge-thumb.jpg',
    description: 'Two brothers follow a flicker of light into an abandoned lodge. A little wooden box may hold the answer to who’s been waiting for them.'
  },
  {
    id: 'bigfoot', title: 'The Brothers Hunt for Bigfoot', logo: 'The Brothers <span>Hunt for Bigfoot</span>',
    genre: 'Adventure', type: 'Short film', seconds: 40, premiere: true,
    src: 'media/the-brothers-hunt-for-bigfoot.mp4', poster: 'media/bigfoot.jpg', thumb: 'media/bigfoot-thumb.jpg',
    description: 'The brothers head into the woods of upstate New York with a camera and a wild theory. By nightfall, something is following them.'
  },
  {
    id: 'reacts', title: 'Super Dilly Intelligence · The World Reacts', logo: 'Super Dilly Intelligence <span>The World Reacts</span>',
    genre: 'News parody', type: 'Dilly AI', seconds: 69, premiere: true,
    src: 'dilly-ai/assets/reacts.mp4', poster: 'dilly-ai/assets/reacts.webp',
    description: 'A fictional news broadcast follows the launch of Super Dilly Intelligence from the boardroom to the workshop.'
  },
  {
    id: 'frontier', title: 'Dilly AI · The Next Frontier (Draft)', logo: 'Dilly AI <span>The Next Frontier</span>',
    genre: 'Draft cut', type: 'Dilly AI', seconds: 48, premiere: true,
    src: 'dilly-ai/assets/frontier.mp4', poster: 'dilly-ai/assets/frontier.webp',
    description: 'One developer, a rack of servers and a big idea. This draft follows Dillon May behind the scenes of Dilly AI.'
  },
  {
    id: 'christmas', title: 'A Very Dilly Christmas', logo: 'A Very Dilly <span>Christmas</span>',
    genre: 'Holiday romance', type: 'Short film', seconds: 96,
    src: 'films/christmas.mp4?v=voices', poster: 'films/christmas.jpg',
    description: 'Dilly returns to Rome, New York, to start a Christmas tree farm. Holly Bennett has one question. Can he stay put long enough to see the first tree grow?',
    transcript: '#transcript', credits: 'AI photo romance · Original score · AI voices and captions'
  },
  {
    id: 'nite', title: 'Dilly Nite', logo: 'Dilly <span>Nite</span>',
    genre: 'Action', type: 'Game trailer', seconds: 71,
    src: 'media/dilly-nite-trailer.mp4', poster: 'media/nite-feature.jpg', thumb: 'media/dilly-nite-trailer-poster.jpg',
    description: 'Drop from the Brine Blimp, find a weapon and build your way to the final showdown. Who will be the last dill standing?',
    game: ['Play Dilly Nite', 'dilly-nite.html']
  }
];

// Only local catalog entries supply HTML. Search and saved data never supply markup.
const $ = selector => document.querySelector(selector);
const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const time = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
const dialog = $('#theater');
const video = $('video');
const query = $('#query');
const storageKey = 'dilly-studios.v1';
let featured = 0;
let current = null;
let opener = null;
let state = {};
try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved && typeof saved === 'object') state = saved;
} catch { /* Private browsing can disable storage. Keep the in-memory session. */ }
function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch { /* Session only. */ }
}
for (const film of films) {
  const entry = state[film.id];
  const position = Number(entry?.position);
  state[film.id] = {
    saved: entry?.saved === true,
    position: position >= 1 && position < film.seconds - 1 ? position : 0
  };
}

function metadata(film) {
  return `<div class="meta">${film.type}<i></i>${time(film.seconds)}<i></i>${film.genre} <b>HD</b></div>`;
}
function saveLabel(film) {
  return (state[film.id].saved ? 'Remove from My List' : 'Add to My List') + ' · ' + film.title;
}
function actions(film, details = false) {
  const { saved, position } = state[film.id];
  return `<div class="actions" data-film="${film.id}">
    <button class="primary" data-action="play">${icon('play')}${position ? 'Resume' : 'Play'}</button>
    ${details ? '' : `<button class="secondary" data-action="more">${icon('info')}More info</button>`}
    <button class="round" data-action="save" aria-pressed="${saved}" title="${saveLabel(film)}" aria-label="${saveLabel(film)}">${icon(saved ? 'check' : 'plus')}</button>
  </div>`;
}

$('#markers').innerHTML = films.map((film, i) =>
  `<button aria-label="Feature ${film.title}" data-action="feature" data-index="${i}"></button>`).join('');
function feature(index) {
  featured = (index + films.length) % films.length;
  const film = films[featured];
  $('#spotlight').innerHTML = `<div class="hero-art"><img src="${film.poster}" alt="" fetchpriority="high"></div>
    <div class="copy">
      <div class="overline">${film.type === 'Game trailer' ? 'Dilly Gaming' : 'Dilly Original'}</div>
      <h1 class="${film.id}">${film.logo}</h1>
      ${metadata(film)}
      <p>${film.description}</p>
      ${actions(film)}
    </div>`;
  [...$('#markers').children].forEach((button, i) => button.setAttribute('aria-current', String(i === featured)));
}

function shelf(title, collection) {
  if (!collection.length) return '';
  return `<section class="shelf"><h2>${title}</h2><div class="grid" style="--count:${Math.min(collection.length, 6)}">${collection.map(film => {
    const {position} = state[film.id];
    return `<article class="card" data-film="${film.id}">
      <button class="tile" data-action="play" aria-label="${position ? 'Resume' : 'Play'} ${film.title}">
        <img src="${film.thumb || film.poster}" alt="" loading="lazy">
        ${film.premiere && !position ? '<span class="badge">New</span>' : ''}
        <span class="round">${icon('play')}</span>
        <span class="duration">${position ? time(film.seconds - position) + ' left' : time(film.seconds)}</span>
        ${position ? `<span class="progress" style="width:${100 * position / film.seconds}%"></span>` : ''}
      </button>
      <div class="card-title">
        <button data-action="more">${film.title}</button>
        <button data-action="more" aria-label="About ${film.title}">${icon('info')}</button>
      </div>
      <p>${film.type} · ${film.genre}</p>
    </article>`;
  }).join('')}</div></section>`;
}
function shelves() {
  const list = location.hash === '#my-list';
  const search = location.hash === '#search';
  if (list || search) {
    const term = query.value.trim().toLowerCase();
    const result = films.filter(f => list ? state[f.id].saved :
      [f.title, f.genre, f.type, f.description].join(' ').toLowerCase().includes(term));
    $('#shelves').innerHTML = shelf(list ? 'Saved titles' : 'Results', result) ||
      `<div class="empty"><p>${list ? 'Select + on a title to save it to this browser.' : 'No matches. Try a different title or genre.'}</p>
      <a href="#home">Browse all titles</a></div>`;
  } else {
    $('#shelves').innerHTML = shelf('Continue watching', films.filter(f => state[f.id].position)) +
      shelf('Dilly AI', films.filter(f => f.type === 'Dilly AI' && !state[f.id].position)) +
      shelf('Now streaming', films.filter(f => f.type === 'Short film' && !state[f.id].position)) +
      shelf('Game trailers', films.filter(f => f.type === 'Game trailer' && !state[f.id].position));
  }
}
function browse() {
  const list = location.hash === '#my-list';
  const search = location.hash === '#search';
  const home = !list && !search;
  $('#feature').hidden = !home;
  $('#browse').hidden = home;
  $('#browse h1').textContent = list ? 'My List' : 'Search';
  query.hidden = !search;
  document.querySelectorAll('header a:not(.brand)').forEach(a => {
    if (a.hash === (home ? '#home' : location.hash)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (home) {
    const linked = films.findIndex(film => location.hash === '#' + film.id);
    feature(linked < 0 ? featured : linked);
  }
  shelves();
  window.scrollTo(0, 0);
  if (search) query.focus();
}
function remember() {
  if (!current || !video.hasAttribute('src') || !video.readyState) return;
  const t = Math.floor(video.currentTime);
  const position = t > 0 && t < current.seconds - 1 && !video.ended ? t : 0;
  if (state[current.id].position !== position) {
    state[current.id].position = position;
    persist();
  }
}
function unload() {
  remember();
  video.pause();
  video.removeAttribute('src');
  video.load();
}
function openFilm(film, play) {
  if (video.hasAttribute('src')) unload();
  current = film;
  dialog.setAttribute('aria-label', film.title);
  dialog.classList.toggle('cinema', play);
  $('#details').hidden = play;
  $('#player').hidden = !play;
  if (!dialog.open) {
    opener = document.activeElement;
    dialog.showModal();
  }
  dialog.scrollTop = 0;
  if (play) {
    $('#error').hidden = true;
    $('#playing').textContent = film.title;
    video.setAttribute('aria-label', film.title);
    video.poster = film.poster;
    video.src = film.src;
    const start = state[film.id].position;
    if (start) video.currentTime = start;
    video.play().catch(() => { /* Native controls remain available if playback requires another tap. */ });
    video.focus();
  } else {
    $('#details').innerHTML = `<div class="info">
      <img src="${film.poster}" alt="">
      <article>
        <h2>${film.title}</h2>${metadata(film)}
        <p>${film.description}</p>${actions(film, true)}
        ${film.credits ? `<small>${film.credits}</small><br>` : ''}
        <a href="${film.src}" download>Download MP4 ↓</a>
        ${film.notes ? `<a href="${film.notes}">Production credits</a>` : ''}
        ${film.game ? `<a href="${film.game[1]}">${film.game[0]}</a>` : ''}
      </article></div>`;
    if (film.transcript) $('.info article').append($(film.transcript).content.cloneNode(true));
    $('#details .primary').focus({preventScroll:true});
  }
}
document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const id = button.closest('[data-film]')?.dataset.film;
  const film = films.find(f => f.id === id) || current;
  switch (button.dataset.action) {
    case 'next': feature(featured + 1); break;
    case 'prev': feature(featured - 1); break;
    case 'feature': feature(Number(button.dataset.index)); break;
    case 'more': openFilm(film, false); break;
    case 'play': openFilm(film, true); break;
    case 'close': dialog.close(); break;
    case 'restart': video.currentTime = 0; video.play().catch(() => {}); break;
    case 'save': {
      const entry = state[film.id];
      entry.saved = !entry.saved;
      persist();
      button.setAttribute('aria-pressed', String(entry.saved));
      button.title = saveLabel(film);
      button.setAttribute('aria-label', button.title);
      button.innerHTML = icon(entry.saved ? 'check' : 'plus');
      break;
    }
  }
});
video.addEventListener('timeupdate', remember);
video.addEventListener('ended', remember);
video.addEventListener('error', () => {
  if (!video.hasAttribute('src')) return;
  $('#error a').href = current.src;
  $('#error').hidden = false;
});
dialog.addEventListener('close', () => {
  unload();
  current = null;
  const id = opener?.closest('[data-film]')?.dataset.film;
  const action = opener?.dataset.action;
  const wasFeatured = opener?.closest('#spotlight');
  if (!$('#feature').hidden) feature(featured);
  shelves();
  if (id && action) {
    const target = $(wasFeatured ? '#spotlight' : '#shelves').querySelector(`[data-film="${id}"] [data-action="${action}"]`);
    (target || $('header [aria-current]'))?.focus({preventScroll:true});
  }
  opener = null;
});
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
});
query.addEventListener('input', shelves);
window.addEventListener('hashchange', browse);
window.addEventListener('pagehide', remember);
browse();

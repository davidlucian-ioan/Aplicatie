'use strict';

(function (root) {
  const domains = [
    ['coins_currency', 'Monede și bancnote'],
    ['stamps_postal', 'Timbre și istorie poștală'],
    ['trading_cards', 'Cărți de schimb'],
    ['toys_figures', 'Jucării și figurine'],
    ['comics_manga', 'Benzi desenate și manga'],
    ['books_manuscripts', 'Cărți și manuscrise'],
    ['art_decorative', 'Artă și obiecte decorative'],
    ['antiques_vintage', 'Antichități și obiecte vintage'],
    ['sports_memorabilia', 'Obiecte și suveniruri sportive'],
    ['watches_jewelry', 'Ceasuri și bijuterii'],
    ['fashion_sneakers', 'Modă și încălțăminte de colecție'],
    ['music_media', 'Muzică și media'],
    ['models_miniatures', 'Modele și miniaturi'],
    ['plants_botanical', 'Plante și colecții botanice'],
    ['aquatic_life', 'Acvaristică și viețuitoare acvatice'],
    ['minerals_fossils', 'Roci, minerale și fosile'],
    ['other', 'Alt domeniu']
  ].map(([id, label]) => Object.freeze({ id, label }));
  const byId = new Map(domains.map(domain => [domain.id, domain]));
  const api = Object.freeze({
    list: () => domains.slice(),
    get: id => byId.get(String(id || '')) || null,
    isKnown: id => byId.has(String(id || ''))
  });
  root.CollectorCollectionDomains = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

'use strict';

(function (root) {
  const EU_COUNTRIES = new Set(['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE']);
  const fields = {
    aquatic_life: [
      { key: 'species', label: 'Specie / varietate', type: 'text', maxLength: 120, aliases: ['specie', 'species', 'varietate', 'variety'] },
      { key: 'water_ph', label: 'pH de întreținere', type: 'number', min: 0, max: 14, step: 0.1, unit: 'pH', aliases: ['ph', 'pH apă', 'water_ph'] },
      { key: 'water_temperature_c', label: 'Temperatura apei', type: 'number', min: 0, max: 40, step: 0.1, unit: '°C', aliases: ['temperatura', 'temperatură', 'temperature', 'temperature_c', 'water temperature'] },
      { key: 'water_type', label: 'Tipul apei', type: 'choice', options: [['freshwater', 'Apă dulce'], ['brackish', 'Apă salmastră'], ['marine', 'Apă marină'], ['unknown', 'Nespecificat']], aliases: ['tip apă', 'water type'] }
    ],
    plants_botanical: [
      { key: 'scientific_name', label: 'Denumire botanică', type: 'text', maxLength: 120, aliases: ['specie', 'species', 'scientific name', 'latin name', 'denumire latină'] },
      { key: 'substrate', label: 'Substrat', type: 'text', maxLength: 120, aliases: ['substrat', 'substrate', 'soil'] },
      { key: 'fertilization', label: 'Fertilizare', type: 'choice', options: [['yes', 'Fertilizată'], ['no', 'Nefertilizată'], ['unknown', 'Nespecificat']], aliases: ['fertilizare', 'fertilizată', 'fertilizat', 'fertilized', 'fertilization'] },
      { key: 'light', label: 'Lumină', type: 'choice', options: [['low', 'Scăzută'], ['medium', 'Medie'], ['high', 'Puternică'], ['unknown', 'Nespecificată']], aliases: ['lumină', 'lumina', 'light', 'lighting'] },
      { key: 'co2', label: 'CO₂ adăugat', type: 'choice', options: [['yes', 'Da'], ['no', 'Nu'], ['unknown', 'Nespecificat']], aliases: ['co2', 'co₂', 'carbon dioxide'] }
    ]
  };

  function normalizeName(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/[_-]+/g, ' ');
  }

  function getFields(domain) {
    return (fields[String(domain || '')] || []).map(field => ({ ...field, aliases: [...field.aliases], options: field.options?.map(option => [...option]) }));
  }

  function shippingZones(markets, sellerCountry) {
    const seller = String(sellerCountry || '').toUpperCase();
    const available = [...new Set((Array.isArray(markets) ? markets : []).map(market => String(market?.country || '').toUpperCase()).filter(country => /^[A-Z]{2}$/.test(country)))];
    const groups = [
      { id: 'local', label: 'Țara vânzătorului', countries: available.filter(country => country === seller) },
      { id: 'eu', label: 'Uniunea Europeană', countries: available.filter(country => country !== seller && EU_COUNTRIES.has(country)) },
      { id: 'us', label: 'Statele Unite', countries: available.filter(country => country === 'US' && country !== seller) },
      { id: 'china', label: 'China', countries: available.filter(country => country === 'CN' && country !== seller) },
      { id: 'other', label: 'Alte țări configurate', countries: available.filter(country => country !== seller && !EU_COUNTRIES.has(country) && country !== 'US' && country !== 'CN') }
    ];
    return groups.filter(group => group.countries.length).map(group => ({ ...group, countries: [...group.countries] }));
  }

  function readEntityCharacteristics(entity, domain) {
    const attributes = entity?.attributes && typeof entity.attributes === 'object' && !Array.isArray(entity.attributes) ? entity.attributes : {};
    const source = new Map(Object.entries(attributes).map(([name, value]) => [normalizeName(name), value]));
    const result = {};
    for (const field of getFields(domain)) {
      const candidates = [field.key, ...field.aliases];
      const entry = candidates.find(name => source.has(normalizeName(name)));
      if (!entry) continue;
      const raw = source.get(normalizeName(entry));
      if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') result[field.key] = String(raw);
    }
    return result;
  }

  function normalizeCharacteristics(domain, raw) {
    if (raw === undefined || raw === null) return {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('Caracteristicile anunțului trebuie să fie un obiect.');
    const allowed = new Map(getFields(domain).map(field => [field.key, field]));
    const result = {};
    for (const [key, value] of Object.entries(raw)) {
      const field = allowed.get(key);
      if (!field) throw new TypeError('Caracteristică necunoscută pentru domeniul colecției.');
      if (value === '' || value === null || value === undefined) continue;
      if (field.type === 'text') {
        if (typeof value !== 'string' || value.trim().length > field.maxLength) throw new TypeError('Valoare invalidă pentru ' + field.label + '.');
        if (value.trim()) result[key] = value.trim();
      } else if (field.type === 'number') {
        const number = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
        if (!Number.isFinite(number) || number < field.min || number > field.max || Math.round(number / field.step) * field.step !== number) throw new TypeError('Valoare numerică invalidă pentru ' + field.label + '.');
        result[key] = number;
      } else if (field.type === 'choice') {
        let choice = String(value).trim().toLowerCase();
        if (typeof value === 'boolean' && ['fertilization', 'co2'].includes(key)) choice = value ? 'yes' : 'no';
        if (key === 'fertilization' && ['da', 'fertilizata', 'fertilizat', 'true'].includes(normalizeName(choice))) choice = 'yes';
        if (key === 'fertilization' && ['nu', 'nefertilizata', 'nefertilizat', 'false'].includes(normalizeName(choice))) choice = 'no';
        if (key === 'co2' && ['da', 'true'].includes(normalizeName(choice))) choice = 'yes';
        if (key === 'co2' && ['nu', 'false'].includes(normalizeName(choice))) choice = 'no';
        if (!field.options.some(([option]) => option === choice)) throw new TypeError('Valoare invalidă pentru ' + field.label + '.');
        result[key] = choice;
      }
    }
    return result;
  }

  const api = Object.freeze({ shippingZones, getFields, readEntityCharacteristics, normalizeCharacteristics });
  root.CollectorMarketplaceListingData = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

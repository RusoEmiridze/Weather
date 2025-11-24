// api urls
const GEO_API = 'https://geocoding-api.open-meteo.com/v1/search?name=';
const FORECAST_API = 'https://api.open-meteo.com/v1/forecast';

// get all the dom elements
const elements = {
  searchForm: () => document.getElementById('searchForm'),
  searchInput: () => document.getElementById('searchInput'),
  geoBtn: () => document.getElementById('geoBtn'),
  unitToggle: () => document.getElementById('unitToggle'),
  place: () => document.getElementById('place'),
  time: () => document.getElementById('time'),
  temp: () => document.getElementById('temp'),
  desc: () => document.getElementById('desc'),
  feels: () => document.getElementById('feels'),
  wind: () => document.getElementById('wind'),
  humidity: () => document.getElementById('humidity'),
  pressure: () => document.getElementById('pressure'),
  forecast: () => document.getElementById('forecast'),
  extras: () => document.getElementById('extras'),
  hourChart: () => document.getElementById('hourChart')
};

// storage keys
const STORAGE = {
  CITY: 'weather_last_city_v1',
  UNITS_C: 'weather_units_c_v1'
};

let isCelsius = (localStorage.getItem(STORAGE.UNITS_C) || 'c') === 'c';
let lastCity = localStorage.getItem(STORAGE.CITY) || 'Tbilisi';
let hourChartInstance = null;

// weather codes to text
const WEATHER_MAP = [
  { codes: [0], desc: 'Clear sky', key: 'clear' },
  { codes: [1,2,3], desc: 'Cloudy / Partly cloudy', key: 'clouds' },
  { codes: [45,48], desc: 'Fog / Mist', key: 'fog' },
  { codes: [51,53,55,56,57], desc: 'Drizzle', key: 'drizzle' },
  { codes: [61,63,65,66,67,80,81,82], desc: 'Rain', key: 'rain' },
  { codes: [71,73,75,77,85,86], desc: 'Snow', key: 'snow' },
  { codes: [95,96,99], desc: 'Thunderstorm', key: 'thunder' }
];

// background images for different weather
const BACKGROUNDS_BY_KEY = {
  clear: 'https://images.pexels.com/photos/912110/pexels-photo-912110.jpeg',
  clouds: 'https://images.pexels.com/photos/158163/clouds-cloudporn-weather-lookup-158163.jpeg',
  fog: 'https://images.pexels.com/photos/158163/clouds-cloudporn-weather-lookup-158163.jpeg',
  drizzle: 'https://images.pexels.com/photos/110874/pexels-photo-110874.jpeg',
  rain: 'https://images.pexels.com/photos/110874/pexels-photo-110874.jpeg',
  snow: 'https://images.pexels.com/photos/60561/winter-snow-nature-60561.jpeg',
  thunder: 'https://images.pexels.com/photos/1118869/pexels-photo-1118869.jpeg',
  default: 'https://images.pexels.com/photos/844297/pexels-photo-844297.jpeg'
};

// start when page loads
document.addEventListener('DOMContentLoaded', init);

function init() {
  // setup ui
  elements.searchInput().value = lastCity;
  elements.unitToggle().checked = !isCelsius;
  
  // event listeners
  elements.searchForm().addEventListener('submit', onSearch);
  elements.geoBtn().addEventListener('click', onGeolocate);
  elements.unitToggle().addEventListener('change', onToggleUnit);

  // load weather for saved city
  fetchByCity(lastCity).catch(err => {
    console.log('error loading weather:', err);
    useMock(); // use fake data if real api fails
  });
}

// event handlers

function onSearch(e) {
  e.preventDefault();
  const q = elements.searchInput().value.trim();
  if (!q) return;
  
  lastCity = q;
  localStorage.setItem(STORAGE.CITY, lastCity);
  
  fetchByCity(q).catch(err => {
    console.error(err);
    alert('ქალაქი არ მოიძებნა ან მოხდა შეცდომა. გადაამოწმეთ მოწოდებული ინფორმაცია');
  });
}

function onGeolocate() {
  if (!navigator.geolocation) {
    alert('GeoLocation არ მოიძებნა');
    return;
  }
  
  navigator.geolocation.getCurrentPosition(async pos => {
    const lat = pos.coords.latitude;
    const lon = pos.coords.longitude;
    await fetchByLatLon(lat, lon);
  }, err => {
    console.error(err);
    alert('სისტემური შეცდომა');
  });
}

function onToggleUnit() {
  isCelsius = !elements.unitToggle().checked;
  localStorage.setItem(STORAGE.UNITS_C, isCelsius ? 'c' : 'f');
  
  // update display with new units
  if (window.__lastResponse) {
    renderAll(window.__lastResponse);
  }
}

/* --- api calls --- */

async function fetchByCity(city) {
  const geourl = GEO_API + encodeURIComponent(city);
  const res = await fetch(geourl);
  if (!res.ok) throw new Error('geocoding failed');
  
  const data = await res.json();
  if (!data.results || data.results.length === 0) throw new Error('city not found');
  
  // take first result
  const first = data.results[0];
  const lat = first.latitude;
  const lon = first.longitude;
  
  return fetchByLatLon(lat, lon, first.name, first.country);
}

async function fetchByLatLon(lat, lon, nameHint = null, countryHint = null) {
  // build query params
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    current_weather: 'true',
    timezone: 'auto',
    daily: 'temperature_2m_max,temperature_2m_min,weathercode,sunrise,sunset,precipitation_sum',
    hourly: 'temperature_2m,relativehumidity_2m,windspeed_10m',
    past_days: 0
  });

  const url = FORECAST_API + '?' + params.toString();
  const res = await fetch(url);
  if (!res.ok) throw new Error('weather data failed');
  
  const data = await res.json();

  // organize the data
  const payload = {
    meta: {
      lat: lat,
      lon: lon,
      place: nameHint || data.timezone || lat.toFixed(2) + ',' + lon.toFixed(2),
      country: countryHint || ''
    },
    current: data.current_weather || null,
    daily: data.daily || null,
    hourly: data.hourly || null,
    raw: data
  };

  window.__lastResponse = payload;
  renderAll(payload);
  return payload;
}

/* --- display functions --- */

function renderAll(payload) {
  renderCurrent(payload);
  renderForecast(payload);
  renderHourlyChart(payload);
  renderExtras(payload);
  setBackgroundByCode(payload.current?.weathercode);
}

// show current weather
function renderCurrent({ meta, current }) {
  let placeStr = meta.place;
  if (meta.country) {
    placeStr += ', ' + meta.country;
  }
  elements.place().textContent = placeStr;
  
  elements.time().textContent = current?.time ? formatLocalTime(current.time) : '-';
  
  const tempVal = current?.temperature ?? null;
  elements.temp().textContent = formatTemp(tempVal);
  
  const desc = mapCodeToDesc(current?.weathercode) || '-';
  elements.desc().textContent = desc;

  // feels like temp from hourly data
  const feels = findNearestHourly(window.__lastResponse?.hourly, current?.time, 'temperature_2m');
  elements.feels().textContent = feels != null ? formatTemp(feels) : '-';

  elements.wind().textContent = current?.windspeed != null ? Math.round(current.windspeed) + ' m/s' : '-';
  
  const hum = findNearestHourly(window.__lastResponse?.hourly, current?.time, 'relativehumidity_2m');
  elements.humidity().textContent = hum != null ? Math.round(hum) + '%' : '-';
  
  elements.pressure().textContent = '-'; // api doesnt give pressure
}

// show 7 day forecast
function renderForecast({ daily }) {
  const cont = elements.forecast();
  cont.innerHTML = '';
  
  if (!daily) {
    cont.textContent = 'პროგნოზი არ არის';
    return;
  }
  
  const len = Math.min(daily.time?.length || 0, 7);
  
  for (let i = 0; i < len; i++) {
    const dayTs = daily.time[i];
    const max = daily.temperature_2m_max[i];
    const min = daily.temperature_2m_min[i];
    const code = daily.weathercode[i];
    
    const el = document.createElement('div');
    el.className = 'forecast-item';
    
    el.innerHTML = `
      <div>
        <div class="text-sm">${weekdayOf(dayTs)}</div>
        <div class="text-xs text-slate-300">${formatShortDate(dayTs)}</div>
      </div>
      <div class="flex items-center gap-3">
        <img src="${iconUrlFor(code)}" alt="icon" />
        <div class="text-right">
          <div class="font-semibold">${formatTemp(isCelsius ? max : cToF(max))}</div>
          <div class="text-xs text-slate-300">min ${formatTemp(isCelsius ? min : cToF(min))}</div>
        </div>
      </div>
    `;
    
    cont.appendChild(el);
  }
}

// hourly temp chart
function renderHourlyChart({ hourly }) {
  if (!hourly || !hourly.time) {
    if (hourChartInstance) {
      hourChartInstance.destroy();
      hourChartInstance = null;
    }
    return;
  }
  
  // get next 24 hours
  const nowIso = new Date().toISOString().slice(0,16);
  let idx = hourly.time.findIndex(t => t >= nowIso);
  if (idx < 0) idx = 0;
  
  const slice = hourly.time.slice(idx, idx + 24);
  const temps = hourly.temperature_2m.slice(idx, idx + 24);

  // format times for labels
  const labels = slice.map(t => {
    const d = new Date(t);
    return d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
  });
  
  const data = temps.map(v => Math.round(isCelsius ? v : cToF(v)));

  const ctx = elements.hourChart().getContext('2d');
  
  if (hourChartInstance) {
    hourChartInstance.destroy();
  }
  
  // create chart
  hourChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Temp (' + (isCelsius ? '°C' : '°F') + ')',
        data: data,
        tension: 0.35,
        borderWidth: 2,
        pointRadius: 3,
        fill: false
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: {
          display: false
        }
      },
      scales: {
        x: {
          ticks: {
            color: '#cbd5e1'
          }
        },
        y: {
          ticks: {
            color: '#cbd5e1'
          }
        }
      }
    }
  });
}

// sunrise/sunset info
function renderExtras({ daily }) {
  if (!daily) {
    elements.extras().textContent = '';
    return;
  }
  
  const sunrise = daily.sunrise?.[0];
  const sunset = daily.sunset?.[0];
  
  elements.extras().innerHTML = `
    <div>Sunrise: ${sunrise ? formatLocalTime(sunrise, { hour:'2-digit', minute:'2-digit' }) : '-'}</div>
    <div>Sunset: ${sunset ? formatLocalTime(sunset, { hour:'2-digit', minute:'2-digit' }) : '-'}</div>
    <div class="text-xs text-slate-400 mt-2">მონაცემები არ მოიძებნა</div>
  `;
}

/* --- background and icons --- */

function setBackgroundByCode(code) {
  const key = mapCodeToKey(code);
  const url = BACKGROUNDS_BY_KEY[key] || BACKGROUNDS_BY_KEY.default;
  
  document.body.style.backgroundImage = `linear-gradient(rgba(5,8,15,0.35), rgba(5,8,15,0.35)), url('${url}')`;
  
  // adjust overlay darkness
  const overlay = document.getElementById('bg-overlay');
  if (key === 'clear') {
    overlay.style.backgroundColor = 'rgba(0,0,0,0.18)';
  } else {
    overlay.style.backgroundColor = 'rgba(0,0,0,0.4)';
  }
}

// get weather icon
function iconUrlFor(code) {
  const key = mapCodeToKey(code);
  
  const iconMap = {
    clear: 'https://img.icons8.com/fluency/48/sun.png',
    clouds: 'https://img.icons8.com/fluency/48/partly-cloudy-day.png',
    rain: 'https://img.icons8.com/fluency/48/rain.png',
    drizzle: 'https://img.icons8.com/fluency/48/light-rain.png',
    snow: 'https://img.icons8.com/fluency/48/snow.png',
    thunder: 'https://img.icons8.com/fluency/48/storm.png',
    fog: 'https://img.icons8.com/fluency/48/partly-cloudy-day.png'
  };
  
  return iconMap[key] || 'https://img.icons8.com/fluency/48/cloud.png';
}

/* --- helper functions --- */

function mapCodeToKey(code) {
  if (code == null) return 'default';
  
  for (let i = 0; i < WEATHER_MAP.length; i++) {
    const m = WEATHER_MAP[i];
    if (m.codes.includes(code)) {
      return m.key;
    }
  }
  return 'default';
}

function mapCodeToDesc(code) {
  if (code == null) return null;
  
  for (let i = 0; i < WEATHER_MAP.length; i++) {
    const m = WEATHER_MAP[i];
    if (m.codes.includes(code)) {
      return m.desc;
    }
  }
  return 'Unknown';
}

function formatTemp(v) {
  if (v == null || Number.isNaN(v)) return '--';
  
  if (isCelsius) {
    return Math.round(v) + '°C';
  } else {
    return Math.round(cToF(v)) + '°F';
  }
}

// celsius to fahrenheit
function cToF(c) {
  return (c * 9/5) + 32;
}

function findNearestHourly(hourly, timeIso, key) {
  if (!hourly || !hourly.time) return null;
  
  // try exact match first
  const idx = hourly.time.findIndex(t => t === timeIso);
  if (idx >= 0) {
    return hourly[key]?.[idx];
  }
  
  // fallback to current time
  const now = new Date().toISOString().slice(0,16);
  const ni = hourly.time.findIndex(t => t >= now);
  if (ni >= 0) {
    return hourly[key]?.[ni];
  }
  
  return hourly[key]?.[0];
}

function weekdayOf(iso) {
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'short' });
}

function formatShortDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatLocalTime(iso, opts = {}) {
  const defaultOpts = { hour: '2-digit', minute: '2-digit' };
  return new Date(iso).toLocaleString(undefined, { ...defaultOpts, ...opts });
}

/* --- mock data for testing --- */
function useMock() {
  console.log('using mock data');
  
  // create some fake data
  const now = new Date();
  const mockTimes = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date();
    d.setDate(now.getDate() + i);
    mockTimes.push(d.toISOString().slice(0,10));
  }
  
  const MOCK = {
    meta: { place: 'Tbilisi', country: 'GE' },
    current: { 
      temperature: 22, 
      windspeed: 3.5, 
      weathercode: 3, 
      time: now.toISOString().slice(0,16) 
    },
    daily: {
      time: mockTimes,
      temperature_2m_max: [22,20,19,23,24,21,20],
      temperature_2m_min: [14,13,12,15,16,15,13],
      weathercode: [3,61,61,0,0,71,95],
      sunrise: mockTimes.map(() => now.toISOString()),
      sunset: mockTimes.map(() => now.toISOString())
    },
    hourly: {
      time: Array.from({length: 48}, (_, i) => {
        const d = new Date(now.getTime() + i * 3600000);
        return d.toISOString().slice(0,16);
      }),
      temperature_2m: Array.from({length: 48}, (_, i) => 15 + Math.round(7 * Math.sin(i/6))),
      relativehumidity_2m: Array.from({length: 48}, () => 60 + Math.round(Math.random() * 20)),
      windspeed_10m: Array.from({length: 48}, () => 2 + Math.round(Math.random() * 5))
    }
  };
  
  window.__lastResponse = MOCK;
  renderAll(MOCK);
}

// helper for mock dates
function getDayISO(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0,10);
}
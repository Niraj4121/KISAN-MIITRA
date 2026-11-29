/**
 * KisanMitra — Hyperlocal Climate & Crop Decision Support
 * Plain vanilla JS (no framework, no build step).
 * Privacy: No browser GPS, no Aadhaar, no personal data stored or transmitted.
 */

'use strict';

/* ==========================================================================
   1. TUNABLE ADVISORY THRESHOLDS CONFIG
   Adjust these values to match local crop varieties and extension guidelines.
   ========================================================================== */
const ADVISORY_THRESHOLDS = {
  // Spray & Irrigation (48-hour lookahead)
  sprayWindowHours: 48,
  sprayTotalRainRedMm: 4.0,     // Cumulative rain >= 4.0 mm in 48h -> RED (washout risk)
  sprayHourlyRainRedMm: 1.5,    // Any single hour >= 1.5 mm -> RED
  sprayProbRedPct: 65,          // Rain probability >= 65% with measurable rain -> RED
  sprayWindRedKmh: 40,          // Strong gusts >= 40 km/h cause severe spray drift -> RED
  sprayTotalRainAmberMm: 1.0,   // Cumulative rain 1.0 - 4.0 mm -> AMBER
  sprayProbAmberPct: 35,        // Rain probability >= 35% -> AMBER
  sprayWindAmberKmh: 28,        // Breezy gusts 28 - 40 km/h -> AMBER (spray early morning)

  // Smart Sowing (Open-Meteo topsoil volumetric water content 0-1 cm, m3/m3)
  soilOptimalMin: 0.16,         // 0.16 - 0.36 m3/m3 ideal germination moisture -> GREEN
  soilOptimalMax: 0.36,
  soilDryAmberMin: 0.10,        // 0.10 - 0.16 m3/m3 dry borderline -> AMBER; < 0.10 -> RED
  soilWetAmberMax: 0.42,        // 0.36 - 0.42 m3/m3 wet borderline -> AMBER; > 0.42 -> RED
  sowingHeavyRain24hMm: 15.0,   // Heavy rain >= 15 mm in next 24h risks seed washout -> AMBER

  // Harvest Timing (72-hour / 3-day lookahead)
  harvestWindowHours: 72,
  harvestDaysLookahead: 3,
  heatwaveRedTempC: 39.0,       // Peak temp >= 39°C -> RED heatwave warning
  heatAmberTempC: 35.0,         // Peak temp 35-39°C -> AMBER heat stress caution
  harvestWindAmberKmh: 40,      // Strong gusts >= 40 km/h -> AMBER lodging/drying caution
  hailStormWeatherCodes: [95, 96, 99], // WMO thunderstorm & hail codes -> RED
  heavyRainWeatherCodes: [63, 65, 66, 67, 81, 82] // Heavy rain codes -> AMBER
};

const STORAGE_KEY = 'kisanmitra_last_advisory_v1';
const PIN_CACHE_KEY = 'kisanmitra_pincode_cache_v1';
const ADVISORY_CACHE_NAME = 'kisanmitra-advisory-v1';
const ADVISORY_SNAPSHOT_URL = './__cached_advisory__.json';

/* ==========================================================================
   2. MULTILINGUAL COPY (English / Marathi / Hindi — Text Only)
   ========================================================================== */
const I18N = {
  en: {
    statusLabels: { green: 'GREEN • GO', amber: 'AMBER • CAUTION', red: 'RED • WAIT' },
    sevenDayTitle: '7-Day Cached Forecast',
    cachedBadge: 'Saved offline',
    shareHeading: 'Share plain-text alert (works on basic phones)',
    smsBtn: 'Send as SMS',
    waBtn: 'Send on WhatsApp',
    copyBtn: 'Copy Text',
    copiedBtn: 'Copied!',
    domains: {
      spray: 'Spray & Irrigation',
      sowing: 'Smart Sowing',
      harvest: 'Harvest Timing'
    },
    spray: {
      redRainTitle: 'Wait, do not spray',
      redRainReason: (mm, prob) =>
        `Significant rain (${mm.toFixed(1)} mm, up to ${prob}% chance) is forecast within 48 hours and can wash away fresh spray.`,
      redWindTitle: 'Wait, wind too strong to spray',
      redWindReason: (wind) =>
        `Wind gusts up to ${Math.round(wind)} km/h in the next 48 hours will drift pesticide away from crops.`,
      amberTitle: 'Caution: spray only in dry morning window',
      amberReason: (mm, prob, wind) =>
        `Borderline conditions in next 48h (${mm.toFixed(1)} mm rain, ${prob}% chance, gusts ${Math.round(wind)} km/h).`,
      greenTitle: 'Safe to spray and schedule light irrigation',
      greenReason: (mm, wind) =>
        `Clear 48-hour window (${mm.toFixed(1)} mm expected rain, gusts ${Math.round(wind)} km/h).`
    },
    sowing: {
      greenTitle: 'Good window — sow now',
      greenReason: (pct) =>
        `Top-soil moisture is optimal (${pct}%) for even seed germination.`,
      amberDryTitle: 'Wait or pre-irrigate before sowing',
      amberDryReason: (pct) =>
        `Top-soil moisture is slightly low (${pct}%). Irrigate lightly before sowing.`,
      amberWetTitle: 'Let topsoil drain slightly before sowing',
      amberWetReason: (pct, rain24) =>
        `Soil is quite wet (${pct}% moisture, ${rain24.toFixed(1)} mm rain in 24h); wait 1–2 days to prevent rot.`,
      redDryTitle: 'Wait — soil too dry to sow',
      redDryReason: (pct) =>
        `Top-soil moisture is very low (${pct}%). Wait for rain or irrigate first.`,
      redWetTitle: 'Wait — waterlogged soil risk',
      redWetReason: (pct) =>
        `Top-soil is saturated (${pct}%). Delay sowing until excess water drains.`
    },
    harvest: {
      redStormTitle: 'Urgent: harvest or cover produce now',
      redStormReason: (maxT) =>
        `Thunderstorm or hailstorm weather codes appear in the next 72 hours (peak ${Math.round(maxT)}°C).`,
      redHeatTitle: 'Heatwave alert — harvest early morning',
      redHeatReason: (maxT) =>
        `Peak temperature reaches ${Math.round(maxT)}°C in the next 72 hours; avoid midday field work and protect grain.`,
      amberRainTitle: 'Plan dry cover — rain likely in 72h',
      amberRainReason: (rain72) =>
        `Moderate to heavy rain (${rain72.toFixed(1)} mm) expected in the next 3 days; dry and store cut crop promptly.`,
      amberHeatTitle: 'Caution: warm afternoon window in 72h',
      amberHeatReason: (maxT, wind) =>
        `Temperatures reach ${Math.round(maxT)}°C with gusts up to ${Math.round(wind)} km/h; harvest in cooler morning hours.`,
      greenTitle: 'Favorable 72-hour harvest window',
      greenReason: (maxT) =>
        `No hailstorms or extreme heatwave in the next 72 hours (max ${Math.round(maxT)}°C).`
    }
  },
  mr: {
    statusLabels: { green: 'हिरवा • सुरक्षित', amber: 'पिवळा • सावध', red: 'लाल • थांबा' },
    sevenDayTitle: '७ दिवसांचा ऑफलाइन अंदाज',
    cachedBadge: 'ऑफलाइन जतन',
    shareHeading: 'साध्या फोनसाठी मजकूर पाठवा',
    smsBtn: 'SMS पाठवा',
    waBtn: 'WhatsApp वर पाठवा',
    copyBtn: 'मजकूर कॉपी करा',
    copiedBtn: 'कॉपी केले!',
    domains: {
      spray: 'फवारणी व सिंचन',
      sowing: 'स्मार्ट पेरणी',
      harvest: 'कापणीची वेळ'
    },
    spray: {
      redRainTitle: 'थांबा, फवारणी करू नका',
      redRainReason: (mm, prob) =>
        `पुढील ४८ तासांत पावसाचा अंदाज आहे (${mm.toFixed(1)} मिमी, ${prob}% शक्यता) — फवारणी वाहून जाऊ शकते.`,
      redWindTitle: 'थांबा, जोरदार वारे आहेत',
      redWindReason: (wind) =>
        `पुढील ४८ तासांत वाऱ्याचा वेग ${Math.round(wind)} किमी/तास पर्यंत राहील; फवारणी वाया जाईल.`,
      amberTitle: 'सावध: फक्त सकाळच्या कोरड्या वेळेत फवारणी करा',
      amberReason: (mm, prob, wind) =>
        `पुढील ४८ तासांत मध्यम धोका (${mm.toFixed(1)} मिमी पाऊस, ${prob}% शक्यता, वारा ${Math.round(wind)} किमी/तास).`,
      greenTitle: 'फवारणी व हलक्या सिंचनासाठी सुरक्षित वेळ',
      greenReason: (mm, wind) =>
        `पुढील ४८ तास हवामान स्वच्छ आहे (${mm.toFixed(1)} मिमी पाऊस, वारा ${Math.round(wind)} किमी/तास).`
    },
    sowing: {
      greenTitle: 'पेरणीसाठी उत्तम वेळ — पेरणी करा',
      greenReason: (pct) =>
        `जमिनीच्या वरच्या थरात पुरेशी ओल आहे (${pct}%), उगवण चांगली होईल.`,
      amberDryTitle: 'पेरणीपूर्वी हलके पाणी द्या किंवा थांबा',
      amberDryReason: (pct) =>
        `मातीतील ओलावा थोडा कमी आहे (${pct}%). पेरणीआधी ओल तपासणे गरजेचे आहे.`,
      amberWetTitle: 'माती थोडी वाफसा येईपर्यंत १-२ दिवस थांबा',
      amberWetReason: (pct, rain24) =>
        `ओलावा जास्त आहे (${pct}%, २४ तासांत ${rain24.toFixed(1)} मिमी पाऊस); बियाणे कुजण्याचा धोका टाळा.`,
      redDryTitle: 'थांबा — जमीन खूप कोरडी आहे',
      redDryReason: (pct) =>
        `मातीतील ओलावा अत्यल्प आहे (${pct}%). पाऊस किंवा सिंचनानंतरच पेरणी करा.`,
      redWetTitle: 'थांबा — शेतात पाणी साचण्याचा धोका',
      redWetReason: (pct) =>
        `जमिनीत जास्त ओल आहे (${pct}%). अतिरिक्त पाणी निघून गेल्यावर पेरणी करा.`
    },
    harvest: {
      redStormTitle: 'तातडीचे: कापणी पूर्ण करा किंवा पीक झाका',
      redStormReason: (maxT) =>
        `पुढील ७२ तासांत वादळ किंवा गारपिटीचा इशारा आहे (कमाल तापमान ${Math.round(maxT)}°C).`,
      redHeatTitle: 'उष्णतेची लाट — सकाळी लवकर कापणी करा',
      redHeatReason: (maxT) =>
        `पुढील ७२ तासांत तापमान ${Math.round(maxT)}°C पर्यंत जाईल; दुपारचे काम टाळा व धान्य सावलीत ठेवा.`,
      amberRainTitle: 'सावध: ७२ तासांत पावसाची शक्यता',
      amberRainReason: (rain72) =>
        `पुढील ३ दिवसांत ${rain72.toFixed(1)} मिमी पाऊस होऊ शकतो; कापलेले पीक सुरक्षित ठिकाणी ठेवा.`,
      amberHeatTitle: 'सावध: दुपारचे उष्ण हवामान',
      amberHeatReason: (maxT, wind) =>
        `तापमान ${Math.round(maxT)}°C आणि वारा ${Math.round(wind)} किमी/तास राहील; सकाळी कापणी करा.`,
      greenTitle: 'कापणीसाठी ७२ तासांची अनुकूल वेळ',
      greenReason: (maxT) =>
        `पुढील ७२ तासांत गारपीट किंवा अतिउष्णतेचा धोका नाही (कमाल ${Math.round(maxT)}°C).`
    }
  },
  hi: {
    statusLabels: { green: 'हरा • सुरक्षित', amber: 'पीला • सावधान', red: 'लाल • रुकें' },
    sevenDayTitle: '7 दिन का ऑफ़लाइन पूर्वानुमान',
    cachedBadge: 'ऑफ़लाइन सहेजा गया',
    shareHeading: 'सामान्य फ़ोन के लिए संदेश भेजें',
    smsBtn: 'SMS भेजें',
    waBtn: 'WhatsApp पर भेजें',
    copyBtn: 'टेक्स्ट कॉपी करें',
    copiedBtn: 'कॉपी हो गया!',
    domains: {
      spray: 'छिड़काव व सिंचाई',
      sowing: 'स्मार्ट बुवाई',
      harvest: 'कटाई का समय'
    },
    spray: {
      redRainTitle: 'रुकें, अभी छिड़काव न करें',
      redRainReason: (mm, prob) =>
        `अगले 48 घंटों में बारिश की संभावना है (${mm.toFixed(1)} मिमी, ${prob}% संभावना) — दवा धुल सकती है।`,
      redWindTitle: 'रुकें, तेज़ हवा चल रही है',
      redWindReason: (wind) =>
        `अगले 48 घंटों में हवा ${Math.round(wind)} किमी/घंटा तक रहेगी; छिड़काव बेकार हो सकता है।`,
      amberTitle: 'सावधान: सुबह शांत मौसम में ही छिड़काव करें',
      amberReason: (mm, prob, wind) =>
        `अगले 48 घंटों में हल्का जोखिम (${mm.toFixed(1)} मिमी बारिश, ${prob}% संभावना, हवा ${Math.round(wind)} किमी/घंटा)।`,
      greenTitle: 'छिड़काव और हल्की सिंचाई के लिए सुरक्षित समय',
      greenReason: (mm, wind) =>
        `अगले 48 घंटे मौसम साफ़ है (${mm.toFixed(1)} मिमी बारिश, हवा ${Math.round(wind)} किमी/घंटा)।`
    },
    sowing: {
      greenTitle: 'बुवाई का सही समय — अभी बुवाई करें',
      greenReason: (pct) =>
        `मिट्टी की ऊपरी परत में नमी सही है (${pct}%), अंकुरण अच्छा होगा।`,
      amberDryTitle: 'बुवाई से पहले हल्की सिंचाई करें या रुकें',
      amberDryReason: (pct) =>
        `मिट्टी में नमी थोड़ी कम है (${pct}%)। बुवाई से पहले नमी बढ़ाएँ।`,
      amberWetTitle: '1-2 दिन मिट्टी सूखने दें, फिर बुवाई करें',
      amberWetReason: (pct, rain24) =>
        `मिट्टी काफी गीली है (${pct}% नमी, 24 घंटे में ${rain24.toFixed(1)} मिमी बारिश); बीज सड़ने से बचाएँ।`,
      redDryTitle: 'रुकें — मिट्टी बहुत सूखी है',
      redDryReason: (pct) =>
        `मिट्टी में नमी बहुत कम है (${pct}%)। बारिश या सिंचाई के बाद ही बुवाई करें।`,
      redWetTitle: 'रुकें — जलभराव का खतरा',
      redWetReason: (pct) =>
        `मिट्टी में अत्यधिक पानी है (${pct}%)। पानी निकलने तक बुवाई टालें।`
    },
    harvest: {
      redStormTitle: 'तुरंत कदम: फसल काटें या ढकें',
      redStormReason: (maxT) =>
        `अगले 72 घंटों में आंधी या ओलावृष्टि के संकेत हैं (अधिकतम ${Math.round(maxT)}°C)।`,
      redHeatTitle: 'लू की चेतावनी — सुबह जल्दी कटाई करें',
      redHeatReason: (maxT) =>
        `अगले 72 घंटों में तापमान ${Math.round(maxT)}°C तक जाएगा; दोपहर में काम न करें।`,
      amberRainTitle: 'सावधान: 72 घंटों में बारिश संभव',
      amberRainReason: (rain72) =>
        `अगले 3 दिनों में ${rain72.toFixed(1)} मिमी बारिश हो सकती है; कटी फसल सुरक्षित रखें।`,
      amberHeatTitle: 'सावधान: दोपहर में तेज़ गर्मी',
      amberHeatReason: (maxT, wind) =>
        `तापमान ${Math.round(maxT)}°C और हवा ${Math.round(wind)} किमी/घंटा रहेगी; सुबह कटाई करें।`,
      greenTitle: 'कटाई के लिए 72 घंटे का अनुकूल समय',
      greenReason: (maxT) =>
        `अगले 72 घंटों में ओलावृष्टि या लू का खतरा नहीं है (अधिकतम ${Math.round(maxT)}°C)।`
    }
  }
};

/* ==========================================================================
   3. STATE & DOM REFERENCES
   ========================================================================== */
const state = {
  lang: 'en',
  advisory: null, // { query, place, forecast, fetchedAt }
  isOfflineFallback: false
};

const els = {
  form: document.getElementById('advisory-form'),
  input: document.getElementById('location-input'),
  fetchBtn: document.getElementById('fetch-advisory-btn'),
  langButtons: document.querySelectorAll('.lang-btn'),
  sampleChips: document.querySelectorAll('.sample-chip'),
  offlineBanner: document.getElementById('offline-banner'),
  offlineBannerText: document.getElementById('offline-banner-text'),
  demoStatus: document.getElementById('demo-status'),
  locationMeta: document.getElementById('location-meta'),
  resolvedPlaceName: document.getElementById('resolved-place-name'),
  resolvedCoords: document.getElementById('resolved-coords'),
  metricTemp: document.getElementById('metric-temp'),
  metricRain: document.getElementById('metric-rain'),
  metricSoil: document.getElementById('metric-soil'),
  metricWind: document.getElementById('metric-wind'),
  actionCardsGrid: document.getElementById('action-cards-grid'),
  sevenDayWrap: document.getElementById('seven-day-wrap'),
  sevenDayTitle: document.getElementById('seven-day-title'),
  cacheSyncBadge: document.getElementById('cache-sync-badge'),
  sevenDayStrip: document.getElementById('seven-day-strip'),
  shareBar: document.getElementById('share-bar'),
  shareHeading: document.getElementById('share-heading'),
  smsShareLink: document.getElementById('sms-share-link'),
  whatsappShareLink: document.getElementById('whatsapp-share-link'),
  copyAdvisoryBtn: document.getElementById('copy-advisory-btn'),
  installBtn: document.getElementById('install-app-btn'),
  heroInstallBtn: document.getElementById('hero-install-btn'),
  installStatusMsg: document.getElementById('install-status-msg')
};

/* ==========================================================================
   4. PLACE RESOLUTION (India Post Pin-Code API + Open-Meteo Geocoding)
   ========================================================================== */
async function fetchJsonWithTimeout(url, timeoutMs = 25000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function getCachedPinPlace(pin) {
  try {
    const map = JSON.parse(localStorage.getItem(PIN_CACHE_KEY) || '{}');
    return map[pin] || null;
  } catch (_err) {
    return null;
  }
}

function saveCachedPinPlace(pin, placeObj) {
  try {
    const map = JSON.parse(localStorage.getItem(PIN_CACHE_KEY) || '{}');
    map[pin] = placeObj;
    localStorage.setItem(PIN_CACHE_KEY, JSON.stringify(map));
  } catch (_err) {
    // Ignore storage errors
  }
}

async function geocodeOpenMeteo(placeQuery, preferredState = '') {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    placeQuery
  )}&count=8&language=en&format=json`;
  const data = await fetchJsonWithTimeout(url);
  if (!data || !Array.isArray(data.results) || data.results.length === 0) {
    return null;
  }

  const indiaResults = data.results.filter((r) => r.country_code === 'IN');
  const pool = indiaResults.length > 0 ? indiaResults : data.results;

  if (preferredState) {
    const stateMatch = pool.find(
      (r) => r.admin1 && r.admin1.toLowerCase() === preferredState.toLowerCase()
    );
    if (stateMatch) return stateMatch;
  }

  return pool[0];
}

function cleanPlaceCandidate(raw) {
  if (!raw || raw === 'NA') return '';
  return raw.replace(/\([^)]*\)/g, '').replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
}

async function resolveLocation(rawInput) {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length < 2) {
    throw new Error('Please enter a village name or a 6-digit Indian pin-code.');
  }

  const isPincode = /^\d{6}$/.test(trimmed);

  if (isPincode) {
    const cachedPlace = getCachedPinPlace(trimmed);
    if (cachedPlace) {
      return cachedPlace;
    }

    const pinUrl = `https://api.postalpincode.in/pincode/${trimmed}`;
    const pinData = await fetchJsonWithTimeout(pinUrl, 25000);
    const entry = Array.isArray(pinData) ? pinData[0] : null;

    if (!entry || entry.Status !== 'Success' || !Array.isArray(entry.PostOffice) || entry.PostOffice.length === 0) {
      throw new Error(`Pin-code ${trimmed} was not found. Please verify the 6 digits or enter the village/taluka name.`);
    }

    const primaryPO = entry.PostOffice[0];
    const stateName = primaryPO.State || '';
    const district = cleanPlaceCandidate(primaryPO.District);
    const block = cleanPlaceCandidate(primaryPO.Block);

    const rawCandidates = [
      cleanPlaceCandidate(primaryPO.Name),
      block,
      ...entry.PostOffice.slice(1, 4).map((po) => cleanPlaceCandidate(po.Name)),
      district
    ];

    const candidates = [...new Set(rawCandidates.filter((c) => c && c.length >= 3))];

    let geoHit = null;
    for (const candidate of candidates) {
      geoHit = await geocodeOpenMeteo(candidate, stateName);
      if (geoHit) break;
    }

    if (!geoHit) {
      throw new Error(
        `Resolved pin-code ${trimmed} to ${district || stateName}, but coordinates could not be matched. Try entering "${district || block}".`
      );
    }

    const displayLabel = [
      block && block !== district ? block : cleanPlaceCandidate(primaryPO.Name),
      district,
      stateName
    ]
      .filter(Boolean)
      .join(', ');

    const resolvedPlace = {
      query: trimmed,
      pincode: trimmed,
      displayName: `${displayLabel} (PIN ${trimmed})`,
      latitude: geoHit.latitude,
      longitude: geoHit.longitude,
      elevation: geoHit.elevation
    };
    saveCachedPinPlace(trimmed, resolvedPlace);
    return resolvedPlace;
  }

  const geoHit = await geocodeOpenMeteo(trimmed);
  if (!geoHit) {
    throw new Error(`Could not find "${trimmed}". Try a nearby town name or a 6-digit Indian pin-code.`);
  }

  const parts = [geoHit.name, geoHit.admin2, geoHit.admin1, geoHit.country].filter(Boolean);
  const uniqueParts = parts.filter((part, idx) => idx === 0 || part !== parts[idx - 1]);

  return {
    query: trimmed,
    pincode: null,
    displayName: uniqueParts.join(', '),
    latitude: geoHit.latitude,
    longitude: geoHit.longitude,
    elevation: geoHit.elevation
  };
}

async function fetchOpenMeteoForecast(lat, lon) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&hourly=precipitation,precipitation_probability,temperature_2m,soil_moisture_0_to_1cm,wind_gusts_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum` +
    `&timezone=auto&forecast_days=7`;
  return await fetchJsonWithTimeout(url);
}

/* ==========================================================================
   5. ADVISORY RULES ENGINE (Evaluates Open-Meteo data against thresholds)
   ========================================================================== */
function findCurrentHourIndex(hourlyTimes) {
  if (!Array.isArray(hourlyTimes) || hourlyTimes.length === 0) return 0;
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const localPrefix = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours()
  )}`;
  const exactIdx = hourlyTimes.findIndex((t) => t.startsWith(localPrefix));
  if (exactIdx !== -1) return exactIdx;

  let bestIdx = 0;
  let bestDiff = Infinity;
  const nowMs = Date.now();
  for (let i = 0; i < Math.min(hourlyTimes.length, 48); i++) {
    const diff = Math.abs(Date.parse(hourlyTimes[i]) - nowMs);
    if (!Number.isNaN(diff) && diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function summarizeForecast(forecast) {
  const h = forecast.hourly;
  const d = forecast.daily;
  const startIdx = findCurrentHourIndex(h.time);

  const slice48 = (arr) =>
    (arr || []).slice(startIdx, startIdx + ADVISORY_THRESHOLDS.sprayWindowHours).map((v) => Number(v) || 0);
  const slice24 = (arr) => (arr || []).slice(startIdx, startIdx + 24).map((v) => Number(v) || 0);
  const slice72 = (arr) =>
    (arr || []).slice(startIdx, startIdx + ADVISORY_THRESHOLDS.harvestWindowHours).map((v) => Number(v) || 0);

  const rain48 = slice48(h.precipitation);
  const prob48 = slice48(h.precipitation_probability);
  const wind48 = slice48(h.wind_gusts_10m);

  const rain24Total = slice24(h.precipitation).reduce((a, b) => a + b, 0);
  const rain48Total = rain48.reduce((a, b) => a + b, 0);
  const maxHourlyRain48 = Math.max(0, ...rain48);
  const maxProb48 = Math.max(0, ...prob48);
  const maxWind48 = Math.max(0, ...wind48);

  const tempNow = Number(h.temperature_2m?.[startIdx] ?? 0);
  const soilMoistureRaw = Number(h.soil_moisture_0_to_1cm?.[startIdx] ?? 0.2);
  const soilMoisturePct = Math.round(soilMoistureRaw * 100);

  const temp72 = slice72(h.temperature_2m);
  const wind72 = slice72(h.wind_gusts_10m);
  const maxTemp72 = Math.max(tempNow, ...temp72);
  const maxWind72 = Math.max(0, ...wind72);

  const daysAhead = ADVISORY_THRESHOLDS.harvestDaysLookahead;
  const dailyCodes72 = (d.weather_code || []).slice(0, daysAhead).map(Number);
  const rain72Total = (d.precipitation_sum || [])
    .slice(0, daysAhead)
    .reduce((acc, v) => acc + (Number(v) || 0), 0);

  return {
    tempNow,
    soilMoistureRaw,
    soilMoisturePct,
    rain24Total,
    rain48Total,
    maxHourlyRain48,
    maxProb48,
    maxWind48,
    maxTemp72,
    maxWind72,
    dailyCodes72,
    rain72Total
  };
}

function evaluateCards(summary, lang) {
  const copy = I18N[lang] || I18N.en;
  const T = ADVISORY_THRESHOLDS;

  // 1. Spray & Irrigation (48h)
  let sprayStatus = 'green';
  let sprayInstruction = copy.spray.greenTitle;
  let sprayReason = copy.spray.greenReason(summary.rain48Total, summary.maxWind48);

  const hasRedRain =
    summary.rain48Total >= T.sprayTotalRainRedMm ||
    summary.maxHourlyRain48 >= T.sprayHourlyRainRedMm ||
    (summary.maxProb48 >= T.sprayProbRedPct && summary.rain48Total >= 0.5);

  if (hasRedRain) {
    sprayStatus = 'red';
    sprayInstruction = copy.spray.redRainTitle;
    sprayReason = copy.spray.redRainReason(summary.rain48Total, summary.maxProb48);
  } else if (summary.maxWind48 >= T.sprayWindRedKmh) {
    sprayStatus = 'red';
    sprayInstruction = copy.spray.redWindTitle;
    sprayReason = copy.spray.redWindReason(summary.maxWind48);
  } else if (
    summary.rain48Total >= T.sprayTotalRainAmberMm ||
    summary.maxProb48 >= T.sprayProbAmberPct ||
    summary.maxWind48 >= T.sprayWindAmberKmh
  ) {
    sprayStatus = 'amber';
    sprayInstruction = copy.spray.amberTitle;
    sprayReason = copy.spray.amberReason(summary.rain48Total, summary.maxProb48, summary.maxWind48);
  }

  // 2. Smart Sowing (Soil Moisture 0-1 cm)
  let sowingStatus = 'green';
  let sowingInstruction = copy.sowing.greenTitle;
  let sowingReason = copy.sowing.greenReason(summary.soilMoisturePct);

  if (summary.soilMoistureRaw < T.soilDryAmberMin) {
    sowingStatus = 'red';
    sowingInstruction = copy.sowing.redDryTitle;
    sowingReason = copy.sowing.redDryReason(summary.soilMoisturePct);
  } else if (summary.soilMoistureRaw > T.soilWetAmberMax) {
    sowingStatus = 'red';
    sowingInstruction = copy.sowing.redWetTitle;
    sowingReason = copy.sowing.redWetReason(summary.soilMoisturePct);
  } else if (summary.soilMoistureRaw < T.soilOptimalMin) {
    sowingStatus = 'amber';
    sowingInstruction = copy.sowing.amberDryTitle;
    sowingReason = copy.sowing.amberDryReason(summary.soilMoisturePct);
  } else if (
    summary.soilMoistureRaw > T.soilOptimalMax ||
    summary.rain24Total >= T.sowingHeavyRain24hMm
  ) {
    sowingStatus = 'amber';
    sowingInstruction = copy.sowing.amberWetTitle;
    sowingReason = copy.sowing.amberWetReason(summary.soilMoisturePct, summary.rain24Total);
  }

  // 3. Harvest Timing (72h Heatwave + Hail/Thunderstorm WMO codes)
  let harvestStatus = 'green';
  let harvestInstruction = copy.harvest.greenTitle;
  let harvestReason = copy.harvest.greenReason(summary.maxTemp72);

  const hasStormOrHail = summary.dailyCodes72.some((c) => T.hailStormWeatherCodes.includes(c));
  const hasHeavyRainCode = summary.dailyCodes72.some((c) => T.heavyRainWeatherCodes.includes(c));

  if (hasStormOrHail) {
    harvestStatus = 'red';
    harvestInstruction = copy.harvest.redStormTitle;
    harvestReason = copy.harvest.redStormReason(summary.maxTemp72);
  } else if (summary.maxTemp72 >= T.heatwaveRedTempC) {
    harvestStatus = 'red';
    harvestInstruction = copy.harvest.redHeatTitle;
    harvestReason = copy.harvest.redHeatReason(summary.maxTemp72);
  } else if (hasHeavyRainCode || summary.rain72Total >= 12) {
    harvestStatus = 'amber';
    harvestInstruction = copy.harvest.amberRainTitle;
    harvestReason = copy.harvest.amberRainReason(summary.rain72Total);
  } else if (summary.maxTemp72 >= T.heatAmberTempC || summary.maxWind72 >= T.harvestWindAmberKmh) {
    harvestStatus = 'amber';
    harvestInstruction = copy.harvest.amberHeatTitle;
    harvestReason = copy.harvest.amberHeatReason(summary.maxTemp72, summary.maxWind72);
  }

  return [
    {
      id: 'spray',
      domain: copy.domains.spray,
      status: sprayStatus,
      statusLabel: copy.statusLabels[sprayStatus],
      instruction: sprayInstruction,
      reason: sprayReason
    },
    {
      id: 'sowing',
      domain: copy.domains.sowing,
      status: sowingStatus,
      statusLabel: copy.statusLabels[sowingStatus],
      instruction: sowingInstruction,
      reason: sowingReason
    },
    {
      id: 'harvest',
      domain: copy.domains.harvest,
      status: harvestStatus,
      statusLabel: copy.statusLabels[harvestStatus],
      instruction: harvestInstruction,
      reason: harvestReason
    }
  ];
}

/* ==========================================================================
   6. RENDERING & SMS/WHATSAPP EXPORT (Text-only multilingual cards)
   ========================================================================== */
function statusIconSvg(status) {
  if (status === 'green') {
    return `<svg class="status-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>`;
  }
  if (status === 'amber') {
    return `<svg class="status-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>`;
  }
  return `<svg class="status-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5 13.59L15.59 17 12 13.41 8.41 17 7 15.59 10.59 12 7 8.41 8.41 7 12 10.59 15.59 7 17 8.41 13.41 12 17 15.59z"/></svg>`;
}

function describeWmoCode(code) {
  if (code === 0) return 'Clear';
  if (code <= 3) return 'Cloudy';
  if (code <= 48) return 'Fog';
  if (code <= 57) return 'Drizzle';
  if (code <= 67 || (code >= 80 && code <= 82)) return 'Rain';
  if (code >= 95) return 'Storm';
  return 'Mixed';
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildPlainTextAdvisory(place, cards, lang) {
  const header = `KisanMitra (${place.displayName})`;
  const lines = cards.map((c) => `• ${c.domain} [${c.statusLabel}]: ${c.instruction} — ${c.reason}`);
  const footer =
    lang === 'mr'
      ? 'योग्य निर्णय. योग्य वेळ.'
      : lang === 'hi'
        ? 'सही निर्णय. सही समय।'
        : 'Right Decision. Right Time.';
  return `${header}\n${lines.join('\n')}\n${footer}`;
}

function renderAdvisory() {
  if (!state.advisory) return;
  const { place, forecast } = state.advisory;
  const copy = I18N[state.lang] || I18N.en;
  const summary = summarizeForecast(forecast);
  const cards = evaluateCards(summary, state.lang);

  // Meta strip
  els.resolvedPlaceName.textContent = place.displayName;
  els.resolvedCoords.textContent = `(${place.latitude.toFixed(2)}°N, ${place.longitude.toFixed(2)}°E)`;
  els.metricTemp.textContent = `${summary.tempNow.toFixed(1)}°C`;
  els.metricRain.textContent = `${summary.rain48Total.toFixed(1)} mm (${summary.maxProb48}%)`;
  els.metricSoil.textContent = `${summary.soilMoistureRaw.toFixed(2)} m³/m³ (${summary.soilMoisturePct}%)`;
  els.metricWind.textContent = `${Math.round(summary.maxWind72)} km/h`;
  els.locationMeta.hidden = false;

  // Render 3 Action Cards (Text only — no audio buttons)
  els.actionCardsGrid.innerHTML = cards
    .map(
      (c) => `
      <article class="action-card status-${c.status}" data-card-id="${c.id}">
        <div>
          <div class="action-card-top">
            <span class="action-domain">${escapeHtml(c.domain)}</span>
            <span class="status-pill ${c.status}">
              ${statusIconSvg(c.status)}
              <span>${escapeHtml(c.statusLabel)}</span>
            </span>
          </div>
          <p class="action-instruction">${escapeHtml(c.instruction)}</p>
          <p class="action-reason">${escapeHtml(c.reason)}</p>
        </div>
      </article>
    `
    )
    .join('');

  // Render 7-Day Cached Forecast Strip
  const d = forecast.daily;
  if (Array.isArray(d?.time)) {
    els.sevenDayTitle.textContent = copy.sevenDayTitle;
    els.cacheSyncBadge.textContent = copy.cachedBadge;
    els.sevenDayStrip.innerHTML = d.time
      .slice(0, 7)
      .map((dateStr, idx) => {
        const dateObj = new Date(`${dateStr}T00:00:00`);
        const dayLabel = Number.isNaN(dateObj.getTime())
          ? dateStr
          : dateObj.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
        const tMax = Math.round(Number(d.temperature_2m_max?.[idx] ?? 0));
        const tMin = Math.round(Number(d.temperature_2m_min?.[idx] ?? 0));
        const rain = Number(d.precipitation_sum?.[idx] ?? 0).toFixed(1);
        const cond = describeWmoCode(Number(d.weather_code?.[idx] ?? 0));
        return `
          <div class="day-tile">
            <span class="day-name">${escapeHtml(dayLabel)}</span>
            <span>${escapeHtml(cond)} • ${tMin}°–${tMax}°C</span>
            <span class="day-rain">Rain: ${rain} mm</span>
          </div>
        `;
      })
      .join('');
    els.sevenDayWrap.hidden = false;
  }

  // Update SMS / WhatsApp Share links
  const plainText = buildPlainTextAdvisory(place, cards, state.lang);
  const encoded = encodeURIComponent(plainText);
  els.shareHeading.textContent = copy.shareHeading;
  els.smsShareLink.textContent = `💬 ${copy.smsBtn}`;
  els.smsShareLink.href = `sms:?body=${encoded}`;
  els.whatsappShareLink.textContent = `📲 ${copy.waBtn}`;
  els.whatsappShareLink.href = `https://wa.me/?text=${encoded}`;
  els.copyAdvisoryBtn.textContent = `📋 ${copy.copyBtn}`;
  els.copyAdvisoryBtn.dataset.copyText = plainText;
  els.shareBar.hidden = false;

  updateOfflineBanner();
}

/* ==========================================================================
   7. OFFLINE CACHE (localStorage + Service Worker Cache Storage)
   ========================================================================== */
function formatTimeAgo(timestampMs) {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function updateOfflineBanner() {
  const showOffline = state.advisory && (state.isOfflineFallback || !navigator.onLine);
  if (!showOffline) {
    els.offlineBanner.hidden = true;
    return;
  }
  const ago = formatTimeAgo(state.advisory.fetchedAt);
  els.offlineBannerText.textContent = `Offline: showing saved advisory (updated ${ago})`;
  els.offlineBanner.hidden = false;
}

async function persistAdvisoryCache(advisoryPayload) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(advisoryPayload));
  } catch (_err) {
    // Ignore quota errors
  }

  if ('caches' in window) {
    try {
      const cache = await caches.open(ADVISORY_CACHE_NAME);
      await cache.put(
        ADVISORY_SNAPSHOT_URL,
        new Response(JSON.stringify(advisoryPayload), {
          headers: { 'Content-Type': 'application/json' }
        })
      );
    } catch (_err) {
      // Ignore Cache API errors
    }
  }

  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({
      type: 'CACHE_ADVISORY',
      payload: advisoryPayload
    });
  }
}

async function loadCachedAdvisory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.place && parsed.forecast) return parsed;
    }
  } catch (_err) {
    // Fallback to SW cache below
  }

  if ('caches' in window) {
    try {
      const match = await caches.match(ADVISORY_SNAPSHOT_URL);
      if (match) {
        const parsed = await match.json();
        if (parsed && parsed.place && parsed.forecast) return parsed;
      }
    } catch (_err) {
      return null;
    }
  }

  return null;
}

/* ==========================================================================
   8. MAIN ORCHESTRATOR & ERROR HANDLING
   ========================================================================== */
function setStatusBanner(message, isError = false) {
  if (!message) {
    els.demoStatus.hidden = true;
    els.demoStatus.textContent = '';
    els.demoStatus.className = 'banner banner-info';
    return;
  }
  els.demoStatus.textContent = message;
  els.demoStatus.className = isError ? 'banner banner-error' : 'banner banner-info';
  els.demoStatus.hidden = false;
}

async function runAdvisoryLookup(query) {
  setStatusBanner('Fetching hyperlocal forecast and soil moisture…', false);
  els.fetchBtn.disabled = true;

  if (!navigator.onLine) {
    const cached = await loadCachedAdvisory();
    els.fetchBtn.disabled = false;
    if (cached) {
      state.advisory = cached;
      state.isOfflineFallback = true;
      setStatusBanner('', false);
      renderAdvisory();
    } else {
      setStatusBanner('You are offline and no saved advisory is cached yet. Connect once to save a 7-day advisory.', true);
    }
    return;
  }

  try {
    const place = await resolveLocation(query);
    const forecast = await fetchOpenMeteoForecast(place.latitude, place.longitude);

    const payload = {
      query: query.trim(),
      place,
      forecast,
      fetchedAt: Date.now()
    };

    state.advisory = payload;
    state.isOfflineFallback = false;
    await persistAdvisoryCache(payload);
    setStatusBanner('', false);
    renderAdvisory();
  } catch (err) {
    const isNetworkError =
      err.name === 'AbortError' ||
      err instanceof TypeError ||
      /Failed to fetch|NetworkError|HTTP 5/i.test(err.message || '');

    if (isNetworkError) {
      const cached = await loadCachedAdvisory();
      if (cached) {
        state.advisory = cached;
        state.isOfflineFallback = true;
        setStatusBanner(
          'Live weather service could not be reached. Displaying your last saved advisory below.',
          false
        );
        renderAdvisory();
        els.fetchBtn.disabled = false;
        return;
      }
    }

    setStatusBanner(err.message || 'Unable to fetch advisory right now. Please try again.', true);
  } finally {
    els.fetchBtn.disabled = false;
  }
}

/* ==========================================================================
   9. PWA INSTALL, SERVICE WORKER, REVEAL & IMPACT COUNT-UP
   ========================================================================== */
let deferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
});

async function handleInstallClick() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    els.installStatusMsg.textContent =
      choice.outcome === 'accepted'
        ? 'KisanMitra is installing to your home screen for offline use.'
        : 'Install dismissed. You can install anytime from your browser menu.';
    els.installStatusMsg.hidden = false;
    deferredInstallPrompt = null;
    return;
  }

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  els.installStatusMsg.textContent = isStandalone
    ? 'KisanMitra is already running as an installed app.'
    : 'To install KisanMitra offline, open your browser menu and select "Install app" or "Add to Home Screen".';
  els.installStatusMsg.hidden = false;
}

function setupInstallButtons() {
  if (els.installBtn) {
    els.installBtn.addEventListener('click', handleInstallClick);
  }
  if (els.heroInstallBtn) {
    els.heroInstallBtn.addEventListener('click', () => {
      switchCompartment('demo');
      handleInstallClick();
    });
  }
}

/* ==========================================================================
   9B. COMPARTMENT ROUTING (Separate pages / compartments via hash & clicks)
   ========================================================================== */
const VALID_PAGES = ['home', 'demo', 'problem', 'solution', 'features', 'comparison', 'impact'];
let impactAnimated = false;

function animateImpactCounters() {
  if (impactAnimated) return;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const counters = document.querySelectorAll('.impact-number[data-count-target]');
  if (reducedMotion) {
    impactAnimated = true;
    return;
  }

  counters.forEach((el) => {
    const target = Number(el.dataset.countTarget || 0);
    const suffix = el.dataset.suffix || '';
    const duration = 800;
    const start = performance.now();

    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const val = Math.round(target * eased);
      el.textContent = `${val.toLocaleString('en-IN')}${suffix}`;
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  impactAnimated = true;
}

function switchCompartment(rawPage, updateHash = true) {
  const page = VALID_PAGES.includes(rawPage) ? rawPage : 'home';
  const sections = document.querySelectorAll('.page-compartment');
  const navLinks = document.querySelectorAll('.nav-pill[data-page-link]');

  sections.forEach((sec) => {
    const isTarget = sec.dataset.page === page;
    sec.hidden = !isTarget;
    sec.classList.toggle('is-active', isTarget);
  });

  navLinks.forEach((link) => {
    const isTarget = link.dataset.pageLink === page;
    link.classList.toggle('active', isTarget);
    if (isTarget) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  if (updateHash && window.location.hash !== `#${page}`) {
    history.replaceState(null, '', `#${page}`);
  }

  if (page === 'impact') {
    animateImpactCounters();
  }

  window.scrollTo({ top: 0, behavior: 'auto' });
}

function setupCompartmentRouting() {
  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-page-link]');
    if (!trigger) return;
    const targetPage = trigger.dataset.pageLink;
    if (!targetPage) return;
    event.preventDefault();
    switchCompartment(targetPage, true);
    if (targetPage === 'demo') {
      setTimeout(() => els.input?.focus({ preventScroll: true }), 60);
    }
  });

  window.addEventListener('hashchange', () => {
    const hashPage = window.location.hash.replace('#', '');
    switchCompartment(hashPage || 'home', false);
  });

  const initialHash = window.location.hash.replace('#', '');
  switchCompartment(initialHash || 'home', false);
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Silent fallback if SW registration fails in restricted environments
      });
    });
  }
}

function setupScrollRevealAndCounters() {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const revealItems = document.querySelectorAll('.reveal-on-scroll');
  const counters = document.querySelectorAll('.impact-number[data-count-target]');

  if (reducedMotion || !('IntersectionObserver' in window)) {
    revealItems.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1 }
  );
  revealItems.forEach((el) => revealObserver.observe(el));

  const animateCounter = (el) => {
    const target = Number(el.dataset.countTarget || 0);
    const suffix = el.dataset.suffix || '';
    const duration = 900;
    const start = performance.now();

    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const val = Math.round(target * eased);
      el.textContent = `${val.toLocaleString('en-IN')}${suffix}`;
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const counterObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          animateCounter(entry.target);
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.4 }
  );
  counters.forEach((el) => counterObserver.observe(el));
}

/* ==========================================================================
   10. INITIALIZATION
   ========================================================================== */
function init() {
  registerServiceWorker();
  setupCompartmentRouting();
  setupInstallButtons();
  setupScrollRevealAndCounters();

  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    runAdvisoryLookup(els.input.value);
  });

  els.sampleChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const query = chip.dataset.query || '';
      els.input.value = query;
      runAdvisoryLookup(query);
    });
  });

  els.langButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextLang = btn.dataset.lang || 'en';
      if (state.lang === nextLang) return;
      state.lang = nextLang;
      els.langButtons.forEach((b) => {
        const active = b.dataset.lang === nextLang;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderAdvisory();
    });
  });

  els.copyAdvisoryBtn.addEventListener('click', async () => {
    const text = els.copyAdvisoryBtn.dataset.copyText || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      const copy = I18N[state.lang] || I18N.en;
      els.copyAdvisoryBtn.textContent = `✅ ${copy.copiedBtn}`;
      setTimeout(() => {
        els.copyAdvisoryBtn.textContent = `📋 ${copy.copyBtn}`;
      }, 1800);
    } catch (_err) {
      setStatusBanner('Copy failed — please use the SMS or WhatsApp button.', false);
    }
  });

  window.addEventListener('offline', () => {
    state.isOfflineFallback = true;
    updateOfflineBanner();
  });

  window.addEventListener('online', () => {
    state.isOfflineFallback = false;
    updateOfflineBanner();
  });

  setInterval(updateOfflineBanner, 30000);

  (async () => {
    const cached = await loadCachedAdvisory();
    if (cached && !navigator.onLine) {
      state.advisory = cached;
      state.isOfflineFallback = true;
      els.input.value = cached.query || '412108';
      renderAdvisory();
      return;
    }
    if (cached) {
      state.advisory = cached;
      state.isOfflineFallback = false;
      renderAdvisory();
    }
    runAdvisoryLookup(els.input.value || '412108');
  })();
}

document.addEventListener('DOMContentLoaded', init);

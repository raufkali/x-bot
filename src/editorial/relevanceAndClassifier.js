/**
 * Context-Aware India Relevance Validator & Multi-Category Classifier
 *
 * Prevents foreign news (e.g., an airport lounge in Angola) from being accepted
 * simply because it appeared in an India-configured feed, and uses contextual
 * disambiguation so sports coaching (e.g., cricket coaching) is never misclassified
 * as competitive examinations or educational brain drain.
 */

import { INDIA_CATEGORIES } from './categories.js';

const INDIA_STRONG_TERMS = [
  'india', 'indian', 'indians', 'bharat', 'hindustan',
  'new delhi', 'delhi', 'mumbai', 'bengaluru', 'bangalore', 'chennai', 'kolkata',
  'hyderabad', 'pune', 'ahmedabad', 'jaipur', 'lucknow', 'patna', 'bhopal', 'indore',
  'surat', 'nagpur', 'kochi', 'thiruvananthapuram', 'guwahati', 'chandigarh', 'noida',
  'gurugram', 'gurgaon', 'visakhapatnam', 'coimbatore', 'vadodara', 'kanpur', 'varanasi',
  'srinagar', 'shimla', 'dehradun', 'ranchi', 'raipur', 'bhubaneswar', 'imphal', 'shillong',
  'maharashtra', 'uttar pradesh', 'tamil nadu', 'karnataka', 'kerala', 'gujarat', 'rajasthan',
  'bihar', 'west bengal', 'madhya pradesh', 'andhra pradesh', 'telangana', 'odisha', 'punjab',
  'haryana', 'assam', 'jharkhand', 'chhattisgarh', 'uttarakhand', 'himachal pradesh', 'goa',
  'sikkim', 'manipur', 'meghalaya', 'mizoram', 'nagaland', 'tripura', 'arunachal pradesh',
  'jammu', 'kashmir', 'ladakh', 'puducherry', 'lakshadweep', 'andaman',
  'lok sabha', 'rajya sabha', 'sansad', 'niti aayog', 'rbi', 'sebi', 'trai', 'irdai',
  'isro', 'drdo', 'csir', 'icmr', 'aiims', 'iit', 'iim', 'ncert', 'ugc', 'aicte', 'nta',
  'upsc', 'neet', 'jee', 'epfo', 'esic', 'nhai', 'fastag', 'npci', 'upi', 'aadhaar', 'digilocker',
  'gst', 'rupee', 'inr', 'crore', 'lakh', 'bjp', 'congress', 'aap', 'dmk', 'tmc', 'jdu', 'tdp',
  'modi', 'nirmala sitharaman', 'jaishankar', 'amit shah', 'rahul gandhi', 'yogi adityanath',
  'supreme court of india', 'election commission of india', 'comptroller and auditor general',
  'indian railways', 'vande bharat', 'air india', 'indigo', 'tata', 'reliance', 'infosys',
  'wipro', 'tcs', 'sbi', 'lic', 'bhel', 'ongc', 'ntpc', 'hal', 'bcci', 'ipl', 'pmay', 'mgnrega',
  'ayushman bharat', 'swachh bharat', 'panchayat', 'gram sabha', 'msp', 'kharif', 'rabi',
  'sensex', 'nifty', 'bse', 'nse', 'pib', 'mea', 'fssai', 'dgca', 'cpcb', 'ngts', 'cag'
];

const FOREIGN_ONLY_GEOGRAPHIES = [
  'angola', 'luanda', 'nigeria', 'lagos', 'kenya', 'nairobi', 'ghana', 'accra', 'ethiopia',
  'zimbabwe', 'namibia', 'zambia', 'mozambique', 'tanzania', 'uganda', 'morocco', 'algeria',
  'argentina', 'brazil', 'chile', 'peru', 'colombia', 'mexico', 'venezuela', 'ecuador',
  'bolivia', 'uruguay', 'paraguay', 'portugal', 'spain', 'madrid', 'barcelona', 'lisbon',
  'poland', 'warsaw', 'hungary', 'budapest', 'romania', 'bulgaria', 'greece', 'athens',
  'sweden', 'norway', 'finland', 'denmark', 'iceland', 'ireland', 'dublin', 'scotland',
  'wales', 'manchester', 'liverpool', 'birmingham', 'yorkshire', 'texas', 'florida',
  'california', 'ohio', 'michigan', 'illinois', 'alabama', 'kentucky', 'new jersey',
  'ontario', 'quebec', 'alberta', 'victoria', 'queensland', 'auckland', 'wellington',
  'peru', 'belgium', 'netherlands', 'switzerland', 'austria', 'czech', 'slovakia', 'croatia'
];

const LOW_VALUE_NOISE_PATTERNS = [
  /\b(horoscope|zodiac|tarot|astrology prediction|daily rashifal)\b/i,
  /\b(dream11|fantasy tips|betting odds|casino|satta matka|lottery result)\b/i,
  /\b(coupon code|promo code|flash sale|amazon deal|flipkart sale|best smartphones under)\b/i,
  /\b(viral video shows|netizens react|trolls slam|fans go gaga|spotted at airport|wardrobe malfunction)\b/i,
  /\b(box office collection day|ott release date|bigg boss|trailer review)\b/i,
  /\b(unverified rumor|rumoured to be dating|gossip)\b/i
];

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const INDIA_TERM_REGEXES = INDIA_STRONG_TERMS.map(term => new RegExp(`\\b${escapeRegex(term)}\\b`, 'i'));
const FOREIGN_GEO_REGEXES = FOREIGN_ONLY_GEOGRAPHIES.map(term => new RegExp(`\\b${escapeRegex(term)}\\b`, 'i'));

/**
 * Checks if text has a genuine, substantive connection to India.
 */
export function validateIndiaRelevance(candidate = {}) {
  const title = String(candidate.topic || candidate.title || '').trim();
  const context = String(candidate.context || candidate.description || candidate.snippet || '').trim();
  const combined = `${title} ${context}`.trim();

  if (!title || title.length < 18 || title.split(/\s+/).length < 4) {
    return {
      isRelevant: false,
      score: 0,
      matchedSignals: [],
      reason: 'Incomplete or too-short headline'
    };
  }

  // Reject trailing ellipsis fragments or broken headlines
  if (/(\.\.\.|…)$/.test(title) && title.split(/\s+/).length < 7) {
    return {
      isRelevant: false,
      score: 0,
      matchedSignals: [],
      reason: 'Truncated/incomplete headline'
    };
  }

  for (const noiseRe of LOW_VALUE_NOISE_PATTERNS) {
    if (noiseRe.test(combined)) {
      return {
        isRelevant: false,
        score: 0,
        matchedSignals: [],
        reason: 'Low-value promotional, entertainment gossip, or noise item'
      };
    }
  }

  const matchedTitleSignals = [];
  const matchedContextSignals = [];

  for (let i = 0; i < INDIA_STRONG_TERMS.length; i++) {
    const term = INDIA_STRONG_TERMS[i];
    const re = INDIA_TERM_REGEXES[i];
    if (re.test(title)) {
      matchedTitleSignals.push(term);
    } else if (re.test(context)) {
      matchedContextSignals.push(term);
    }
  }

  const foreignHits = [];
  for (let i = 0; i < FOREIGN_ONLY_GEOGRAPHIES.length; i++) {
    if (FOREIGN_GEO_REGEXES[i].test(title)) {
      foreignHits.push(FOREIGN_ONLY_GEOGRAPHIES[i]);
    }
  }

  const allIndiaMatches = [...matchedTitleSignals, ...matchedContextSignals];

  // Hard reject if headline is about a foreign geography with NO India tie in title or context
  if (foreignHits.length > 0 && allIndiaMatches.length === 0) {
    return {
      isRelevant: false,
      score: 0,
      matchedSignals: [],
      foreignSignals: foreignHits,
      reason: `Foreign story (${foreignHits.join(', ')}) with no documented India connection`
    };
  }

  // Reject if headline is about a foreign geography and India only appears superficially in a generic feed footer
  if (foreignHits.length > 0 && matchedTitleSignals.length === 0) {
    const substantiveLink = /\b(india|indian|new delhi|mea|rbi|rupee|indian diaspora|indian embassy|indian nationals|indian exports|indian students)\b/i.test(context);
    if (!substantiveLink) {
      return {
        isRelevant: false,
        score: 10,
        matchedSignals: matchedContextSignals,
        foreignSignals: foreignHits,
        reason: `Foreign headline (${foreignHits.join(', ')}) lacks substantive India tie`
      };
    }
  }

  if (allIndiaMatches.length === 0) {
    return {
      isRelevant: false,
      score: 0,
      matchedSignals: [],
      reason: 'No verifiable India entity, geography, institution, or policy reference'
    };
  }

  // Score relevance
  let score = 0;
  score += Math.min(60, matchedTitleSignals.length * 30);
  score += Math.min(35, matchedContextSignals.length * 20);
  if (/\b(policy|court|parliament|ministry|state|budget|rbi|isro|supreme court|government|bill|scheme|railways|highway|startup|research|inflation|tax|trade|climate|health|school|university|election)\b/i.test(combined)) {
    score += 15;
  }

  return {
    isRelevant: score >= 20,
    score: Math.min(100, score),
    matchedSignals: Array.from(new Set(allIndiaMatches)).slice(0, 8),
    foreignSignals: foreignHits,
    reason: score >= 20 ? 'Verified India connection' : 'Insufficient India relevance score'
  };
}

const SPORTS_CONTEXT_RE = /\b(cricket|cricketer|ipl|bcci|wicket|batsman|batter|bowler|bowling|batting|test match|odi|t20|ranji|football|hockey|badminton|tennis|olympic|olympics|athlete|stadium|head coach|bowling coach|batting coach|fielding coach|world cup|fifa|premier league|chess|grandmaster)\b/i;
const EXAM_EDUCATION_CONTEXT_RE = /\b(jee|neet|upsc|cuet|cat exam|gate exam|ssc|cbse|icse|ncert|kota|university|college|school|classroom|syllabus|curriculum|tuition|board exam|ugc|aicte|nta|degree|campus|scholarship|literacy|higher education|teacher|faculty)\b/i;

const CATEGORY_RULES = [
  {
    id: 'LAW_JUSTICE',
    strong: /\b(supreme court|high court|constitution bench|constitutional|chief justice|cji|verdict|judgment|writ petition|pil|tribunal|bail|acquittal|conviction|bns|bnss|ipc|crpc|legal reform|bar council|advocate|judiciary|collegium|ordinance|sebi order|cci order|regulator fines|regulatory order)\b/gi,
    moderate: /\b(court|legal|law|judge|bench|statute|legislation|rights|petition|litigation|arbitration|compliance)\b/gi,
    subcategories: [
      { slug: 'supreme_court', re: /\b(supreme court|cji|constitution bench)\b/i },
      { slug: 'high_courts', re: /\b(high court)\b/i },
      { slug: 'criminal_justice_reforms', re: /\b(bns|bnss|ipc|crpc|bail|police|criminal)\b/i },
      { slug: 'regulatory_decisions', re: /\b(sebi|cci|trai|irdai|regulator|tribunal)\b/i },
      { slug: 'civil_rights', re: /\b(privacy|speech|fundamental right|civil right|data protection)\b/i }
    ]
  },
  {
    id: 'POLITICS_GOVERNANCE',
    strong: /\b(lok sabha|rajya sabha|parliament|cabinet|union cabinet|chief minister|prime minister|governor|assembly|election commission|polling|manifesto|coalition|opposition|finance commission|federalism|panchayat|municipal corporation|bureaucracy|ias|cag report|niti aayog|ministry|bill passed|amendment bill)\b/gi,
    moderate: /\b(government|governance|policy|state govt|centre|central government|bjp|congress|party|election|voter|constituency|mla|mp)\b/gi,
    subcategories: [
      { slug: 'parliament_legislation', re: /\b(lok sabha|rajya sabha|parliament|bill|session)\b/i },
      { slug: 'federal_state_relations', re: /\b(finance commission|governor|federal|centre[- ]state|devolution)\b/i },
      { slug: 'elections', re: /\b(election commission|voter|polling|ballot|evm|constituency)\b/i },
      { slug: 'state_government', re: /\b(chief minister|state cabinet|assembly|state government)\b/i },
      { slug: 'public_administration', re: /\b(cag|panchayat|municipal|bureaucracy|governance)\b/i }
    ]
  },
  {
    id: 'SCIENCE_TECHNOLOGY',
    strong: /\b(isro|gaganyaan|chandrayaan|aditya-l1|rocket|satellite|semiconductor|chip fab|osat|indiaai|artificial intelligence|llm|upi|npci|ondc|digilocker|digital public infrastructure|cybersecurity|ransomware|deep tech|quantum|drdo|csir|biotech|5g|6g|telecom|startup funding|saas)\b/gi,
    moderate: /\b(technology|tech|software|startup|space|research lab|scientist|data centre|cloud|ev battery|robotics|drone)\b/gi,
    subcategories: [
      { slug: 'isro_space', re: /\b(isro|satellite|rocket|space|gaganyaan|lunar|orbit)\b/i },
      { slug: 'semiconductors', re: /\b(semiconductor|chip|fab|osat|wafer)\b/i },
      { slug: 'digital_infrastructure', re: /\b(upi|npci|ondc|digilocker|aadhaar|dpi)\b/i },
      { slug: 'artificial_intelligence', re: /\b(ai|indiaai|artificial intelligence|machine learning|gpu)\b/i },
      { slug: 'cybersecurity', re: /\b(cyber|data breach|cert-in|phishing|ransomware)\b/i }
    ]
  },
  {
    id: 'INFRASTRUCTURE_DEVELOPMENT',
    strong: /\b(indian railways|vande bharat|dedicated freight corridor|expressway|nhai|fastag|toll pricing|highway toll|metro rail|airport terminal|navi mumbai airport|jewar airport|port|sagarmala|smart city|power grid|transmission line|urban transit|bridge|tunnel|bullet train|bullet rail)\b/gi,
    moderate: /\b(railway|highway|airport|metro|infrastructure|construction|logistics|electricity|road network|water pipeline|dam)\b/gi,
    subcategories: [
      { slug: 'railways', re: /\b(railway|train|vande bharat|freight corridor|kavach)\b/i },
      { slug: 'highways', re: /\b(highway|expressway|nhai|toll|fastag)\b/i },
      { slug: 'metro_systems', re: /\b(metro|rapid transit|rrts|suburban rail)\b/i },
      { slug: 'airports', re: /\b(airport|aviation|dgca|terminal|runway)\b/i },
      { slug: 'electricity_grid', re: /\b(power grid|discom|electricity|transmission|substation)\b/i }
    ]
  },
  {
    id: 'HEALTHCARE_ENVIRONMENT',
    strong: /\b(aiims|icmr|ayushman bharat|public hospital|medical college|vaccine|generic drugs|pharma|tb|malaria|dengue|air pollution|aqi|pm2\.5|smog|stubble burning|groundwater|monsoon|heatwave|climate change|solar power|wind energy|renewable energy|green hydrogen|green jobs|waste management|bio-cng|msp|kharif|rabi|crop yield|food security)\b/gi,
    moderate: /\b(health|healthcare|hospital|doctor|medicine|environment|pollution|water|climate|renewable|solar|agriculture|farmer|forest|river)\b/gi,
    subcategories: [
      { slug: 'public_healthcare', re: /\b(aiims|hospital|ayushman|clinic|doctor|phc|medical)\b/i },
      { slug: 'air_pollution', re: /\b(aqi|pm2\.5|air pollution|smog|air purifier|stubble)\b/i },
      { slug: 'renewable_energy', re: /\b(solar|wind|renewable|green hydrogen|clean energy|battery storage)\b/i },
      { slug: 'water_management', re: /\b(groundwater|river|water supply|desalination|reservoir|stepwell)\b/i },
      { slug: 'agriculture_food_security', re: /\b(farmer|crop|msp|kharif|rabi|organic farming|agriculture|foodgrain)\b/i }
    ]
  },
  {
    id: 'EDUCATION_YOUTH',
    strong: /\b(jee|neet|upsc|cuet|nta|ugc|aicte|ncert|nep 2020|iit|iim|nit|kota coaching|exam leak|board exam|school dropout|higher education|vocational training|skilling|apprenticeship|campus placement|university ranking|student suicide)\b/gi,
    moderate: /\b(education|school|university|college|student|students|exam|curriculum|teacher|faculty|graduate|youth skill|research scholar)\b/gi,
    subcategories: [
      { slug: 'competitive_examinations', re: /\b(jee|neet|upsc|cuet|nta|exam|ssc|gate)\b/i },
      { slug: 'coaching_industry', re: /\b(kota|coaching institute|coaching centre|tuition)\b/i },
      { slug: 'universities', re: /\b(university|iit|iim|college|ugc|campus)\b/i },
      { slug: 'schools', re: /\b(school|ncert|cbse|primary education|classroom)\b/i },
      { slug: 'skills_development', re: /\b(skill|vocational|apprenticeship|training|employability)\b/i }
    ]
  },
  {
    id: 'ECONOMY_FINANCE',
    strong: /\b(rbi|repo rate|monetary policy|gdp|cpi inflation|wpi|gst collection|union budget|fiscal deficit|current account|msme|fdi|fpi|rupee|forex reserves|epfo|gig workers|gig economy|unemployment|plfs|manufacturing|pli scheme|exports|imports|tariff|household debt|household savings|banking|npa|credit growth|income tax)\b/gi,
    moderate: /\b(economy|economic|inflation|tax|budget|bank|finance|market|trade|wages|salary|jobs|hiring|startup|investment|prices)\b/gi,
    subcategories: [
      { slug: 'banking_rbi', re: /\b(rbi|repo rate|bank|npa|credit|monetary)\b/i },
      { slug: 'taxation', re: /\b(gst|income tax|taxation|customs|tariff)\b/i },
      { slug: 'employment', re: /\b(jobs|employment|unemployment|epfo|gig worker|wages|hiring|plfs)\b/i },
      { slug: 'manufacturing', re: /\b(manufacturing|pli|factory|industrial|electronics export)\b/i },
      { slug: 'household_finances', re: /\b(household|savings|inflation|retail price|emi|debt)\b/i }
    ]
  },
  {
    id: 'INTERNATIONAL_RELATIONS',
    strong: /\b(foreign policy|mea|external affairs|bilateral|free trade agreement|fta|quad|brics|g20|sco|un security council|diplomacy|embassy|diaspora|border talks|indo-pacific|defence deal|maritime security|trade pact|summit)\b/gi,
    moderate: /\b(diplomatic|treaty|ambassador|sanctions|geopolitics|foreign minister|global south|export market)\b/gi,
    subcategories: [
      { slug: 'trade_partnerships', re: /\b(fta|trade pact|trade agreement|tariff|exports)\b/i },
      { slug: 'diplomatic_relationships', re: /\b(bilateral|summit|embassy|mea|diplomacy)\b/i },
      { slug: 'multilateral_organizations', re: /\b(brics|quad|g20|un|wto|sco)\b/i }
    ]
  },
  {
    id: 'HISTORY_CULTURE',
    strong: /\b(archaeological survey|asi excavation|heritage site|unesco|stepwell|baori|historical archive|independence movement|1991 reforms|1947|constituent assembly|classical language|manuscript|museum|monument|centuries-old|historical comparison)\b/gi,
    moderate: /\b(history|historical|heritage|culture|cultural|tradition|architecture|temple|fort|dynasty|craft|handloom|language)\b/gi,
    subcategories: [
      { slug: 'historical_policy', re: /\b(1991|constituent assembly|five-year plan|historical policy)\b/i },
      { slug: 'architecture_heritage', re: /\b(stepwell|unesco|monument|asi|archaeolog|temple|fort)\b/i },
      { slug: 'cultural_traditions', re: /\b(classical language|handloom|festival|cultural|craft)\b/i }
    ]
  },
  {
    id: 'ACHIEVEMENTS_INNOVATION',
    strong: /\b(milestone|breakthrough|world record|first in india|indigenous|global benchmark|swachh survekshan|successfully tested|launched successfully|commissioned|global leader|award-winning)\b/gi,
    moderate: /\b(achievement|innovation|success|model city|record high|improved sharply|surpassed)\b/gi,
    subcategories: [
      { slug: 'scientific_achievements', re: /\b(isro|space|scientist|indigenous|test flight|mission)\b/i },
      { slug: 'public_initiatives', re: /\b(swachh|municipal|public service|digital|vaccination|literacy)\b/i },
      { slug: 'community_solutions', re: /\b(village|cooperative|community|self-help|grassroots)\b/i }
    ]
  },
  {
    id: 'SOCIETY_EVERYDAY_LIFE',
    strong: /\b(rent|housing affordability|commuters|public bus|traffic congestion|women workforce|urbanization|migration|elderly|fertility rate|demographic|consumer spending|quick commerce|delivery riders|ride-hailing|bike taxi|cricket|bcci|ipl|sports)\b/gi,
    moderate: /\b(society|social|everyday|urban|rural|commute|lifestyle|family|youth|women|citizens|residents|passengers)\b/gi,
    subcategories: [
      { slug: 'housing', re: /\b(rent|housing|apartment|real estate|urban housing)\b/i },
      { slug: 'public_transportation', re: /\b(commute|bus|traffic|bike taxi|ride-hailing|auto|metro pass)\b/i },
      { slug: 'demographics', re: /\b(fertility|ageing|demographic|migration|urbanization)\b/i },
      { slug: 'sports_public_life', re: /\b(cricket|ipl|bcci|football|hockey|chess|olympic|coach)\b/i }
    ]
  },
  {
    id: 'INTERESTING_UNDERRATED',
    strong: /\b(lesser-known|overlooked|unusual|remote polling|village model|grassroots|surprising|unexpected discovery|district initiative|rare species|curious rule|institutional quirk)\b/gi,
    moderate: /\b(regional|district|town|rural initiative|local model|little-known|quietly)\b/gi,
    subcategories: [
      { slug: 'regional_stories', re: /\b(district|village|town|sikkim|indore|ladakh|northeast)\b/i },
      { slug: 'institutional_mechanisms', re: /\b(polling station|rule|mechanism|bureaucracy|tribunal)\b/i },
      { slug: 'overlooked_research', re: /\b(study|survey|research|paper|data shows)\b/i }
    ]
  }
];

/**
 * Context-aware multi-category classifier for India stories.
 * Explicitly disambiguates overlapping keywords (e.g., cricket coaching vs exam coaching).
 */
export function classifyIndiaCategory(candidate = {}) {
  const title = String(candidate.topic || candidate.title || '').trim();
  const context = String(candidate.context || candidate.description || candidate.snippet || '').trim();
  const combined = `${title} ${context}`.trim();

  const isSportsContext = SPORTS_CONTEXT_RE.test(combined);
  const isExamEducationContext = EXAM_EDUCATION_CONTEXT_RE.test(combined);

  const scores = {};
  for (const rule of CATEGORY_RULES) {
    let score = 0;
    const titleStrong = (title.match(rule.strong) || []).length;
    const contextStrong = (context.match(rule.strong) || []).length;
    const titleMod = (title.match(rule.moderate) || []).length;
    const contextMod = (context.match(rule.moderate) || []).length;

    score += titleStrong * 6 + contextStrong * 3 + titleMod * 2 + contextMod * 1;

    // Contextual disambiguation: sports coaching MUST NEVER be classified as EDUCATION_YOUTH
    if (rule.id === 'EDUCATION_YOUTH' && isSportsContext && !isExamEducationContext) {
      score = 0;
    }
    if (rule.id === 'SOCIETY_EVERYDAY_LIFE' && isSportsContext && !isExamEducationContext) {
      score += 8;
    }

    // Disambiguate "green jobs" / "climate education" -> keep in HEALTHCARE_ENVIRONMENT or EDUCATION_YOUTH, not generic economy
    if (rule.id === 'HEALTHCARE_ENVIRONMENT' && /\b(green jobs|climate|renewable|clean energy|air purifier|aqi)\b/i.test(title)) {
      score += 6;
    }
    if (rule.id === 'INFRASTRUCTURE_DEVELOPMENT' && /\b(toll|highway|expressway|nhai|fastag|metro|railway)\b/i.test(title)) {
      score += 6;
    }

    scores[rule.id] = score;
  }

  // Pick highest scoring category
  let bestId = 'POLITICS_GOVERNANCE';
  let bestScore = -1;
  for (const [id, sc] of Object.entries(scores)) {
    if (sc > bestScore) {
      bestScore = sc;
      bestId = id;
    }
  }

  // If no strong signal matched at all, prefer candidate's valid category hint if it's one of the 12
  if (bestScore <= 0 && candidate.category && INDIA_CATEGORIES[candidate.category]) {
    bestId = candidate.category;
  } else if (bestScore <= 0) {
    bestId = 'INTERESTING_UNDERRATED';
  }

  const rule = CATEGORY_RULES.find(r => r.id === bestId);
  let subcategory = 'general';
  if (rule?.subcategories) {
    const matchedSub = rule.subcategories.find(sub => sub.re.test(combined));
    if (matchedSub) subcategory = matchedSub.slug;
  }

  // Dynamic subcategory fallback from distinctive nouns if still 'general'
  if (subcategory === 'general' && INDIA_CATEGORIES[bestId]?.subcategories?.length) {
    subcategory = INDIA_CATEGORIES[bestId].subcategories[0];
  }

  return {
    category: bestId,
    categoryLabel: INDIA_CATEGORIES[bestId]?.label || bestId,
    subcategory,
    confidence: Math.min(1, bestScore / 12),
    scores
  };
}

/**
 * Deduplicates syndicated news headlines reporting the same event across outlets.
 */
export function deduplicateHeadlineCandidates(candidates = []) {
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'after', 'amid',
    'says', 'said', 'news', 'india', 'indian', 'today', 'latest', 'report', 'update', 'live',
    'will', 'have', 'been', 'are', 'was', 'were', 'how', 'why', 'what', 'new', 'more', 'about'
  ]);

  const toTokenSet = (text = '') => new Set(
    String(text)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !stopWords.has(w))
  );

  const kept = [];
  const keptTokenSets = [];

  for (const item of candidates) {
    const tokens = toTokenSet(item.topic || item.title || '');
    if (tokens.size === 0) continue;

    let isDup = false;
    for (const prevTokens of keptTokenSets) {
      let overlap = 0;
      for (const t of tokens) {
        if (prevTokens.has(t)) overlap++;
      }
      const union = tokens.size + prevTokens.size - overlap;
      const jaccard = union > 0 ? overlap / union : 0;
      const containment = overlap / Math.max(1, Math.min(tokens.size, prevTokens.size));
      if (jaccard >= 0.52 || containment >= 0.72) {
        isDup = true;
        break;
      }
    }

    if (!isDup) {
      kept.push(item);
      keptTokenSets.push(tokens);
    }
  }

  return kept;
}

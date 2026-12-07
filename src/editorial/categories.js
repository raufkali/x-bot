/**
 * India Editorial Taxonomy, Formats, Angles, Writing Patterns, and Quality Rules
 *
 * Defines the 12 core India subject categories, 7 configurable editorial formats,
 * 16 evidence-driven editorial angles, 20 dynamic writing patterns, dynamic post
 * length profiles, and cliché / repetition guardrails.
 */

export const INDIA_CATEGORIES = {
  POLITICS_GOVERNANCE: {
    id: 'POLITICS_GOVERNANCE',
    label: 'Politics & Governance',
    subcategories: [
      'parliament_legislation',
      'central_government',
      'state_government',
      'political_parties',
      'elections',
      'political_history',
      'federal_state_relations',
      'public_administration',
      'accountability',
      'policy_implementation',
      'constitutional_matters'
    ],
    rssQueries: [
      'India Parliament bill OR Lok Sabha OR Rajya Sabha OR policy implementation',
      'India central government OR state government federalism governance decision'
    ]
  },
  LAW_JUSTICE: {
    id: 'LAW_JUSTICE',
    label: 'Law & Justice',
    subcategories: [
      'supreme_court',
      'high_courts',
      'constitutional_questions',
      'criminal_justice_reforms',
      'civil_rights',
      'legal_controversies',
      'new_legislation',
      'regulatory_decisions',
      'landmark_cases'
    ],
    rssQueries: [
      'Supreme Court of India judgment OR High Court ruling constitutional law',
      'India regulatory order OR tribunal OR BNS legal reform legislation'
    ]
  },
  ECONOMY_FINANCE: {
    id: 'ECONOMY_FINANCE',
    label: 'Economy & Finance',
    subcategories: [
      'economic_growth',
      'inflation',
      'taxation',
      'public_spending',
      'budgets',
      'employment',
      'manufacturing',
      'international_trade',
      'foreign_investment',
      'banking_rbi',
      'household_finances',
      'small_businesses',
      'economic_inequality'
    ],
    rssQueries: [
      'RBI OR India GDP OR GST OR inflation OR manufacturing exports economy',
      'India MSME OR household savings OR jobs employment budget taxation'
    ]
  },
  SOCIETY_EVERYDAY_LIFE: {
    id: 'SOCIETY_EVERYDAY_LIFE',
    label: 'Society & Everyday Life',
    subcategories: [
      'cost_of_living',
      'social_changes',
      'rural_urban_life',
      'housing',
      'public_transportation',
      'cultural_developments',
      'consumer_behavior',
      'demographics',
      'gender_issues',
      'migration',
      'community_initiatives',
      'sports_public_life'
    ],
    rssQueries: [
      'India urban housing OR commuting OR cost of living OR social change',
      'India demographics OR women workforce OR migration OR community initiative'
    ]
  },
  EDUCATION_YOUTH: {
    id: 'EDUCATION_YOUTH',
    label: 'Education & Youth',
    subcategories: [
      'schools',
      'universities',
      'competitive_examinations',
      'coaching_industry',
      'educational_reforms',
      'academic_research',
      'skills_development',
      'graduate_employment',
      'student_experiences'
    ],
    rssQueries: [
      'India universities OR NEP education reform OR IIT OR NCERT schools',
      'India UPSC OR NEET OR JEE OR skills training graduate employment'
    ]
  },
  SCIENCE_TECHNOLOGY: {
    id: 'SCIENCE_TECHNOLOGY',
    label: 'Science & Technology',
    subcategories: [
      'artificial_intelligence',
      'indian_startups',
      'isro_space',
      'semiconductors',
      'digital_infrastructure',
      'cybersecurity',
      'scientific_discoveries',
      'research_institutions',
      'software_industry',
      'digital_public_services'
    ],
    rssQueries: [
      'ISRO OR India semiconductor OR IndiaAI OR UPI digital public infrastructure',
      'India deep tech startup OR cybersecurity OR CSIR scientific research'
    ]
  },
  INFRASTRUCTURE_DEVELOPMENT: {
    id: 'INFRASTRUCTURE_DEVELOPMENT',
    label: 'Infrastructure & Development',
    subcategories: [
      'railways',
      'highways',
      'airports',
      'metro_systems',
      'urban_development',
      'smart_cities',
      'rural_infrastructure',
      'electricity_grid',
      'public_transit',
      'water_infrastructure',
      'major_construction'
    ],
    rssQueries: [
      'Indian Railways OR Vande Bharat OR expressway OR NHAI toll infrastructure',
      'India metro rail OR airport expansion OR power grid OR urban transit'
    ]
  },
  HEALTHCARE_ENVIRONMENT: {
    id: 'HEALTHCARE_ENVIRONMENT',
    label: 'Healthcare & Environment',
    subcategories: [
      'public_healthcare',
      'medical_research',
      'healthcare_innovation',
      'environmental_policies',
      'air_pollution',
      'water_management',
      'climate_change',
      'renewable_energy',
      'waste_management',
      'agriculture_food_security'
    ],
    rssQueries: [
      'India public healthcare OR AIIMS OR ICMR medical research',
      'India renewable energy OR solar OR air quality OR agriculture monsoon water'
    ]
  },
  INTERNATIONAL_RELATIONS: {
    id: 'INTERNATIONAL_RELATIONS',
    label: 'International Relations',
    subcategories: [
      'diplomatic_relationships',
      'foreign_policy',
      'international_agreements',
      'trade_partnerships',
      'regional_cooperation',
      'multilateral_organizations',
      'global_developments_affecting_india'
    ],
    rssQueries: [
      'India foreign policy OR MEA diplomacy OR bilateral trade agreement',
      'India EU OR India US OR BRICS OR Quad OR Indo-Pacific trade diplomacy'
    ]
  },
  HISTORY_CULTURE: {
    id: 'HISTORY_CULTURE',
    label: 'History & Culture',
    subcategories: [
      'lesser_known_history',
      'historical_policy',
      'cultural_traditions',
      'regional_diversity',
      'historical_comparisons',
      'institutional_origins',
      'architecture_heritage'
    ],
    rssQueries: [
      'India heritage conservation OR ASI archaeology OR historical archive',
      'Indian constitutional history OR cultural institution OR regional heritage'
    ]
  },
  ACHIEVEMENTS_INNOVATION: {
    id: 'ACHIEVEMENTS_INNOVATION',
    label: 'Achievements & Innovation',
    subcategories: [
      'successful_infrastructure',
      'scientific_achievements',
      'innovative_businesses',
      'public_initiatives',
      'social_indicator_gains',
      'educational_achievements',
      'international_accomplishments',
      'community_solutions'
    ],
    rssQueries: [
      'India milestone OR breakthrough innovation OR global achievement ISRO science',
      'India public service innovation OR renewable milestone OR community model'
    ]
  },
  INTERESTING_UNDERRATED: {
    id: 'INTERESTING_UNDERRATED',
    label: 'Interesting & Underrated Stories',
    subcategories: [
      'unusual_developments',
      'regional_stories',
      'lesser_known_facts',
      'overlooked_research',
      'unexpected_discoveries',
      'institutional_mechanisms',
      'everyday_innovations'
    ],
    rssQueries: [
      'India regional innovation OR village model OR district initiative grassroots',
      'India overlooked research OR surprising urban design OR institutional story'
    ]
  }
};

export const INDIA_CATEGORY_IDS = Object.keys(INDIA_CATEGORIES);

export const DEFAULT_EDITORIAL_FORMAT_WEIGHTS = {
  BREAKING_NEWS: 25,
  EVERGREEN_EXPLAINER: 20,
  RESEARCH_ANALYSIS: 15,
  UNDERRATED_REGIONAL: 15,
  HISTORICAL_CONTEXT: 10,
  ACHIEVEMENTS_INNOVATIONS: 10,
  INTERESTING_FACTS: 5
};

export const EDITORIAL_FORMATS = {
  BREAKING_NEWS: {
    id: 'BREAKING_NEWS',
    label: 'Breaking News & Current Developments',
    defaultWeight: 25,
    prefersLiveNews: true,
    preferredLengths: ['CONCISE_NEWS', 'MEDIUM_ANALYSIS']
  },
  EVERGREEN_EXPLAINER: {
    id: 'EVERGREEN_EXPLAINER',
    label: 'Evergreen Explainer',
    defaultWeight: 20,
    prefersLiveNews: false,
    preferredLengths: ['MEDIUM_ANALYSIS', 'DETAILED_EXPLAINER']
  },
  RESEARCH_ANALYSIS: {
    id: 'RESEARCH_ANALYSIS',
    label: 'Research & Evidence-Based Analysis',
    defaultWeight: 15,
    prefersLiveNews: true,
    preferredLengths: ['MEDIUM_ANALYSIS', 'DETAILED_EXPLAINER']
  },
  UNDERRATED_REGIONAL: {
    id: 'UNDERRATED_REGIONAL',
    label: 'Underrated & Regional Story',
    defaultWeight: 15,
    prefersLiveNews: true,
    preferredLengths: ['CONCISE_NEWS', 'MEDIUM_ANALYSIS']
  },
  HISTORICAL_CONTEXT: {
    id: 'HISTORICAL_CONTEXT',
    label: 'Historical Context & Comparisons',
    defaultWeight: 10,
    prefersLiveNews: false,
    preferredLengths: ['MEDIUM_ANALYSIS', 'DETAILED_EXPLAINER']
  },
  ACHIEVEMENTS_INNOVATIONS: {
    id: 'ACHIEVEMENTS_INNOVATIONS',
    label: 'Achievements & Innovations',
    defaultWeight: 10,
    prefersLiveNews: true,
    preferredLengths: ['CONCISE_NEWS', 'MEDIUM_ANALYSIS']
  },
  INTERESTING_FACTS: {
    id: 'INTERESTING_FACTS',
    label: 'Interesting Facts & Discoveries',
    defaultWeight: 5,
    prefersLiveNews: false,
    preferredLengths: ['SHORT_OBSERVATION', 'CONCISE_NEWS']
  }
};

export const EDITORIAL_ANGLES = [
  { id: 'EXPLANATORY', label: 'Explanatory', guidance: 'Explain how the policy, system, or event actually works in plain terms.' },
  { id: 'POLICY_ANALYSIS', label: 'Policy Analysis', guidance: 'Examine documented goals, implementation constraints, and measurable trade-offs.' },
  { id: 'LEGAL_CONSTITUTIONAL', label: 'Legal & Constitutional Context', guidance: 'Clarify the legal basis, judicial precedent, or constitutional division of powers.' },
  { id: 'ECONOMIC_MECHANISM', label: 'Economic Mechanism', guidance: 'Trace the specific incentives, costs, pricing, or fiscal mechanics behind the story.' },
  { id: 'INSTITUTIONAL_DESIGN', label: 'Institutional Design', guidance: 'Explain how Indian institutions coordinate, oversee, or sometimes stall on this issue.' },
  { id: 'HISTORICAL_CONTEXT', label: 'Historical Context', guidance: 'Show how earlier decisions or historical milestones shaped today’s outcome.' },
  { id: 'STATE_VS_NATIONAL', label: 'State vs. National Comparison', guidance: 'Highlight how outcomes differ across Indian states or between central and state authorities.' },
  { id: 'EVIDENCE_FACT_CHECK', label: 'Evidence & Fact-Check', guidance: 'Separate verified data and official records from viral claims or oversimplified narratives.' },
  { id: 'CONSTRUCTIVE_REFORM', label: 'Constructive Reform', guidance: 'Explain the documented bottleneck and outline practical, non-partisan reform options and trade-offs.' },
  { id: 'ACHIEVEMENT_MILESTONE', label: 'Achievement & Milestone', guidance: 'Credit a concrete Indian achievement accurately while noting realistic next steps if relevant.' },
  { id: 'INNOVATION_TECHNOLOGY', label: 'Innovation & Technology', guidance: 'Break down the technical or operational breakthrough and what makes it scalable or novel.' },
  { id: 'PUBLIC_SERVICE_IMPACT', label: 'Public Service Impact', guidance: 'Trace how the decision changes real public services for specific citizens or communities.' },
  { id: 'SOCIAL_CULTURAL_SHIFT', label: 'Social & Cultural Shift', guidance: 'Explain the behavioral, demographic, or cultural shift visible in the evidence.' },
  { id: 'REGIONAL_DEVELOPMENT', label: 'Regional Development', guidance: 'Spotlights a specific state, city, or district story and why it matters beyond local headlines.' },
  { id: 'DIPLOMATIC_STRATEGIC', label: 'Diplomatic & Strategic Implications', guidance: 'Clarify India’s strategic interests, trade leverage, or diplomatic balancing in plain terms.' },
  { id: 'UNDERRATED_INSIGHT', label: 'Underrated Insight', guidance: 'Highlight a surprising, under-discussed mechanism or institutional detail backed by facts.' }
];

export const WRITING_PATTERNS = [
  { id: 'DIRECT_EXPLANATION', name: 'Direct explanation', instruction: 'State the core development plainly in sentence one, then walk through how it works and why it matters.' },
  { id: 'EVENT_TO_CONTEXT', name: 'Event-to-context breakdown', instruction: 'Start with the specific news development, step back to the broader backdrop, and finish with what changes next.' },
  { id: 'MYTH_VS_EVIDENCE', name: 'Myth vs. evidence', instruction: 'Contrast a common assumption about this specific topic with what verified records actually show.' },
  { id: 'WHY_IT_MATTERS_NOW', name: 'Why it matters now', instruction: 'Identify the exact trigger making this topic timely right now and explain its practical consequence.' },
  { id: 'HISTORICAL_COMPARISON', name: 'Historical comparison', instruction: 'Anchor the current development against a real earlier moment in Indian policy or history to show what changed.' },
  { id: 'POLICY_TRADE_OFF', name: 'Policy trade-off analysis', instruction: 'Lay out the documented upside of the policy alongside the real implementation cost or constraint.' },
  { id: 'LEGAL_PRECEDENT_BREAKDOWN', name: 'Legal or constitutional breakdown', instruction: 'Explain the legal rule or court holding clearly, what triggered the case, and what precedent it sets.' },
  { id: 'REGIONAL_SPOTLIGHT', name: 'Regional spotlight', instruction: 'Focus closely on the specific state, city, or district involved without over-generalizing to all of India.' },
  { id: 'MECHANISM_EXPLAINER', name: 'Mechanism explainer', instruction: 'Show the step-by-step causal mechanism behind the headline using concrete operational details.' },
  { id: 'PROGRESS_AND_GAPS', name: 'Progress and remaining gaps', instruction: 'Acknowledge verified progress first, then pinpoint the exact remaining bottleneck with grounded evidence.' },
  { id: 'INSTITUTIONAL_DESIGN', name: 'Institutional design', instruction: 'Focus on the agency, court, regulator, or federal body involved and how its rules shape outcomes.' },
  { id: 'HUMAN_IMPACT_SYSTEM_LINK', name: 'Human impact to system link', instruction: 'Connect a concrete citizen, worker, or student experience documented in the source directly to the policy rule.' },
  { id: 'NUMBER_WITH_CONTEXT', name: 'Number with context', instruction: 'Lead with one verified, accurately defined figure from the source and immediately explain what it measures and omits.' },
  { id: 'TIMELINE_ARC', name: 'Timeline arc', instruction: 'Trace the shift across two or three verified milestones so readers see how the situation evolved.' },
  { id: 'TWO_SIDES_OF_DEBATE', name: 'Two sides of a policy debate', instruction: 'Present the strongest case made by supporters and the core concern raised by critics neutrally, grounded in attribution.' },
  { id: 'INNOVATION_BREAKDOWN', name: 'Innovation breakdown', instruction: 'Explain the problem being solved, the specific Indian technical or institutional solution, and its verified results.' },
  { id: 'OVERLOOKED_DETAIL', name: 'Overlooked detail', instruction: 'Zero in on one important clause, budget line, or technical detail in the story that headlines skipped.' },
  { id: 'CONSTRUCTIVE_REFORM', name: 'Constructive reform lens', instruction: 'Summarize the documented issue concisely and highlight one or two practical reform options and their trade-offs.' },
  { id: 'COMPARATIVE_BENCHMARK', name: 'Comparative benchmark', instruction: 'Compare two Indian states, sectors, or periods based on verified figures to show why performance differs.' },
  { id: 'MINI_THREAD_EXPLAINER', name: 'Mini structured explainer', instruction: 'Use crisp, scannable short paragraphs where each paragraph answers one clear question about the event.' }
];

export const EDITORIAL_LENGTH_BOUNDS = {
  minChars: 500,
  maxChars: 850
};

export const POST_LENGTH_PROFILES = {
  SHORT_OBSERVATION: { id: 'SHORT_OBSERVATION', minChars: 500, maxChars: 680, label: 'Focused editorial brief (500-680 chars)' },
  CONCISE_NEWS: { id: 'CONCISE_NEWS', minChars: 520, maxChars: 740, label: 'Editorial news analysis (520-740 chars)' },
  MEDIUM_ANALYSIS: { id: 'MEDIUM_ANALYSIS', minChars: 560, maxChars: 820, label: 'In-depth analytical post (560-820 chars)' },
  DETAILED_EXPLAINER: { id: 'DETAILED_EXPLAINER', minChars: 620, maxChars: 850, label: 'Deep researched explainer (620-850 chars)' },
  THREAD: { id: 'THREAD', minChars: 600, maxChars: 850, label: 'Structured editorial essay (600-850 chars)' }
};

export const BANNED_OPENING_PHRASES = [
  'is no longer',
  'headlines promise',
  'headlines sell',
  'slogans sell',
  'nobody is talking about this',
  'this changes everything',
  'let that sink in',
  'the shocking truth',
  "india's crisis is no longer hidden",
  "india's deeper street squeeze",
  'surface news',
  'sitting in pakistan',
  'from pakistan',
  'as a pakistani',
  'here in pakistan',
  'behind all the loud',
  'it sounds unreal',
  'in a significant move',
  'in a landmark move',
  'in a major development',
  'in a bold move',
  "in today's fast-paced",
  'in an era where',
  'in recent years, india',
  'have you ever wondered',
  'breaking news:'
];

export const BANNED_CONCLUSION_PHRASES = [
  'can india really solve',
  'will india ever improve',
  'can india really help',
  'can india really',
  'will india ever',
  'can loud slogans',
  'can shiny headlines',
  'who really pays the price',
  'let that sink in',
  'only time will tell',
  'it remains to be seen',
  'in conclusion',
  'to sum up',
  'all eyes are now on',
  'what do you think'
];

export const GENERIC_FILLER_PHRASES = [
  'ordinary indians pay the hidden cost',
  'families struggle silently',
  'kids miss out on',
  'deep street squeeze',
  'hidden tax on ordinary families',
  'loud slogans hide',
  'it is worth noting',
  'serves as a testament',
  'a testament to',
  'underscores the importance',
  'highlights the importance of',
  'pivotal moment',
  'game-changer',
  'game changer',
  'paradigm shift',
  'double-edged sword',
  'evolving landscape',
  'ever-evolving',
  'delve into',
  'delves into',
  'raises serious questions',
  'sparked widespread debate',
  'sparked a fierce debate',
  'sending shockwaves'
];

export const SENSATIONALISM_PATTERNS = [
  /\b(shocking|bombshell|explosive|unbelievable|jaw-dropping|earth-shattering|total\s+collapse|massive\s+crisis|complete\s+disaster|exposed!|destroyed|obliterated)\b/i,
  /\b(slams|blasts|rips\s+apart|destroys)\s+(?:the\s+)?(?:government|opposition|court|minister|rbi|policy)\b/i,
  /!{2,}/,
  /\b[A-Z]{5,}\s+[A-Z]{5,}\b/
];

/**
 * Curated evergreen, historical, regional, achievement, and discovery topic seeds
 * used ONLY when the ContentPlanner intentionally chooses a non-breaking format
 * (or when breaking news feeds have no fresh relevant candidates). Each seed is
 * researched via live institutional/news queries rather than hardcoded body text.
 */
export const EVERGREEN_TOPIC_SEEDS = [
  {
    topic: 'How India Finance Commission decides how central tax revenue is shared with states',
    category: 'POLITICS_GOVERNANCE',
    subcategory: 'federal_state_relations',
    editorialFormat: 'EVERGREEN_EXPLAINER',
    researchQuery: 'Finance Commission of India tax devolution states horizontal vertical formula'
  },
  {
    topic: 'How India Basic Structure doctrine limits Parliament power to amend the Constitution',
    category: 'LAW_JUSTICE',
    subcategory: 'constitutional_questions',
    editorialFormat: 'HISTORICAL_CONTEXT',
    researchQuery: 'Kesavananda Bharati 1973 Basic Structure doctrine Supreme Court of India'
  },
  {
    topic: 'How Unified Payments Interface (UPI) became a public digital rail for low-cost retail payments',
    category: 'SCIENCE_TECHNOLOGY',
    subcategory: 'digital_infrastructure',
    editorialFormat: 'ACHIEVEMENTS_INNOVATIONS',
    researchQuery: 'NPCI UPI transaction volume architecture digital public infrastructure India'
  },
  {
    topic: 'Why Indian freight still relies heavily on roads despite Dedicated Freight Corridors expanding rail capacity',
    category: 'INFRASTRUCTURE_DEVELOPMENT',
    subcategory: 'railways',
    editorialFormat: 'RESEARCH_ANALYSIS',
    researchQuery: 'Dedicated Freight Corridor India railways freight modal share logistics cost'
  },
  {
    topic: 'How Indore built a municipal waste segregation and revenue model that other Indian cities study',
    category: 'ACHIEVEMENTS_INNOVATION',
    subcategory: 'community_solutions',
    editorialFormat: 'UNDERRATED_REGIONAL',
    researchQuery: 'Indore municipal solid waste segregation bio-CNG Swachh Survekshan model'
  },
  {
    topic: 'How India 1991 balance of payments crisis reshaped industrial licensing, trade, and the RBI',
    category: 'HISTORY_CULTURE',
    subcategory: 'historical_policy',
    editorialFormat: 'HISTORICAL_CONTEXT',
    researchQuery: 'India 1991 economic liberalization reforms balance of payments license raj'
  },
  {
    topic: 'How India Election Commission runs polling stations in remote regions under the 2-kilometer voter access rule',
    category: 'INTERESTING_UNDERRATED',
    subcategory: 'institutional_mechanisms',
    editorialFormat: 'INTERESTING_FACTS',
    researchQuery: 'Election Commission of India remote polling station 2 km rule Gir forest Tashigang'
  },
  {
    topic: 'Why India municipal corporations struggle with property tax collection despite rapid urban growth',
    category: 'ECONOMY_FINANCE',
    subcategory: 'public_spending',
    editorialFormat: 'EVERGREEN_EXPLAINER',
    researchQuery: 'RBI municipal finances report India property tax urban local bodies revenue'
  },
  {
    topic: 'How Tamil Nadu and Kerala public health delivery models differ from high-burden northern states',
    category: 'HEALTHCARE_ENVIRONMENT',
    subcategory: 'public_healthcare',
    editorialFormat: 'RESEARCH_ANALYSIS',
    researchQuery: 'India state public healthcare primary health centres Tamil Nadu Kerala comparison'
  },
  {
    topic: 'How India DigiLocker and Aadhaar e-KYC changed document verification across public agencies',
    category: 'SCIENCE_TECHNOLOGY',
    subcategory: 'digital_public_services',
    editorialFormat: 'ACHIEVEMENTS_INNOVATIONS',
    researchQuery: 'DigiLocker India MeitY digital documents verification adoption statistics'
  },
  {
    topic: 'How Sikkim transitioned to certified organic farming and what yields and farmer incomes show years later',
    category: 'HEALTHCARE_ENVIRONMENT',
    subcategory: 'agriculture_food_security',
    editorialFormat: 'UNDERRATED_REGIONAL',
    researchQuery: 'Sikkim organic farming India outcomes yields market access study'
  },
  {
    topic: 'How the 73rd and 74th Constitutional Amendments created Panchayati Raj and why fiscal devolution remains uneven',
    category: 'POLITICS_GOVERNANCE',
    subcategory: 'constitutional_matters',
    editorialFormat: 'EVERGREEN_EXPLAINER',
    researchQuery: '73rd 74th Constitutional Amendment India Panchayati Raj fiscal devolution states'
  },
  {
    topic: 'Why India semiconductor assembly plants in Gujarat and Assam focus on OSAT packaging before leading-edge fabs',
    category: 'SCIENCE_TECHNOLOGY',
    subcategory: 'semiconductors',
    editorialFormat: 'EVERGREEN_EXPLAINER',
    researchQuery: 'India Semiconductor Mission OSAT packaging Tata Assam Micron Sanand'
  },
  {
    topic: 'How ISRO reusable launch vehicle and low-cost orbital missions opened space startups in Bengaluru and Hyderabad',
    category: 'ACHIEVEMENTS_INNOVATION',
    subcategory: 'scientific_achievements',
    editorialFormat: 'ACHIEVEMENTS_INNOVATIONS',
    researchQuery: 'ISRO IN-SPACe Indian private space startups Skyroot Agnikul Pixxel'
  },
  {
    topic: 'How India stepwells (baoris and vavs) engineered seasonal groundwater storage centuries before modern reservoirs',
    category: 'HISTORY_CULTURE',
    subcategory: 'architecture_heritage',
    editorialFormat: 'INTERESTING_FACTS',
    researchQuery: 'India traditional stepwells baori vav water harvesting architecture conservation'
  }
];

/**
 * Weighted editorial format selection that accounts for recent history so
 * breaking news never monopolizes the account and all 7 formats rotate naturally.
 */
export function selectEditorialFormat(recentRecords = [], configuredWeights = DEFAULT_EDITORIAL_FORMAT_WEIGHTS, rng = Math.random) {
  const weights = { ...DEFAULT_EDITORIAL_FORMAT_WEIGHTS, ...(configuredWeights || {}) };
  const recentWindow = (recentRecords || []).slice(0, 12);
  const recentCounts = {};
  for (const rec of recentWindow) {
    const fmt = rec?.editorialFormat;
    if (fmt) recentCounts[fmt] = (recentCounts[fmt] || 0) + 1;
  }

  const lastFormat = recentWindow[0]?.editorialFormat || null;
  const entries = Object.keys(EDITORIAL_FORMATS).map((formatId) => {
    const baseWeight = Math.max(0, Number(weights[formatId] ?? EDITORIAL_FORMATS[formatId].defaultWeight));
    if (baseWeight === 0) return { formatId, adjustedWeight: 0 };

    const count = recentCounts[formatId] || 0;
    const expectedShare = baseWeight / 100;
    const actualShare = recentWindow.length > 0 ? count / recentWindow.length : 0;

    // Dampen over-represented formats and gently boost under-represented ones
    let multiplier = 1.0;
    if (actualShare > expectedShare + 0.08) multiplier *= 0.45;
    else if (actualShare < expectedShare - 0.05) multiplier *= 1.35;

    // Avoid repeating the exact same non-breaking format back-to-back
    if (lastFormat === formatId && formatId !== 'BREAKING_NEWS') {
      multiplier *= 0.35;
    }
    // Even breaking news should step aside if it ran 2 times in a row
    if (
      formatId === 'BREAKING_NEWS' &&
      recentWindow.length >= 2 &&
      recentWindow[0]?.editorialFormat === 'BREAKING_NEWS' &&
      recentWindow[1]?.editorialFormat === 'BREAKING_NEWS'
    ) {
      multiplier *= 0.25;
    }

    return { formatId, adjustedWeight: Math.max(0.5, baseWeight * multiplier) };
  }).filter(e => e.adjustedWeight > 0);

  const total = entries.reduce((sum, e) => sum + e.adjustedWeight, 0);
  if (total <= 0) return EDITORIAL_FORMATS.BREAKING_NEWS;

  let roll = rng() * total;
  for (const entry of entries) {
    roll -= entry.adjustedWeight;
    if (roll <= 0) return EDITORIAL_FORMATS[entry.formatId];
  }
  return EDITORIAL_FORMATS[entries[entries.length - 1].formatId];
}

/**
 * Selects a writing pattern while strictly avoiding the last 3 used patterns
 * and preferring patterns suited to the editorial format and category.
 */
export function selectWritingPattern(recentRecords = [], editorialFormat = 'BREAKING_NEWS', category = 'ECONOMY_FINANCE', rng = Math.random) {
  const lastThree = new Set(
    (recentRecords || [])
      .slice(0, 3)
      .map(r => r?.writingPattern)
      .filter(Boolean)
  );
  const recentCounts = {};
  for (const rec of (recentRecords || []).slice(0, 20)) {
    if (rec?.writingPattern) {
      recentCounts[rec.writingPattern] = (recentCounts[rec.writingPattern] || 0) + 1;
    }
  }

  let eligible = WRITING_PATTERNS.filter(p => !lastThree.has(p.id) && !lastThree.has(p.name));
  if (eligible.length === 0) eligible = [...WRITING_PATTERNS];

  // Soft preference boost by format/category
  const formatHints = {
    BREAKING_NEWS: ['EVENT_TO_CONTEXT', 'DIRECT_EXPLANATION', 'WHY_IT_MATTERS_NOW', 'POLICY_TRADE_OFF', 'TWO_SIDES_OF_DEBATE'],
    EVERGREEN_EXPLAINER: ['MECHANISM_EXPLAINER', 'INSTITUTIONAL_DESIGN', 'DIRECT_EXPLANATION', 'MINI_THREAD_EXPLAINER', 'POLICY_TRADE_OFF'],
    RESEARCH_ANALYSIS: ['NUMBER_WITH_CONTEXT', 'MYTH_VS_EVIDENCE', 'COMPARATIVE_BENCHMARK', 'PROGRESS_AND_GAPS', 'CONSTRUCTIVE_REFORM'],
    UNDERRATED_REGIONAL: ['REGIONAL_SPOTLIGHT', 'OVERLOOKED_DETAIL', 'HUMAN_IMPACT_SYSTEM_LINK', 'INNOVATION_BREAKDOWN'],
    HISTORICAL_CONTEXT: ['HISTORICAL_COMPARISON', 'TIMELINE_ARC', 'INSTITUTIONAL_DESIGN'],
    ACHIEVEMENTS_INNOVATIONS: ['INNOVATION_BREAKDOWN', 'PROGRESS_AND_GAPS', 'TIMELINE_ARC', 'DIRECT_EXPLANATION'],
    INTERESTING_FACTS: ['OVERLOOKED_DETAIL', 'NUMBER_WITH_CONTEXT', 'MYTH_VS_EVIDENCE', 'REGIONAL_SPOTLIGHT']
  };
  const preferredSet = new Set(formatHints[editorialFormat] || []);
  if (category === 'LAW_JUSTICE') preferredSet.add('LEGAL_PRECEDENT_BREAKDOWN');

  const weighted = eligible.map(pattern => {
    const uses = recentCounts[pattern.id] || recentCounts[pattern.name] || 0;
    const base = preferredSet.has(pattern.id) ? 3.0 : 1.0;
    const weight = base / (1 + uses);
    return { pattern, weight };
  });

  const total = weighted.reduce((s, x) => s + x.weight, 0);
  let roll = rng() * total;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) return item.pattern;
  }
  return weighted[weighted.length - 1].pattern;
}

/**
 * Selects an editorial angle that matches the evidence, category, and format
 * without forcing negative framing.
 */
export function selectEditorialAngle(category, editorialFormat, researchPacket = {}, recentRecords = []) {
  const recentAngles = new Set((recentRecords || []).slice(0, 3).map(r => r?.angle).filter(Boolean));
  const combinedText = `${researchPacket.selectedTopic || ''} ${researchPacket.verifiedEvent || ''}`.toLowerCase();

  const candidates = [];
  if (category === 'LAW_JUSTICE' || /\b(supreme court|high court|constitution|bench|verdict|tribunal|act|bill)\b/.test(combinedText)) {
    candidates.push('LEGAL_CONSTITUTIONAL', 'INSTITUTIONAL_DESIGN');
  }
  if (category === 'ACHIEVEMENTS_INNOVATION' || editorialFormat === 'ACHIEVEMENTS_INNOVATIONS' || /\b(milestone|record|launch|breakthrough|commissioned|inaugurated|award|ranked)\b/.test(combinedText)) {
    candidates.push('ACHIEVEMENT_MILESTONE', 'INNOVATION_TECHNOLOGY');
  }
  if (category === 'HISTORY_CULTURE' || editorialFormat === 'HISTORICAL_CONTEXT') {
    candidates.push('HISTORICAL_CONTEXT', 'SOCIAL_CULTURAL_SHIFT');
  }
  if (category === 'INTERNATIONAL_RELATIONS') {
    candidates.push('DIPLOMATIC_STRATEGIC', 'POLICY_ANALYSIS');
  }
  if (category === 'ECONOMY_FINANCE') {
    candidates.push('ECONOMIC_MECHANISM', 'POLICY_ANALYSIS', 'EVIDENCE_FACT_CHECK');
  }
  if (category === 'SCIENCE_TECHNOLOGY') {
    candidates.push('INNOVATION_TECHNOLOGY', 'EXPLANATORY');
  }
  if (category === 'INFRASTRUCTURE_DEVELOPMENT') {
    candidates.push('PUBLIC_SERVICE_IMPACT', 'ECONOMIC_MECHANISM', 'POLICY_ANALYSIS');
  }
  if (category === 'HEALTHCARE_ENVIRONMENT') {
    candidates.push('PUBLIC_SERVICE_IMPACT', 'CONSTRUCTIVE_REFORM', 'STATE_VS_NATIONAL');
  }
  if (category === 'POLITICS_GOVERNANCE') {
    candidates.push('POLICY_ANALYSIS', 'INSTITUTIONAL_DESIGN', 'STATE_VS_NATIONAL');
  }
  if (category === 'EDUCATION_YOUTH') {
    candidates.push('PUBLIC_SERVICE_IMPACT', 'POLICY_ANALYSIS', 'CONSTRUCTIVE_REFORM');
  }
  if (category === 'SOCIETY_EVERYDAY_LIFE') {
    candidates.push('SOCIAL_CULTURAL_SHIFT', 'PUBLIC_SERVICE_IMPACT');
  }
  if (category === 'INTERESTING_UNDERRATED' || editorialFormat === 'UNDERRATED_REGIONAL' || editorialFormat === 'INTERESTING_FACTS') {
    candidates.push('UNDERRATED_INSIGHT', 'REGIONAL_DEVELOPMENT');
  }
  if (candidates.length === 0) {
    candidates.push('EXPLANATORY', 'POLICY_ANALYSIS', 'UNDERRATED_INSIGHT');
  }

  const pickId = candidates.find(id => !recentAngles.has(id)) || candidates[0];
  return EDITORIAL_ANGLES.find(a => a.id === pickId) || EDITORIAL_ANGLES[0];
}

/**
 * Selects an editorial length profile strictly within the 500-850 character quality standard.
 */
export function selectLengthProfile(editorialFormat = 'BREAKING_NEWS', researchPacket = {}, modePreference = 'DYNAMIC') {
  if (modePreference && POST_LENGTH_PROFILES[modePreference]) {
    return POST_LENGTH_PROFILES[modePreference];
  }
  const formatObj = EDITORIAL_FORMATS[editorialFormat] || EDITORIAL_FORMATS.BREAKING_NEWS;
  const factsCount = Array.isArray(researchPacket?.confirmedFacts) ? researchPacket.confirmedFacts.length : 0;

  if (editorialFormat === 'INTERESTING_FACTS' && factsCount <= 2) {
    return POST_LENGTH_PROFILES.SHORT_OBSERVATION;
  }
  if (editorialFormat === 'EVERGREEN_EXPLAINER' || editorialFormat === 'RESEARCH_ANALYSIS') {
    return factsCount >= 4 ? POST_LENGTH_PROFILES.DETAILED_EXPLAINER : POST_LENGTH_PROFILES.MEDIUM_ANALYSIS;
  }
  if (editorialFormat === 'HISTORICAL_CONTEXT') {
    return POST_LENGTH_PROFILES.MEDIUM_ANALYSIS;
  }
  const preferred = formatObj.preferredLengths?.[0] || 'MEDIUM_ANALYSIS';
  return POST_LENGTH_PROFILES[preferred] || POST_LENGTH_PROFILES.MEDIUM_ANALYSIS;
}

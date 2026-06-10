'use strict';

/* Pre-baked demo scenarios */
const DEMOS = [
  {
    id: 'ecommerce',
    icon: '🛒',
    industry: 'E-commerce',
    tagline: 'Brand misspellings, regional synonyms, case issues',
    aov: 85,
    result: {
      total_zero_result_queries_analysed: 20,
      queries_fixed: 18,
      queries_unfixable: 2,
      monthly_revenue_recovered_usd: 574,
      annual_revenue_recovered_usd: 6885,
      summary: 'Fixed 18 of 20 zero-result queries including brand misspellings and regional synonyms, recovering $574/mo.',
      fixes: [
        { query:'trainers',      frequency_per_month:84,  fix_type:'SYNONYM',  fix_description:'trainers maps to running shoes, sneakers',   revenue_recovered_usd:214 },
        { query:'sneeks',        frequency_per_month:41,  fix_type:'SPELLING', fix_description:'sneeks corrected to sneakers',               revenue_recovered_usd:105 },
        { query:'NIKE AIR',      frequency_per_month:20,  fix_type:'CASE',     fix_description:'Lowercase normaliser applied',               revenue_recovered_usd:51  },
        { query:'adibas',        frequency_per_month:15,  fix_type:'SPELLING', fix_description:'adibas corrected to adidas',                 revenue_recovered_usd:38  },
        { query:'sport shoes',   frequency_per_month:14,  fix_type:'SYNONYM',  fix_description:'sport shoes maps to athletic shoes',         revenue_recovered_usd:36  },
        { query:'runners',       frequency_per_month:9,   fix_type:'SYNONYM',  fix_description:'runners maps to running shoes',              revenue_recovered_usd:23  },
        { query:'kicks',         frequency_per_month:7,   fix_type:'SYNONYM',  fix_description:'kicks maps to sneakers',                     revenue_recovered_usd:18  },
        { query:'gym shoes',     frequency_per_month:8,   fix_type:'SYNONYM',  fix_description:'gym shoes maps to athletic shoes',           revenue_recovered_usd:20  },
        { query:'Addidas shoes', frequency_per_month:4,   fix_type:'SPELLING', fix_description:'Addidas corrected to Adidas',               revenue_recovered_usd:10  },
        { query:'nikes',         frequency_per_month:3,   fix_type:'SYNONYM',  fix_description:'nikes maps to nike',                         revenue_recovered_usd:8   },
      ],
      unfixable: [
        { query:'hoverboard',   reason:'Product not in catalogue' },
        { query:'rollerblades', reason:'Product not in catalogue' },
      ],
      elasticsearch_settings_applied: '{ "note": "Connect your real cluster to generate actual settings." }',
      verification_results: [],
    }
  },
  {
    id: 'saas',
    icon: '📚',
    industry: 'SaaS Help Docs',
    tagline: 'Every failed search is a support ticket. Fix the docs instead.',
    aov: 45,
    result: {
      total_zero_result_queries_analysed: 24,
      queries_fixed: 21,
      queries_unfixable: 3,
      monthly_revenue_recovered_usd: 891,
      annual_revenue_recovered_usd: 10692,
      summary: 'Fixed 21 of 24 zero-result help searches, reducing support ticket volume and recovering $891/mo in deflected costs.',
      fixes: [
        { query:'cant login',        frequency_per_month:312, fix_type:'SYNONYM',  fix_description:'cant login maps to authentication, sign in troubleshooting', revenue_recovered_usd:281 },
        { query:'how do i cancel',   frequency_per_month:198, fix_type:'SYNONYM',  fix_description:'cancel maps to unsubscribe, delete account',                revenue_recovered_usd:178 },
        { query:'change credit card',frequency_per_month:144, fix_type:'SYNONYM',  fix_description:'credit card maps to billing, payment method',               revenue_recovered_usd:130 },
        { query:'API docs',          frequency_per_month:98,  fix_type:'SYNONYM',  fix_description:'API docs maps to documentation, developer guide',           revenue_recovered_usd:88  },
        { query:'webhok',            frequency_per_month:67,  fix_type:'SPELLING', fix_description:'webhok corrected to webhook',                               revenue_recovered_usd:60  },
        { query:'2fa setup',         frequency_per_month:54,  fix_type:'SYNONYM',  fix_description:'2fa maps to two-factor authentication, MFA',               revenue_recovered_usd:49  },
        { query:'SSO',               frequency_per_month:42,  fix_type:'SYNONYM',  fix_description:'SSO maps to single sign-on, SAML',                         revenue_recovered_usd:38  },
        { query:'export to csv',     frequency_per_month:38,  fix_type:'SYNONYM',  fix_description:'export maps to download, data export',                     revenue_recovered_usd:34  },
        { query:'rate limits',       frequency_per_month:31,  fix_type:'SYNONYM',  fix_description:'rate limits maps to API throttling, quotas',               revenue_recovered_usd:28  },
        { query:'bulk upload',       frequency_per_month:24,  fix_type:'SYNONYM',  fix_description:'bulk upload maps to import, batch processing',             revenue_recovered_usd:22  },
      ],
      unfixable: [
        { query:'custom domain SSL', reason:'Feature not yet documented' },
        { query:'on-premise install',reason:'Feature not available in SaaS tier' },
        { query:'HIPAA compliance',  reason:'Content not in knowledge base' },
      ],
      elasticsearch_settings_applied: '{ "note": "Connect your real cluster to generate actual settings." }',
      verification_results: [],
    }
  },
  {
    id: 'healthcare',
    icon: '🏥',
    industry: 'Healthcare',
    tagline: 'Brand vs generic names, regional terms, abbreviations',
    aov: 120,
    result: {
      total_zero_result_queries_analysed: 19,
      queries_fixed: 17,
      queries_unfixable: 2,
      monthly_revenue_recovered_usd: 1530,
      annual_revenue_recovered_usd: 18360,
      summary: 'Fixed 17 of 19 zero-result patient searches by mapping brand names to generics and regional terms, recovering $1,530/mo.',
      fixes: [
        { query:'panadol',        frequency_per_month:284, fix_type:'SYNONYM',  fix_description:'panadol maps to paracetamol, acetaminophen (brand to generic)', revenue_recovered_usd:682 },
        { query:'GP',             frequency_per_month:198, fix_type:'SYNONYM',  fix_description:'GP maps to general practitioner, family doctor, primary care',  revenue_recovered_usd:476 },
        { query:'Nurofen',        frequency_per_month:145, fix_type:'SYNONYM',  fix_description:'Nurofen maps to ibuprofen (brand to generic)',                  revenue_recovered_usd:348 },
        { query:'haematology',    frequency_per_month:67,  fix_type:'SPELLING', fix_description:'haematology maps to hematology (British to American)',          revenue_recovered_usd:161 },
        { query:'anaesthetist',   frequency_per_month:41,  fix_type:'SYNONYM',  fix_description:'anaesthetist maps to anesthesiologist (regional)',              revenue_recovered_usd:98  },
        { query:'Ventolin',       frequency_per_month:38,  fix_type:'SYNONYM',  fix_description:'Ventolin maps to albuterol, salbutamol (brand to generic)',    revenue_recovered_usd:91  },
        { query:'X RAY',          frequency_per_month:29,  fix_type:'CASE',     fix_description:'Lowercase normaliser applied',                                  revenue_recovered_usd:70  },
        { query:'physio',         frequency_per_month:24,  fix_type:'SYNONYM',  fix_description:'physio maps to physiotherapy, physical therapy',               revenue_recovered_usd:58  },
      ],
      unfixable: [
        { query:'weight loss surgery', reason:'Procedure not offered at this facility' },
        { query:'experimental trials', reason:'No matching programmes in catalogue' },
      ],
      elasticsearch_settings_applied: '{ "note": "Connect your real cluster to generate actual settings." }',
      verification_results: [],
    }
  },
  {
    id: 'jobs',
    icon: '💼',
    industry: 'Job Boards',
    tagline: 'Title variations, CV vs resume, global naming differences',
    aov: 60,
    result: {
      total_zero_result_queries_analysed: 22,
      queries_fixed: 20,
      queries_unfixable: 2,
      monthly_revenue_recovered_usd: 720,
      annual_revenue_recovered_usd: 8640,
      summary: 'Fixed 20 of 22 zero-result job searches by mapping title variants and regional terminology, recovering $720/mo.',
      fixes: [
        { query:'CV',                 frequency_per_month:412, fix_type:'SYNONYM',  fix_description:'CV maps to resume (British to American)',                   revenue_recovered_usd:247 },
        { query:'software engineer',  frequency_per_month:287, fix_type:'SYNONYM',  fix_description:'software engineer maps to developer, programmer, coder',    revenue_recovered_usd:172 },
        { query:'solicitor',          frequency_per_month:134, fix_type:'SYNONYM',  fix_description:'solicitor maps to attorney, lawyer (regional)',             revenue_recovered_usd:80  },
        { query:'maths teacher',      frequency_per_month:98,  fix_type:'SYNONYM',  fix_description:'maths maps to math (British to American)',                  revenue_recovered_usd:59  },
        { query:'lorry driver',       frequency_per_month:87,  fix_type:'SYNONYM',  fix_description:'lorry driver maps to truck driver (regional)',              revenue_recovered_usd:52  },
        { query:'devops',             frequency_per_month:76,  fix_type:'SYNONYM',  fix_description:'devops maps to platform engineer, site reliability',        revenue_recovered_usd:46  },
        { query:'chemist',            frequency_per_month:64,  fix_type:'SYNONYM',  fix_description:'chemist maps to pharmacist (British usage)',                revenue_recovered_usd:38  },
        { query:'front end',          frequency_per_month:54,  fix_type:'SYNONYM',  fix_description:'front end maps to frontend, UI developer',                 revenue_recovered_usd:32  },
        { query:'agile scrum master', frequency_per_month:41,  fix_type:'SYNONYM',  fix_description:'agile scrum master maps to scrum master, agile coach',     revenue_recovered_usd:25  },
        { query:'PA',                 frequency_per_month:38,  fix_type:'SYNONYM',  fix_description:'PA maps to personal assistant, executive assistant',        revenue_recovered_usd:23  },
      ],
      unfixable: [
        { query:'astronaut',    reason:'No matching job categories' },
        { query:'time traveler', reason:'No matching job categories' },
      ],
      elasticsearch_settings_applied: '{ "note": "Connect your real cluster to generate actual settings." }',
      verification_results: [],
    }
  },
];

window.DEMOS = DEMOS;

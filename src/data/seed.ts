import type {
  ChatMessage,
  CommentItem,
  Discipline,
  Friend,
  InstructorApplication,
  NotificationItem,
  PersonCandidate,
  PracticeMilestone,
  ProcedureVideo,
  ReelPost,
  ReelSignals,
  Region,
  ReportedPost,
  SubmissionItem,
  UserProfile,
} from '../types';

export const CATEGORIES: Record<Discipline, string[]> = {
  nursing: [
    'Fundamentals',
    'Medication',
    'IV Therapy',
    'Wound Care',
    'Gastrointestinal',
    'Renal & Urinary',
    'Cardiovascular',
    'Emergency & Trauma',
    'Neurological',
    'Musculoskeletal',
  ],
  surgical: [
    'Perioperative & Aseptic',
    'General Surgery',
    'Orthopedic',
    'Obstetric & Gynecologic',
    'Pediatric Surgery',
    'Cardiothoracic',
    'Neurosurgery',
    'Urology',
  ],
};

export const REGIONS: Region[] = ['African', 'European', 'Asian'];

export const REVIEW_CHECKLIST: string[] = [
  'Clinically accurate and consistent with current guidance',
  'Steps match what the video shows',
  'Audio and picture are clear',
  'No identifiable patient, or consent confirmed',
  'Practice questions built from the steps are accurate and safe',
];

export const INITIAL_ACCOUNTS: UserProfile[] = [
  {
    email: 'admin@diadikasia.org',
    name: 'Dr. Samuel Adeyemi',
    role: 'admin',
    qualifications: 'Supreme Admin · Clinical Director',
  },
  {
    email: 'staff@diadikasia.org',
    name: 'Dr. Elena Rossi',
    role: 'sub_admin',
    qualifications: 'Clinical Reviewer & Safety Staff',
    permissions: {
      canReviewVideos: true,
      canModeratePosts: true,
    },
  },
  {
    email: 'amina@diadikasia.org',
    name: 'Amina Garba',
    role: 'instructor',
    qualifications: 'RN, Nurse Educator · Northern Skills Lab',
    youtubeHandle: '@amina_clinical_skills',
    approvedAt: 'Oct 2026',
  },
  {
    email: 'fatima@diadikasia.org',
    name: 'Dr. Fatima Bello',
    role: 'instructor',
    qualifications: 'MBBS, FWACS · Savannah Surgical Training Unit',
    youtubeHandle: '@drfatimabello_surgery',
    approvedAt: 'Sep 2026',
  },
  {
    email: 'priya@diadikasia.org',
    name: 'Priya Nair',
    role: 'instructor',
    qualifications: 'RN, MSc · Lakeview College of Nursing',
    youtubeHandle: '@priyanair_rn',
    approvedAt: 'Oct 2026',
  },
  {
    email: 'learner@diadikasia.org',
    name: 'Chidi Okafor',
    role: 'learner',
  },
];

export const INITIAL_APPLICATIONS: InstructorApplication[] = [
  {
    id: 501,
    email: 'zainab.musa@nursing.edu',
    fullName: 'Zainab Musa',
    qualifications: 'RN, RNE · Senior Lecturer, Savannah School of Nursing',
    youtubeHandle: '@zainabmusa_nursing',
    note: 'Teaching medication administration and aseptic fundamentals for 7 years.',
    submittedAt: '2h ago',
    status: 'pending',
  },
  {
    id: 502,
    email: 'tobias.wagner@rhineclinic.de',
    fullName: 'Dr. Tobias Wagner',
    qualifications: 'MD, Consultant Surgeon · Rhine Teaching Hospital',
    youtubeHandle: 'youtube.com/@drwagner_perioperative',
    note: 'Would like to contribute sterile technique and gowning walkthroughs.',
    submittedAt: '1d ago',
    status: 'pending',
  },
];

export const INITIAL_REPORTS: ReportedPost[] = [
  {
    id: 901,
    postId: 1,
    reason: 'Unsafe or wrong clinical advice',
    reportedBy: 'Lena Hartmann',
    reportedAt: '40m ago',
    status: 'open',
  },
];

export const INITIAL_REEL_SIGNALS: ReelSignals = {
  dwellMsByPost: {},
  fastSkipsByPost: {},
  notInterestedPostIds: [],
  notInterestedGenres: {},
  categoryAffinity: {},
  disciplineAffinity: {
    nursing: 0,
    surgical: 0,
  },
  practiceConversions: [],
};

export const INITIAL_PRACTICE_MILESTONES: PracticeMilestone[] = [
  {
    id: 701,
    userName: 'Chidi Okafor',
    procedureTitle: 'Giving an intramuscular injection',
    vid: 4,
    category: 'Medication',
    points: 50,
    scoreText: 'First try · 4/4',
    createdAt: Date.now() - 120000,
  },
  {
    id: 702,
    userName: 'Lena Hartmann',
    procedureTitle: 'Measuring blood pressure manually',
    vid: 5,
    category: 'Fundamentals',
    points: 40,
    scoreText: '3/4 steps',
    createdAt: Date.now() - 360000,
  },
];

export const INITIAL_VIDEOS: ProcedureVideo[] = [];

export const INITIAL_FRIENDS: Friend[] = [
  { name: 'Chidi Okafor', online: true, role: 'Learner' },
  { name: 'Amina Garba', online: false, lastSeen: '2h ago', role: 'Nurse educator' },
  { name: 'Lena Hartmann', online: true, role: 'Learner' },
];

export const DISCOVER_PEOPLE: PersonCandidate[] = [
  { name: 'Priya Nair', role: 'Clinical instructor' },
  { name: 'Dr. Fatima Bello', role: 'Clinical instructor' },
  { name: 'Kenji Mori', role: 'Clinical instructor' },
  { name: 'Dr. Wei Chen', role: 'Clinical instructor' },
  { name: 'Zainab Musa', role: 'Nurse educator' },
];

export const INITIAL_CHATS: Record<string, ChatMessage[]> = {
  'Chidi Okafor': [
    { me: false, type: 'text', text: 'Did you finish the wound dressing practice?' },
    { me: true, type: 'text', text: 'Almost. Doing it tonight.' },
    { me: false, type: 'text', text: 'Nice. Let me know how the step order goes.' },
  ],
};

export const INITIAL_UNREAD: Record<string, number> = {
  'Chidi Okafor': 1,
};

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  { id: 1, type: 'invite', from: 'Amina Garba', vid: 2, when: 'Today, 19:00', status: 'pending' },
  { id: 2, type: 'req', from: 'Kenji Mori', status: 'pending' },
  { id: 3, type: 'remind', from: 'Lena Hartmann', vid: 5, when: 'now', status: 'seen' },
];

export const INITIAL_VIDEO_COMMENTS: Record<number, CommentItem[]> = {
  1: [
    { name: 'Chidi O.', text: 'Very clear, especially the flashback step.', ago: '2d' },
    { name: 'Priya N.', text: 'Great for our skills lab revision.', ago: '5d' },
  ],
  7: [{ name: 'Lena H.', text: 'The knot tying close-up helped a lot.', ago: '1w' }],
};

export const INITIAL_POSTS: ReelPost[] = [
  {
    id: 2,
    kind: 'video',
    by: 'Dr. Fatima Bello',
    role: 'Clinical instructor',
    org: 'Savannah Surgical Training Unit',
    reg: 'African',
    bio: 'Surgeon and teacher. Short tips for new learners.',
    verified: true,
    genre: 'Tip',
    discipline: 'surgical',
    category: 'General Surgery',
    vid: 8,
    caption: 'Tip: keep your elbows tucked in when tying a knot. It steadies your hands.',
    hue: 260,
    ago: '1d ago',
    views: 1295,
    likes: 204,
    practiceClicks: 46,
    comments: [],
  },
  {
    id: 5,
    kind: 'video',
    by: 'Amina Garba',
    role: 'Clinical instructor',
    org: 'Northern Skills Lab',
    reg: 'African',
    bio: 'Nurse educator focused on vascular access and safe cannulation.',
    verified: true,
    genre: 'Tip',
    discipline: 'nursing',
    category: 'IV Therapy',
    vid: 1,
    caption: 'Quick check: lower your needle angle to 15 degrees the moment you see blood flashback.',
    hue: 190,
    ago: '6h ago',
    views: 1540,
    likes: 268,
    practiceClicks: 72,
    comments: [{ name: 'Lena H.', text: 'This saved me from blowing a vein in lab today.', ago: '4h' }],
  },
  {
    id: 3,
    kind: 'photo',
    by: 'Priya Nair',
    role: 'Clinical instructor',
    org: 'Lakeview College of Nursing',
    reg: 'Asian',
    bio: 'Nurse educator. Skills lab practice and revision tips.',
    verified: true,
    genre: 'Skills lab',
    discipline: 'nursing',
    category: 'Renal & Urinary',
    vid: 3,
    caption: 'Our skills lab is set up for today’s catheter practice.',
    hue: 170,
    ago: '2d ago',
    views: 880,
    likes: 97,
    practiceClicks: 28,
    comments: [],
  },
  {
    id: 6,
    kind: 'video',
    by: 'Kenji Mori',
    role: 'Clinical instructor',
    org: 'Sakura Simulation Centre',
    reg: 'Asian',
    bio: 'BLS and emergency response trainer.',
    verified: true,
    genre: 'Tip',
    discipline: 'nursing',
    category: 'Emergency & Trauma',
    vid: 6,
    caption: 'Lock your elbows and use body weight, not arm strength, during chest compressions.',
    hue: 350,
    ago: '10h ago',
    views: 920,
    likes: 155,
    practiceClicks: 39,
    comments: [],
  },
  {
    id: 1,
    kind: 'video',
    by: 'Ward Rounds Lab',
    role: 'Student group',
    org: 'Nursing students',
    reg: 'African',
    bio: 'Comedy sketches that make hand hygiene stick.',
    verified: false,
    genre: 'Educational comedy',
    discipline: 'nursing',
    category: 'Fundamentals',
    caption: 'The handwash that lasted three seconds',
    hue: 20,
    ago: '3h ago',
    views: 2140,
    likes: 312,
    practiceClicks: 5,
    comments: [{ name: 'Amina G.', text: 'Too real. Sharing this with my class.', ago: '2h' }],
  },
];

export const INITIAL_SUBMISSIONS_QUEUE: SubmissionItem[] = [
  {
    id: 101,
    submittedByEmail: 'zainab.musa@nursing.edu',
    discipline: 'nursing',
    category: 'Medication',
    title: 'Oral medication administration: the rights',
    instructor: 'Zainab Musa, RN, RNE',
    organization: 'Savannah School of Nursing',
    region: 'African',
    duration: '05:40',
    url: '',
    steps: [
      'Check the order and the five rights',
      'Perform hand hygiene',
      'Prepare the medication',
      'Confirm patient identity and give it',
      'Document the administration',
    ],
    checks: [false, false, false, false, false],
    note: '',
    err: '',
    status: 'pending',
  },
  {
    id: 102,
    submittedByEmail: 'amina@diadikasia.org',
    discipline: 'surgical',
    category: 'Pediatric Surgery',
    title: 'Preparing the operating theatre for a pediatric case',
    instructor: 'Dr. Elena Rossi, MD',
    organization: 'Adriatic Medical Simulation Centre',
    region: 'European',
    duration: '10:15',
    url: '',
    steps: [
      'Confirm the case and equipment list',
      'Clean and prepare the theatre',
      'Set up the instrument trolley',
      'Check suction, lights and monitors',
      'Complete the pre-case checklist',
    ],
    checks: [false, false, false, false, false],
    note: '',
    err: '',
    status: 'pending',
  },
];

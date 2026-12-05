// One place for the brand words, so the side panel, Home, the phone top bar and the sheet footer never drift apart.
// The Filipino tagline is the only Filipino text in the app; everything else stays English.
export const BRAND = {
  name: 'Katuwang',
  wordmark: 'KATUWANG',
  subtitle: 'Teacher’s Companion',
  tagline: 'Kasama Mo sa Bawat Gawain.',
  slogan: 'Your Partner in Making Teaching Work Easier.',
  verbs: [
    { word: 'Record', icon: 'class' },
    { word: 'Check', icon: 'check' },
    { word: 'Manage', icon: 'database' },
    { word: 'Print', icon: 'print' },
    { word: 'Teach', icon: 'test' },
  ],
  positioning: 'A digital companion that simplifies teachers’ administrative and instructional responsibilities.',
}

// Public contact for questions, support and data requests. The one place to change them (About dialog, legal texts copy these).
export const CONTACT = {
  email: 'katuwangteachers@gmail.com',
  facebook: 'https://www.facebook.com/KatuwangTeachers',
  facebookLabel: 'facebook.com/KatuwangTeachers',
}

// comply C5 (item 12): said on About and Home, and in the Terms. Katuwang follows public DepEd forms but is not a DepEd product.
export const DISCLAIMER = 'Katuwang is an independent tool. It is not made, approved or endorsed by the Department of Education (DepEd). Check every output before you submit or print it officially.'

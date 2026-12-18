export type ProfessionCategory =
  | 'Military'
  | 'Police'
  | 'Paramilitary'
  | 'Healthcare'
  | 'Education'
  | 'Engineering'
  | 'Business & Entrepreneurship'
  | 'Law & Government'
  | 'Others';

export type UniformedService =
  | 'Nigerian Army'
  | 'Nigerian Navy'
  | 'Nigerian Air Force'
  | 'Nigerian Police Force'
  | 'NSCDC'
  | 'FRSC'
  | 'Immigration'
  | 'Customs'
  | 'None'
  // The deck now spans armed forces, police and paramilitary agencies
  // worldwide, so the type stays open while keeping editor hints above.
  | (string & Record<never, never>);

export type Gender = 'female' | 'male' | 'nonbinary' | 'other';

export type Sexuality =
  | 'straight'
  | 'gay'
  | 'lesbian'
  | 'bisexual'
  | 'pansexual'
  | 'queer'
  | 'asexual'
  | 'demisexual'
  | 'questioning'
  | 'other'
  | 'prefer_not_to_say';

export type SexualityPreference = 'any' | 'same' | Exclude<Sexuality, 'prefer_not_to_say'>;

export type DiscoveryGender = 'men' | 'women' | 'nonbinary' | 'everyone';

export type DocumentType =
  | 'NationalID'
  | 'Passport'
  | 'DriversLicense'
  | 'ResidencePermit'
  | 'ServiceID'
  | 'OtherGovernmentID';

export type VisibilitySetting = 'public' | 'matches' | 'private';

export interface UserPrivacySettings {
  serviceVisibility: VisibilitySetting;
  verificationDisplay: 'badge' | 'service_badge' | 'minimal';
  chatNotifications: boolean;
  twoFactorAuth: boolean;
  privateIntroductionOptIn: boolean;
}

export interface VerificationData {
  status: 'verified' | 'pending' | 'rejected' | 'not_started';
  verifiedAt?: string;
  hasGovernmentId: boolean;
  hasLiveSelfie: boolean;
  documentType?: DocumentType;
}

export interface ProfilePrompt {
  id: string;
  question: string;
  answer: string;
}

export interface MatchPreferences {
  gender: DiscoveryGender;
  minAge: number;
  maxAge: number;
  /** Optional for legacy profiles; 'any' means sexuality does not filter discovery. */
  sexuality?: SexualityPreference;
  openToRelocation?: boolean;
}

export interface LifestyleHabits {
  exercise?: 'daily' | 'frequently' | 'occasionally' | 'rarely';
  drinking?: 'never' | 'socially' | 'regularly';
  smoking?: 'never' | 'socially' | 'regularly';
  pets?: 'dogs' | 'cats' | 'both' | 'none';
}

export interface ValuesAndFamily {
  faith?: string;
  faithImportance?: 'very_important' | 'somewhat' | 'not_important';
  familyPlans?: 'want_children' | 'open_to_children' | 'have_children_want_more' | 'dont_want_children' | 'not_sure';
  loveLanguage?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  /** Set for the signed-in member only; never exposed on other profiles. */
  email?: string;
  /** True once a mobile number is confirmed on this account (optional). */
  phoneVerified?: boolean;
  age?: number;
  gender?: Gender;
  sexuality?: Sexuality | null;
  birthDate?: string;
  pronouns?: string;
  professionCategory: ProfessionCategory;
  professionTitle: string; // e.g. "Software Engineer", "Doctor", "Founder", "Lawyer", "Teacher"
  companyOrOrg?: string;
  educationLevel?: string;
  almaMater?: string;
  service?: UniformedService;
  /** Cadre only — rank titles are never requested or displayed. */
  dutyStation?: string;
  city: string;
  state: string;
  /** ISO-2 country code (KB §18E); defaults to NG for legacy profiles. */
  countryCode?: string;
  neighborhood?: string;
  hometown?: string;
  bio: string;
  photos: string[];
  interests: string[];
  intentions: string[];
  datingGoal?: 'marriage' | 'long_term' | 'intentional' | 'exploring' | 'not_sure';
  matchPreferences?: MatchPreferences;
  lifestyle?: LifestyleHabits;
  values?: ValuesAndFamily;
  prompts?: ProfilePrompt[];
  /** KB §18A: 'military' | 'police' | 'paramilitary' | 'civilian', derived from professionCategory. */
  classOfService?: 'military' | 'police' | 'paramilitary' | 'civilian';
  /** Uniformed role inside the class of service (officer or soldier). */
  orgRole?: 'officer' | 'soldier';
  /** Chosen trade/skill (e.g. "Nursing / Medical", "Civil / Structural Engineering"). */
  skill?: string;
  /** Signed-in member only: credit balance and any account sanction. */
  credits?: number;
  /** Retained for compatibility: every country can now pay, so this is true. */
  creditRegionSupported?: boolean;
  /** Retired: free chat no longer exists; kept so older clients do not break. */
  freeChat?: boolean;
  /** Signed-in member only: credits granted per day. */
  dailyCreditAllowance?: number;
  /** Price band applied to the member's country. */
  packBand?: 'ng' | 'africa' | 'global';
  accountStatus?: 'active' | 'restricted' | 'banned';
  restrictionReason?: string;
  verification: VerificationData;
  privacy: UserPrivacySettings;
}

export interface VoiceNoteData {
  durationSeconds: number;
  durationLabel: string;
}

/** Mirrors the backend ChatMessage contract (see backend/src/domain.ts). */
export interface ChatMessage {
  id: string;
  senderId: string;
  kind: 'text' | 'voice' | 'photo' | 'system';
  text?: string;
  createdAt: string;
  voice?: VoiceNoteData;
  mediaUrl?: string;
  caption?: string;
}

export interface MatchItem {
  id: string;
  profile: UserProfile;
  matchedAt: string;
  lastMessage: string;
  lastMessageTime: string;
  unreadCount: number;
  /** True when this thread started as cold outreach, not a mutual match. */
  cold?: boolean;
  /** False while the other side has not liked back. */
  mutual?: boolean;
  isFavorite?: boolean;
  isNew?: boolean;
  messages: ChatMessage[];
}

export type SubscriptionTier = 'free' | 'premium' | 'hyper_premium';

/** KB §18E credit packs — the app's purchasable unit (1 credit = 1 NPC message). */
export interface CreditPack {
  id: string;
  name: string;
  tagline: string;
  /** Exact naira amount charged (Paystack settles this account in NGN). */
  priceNgn: number;
  credits: number;
  features: string[];
  isPopular?: boolean;
  /** Price band the member's country falls into: ng | africa | global. */
  band?: 'ng' | 'africa' | 'global';
  /** Currency the price is displayed in (may differ from the charged one). */
  displayCurrency?: string;
  /** Approximate price in `displayCurrency`, major units. */
  displayPrice?: number;
}

export interface SubscriptionPlan {
  id: SubscriptionTier;
  name: string;
  tagline: string;
  priceNgn: number;
  period: 'month' | 'quarter';
  features: string[];
  isPopular?: boolean;
}

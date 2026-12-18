import type {
  DiscoveryGender,
  DocumentType,
  Gender,
  Sexuality,
  SexualityPreference,
} from '../types';

export const GENDER_OPTIONS: ReadonlyArray<{ value: Gender; label: string }> = [
  { value: 'female', label: 'Woman' },
  { value: 'male', label: 'Man' },
  { value: 'nonbinary', label: 'Non-binary' },
  { value: 'other', label: 'Other' },
];

export const DISCOVERY_GENDER_OPTIONS: ReadonlyArray<{ value: DiscoveryGender; label: string }> = [
  { value: 'men', label: 'Men' },
  { value: 'women', label: 'Women' },
  { value: 'nonbinary', label: 'Non-binary' },
  { value: 'everyone', label: 'Everyone' },
];

export const SEXUALITY_OPTIONS: ReadonlyArray<{ value: Sexuality; label: string }> = [
  { value: 'straight', label: 'Straight / heterosexual' },
  { value: 'gay', label: 'Gay' },
  { value: 'lesbian', label: 'Lesbian' },
  { value: 'bisexual', label: 'Bisexual' },
  { value: 'pansexual', label: 'Pansexual' },
  { value: 'queer', label: 'Queer' },
  { value: 'asexual', label: 'Asexual' },
  { value: 'demisexual', label: 'Demisexual' },
  { value: 'questioning', label: 'Questioning' },
  { value: 'other', label: 'Other' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];

export const SEXUALITY_PREFERENCE_OPTIONS: ReadonlyArray<{ value: SexualityPreference; label: string }> = [
  { value: 'any', label: 'Anyone' },
  { value: 'same', label: 'Same as mine' },
  ...SEXUALITY_OPTIONS
    .filter((option): option is { value: Exclude<Sexuality, 'prefer_not_to_say'>; label: string } =>
      option.value !== 'prefer_not_to_say')
    .map((option) => ({ value: option.value, label: option.label })),
];

export const CIVILIAN_DOCUMENT_TYPES: ReadonlyArray<{ id: DocumentType; label: string }> = [
  { id: 'NationalID', label: 'National ID card or number' },
  { id: 'Passport', label: 'Passport' },
  { id: 'DriversLicense', label: "Driver's licence" },
  { id: 'ResidencePermit', label: 'Residence permit' },
  { id: 'OtherGovernmentID', label: 'Other government-issued ID' },
];

export const UNIFORMED_DOCUMENT_TYPES: ReadonlyArray<{ id: DocumentType; label: string }> = [
  { id: 'ServiceID', label: 'Military, police or force ID' },
  { id: 'OtherGovernmentID', label: 'Other government-issued ID' },
];

const ALL_DOCUMENT_LABELS: Record<string, string> = {
  NationalID: 'National ID',
  NIN: 'National ID',
  Passport: 'Passport',
  DriversLicense: "Driver's licence",
  ServiceID: 'Service or force ID',
  ResidencePermit: 'Residence permit',
  OtherGovernmentID: 'Other government ID',
};

export function genderLabel(value?: string | null): string {
  return GENDER_OPTIONS.find((option) => option.value === value)?.label || 'Member';
}

export function sexualityLabel(value?: string | null): string {
  return SEXUALITY_OPTIONS.find((option) => option.value === value)?.label || '';
}

export function documentTypeLabel(value?: string | null): string {
  return (value && ALL_DOCUMENT_LABELS[value]) || value || 'Government ID';
}

export function discoveryGenderLabel(value?: string | null): string {
  return DISCOVERY_GENDER_OPTIONS.find((option) => option.value === value)?.label || 'Everyone';
}

export function sexualityPreferenceLabel(value?: string | null): string {
  return SEXUALITY_PREFERENCE_OPTIONS.find((option) => option.value === value)?.label || 'Anyone';
}

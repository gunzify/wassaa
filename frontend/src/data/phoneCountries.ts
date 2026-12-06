/**
 * Country calling codes for the optional phone step.
 *
 * The product is US-first: the United States is the default and the first
 * option, while every country in the profile catalogue stays selectable. A
 * local number may be typed with its trunk zero (for example 0803… in Nigeria)
 * or pasted as a full international number; `nationalDigits` normalises both
 * before the screen builds the E.164 value Supabase Auth expects.
 */
import { COUNTRIES } from './countries';

export interface PhoneCountry {
  /** ISO-2 code, also the value stored by the screen. */
  code: string;
  name: string;
  /** Calling code without the plus sign. */
  dial: string;
  flag: string;
  /** National significant number length, after the dial and trunk prefix. */
  min: number;
  max: number;
  /** Local numbers usually start with 0; strip it before adding the dial code. */
  trunkZero: boolean;
  placeholder: string;
}

type Rule = Omit<PhoneCountry, 'code' | 'name' | 'flag'>;

const RULES: Record<string, Rule> = {
  US: { dial: '1', min: 10, max: 10, trunkZero: false, placeholder: '(555) 123-4567' },
  NG: { dial: '234', min: 10, max: 10, trunkZero: true, placeholder: '801 234 5678' },
  GB: { dial: '44', min: 10, max: 10, trunkZero: true, placeholder: '7700 900123' },
  CA: { dial: '1', min: 10, max: 10, trunkZero: false, placeholder: '(416) 555-0134' },
  AU: { dial: '61', min: 9, max: 9, trunkZero: true, placeholder: '412 345 678' },
  NZ: { dial: '64', min: 8, max: 10, trunkZero: true, placeholder: '21 123 4567' },
  IE: { dial: '353', min: 9, max: 9, trunkZero: true, placeholder: '85 123 4567' },
  DE: { dial: '49', min: 10, max: 11, trunkZero: true, placeholder: '1512 3456789' },
  FR: { dial: '33', min: 9, max: 9, trunkZero: true, placeholder: '6 12 34 56 78' },
  IT: { dial: '39', min: 9, max: 11, trunkZero: false, placeholder: '312 345 6789' },
  ES: { dial: '34', min: 9, max: 9, trunkZero: false, placeholder: '612 34 56 78' },
  NL: { dial: '31', min: 9, max: 9, trunkZero: true, placeholder: '6 12345678' },
  PL: { dial: '48', min: 9, max: 9, trunkZero: false, placeholder: '512 345 678' },
  PT: { dial: '351', min: 9, max: 9, trunkZero: false, placeholder: '912 345 678' },
  BR: { dial: '55', min: 10, max: 11, trunkZero: true, placeholder: '11 91234-5678' },
  ZA: { dial: '27', min: 9, max: 9, trunkZero: true, placeholder: '82 123 4567' },
  KE: { dial: '254', min: 9, max: 9, trunkZero: true, placeholder: '712 345678' },
  GH: { dial: '233', min: 9, max: 9, trunkZero: true, placeholder: '24 123 4567' },
};

const FALLBACK: Rule = {
  dial: '1',
  min: 7,
  max: 15,
  trunkZero: false,
  placeholder: 'Phone number',
};

function flagOf(code: string): string {
  return code.toUpperCase().replace(/./g, (char) =>
    String.fromCodePoint(127397 + char.charCodeAt(0))
  );
}

const ORDERED = [
  ...COUNTRIES.filter((country) => country.code === 'US'),
  ...COUNTRIES.filter((country) => country.code !== 'US').sort((a, b) => a.name.localeCompare(b.name)),
];

export const PHONE_COUNTRIES: PhoneCountry[] = ORDERED.map((country) => ({
  code: country.code,
  name: country.name,
  flag: flagOf(country.code),
  ...(RULES[country.code] || FALLBACK),
}));

export function findPhoneCountry(code: string | null | undefined): PhoneCountry {
  return PHONE_COUNTRIES.find((country) => country.code === (code || '').toUpperCase()) || PHONE_COUNTRIES[0];
}

/**
 * Normalise typed or pasted digits to the national significant number.
 *
 * - A pasted `+1 555…` / `+234 803…` is accepted without duplicating the dial
 *   code.
 * - A local trunk zero is removed for countries that use one.
 */
export function nationalDigits(country: PhoneCountry, input: string): string {
  let digits = (input || '').replace(/\D/g, '');
  if (digits.length > country.max && digits.startsWith(country.dial)) {
    digits = digits.slice(country.dial.length);
  }
  const limit = country.max + (country.trunkZero ? 1 : 0);
  digits = digits.slice(0, limit);
  return country.trunkZero ? digits.replace(/^0+/, '') : digits;
}

export function toE164(country: PhoneCountry, national: string): string {
  return `+${country.dial}${national}`;
}

export function phoneLengthHint(country: PhoneCountry): string {
  return country.min === country.max
    ? `${country.min} digits`
    : `${country.min}–${country.max} digits`;
}

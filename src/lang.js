export const LANGUAGES = { de: 'Deutsch', en: 'English', es: 'Español', fr: 'Français', it: 'Italiano', pt: 'Português' };
export const langName = (profile) => LANGUAGES[profile?.language] || LANGUAGES.en;

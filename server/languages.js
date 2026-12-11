export const languages = ['en','hi','kn','te','ta'];
export function appLanguage(code) {
  return languages.includes(code) ? code : 'en';
}
export const locales = languages.map(code=>code+'-IN');

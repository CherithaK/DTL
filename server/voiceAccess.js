// An optional presenter pass keeps paid inference off the public demo path.
export function voiceKey(req) {
  const pass = process.env.HEARTH_DEMO_PASS;
  if (pass && req.get('X-Hearth-Invite') !== pass) return '';
  return process.env.GNANI_API_KEY?.trim() || '';
}

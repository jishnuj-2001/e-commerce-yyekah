import { hostsForEnv } from '../lib/domain-hosts';

test('dev hosts include assets.dev.yyekah.com under *.dev.yyekah.com', () => {
  const h = hostsForEnv('dev', 'yyekah.com');
  expect(h.assets).toBe('assets.dev.yyekah.com');
  expect(h.api).toBe('api.dev.yyekah.com');
  expect(h.certPrimary).toBe('dev.yyekah.com');
  expect(h.certSans).toContain('*.dev.yyekah.com');
});

test('prod hosts include assets.yyekah.com under *.yyekah.com', () => {
  const h = hostsForEnv('prod', 'yyekah.com');
  expect(h.assets).toBe('assets.yyekah.com');
  expect(h.certSans).toContain('*.yyekah.com');
});
